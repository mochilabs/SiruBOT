import { ActionRowBuilder, ButtonBuilder, type ContainerBuilder } from 'discord.js';
import type { Guild } from '@sirubot/prisma';
import { createContainer, emoji, normalizeEmbedFixSites, normalizeEmbedFixTranslateLang } from '@sirubot/utils';
import { BOT_MODULES, isModuleDisabled } from '@sirubot/utils/modules';
import { TRANSITION_STATUS_LABELS, transitionMode } from '@sirubot/utils/mixerTransition';
import { dashboardButton } from '../../../../lib/dashboardLink.ts';
import { normalizeAnnounceMode } from '../../../../services/guildSettings/playback.ts';
import { isChannelToggleActiveAnywhere, readChannelToggle, resolveChannelToggle } from '../../../../services/guildSettings/types.ts';
import { settingsId } from '../customIds.ts';
import { CHAT_TOOL_LABELS, CHAT_TOOLS, chatToolEnabledIn, EMBED_FIX_SITE_LABELS, EMBED_FIX_TRANSLATE_LABELS } from '../settings/chatTools.ts';
import { buildBackButton, buildMusicSubNav, canUsePanelLyrics } from '../settings/core.ts';
import { SETTINGS_ACTIONS } from '../settings/index.ts';
import { ANNOUNCE_MODE_LABELS, channelToggleSummary, SPONSORBLOCK_SEGMENTS } from '../settings/labels.ts';
import {
	isMusicSubpage,
	type SettingsComponentAction,
	type SettingsControlBuilder,
	type SettingsEntry,
	type SettingsScreen,
	type SettingsViewContext
} from '../settings/types.ts';
import { onOff } from '../../../../lib/onOff.ts';

export type SettingsMode = SettingsScreen;

type ScreenText = (guild: Guild, ctx: SettingsViewContext) => Array<string | null>;

interface ScreenLayout {
	text: ScreenText;
	/** 위에서부터 그릴 줄이에요. 같은 줄 이름을 쓴 컨트롤이 한 줄에 모여요. */
	rows: string[];
	/** 마지막 줄에 [설정으로]를 붙여요. */
	back: boolean;
}

const repeatStatus = (repeat: string) => (repeat === 'queue' ? '전체 반복: 켜짐' : `한 곡 반복: ${onOff(repeat === 'track')}`);
const channelOr = (channelId: string | null | undefined, fallback = '정하지 않음') => (channelId ? `<#${channelId}>` : fallback);

const mainText: ScreenText = (guild, ctx) => {
	const states: Array<[on: unknown, label: string]> = [
		[isChannelToggleActiveAnywhere(readChannelToggle(guild, 'ai')), 'AI 채팅'],
		[Boolean(guild.panelChannelId), guild.panelChannelId ? `고정 패널 <#${guild.panelChannelId}>` : '고정 패널'],
		[Boolean(guild.djRoleId), guild.djRoleId ? `DJ 역할 <@&${guild.djRoleId}>` : 'DJ 역할'],
		[Boolean(guild.countingEnabled && guild.countingChannelId), '카운팅'],
		[guild.jtcEnabled, '임시 음성']
	];
	if (ctx.channelId) states.push([resolveChannelToggle(readChannelToggle(guild, 'tts'), ctx.channelId), '이 채널에서 읽어주기']);
	const list = (on: boolean) =>
		states
			.filter(([state]) => Boolean(state) === on)
			.map(([, label]) => label)
			.join(', ') || '없음';
	const disabled = BOT_MODULES.filter((m) => isModuleDisabled(guild.disabledModules, m.id)).map((m) => m.label);
	return [
		`### ${emoji('tools')} 서버 설정`,
		`${emoji('status_on')} **켜짐**: ${list(true)}`,
		`${emoji('status_off')} **꺼짐**: ${list(false)}`,
		`${emoji('ticket')} 티켓 패널: ${channelOr(ctx.ticketPanelChannelId, '없음')}`,
		`${emoji('mask')} 역할 패널: ${ctx.rolePanelCount ?? 0}개`,
		`${emoji('dashboard')} 이 서버에서 쓰는 기능: ${disabled.length > 0 ? `${disabled.join(', ')} 빼고 모두` : '모두'}`
	];
};

