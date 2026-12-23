import { ActionRowBuilder, TextDisplayBuilder, type ContainerBuilder } from 'discord.js';
import { Guild } from '@sirubot/prisma';
import { addSeparator, emoji, createContainer, normalizeEmbedFixSites, normalizeEmbedFixTranslateLang } from '@sirubot/utils';
import { BOT_MODULES, isModuleDisabled } from '@sirubot/utils/modules';
import { TRANSITION_STATUS_LABELS, transitionMode } from '@sirubot/utils/mixerTransition';
import { settingsId } from '../customIds.ts';
import { jtcEmptyGraceText } from '../../../temp-voice/index.ts';
import { readChannelToggle, resolveChannelToggle } from '../../../../services/guildSettings/types.ts';
import { normalizeAnnounceMode } from '../../../../services/guildSettings/playback.ts';
import { SETTINGS_ACTIONS } from '../settings/index.ts';
import { buildBackButton, buildMusicSubNav } from '../settings/core.ts';
import {
	buildChatToolsSubNav,
	chatToolEnabledIn,
	CHAT_TOOL_LABELS,
	EMBED_FIX_SITE_LABELS,
	EMBED_FIX_TRANSLATE_LABELS,
	ttsEnabledIn
} from '../settings/chatTools.ts';
import { ANNOUNCE_MODE_LABELS, channelToggleSummary, SPONSORBLOCK_SEGMENTS, repeatLabels, sponsorBlockSegmentEmoji } from '../settings/labels.ts';
import {
	isChatToolsSubpage,
	isMusicSubpage,
	type SettingsComponentAction,
	type SettingsControlBuilder,
	type SettingsScreen,
	type SettingsViewContext
} from '../settings/types.ts';

export type SettingsMode = SettingsScreen;
export { SPONSORBLOCK_SEGMENTS };

type Part =
	| { text: (guild: Guild, ctx: SettingsViewContext) => string }
	| { separator: true }
	| { row: string; back?: boolean }
	| { back: true }
	| { musicNav: true }
	| { chatToolsNav: true };

const DEFAULT_JTC_EMPTY_GRACE_MS = 300_000;

const TEXT = (text: (guild: Guild, ctx: SettingsViewContext) => string): Part => ({ text });
const SEPARATOR: Part = { separator: true };
const MUSIC_NAV: Part = { musicNav: true };
const CHAT_TOOLS_NAV: Part = { chatToolsNav: true };

const onOff = (value: boolean) => (value ? '켜짐' : '꺼짐');

const SCREEN_PARTS: Record<SettingsScreen, Part[]> = {
	main: [TEXT(mainText), SEPARATOR, { row: 'nav' }, { row: 'modules' }],
	music: [TEXT(musicText), SEPARATOR, MUSIC_NAV, { row: 'toggles' }, { back: true }],
	sponsorblock: [TEXT(sponsorBlockText), SEPARATOR, MUSIC_NAV, { row: 'segments' }, { row: 'actions', back: true }],
	dj: [TEXT(djText), SEPARATOR, MUSIC_NAV, { row: 'pick' }, { row: 'actions', back: true }],
	channel: [
		TEXT(channelText),
		SEPARATOR,
		{ row: 'text' },
		{ row: 'voice' },
		SEPARATOR,
		TEXT(
			() =>
				`${emoji('pin')} 채팅 입력 재생을 켜면 기본 채널에 곡 제목이나 링크를 입력해 바로 재생할 수 있어요. **패널 모드**까지 켜면 플레이어 패널이 메시지 1개로 고정되고, 입력한 메시지는 지워져요.`
		),
		{ row: 'inputMode' },
		{ row: 'actions', back: true }
	],
	jtc: [
		TEXT(jtcText),
		SEPARATOR,
		TEXT(
			(_guild, ctx) =>
				`-# 마커 채널에 들어오면 방이 만들어져요. 방장만 방 이름·인원을 바꿀 수 있고, ${jtcEmptyGraceText(ctx.emptyGraceMs ?? DEFAULT_JTC_EMPTY_GRACE_MS)}간 아무도 없으면 사라져요.`
		),
		{ row: 'toggle' },
		{ row: 'category' },
		{ row: 'template' },
		{ row: 'limit' },
		{ back: true }
	],
	audio: [TEXT(audioText), SEPARATOR, MUSIC_NAV, { row: 'transition' }, { row: 'toggles' }, { row: 'announce' }, { back: true }],
	ai: [TEXT(aiText), SEPARATOR, { row: 'mode' }, { row: 'actions', back: true }],
	chatTools: [TEXT(chatToolsText), SEPARATOR, CHAT_TOOLS_NAV, { row: 'tools' }, { row: 'counting' }, { row: 'actions', back: true }],
	tts: [TEXT(ttsText), SEPARATOR, CHAT_TOOLS_NAV, { row: 'toggles' }, { back: true }],
	embedFix: [TEXT(embedFixText), SEPARATOR, CHAT_TOOLS_NAV, { row: 'sites' }, { row: 'translate' }, { row: 'actions', back: true }]
};

