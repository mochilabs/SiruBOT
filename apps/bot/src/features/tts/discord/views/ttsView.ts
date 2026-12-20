import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	StringSelectMenuBuilder,
	StringSelectMenuOptionBuilder,
	TextDisplayBuilder,
	type ContainerBuilder
} from 'discord.js';
import { addSeparator, createContainer, emoji } from '@sirubot/utils';
import type { TtsVoice } from '../../application/ttsService.ts';
import type { TtsChannel, TtsUserPreset } from '../../application/ttsUserSettings.ts';
import { ttsId } from '../customIds.ts';
import { truncateText } from '../../../../lib/text.ts';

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
	voices: TtsVoice[];
	serviceReady: boolean;
	lang: string;
	channelActive?: boolean;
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

function voiceLabel(preset: TtsUserPreset, voices: TtsVoice[]): string {
	if (preset.voice === null) return '기본 음성';
	const match = voices.find((voice) => voice.id === preset.voice);
	if (!match) return truncateText(preset.voice, 60);
	return match.backend ? `${match.name} (${match.backend})` : match.name;
}

function voiceDescription(voice: TtsVoice): string {
	const parts = [voice.kind === 'clone' ? '복제 음성' : null, voice.backend, voice.languages[0], voice.credit].filter(Boolean);
	return truncateText(parts.join(' · ') || '사용자 지정 음성', 100);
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
				.setLabel(truncateText(known?.name ?? saved, 100))
				.setValue(saved)
				.setDescription(known ? '지금 사용할 수 없어요' : '현재 설정된 음성이에요')
				.setDefault(true)
		);
	}

	return options;
}

export function ttsPanelView({ preset, voices, serviceReady, lang, channelActive }: TtsPanelProps): ContainerBuilder {
	const container = createContainer();

	const selectedCredit = preset.voice === null ? null : (voices.find((voice) => voice.id === preset.voice)?.credit ?? null);
	const statusLines = [
		`${preset.enabled ? '🟢' : '⚪'} **낭독** · ${preset.enabled ? '켜짐' : '꺼짐'}`,
		`**음성** · ${voiceLabel(preset, voices)}${selectedCredit ? `\n-# ${truncateText(selectedCredit, 120)}` : ''}`,
		`**위치** · ${channelLabel(preset.channel)}`
	];

	container.addTextDisplayComponents(
		new TextDisplayBuilder().setContent(
			[
				`### ${emoji('speech')} 채팅 TTS 설정`,
				'서버 채팅에서 내가 쓴 메시지를 음성으로 읽어 드려요. 이 설정은 나에게만 적용돼요.',
				'',
				...statusLines
			].join('\n')
		)
	);

	addSeparator(container);

	container.addActionRowComponents(
		new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
			new StringSelectMenuBuilder()
				.setCustomId(ttsId.encode('lang', { lang: normalizePanelLang(lang) }))
				.setPlaceholder('음성 목록의 언어를 선택하세요')
				.setMinValues(1)
				.setMaxValues(1)
				.addOptions(
					TTS_PANEL_LANGUAGES.map((language) =>
						new StringSelectMenuOptionBuilder()
							.setLabel(language.label)
							.setValue(language.code)
							.setDefault(language.code === lang)
					)
				)
		)
	);

	container.addActionRowComponents(
		new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
			new StringSelectMenuBuilder()
				.setCustomId(ttsId.encode('voice', { lang: normalizePanelLang(lang) }))
				.setPlaceholder('낭독에 사용할 음성을 선택하세요')
				.setMinValues(1)
				.setMaxValues(1)
				.addOptions(buildVoiceOptions(preset, voices))
		)
	);

	container.addActionRowComponents(
		new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
			new StringSelectMenuBuilder()
				.setCustomId(ttsId.encode('channel', { lang: normalizePanelLang(lang) }))
				.setPlaceholder('음성이 들릴 위치를 선택하세요')
				.setMinValues(1)
				.setMaxValues(1)
				.addOptions(buildChannelOptions(preset))
		)
	);

	container.addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(ttsId.encode('toggle', { lang: normalizePanelLang(lang) }))
				.setEmoji(emoji(preset.enabled ? 'volume_muted' : 'volume_up'))
				.setLabel(preset.enabled ? '낭독 끄기' : '낭독 켜기')
				.setStyle(preset.enabled ? ButtonStyle.Danger : ButtonStyle.Success)
		)
	);

	const isDefaultPreset = preset.voice === null && preset.channel === 'both';
	container.addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(ttsId.encode('reset', { lang: normalizePanelLang(lang) }))
				.setEmoji(emoji('repeat'))
				.setLabel('기본값 복구')
				.setStyle(ButtonStyle.Secondary)
				.setDisabled(isDefaultPreset)
		)
	);

	if (typeof channelActive === 'boolean') {
		container.addTextDisplayComponents((text) =>
			text.setContent(
				`**현재 채널** · ${channelActive ? '낭독 허용' : '낭독 꺼짐'}\n${!channelActive ? '개인 낭독을 켜도 이 채널에서는 읽지 않아요. 관리자에게 /tts 켜기를 요청해 주세요.' : !preset.enabled ? '내 메시지를 읽으려면 낭독 켜기를 눌러 주세요.' : '봇과 같은 음성 채널에 들어가면 내 메시지를 읽어요.'}`
			)
		);
	}

	const notes = [
		'-# 서버 정책에 따라 읽지 않는 채널에서는 읽히지 않아요. 위치는 음악 위에 겹쳐 읽을 때 적용돼요.',
		'-# 고른 음성이 읽을 수 없는 언어의 글은 그 언어에 맞는 다른 음성으로 읽어요.',
		...(serviceReady ? [] : ['-# 봇의 TTS 서비스가 아직 준비되지 않았어요. 관리자가 설정 중이에요.'])
	];
	container.addTextDisplayComponents(new TextDisplayBuilder().setContent(notes.join('\n')));

	return container;
}
