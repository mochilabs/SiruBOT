import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	StringSelectMenuBuilder,
	StringSelectMenuOptionBuilder,
	type ContainerBuilder
} from 'discord.js';
import { createContainer, emoji } from '@sirubot/utils';
import type { TtsVoice } from '../../application/ttsService.ts';
import type { TtsChannel, TtsUserPreset } from '../../application/ttsUserSettings.ts';
import { isLabVoiceId } from '../../application/voiceLabClient.ts';
import { ttsId, voiceLabId, type TtsServerOrigin } from '../customIds.ts';
import { escapeText } from '../../../../lib/escapeText.ts';
import { truncateText } from '../../../../lib/text.ts';
import { onOff } from '../../../../lib/onOff.ts';

export const TTS_PANEL_LANGUAGES: ReadonlyArray<{ code: string; label: string }> = [
	{ code: 'ko', label: '한국어' },
	{ code: 'ja', label: '일본어' },
	{ code: 'en', label: '영어' },
	{ code: 'zh', label: '중국어' },
	{ code: 'fr', label: '프랑스어' },
	{ code: 'es', label: '스페인어' },
	{ code: 'de', label: '독일어' },
	{ code: 'ru', label: '러시아어' }
];
export const TTS_PANEL_DEFAULT_LANG = 'ko';

export function normalizePanelLang(value: string | null | undefined): string {
	return TTS_PANEL_LANGUAGES.some((language) => language.code === value) ? (value as string) : TTS_PANEL_DEFAULT_LANG;
}

export const TTS_VOICE_DEFAULT_VALUE = '__default__';

const TTS_VOICE_OPTION_LIMIT = 25;

export interface TtsPanelProps {
	preset: TtsUserPreset;
	/** 내가 만든 목소리를 앞에 둬요. */
	voices: TtsVoice[];
	canMakeVoice: boolean;
	serviceReady: boolean;
	lang: string;
	channelActive: boolean;
	canManageServer: boolean;
}

const CHANNEL_LABELS: Record<TtsChannel, { label: string; description: string }> = {
	left: { label: '왼쪽', description: '왼쪽 스피커로만 들려요' },
	both: { label: '가운데', description: '양쪽 스피커로 똑같이 들려요' },
	right: { label: '오른쪽', description: '오른쪽 스피커로만 들려요' }
};

function channelLabel(channel: TtsChannel): string {
	return CHANNEL_LABELS[channel].label;
}

export function buildChannelOptions(preset: TtsUserPreset): StringSelectMenuOptionBuilder[] {
	return (Object.keys(CHANNEL_LABELS) as TtsChannel[]).map((channel) =>
		new StringSelectMenuOptionBuilder()
			.setLabel(CHANNEL_LABELS[channel].label)
			.setValue(channel)
			.setDescription(CHANNEL_LABELS[channel].description)
			.setDefault(preset.channel === channel)
	);
}

const LAB_VOICE = '내가 만든 목소리';

function voiceLabel(preset: TtsUserPreset, voices: TtsVoice[]): string {
	if (preset.voice === null) return '기본 음성';
	const match = voices.find((voice) => voice.id === preset.voice);
	if (isLabVoiceId(preset.voice)) return match ? `${escapeText(match.name)} (${LAB_VOICE})` : LAB_VOICE;
	if (!match) return truncateText(preset.voice, 60);
	return match.backend ? `${match.name} (${match.backend})` : match.name;
}

function voiceDescription(voice: TtsVoice): string {
	if (isLabVoiceId(voice.id)) return LAB_VOICE;
	const parts = [voice.backend, voice.languages[0], voice.credit].filter(Boolean);
	return truncateText(parts.join(', ') || '사용자 지정 음성', 100);
}