const SCREENS: Record<SettingsScreen, ScreenLayout> = {
	main: { rows: ['nav', 'modules'], back: false, text: mainText },
	music: {
		rows: ['toggles'],
		back: true,
		text: (guild) => [
			`### ${emoji('music_note')} 음악, 재생`,
			`컨트롤러: ${onOff(guild.enableController)}`,
			guild.panelChannelId ? `-# 고정 패널 <#${guild.panelChannelId}>에는 이 설정과 관계없이 컨트롤러가 항상 보여요.` : null,
			`자동재생: ${onOff(guild.related)}`,
			repeatStatus(guild.repeat),
			`페어큐 (FairQueue™): ${onOff(guild.fairQueueEnabled)}`,
			canUsePanelLyrics(guild) ? `고정 패널 실시간 가사: ${onOff(guild.panelLyrics)}` : null
		]
	},
	audio: {
		rows: ['transition', 'announce', 'toggles'],
		back: true,
		text: (guild) => {
			const mode = transitionMode(guild);
			const overlap = mode === 'crossfade' ? ` (${Number((guild.crossfadeMs / 1000).toFixed(1))}초)` : '';
			return [
				`### ${emoji('spectrum')} 음악, 곡 전환과 오디오`,
				`곡 전환: ${TRANSITION_STATUS_LABELS[mode]}${overlap}`,
				`음성 안내: ${ANNOUNCE_MODE_LABELS[normalizeAnnounceMode(guild.ttsAnnounceMode)]}`,
				`무음 스킵: ${onOff(guild.silenceSkip)}`,
				`볼륨 정규화: ${onOff(guild.normalizationEnabled)}`
			];
		}
	},
	sponsorblock: {
		rows: ['segments'],
		back: true,
		text: (guild) => {
			const labels = SPONSORBLOCK_SEGMENTS.filter((segment) => guild.sponsorBlockSegments.includes(segment.name)).map(({ label }) => label);
			return [`### ${emoji('arrow_forward')} 음악, 스폰서블록`, `건너뛰는 구간: ${labels.join(', ') || '없음'}`];
		}
	},
	dj: {
		rows: ['pick', 'actions'],
		back: true,
		text: (guild) => [
			`### ${emoji('cd')} 음악, DJ 역할`,
			`DJ 역할: ${guild.djRoleId ? `<@&${guild.djRoleId}>` : '없음'}`,
			guild.djRoleId
				? '-# 해제하면 누구나 플레이어를 쓸 수 있어요.'
				: '-# 지금은 누구나 플레이어를 쓸 수 있어요. 역할을 고르면 그 역할과 관리자만 쓸 수 있어요.'
		]
	},
	channel: {
		rows: ['text', 'voice', 'inputMode', 'actions'],
		back: true,
		text: (guild) => [
			`### ${emoji('scroll')} 채널 설정`,
			`고정 패널 채널: ${channelOr(guild.panelChannelId)}`,
			`기본 음성 채널: ${channelOr(guild.voiceChannelId)}`,
			`고정 패널에 글을 쓰면: ${guild.panelInputMode === 'select' ? '검색 결과 5개 중에서 고르기' : '첫 결과를 바로 재생'}`
		]
	},
	jtc: {
		rows: ['category', 'limit', 'actions'],
		back: true,
		text: (guild) => [
			`### ${emoji('volume_up')} 임시 음성 채널`,
			`${channelOr(guild.jtcEnabled ? guild.jtcMarkerChannelId : null, '입장용 채널')}에 들어가면 내 방을 만들어 줘요.`,
			guild.jtcEnabled
				? `임시 음성: 켜짐\n인원: ${guild.jtcUserLimit === 0 ? '무제한' : `${guild.jtcUserLimit}명`}\n방 이름: \`${guild.jtcTemplate}\``
				: '임시 음성: 꺼짐',
			guild.jtcMarkerChannelId || guild.jtcEnabled ? null : '-# 카테고리를 먼저 골라 주세요. 입장용 채널을 만들어 줘요.'
		]
	},
	ai: {
		rows: ['mode', 'actions'],
		back: true,
		text: (guild) => [
			`### ${emoji('robot')} AI 채팅`,
			`이 서버의 AI 채팅: ${channelToggleSummary(readChannelToggle(guild, 'ai'))}`,
			'-# 채널마다 다르게 하려면 대시보드에서 바꿔요.'
		]
	},
	chatTools: {
		rows: ['tools', 'counting', 'actions'],
		back: true,
		text: (guild, ctx) => {
			const counting =
				guild.countingEnabled && guild.countingChannelId
					? `<#${guild.countingChannelId}>${ctx.countingCurrent ? `, 지금 ${ctx.countingCurrent}까지` : ''}`
					: '꺼짐';
			return [
				`### ${emoji('sparkle')} 채팅 유틸과 카운팅`,
				ctx.channelId ? `이 채널(<#${ctx.channelId}>)에서 쓰는 도구예요.` : null,
				...CHAT_TOOLS.map((tool) => `${CHAT_TOOL_LABELS[tool]}: ${onOff(chatToolEnabledIn(guild, tool, ctx.channelId))}`),
				`카운팅: ${counting}`
			];
		}
	},
	embedFix: {
		rows: ['sites', 'translate', 'actions'],
		back: false,
		text: (guild) => {
			const sites = normalizeEmbedFixSites(guild.embedFixSites).map((site) => EMBED_FIX_SITE_LABELS[site]);
			const lang = normalizeEmbedFixTranslateLang(guild.embedFixTranslateLang);
			const translate = lang === 'off' ? '안 함' : EMBED_FIX_TRANSLATE_LABELS[lang];
			return [
				`### ${emoji('link')} 임베드 복구`,
				'링크 미리보기가 안 나오는 사이트를 대신 보여줘요.',
				`복구하는 사이트: ${sites.join(', ') || '없음'}`,
				`번역: ${translate}`,
				`원본 임베드 숨김: ${onOff(guild.embedFixSuppressOriginal)}`
			];
		}
	}
};