export function settingsView(guild: Guild, mode: SettingsMode = 'main', ctx: SettingsViewContext = {}): ContainerBuilder {
	const container = createContainer();
	const parts = SCREEN_PARTS[mode] ?? SCREEN_PARTS.main;
	const screen: SettingsScreen = SCREEN_PARTS[mode] ? mode : 'main';

	for (const part of parts) {
		if ('text' in part) {
			container.addTextDisplayComponents(new TextDisplayBuilder().setContent(part.text(guild, ctx)));
		} else if ('separator' in part) {
			addSeparator(container);
		} else if ('musicNav' in part) {
			if (isMusicSubpage(screen)) {
				container.addActionRowComponents(
					new ActionRowBuilder<SettingsControlBuilder>().addComponents(buildMusicSubNav(screen).setCustomId(settingsId.encode('navigate')))
				);
			}
		} else if ('chatToolsNav' in part) {
			if (isChatToolsSubpage(screen)) {
				container.addActionRowComponents(
					new ActionRowBuilder<SettingsControlBuilder>().addComponents(
						buildChatToolsSubNav(screen).setCustomId(settingsId.encode('navigate'))
					)
				);
			}
		} else if ('row' in part) {
			const controls: SettingsControlBuilder[] = [];
			if (part.back) controls.push(buildBackButton().setCustomId(settingsId.encode('back')));
			for (const [action, entry] of Object.entries(SETTINGS_ACTIONS)) {
				const control = entry.control;
				if (!control || control.screen !== screen || control.row !== part.row) continue;
				controls.push(control.build(guild, ctx).setCustomId(settingsId.encode(action as SettingsComponentAction)));
			}
			if (controls.length > 0) container.addActionRowComponents(new ActionRowBuilder<SettingsControlBuilder>().addComponents(controls));
		} else {
			container.addActionRowComponents(
				new ActionRowBuilder<SettingsControlBuilder>().addComponents(buildBackButton().setCustomId(settingsId.encode('back')))
			);
		}
	}
	return container;
}

function mainText(guild: Guild): string {
	const sponsorBlockStatus = guild.sponsorBlockSegments.length > 0 ? `켜짐 (${guild.sponsorBlockSegments.length}개 구간)` : '꺼짐';
	return [
		`### ${emoji('tools')} 서버 설정`,
		``,
		`${emoji('volume_up')} **볼륨**: ${guild.volume}%`,
		`${emoji('repeat')} **반복 모드**: ${repeatLabels[guild.repeat] ?? '반복 없음'}`,
		`${emoji('sparkle')} **추천 곡 자동재생**: ${onOff(guild.related)}`,
		`${emoji('spectrum')} **컨트롤러**: ${onOff(guild.enableController)}`,
		`${emoji('spectrum')} **곡 전환**: ${TRANSITION_STATUS_LABELS[transitionMode(guild)]} · 무음 스킵 ${onOff(guild.silenceSkip)}`,
		`${emoji('arrow_forward')} **SponsorBlock**: ${sponsorBlockStatus}`,
		`${emoji('cd')} **DJ 역할**: ${guild.djRoleId ? `<@&${guild.djRoleId}>` : '없음 (모든 사용자)'}`,
		`${emoji('scroll')} **패널 채널**: ${guild.panelChannelId ? `<#${guild.panelChannelId}>` : '설정 안 됨'}`,
		`${emoji('music_note')} **음성 채널**: ${guild.voiceChannelId ? `<#${guild.voiceChannelId}>` : '설정 안 됨'}`,
		`${emoji('volume_up')} **임시 음성 채널**: ${onOff(guild.jtcEnabled)}`,
		`${emoji('robot')} **AI 채팅**: ${channelToggleSummary(readChannelToggle(guild, 'ai'))}`,
		`${emoji('tools')} **기능 모듈**: ${moduleSummary(guild)}`
	].join('\n');
}