export function buildVoiceOptions(preset: TtsUserPreset, voices: TtsVoice[]): StringSelectMenuOptionBuilder[] {
	const usable = voices.filter((voice) => voice.id.length > 0 && voice.id !== TTS_VOICE_DEFAULT_VALUE && voice.available);
	const saved = preset.voice;
	const savedUsable = saved !== null && usable.some((voice) => voice.id === saved);
	const needsSavedOption = saved !== null && !savedUsable;
	const shown = usable.slice(0, TTS_VOICE_OPTION_LIMIT - (needsSavedOption ? 2 : 1));

	const options = [
		new StringSelectMenuOptionBuilder()
			.setLabel('기본 음성')
			.setValue(TTS_VOICE_DEFAULT_VALUE)
			.setDescription('봇 기본 음성을 사용해요')
			.setDefault(saved === null)
	];

	for (const voice of shown) {
		options.push(
			new StringSelectMenuOptionBuilder()
				.setLabel(truncateText(voice.name, 100))
				.setValue(voice.id)
				.setDescription(voiceDescription(voice))
				.setDefault(saved === voice.id)
		);
	}

	// 목록에서 빠졌거나 지금 쓸 수 없지만 저장된 음성은 현재 선택을 보이도록 끝에 붙인다.
	if (needsSavedOption) {
		const known = voices.find((voice) => voice.id === saved);
		options.push(
			new StringSelectMenuOptionBuilder()
				.setLabel(truncateText(known?.name ?? (isLabVoiceId(saved) ? LAB_VOICE : saved), 100))
				.setValue(saved)
				.setDescription(known ? '지금 사용할 수 없어요' : '현재 설정된 음성이에요')
				.setDefault(true)
		);
	}

	return options;
}

type Control = ButtonBuilder | StringSelectMenuBuilder;
const row = (...components: Control[]) => new ActionRowBuilder<Control>().addComponents(components);
const button = (customId: string, label: string, style = ButtonStyle.Secondary) =>
	new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);

function channelHint(preset: TtsUserPreset, channelActive: boolean, canManageServer: boolean): string {
	if (!channelActive) {
		return canManageServer
			? '이 채널은 낭독이 꺼져 있어서 지금은 읽지 않아요. 서버 낭독 설정에서 켤 수 있어요.'
			: '이 채널은 낭독이 꺼져 있어서 지금은 읽지 않아요. 서버 관리자가 켤 수 있어요.';
	}
	return preset.enabled ? '시루와 같은 음성 채널에 있으면 내 메시지를 읽어요.' : '내 메시지를 읽게 하려면 낭독 켜기를 눌러 주세요.';
}

export function ttsPanelView({ preset, voices, canMakeVoice, serviceReady, lang, channelActive, canManageServer }: TtsPanelProps): ContainerBuilder {
	const panelLang = normalizePanelLang(lang);
	const selectedCredit = preset.voice === null ? null : (voices.find((voice) => voice.id === preset.voice)?.credit ?? null);
	const lines = [
		`### ${emoji('speech')} 채팅 TTS 설정`,
		'서버 채팅에서 내가 쓴 메시지를 음성으로 읽어 드려요. 이 설정은 나에게만 적용돼요.',
		`${emoji(preset.enabled ? 'status_on' : 'status_off')} **낭독**, ${onOff(preset.enabled)}`,
		`**음성**, ${voiceLabel(preset, voices)} / **위치**, ${channelLabel(preset.channel)}`,
		selectedCredit ? `-# ${truncateText(selectedCredit, 120)}` : null,
		`**현재 채널**, 낭독 ${onOff(channelActive)}`,
		`-# ${channelHint(preset, channelActive, canManageServer)}`,
		serviceReady ? null : '-# 봇의 TTS 서비스가 아직 준비되지 않았어요. 관리자가 설정 중이에요.'
	];

	const actions = [button(ttsId.encode('toggle', { lang: panelLang }), preset.enabled ? '낭독 끄기' : '낭독 켜기').setStyle(ButtonStyle.Secondary)];
	if (preset.voice !== null || preset.channel !== 'both') {
		actions.push(button(ttsId.encode('reset', { lang: panelLang }), '기본값으로 되돌리기').setEmoji(emoji('repeat')));
	}
	if (canMakeVoice) actions.push(button(voiceLabId.encode('list'), '목소리 만들기', ButtonStyle.Primary).setEmoji(emoji('mic')));
	actions.push(button(ttsId.encode('dictionary'), '발음 사전').setEmoji(emoji('clipboard')));
	if (canManageServer) actions.push(button(ttsId.encode('server'), '서버 낭독 설정').setEmoji(emoji('tools')));

	return createContainer()
		.addTextDisplayComponents((text) => text.setContent(lines.filter((line) => line !== null).join('\n')))
		.addActionRowComponents(
			row(
				new StringSelectMenuBuilder()
					.setCustomId(ttsId.encode('lang', { lang: panelLang }))
					.setPlaceholder('음성 목록의 언어를 골라요')
					.addOptions(TTS_PANEL_LANGUAGES.map(({ code, label }) => ({ label, value: code, default: code === panelLang })))
			),
			row(
				new StringSelectMenuBuilder()
					.setCustomId(ttsId.encode('voice', { lang: panelLang }))
					.setPlaceholder('낭독할 음성을 골라요')
					.addOptions(buildVoiceOptions(preset, voices))
			),
			row(
				new StringSelectMenuBuilder()
					.setCustomId(ttsId.encode('channel', { lang: panelLang }))
					.setPlaceholder('들릴 위치를 골라요')
					.addOptions(buildChannelOptions(preset))
			),
			row(...actions)
		);
}