function rowControls(guild: Guild, screen: SettingsScreen, row: string, ctx: SettingsViewContext): SettingsControlBuilder[] {
	return Object.entries<SettingsEntry>(SETTINGS_ACTIONS).flatMap(([action, { control }]) => {
		if (!control || control.screen !== screen || control.row !== row || (control.when && !control.when(guild, ctx))) return [];
		return [control.build(guild, ctx).setCustomId(settingsId.encode(action as SettingsComponentAction))];
	});
}

export function settingsView(guild: Guild, mode: SettingsMode = 'main', ctx: SettingsViewContext = {}): ContainerBuilder {
	const { text, rows, back } = SCREENS[mode];
	const controls = rows.map((row) => rowControls(guild, mode, row, ctx)).filter((row) => row.length > 0);
	if (isMusicSubpage(mode)) controls.unshift([buildMusicSubNav(mode).setCustomId(settingsId.encode('navigate'))]);
	if (back) {
		const button = buildBackButton().setCustomId(settingsId.encode('back'));
		const last = controls.at(-1);
		if (last?.[0] instanceof ButtonBuilder && last.length < 5) last.push(button);
		else controls.push([button]);
	}
	const dashboard = mode === 'main' ? dashboardButton(guild.id, 'home', '대시보드 열기') : null;
	if (dashboard) controls.push([dashboard.setEmoji(emoji('globe'))]);

	return createContainer()
		.addTextDisplayComponents((display) =>
			display.setContent(
				text(guild, ctx)
					.filter((line) => line !== null)
					.join('\n')
			)
		)
		.addActionRowComponents(controls.map((row) => new ActionRowBuilder<SettingsControlBuilder>().addComponents(row)));
}