function moduleSummary(guild: Guild): string {
	const off = BOT_MODULES.filter((m) => isModuleDisabled(guild.disabledModules, m.id)).map((m) => m.label);
	return off.length > 0 ? `${off.join(', ')} 꺼짐` : '모두 켜짐';
}

function musicText(guild: Guild): string {
	return [
		`### ${emoji('music_note')} 음악 · 재생`,
		``,
		`${emoji('spectrum')} **컨트롤러**: ${onOff(guild.enableController)}`,
		`${emoji('sparkle')} **추천 곡 자동재생**: ${onOff(guild.related)}`,
		`${emoji('repeat')} **반복 모드**: ${repeatLabels[guild.repeat] ?? '반복 없음'}`
	].join('\n');
}

function sponsorBlockText(guild: Guild): string {
	const activeSegments = guild.sponsorBlockSegments;
	const lines = [`### ${emoji('arrow_forward')} SponsorBlock 설정`];
	if (activeSegments.length > 0) {
		const activeLabels = activeSegments
			.map((name) => {
				const segment = SPONSORBLOCK_SEGMENTS.find((s) => s.name === name);
				return segment ? `${sponsorBlockSegmentEmoji(segment)} ${segment.label}` : name;
			})
			.join(', ');
		lines.push(`현재 건너뛰는 구간: **${activeLabels}**`);
	} else {
		lines.push(`건너뛰는 구간이 없어요. (SponsorBlock 비활성)`);
	}
	return lines.join('\n');
}

function djText(guild: Guild): string {
	return [
		`### ${emoji('cd')} DJ 설정`,
		`DJ 역할을 설정하면, 해당 역할이나 관리자만 노래 건너뛰기, 반복 모드 변경 등을 할 수 있어요.`,
		``,
		`현재 DJ 역할: ${guild.djRoleId ? `<@&${guild.djRoleId}>` : '**없음** (모든 사용자 허용)'}`
	].join('\n');
}

function channelText(guild: Guild): string {
	return [
		`### ${emoji('scroll')} 채널 설정`,
		`고정 패널 채널을 정하면 그 채널에 음악 패널이 고정되고, 노래 제목을 보내면 바로 재생해요. 보낸 메시지는 지워져요.`,
		`명령어를 쓸 채널은 대시보드의 명령어 채널에서 정해요.`,
		``,
		`${emoji('scroll')} **패널 채널**: ${guild.panelChannelId ? `<#${guild.panelChannelId}>` : '설정 안 됨'}`,
		`${emoji('music_note')} **음성 채널**: ${guild.voiceChannelId ? `<#${guild.voiceChannelId}>` : '설정 안 됨'}`,
		`${emoji('inbox_tray')} **입력 동작**: ${guild.panelInputMode === 'select' ? '선택 재생 (5개 중 선택)' : '즉시 재생 (첫 결과)'}`
	].join('\n');
}

function jtcText(guild: Guild): string {
	return [
		`### ${emoji('volume_up')} 임시 음성 채널 설정`,
		``,
		`**상태**: ${onOff(guild.jtcEnabled)}`,
		`**생성 위치**: ${guild.jtcCategoryId ? `<#${guild.jtcCategoryId}>` : '`미설정`'}`,
		`**방 이름 템플릿**: \`${guild.jtcTemplate}\``,
		`**인원 제한**: \`${guild.jtcUserLimit === 0 ? '무제한' : `${guild.jtcUserLimit}명`}\``
	].join('\n');
}

function audioText(guild: Guild): string {
	const mode = transitionMode(guild);
	return [
		`### ${emoji('spectrum')} 오디오(믹서) 설정`,
		`-# 바꾸면 재생 중인 곡에도 바로 적용돼요. 서버 관리 권한이 필요해요.`,
		``,
		`**곡 전환**: ${TRANSITION_STATUS_LABELS[mode]}${mode === 'crossfade' ? ` · 겹침 ${(guild.crossfadeMs / 1000).toFixed(1)}초` : ''}`,
		`**무음 스킵**: ${onOff(guild.silenceSkip)}`,
		`**볼륨 정규화**: ${onOff(guild.normalizationEnabled)}`,
		`**음성 안내 방식**: ${ANNOUNCE_MODE_LABELS[normalizeAnnounceMode(guild.ttsAnnounceMode)]}`
	].join('\n');
}