export const TTS_ALERTS = ['join', 'leave', 'autoJoin'] as const;
export type TtsAlert = (typeof TTS_ALERTS)[number];

const ALERT_LABELS: Record<TtsAlert, { label: string; description: string }> = {
	join: { label: '입장 알림', description: '음성 채널에 누가 들어오면 이름을 읽어요' },
	leave: { label: '퇴장 알림', description: '음성 채널에서 누가 나가면 이름을 읽어요' },
	autoJoin: { label: '자동 입장', description: '낭독을 켠 사람이 채팅하면 시루가 음성 채널에 들어와요' }
};

export interface TtsServerViewProps {
	channelId: string;
	channelActive: boolean;
	alerts: Record<TtsAlert, boolean>;
	from: TtsServerOrigin;
	/** `/설정`으로 돌아가는 버튼의 ID예요. */
	backId: string;
	feedback?: string;
}

export function ttsServerView({ channelId, channelActive, alerts, from, backId, feedback }: TtsServerViewProps): ContainerBuilder {
	const lines = [
		feedback,
		`### ${emoji('speech')} 서버 낭독 설정`,
		`${emoji(channelActive ? 'status_on' : 'status_off')} 이 채널(<#${channelId}>) 낭독: ${onOff(channelActive)}`,
		TTS_ALERTS.map((alert) => `${ALERT_LABELS[alert].label}: ${onOff(alerts[alert])}`).join(', ')
	];
	return createContainer()
		.addTextDisplayComponents((text) => text.setContent(lines.filter(Boolean).join('\n')))
		.addActionRowComponents(
			row(
				new StringSelectMenuBuilder()
					.setCustomId(ttsId.encode('serverAlerts', { from }))
					.setPlaceholder('켤 알림과 자동 입장을 골라요')
					.setMinValues(0)
					.setMaxValues(TTS_ALERTS.length)
					.addOptions(TTS_ALERTS.map((alert) => ({ ...ALERT_LABELS[alert], value: alert, default: alerts[alert] })))
			),
			row(
				button(ttsId.encode('serverChannel', { from }), channelActive ? '이 채널 낭독 끄기' : '이 채널 낭독 켜기')
					.setEmoji(emoji(channelActive ? 'volume_muted' : 'volume_up'))
					.setStyle(ButtonStyle.Secondary),
				button(backId, from === 'settings' ? '설정으로' : '내 목소리로')
			)
		);
}