function aiText(guild: Guild, ctx: SettingsViewContext): string {
	const toggle = readChannelToggle(guild, 'ai');
	const lines = [
		`### ${emoji('robot')} AI 채팅 설정`,
		`봇을 멘션해서 대화를 시작해요. 이 채널의 대화 문맥은 참여자들이 함께 사용해요.`,
		``,
		`**서버**: ${channelToggleSummary(toggle)}`
	];
	if (ctx.channelId) {
		const active = resolveChannelToggle(toggle, ctx.channelId);
		lines.push(`**이 채널** <#${ctx.channelId}>: ${active ? '🟢 사용 가능' : '🔴 꺼짐'}`);
	}
	lines.push(`-# 따로 정하지 않은 채널(새 채널 포함)은 서버 기본값을 따라요. 채널별 설정은 대시보드의 AI 탭에서 해요.`);
	return lines.join('\n');
}

function chatToolsText(guild: Guild, ctx: SettingsViewContext): string {
	const lines = [
		`### ${emoji('sparkle')} 채팅 유틸·카운팅 설정`,
		ctx.channelId ? `기능 켜기/끄기는 이 채널(<#${ctx.channelId}>)에 적용돼요.` : '기능 켜기/끄기는 패널이 열린 채널에 적용돼요.',
		``
	];
	for (const tool of ['emojiEnlarge', 'quote', 'embedFix', 'flight'] as const) {
		lines.push(`**${CHAT_TOOL_LABELS[tool]}**: ${chatToolEnabledIn(guild, tool, ctx.channelId) ? '🟢 켜짐' : '🔴 꺼짐'}`);
	}
	if (chatToolEnabledIn(guild, 'embedFix', ctx.channelId) && normalizeEmbedFixSites(guild.embedFixSites).length === 0) {
		lines.push(`-# 복구할 사이트가 전부 꺼져 있어요. 대시보드 채팅 유틸 탭에서 사이트를 골라 주세요.`);
	}
	lines.push(`**카운팅**: ${guild.countingEnabled && guild.countingChannelId ? `<#${guild.countingChannelId}>` : '꺼짐'}`);
	lines.push(`-# 카운팅 채널을 고르면 1부터 새로 시작해요.`);
	return lines.join('\n');
}

function ttsText(guild: Guild, ctx: SettingsViewContext): string {
	const toggle = readChannelToggle(guild, 'tts');
	const lines = [`### ${emoji('speech')} TTS 낭독 설정`, ``, `**서버**: ${channelToggleSummary(toggle)}`];
	if (ctx.channelId) {
		lines.push(`**이 채널** <#${ctx.channelId}>: ${ttsEnabledIn(guild, ctx.channelId) ? '🟢 켜짐' : '🔴 꺼짐'}`);
	}
	lines.push(
		`**입장 알림**: ${onOff(guild.ttsJoinAnnounce)}`,
		`**퇴장 알림**: ${onOff(guild.ttsLeaveAnnounce)}`,
		`**자동 입장**: ${onOff(guild.ttsAutoJoin)}`,
		`-# 자동 입장을 켜면 낭독 채널에 메시지가 올 때 봇이 음성 채널에 자동으로 들어가 읽어요.`
	);
	return lines.join('\n');
}

function embedFixText(guild: Guild, ctx: SettingsViewContext): string {
	const sites = normalizeEmbedFixSites(guild.embedFixSites);
	const translate = normalizeEmbedFixTranslateLang(guild.embedFixTranslateLang);
	return [
		`### ${emoji('link')} 임베드 복구 설정`,
		``,
		`**이 채널 상태**: ${chatToolEnabledIn(guild, 'embedFix', ctx.channelId) ? '🟢 켜짐' : '🔴 꺼짐'}`,
		`**복구할 사이트**: ${sites.length > 0 ? sites.map((s) => EMBED_FIX_SITE_LABELS[s]).join(', ') : '선택 없음 (꺼짐)'}`,
		`**원본 임베드 숨김**: ${onOff(guild.embedFixSuppressOriginal)}`,
		`**번역 언어**: ${EMBED_FIX_TRANSLATE_LABELS[translate]}`
	].join('\n');
}
