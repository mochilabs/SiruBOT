import { describe, expect, it } from 'vitest';
import { ButtonStyle } from 'discord.js';
import { TTS_VOICE_DEFAULT_VALUE, buildVoiceOptions, ttsPanelView, normalizePanelLang, type TtsPanelProps } from './ttsView.ts';
import { ttsId } from '../customIds.ts';
import type { TtsUserPreset } from '../../application/ttsUserSettings.ts';
import type { TtsVoice } from '../../application/ttsService.ts';

const DEFAULT_PRESET: TtsUserPreset = { enabled: false, voice: null, channel: 'both' };

function voice(id: string, name = id, backend = 'edge', extra: Partial<TtsVoice> = {}): TtsVoice {
	return {
		id,
		name,
		backend,
		languages: ['ko-KR'],
		kind: 'preset',
		available: true,
		credit: null,
		previewUrl: null,
		ttftP50Ms: null,
		visibility: null,
		ownerUserId: null,
		...extra
	};
}

interface PlainComponent {
	type: number;
	content?: string;
	disabled?: boolean;
	label?: string;
	style?: number;
	custom_id?: string;
	options?: Array<{ label: string; value: string; description?: string; default?: boolean }>;
	components?: PlainComponent[];
}

function panelJson(props: TtsPanelProps): PlainComponent {
	return ttsPanelView(props).toJSON() as unknown as PlainComponent;
}

function textsOf(json: PlainComponent): string[] {
	return (json.components ?? []).filter((c) => c.type === 10).map((c) => c.content ?? '');
}

function rowsOf(json: PlainComponent): PlainComponent[][] {
	return (json.components ?? []).filter((c) => c.type === 1).map((row) => row.components ?? []);
}

describe('ttsPanelView', () => {
	it('꺼짐 상태에서는 켜기 버튼을 Success로 보이고, 기본 프리셋이면 복구 버튼을 비활성화한다', () => {
		const json = panelJson({ preset: DEFAULT_PRESET, voices: [], serviceReady: true, lang: 'ko' });
		const [langRow, selectRow, channelRow, actionRow, resetRow] = rowsOf(json);

		expect(langRow[0].custom_id).toBe(ttsId.encode('lang', { lang: 'ko' }));
		expect(langRow[0].options?.find((option) => option.default)?.value).toBe('ko');
		expect(selectRow[0].custom_id).toBe(ttsId.encode('voice', { lang: 'ko' }));
		expect(channelRow[0].custom_id).toBe(ttsId.encode('channel', { lang: 'ko' }));
		expect(actionRow[0].custom_id).toBe(ttsId.encode('toggle', { lang: 'ko' }));
		expect(actionRow[0].label).toBe('낭독 켜기');
		expect(actionRow[0].style).toBe(ButtonStyle.Success);
		expect(resetRow[0].custom_id).toBe(ttsId.encode('reset', { lang: 'ko' }));
		expect(resetRow[0].disabled).toBe(true);
	});

	it('켜짐 상태와 커스텀 프리셋이면 끄기 버튼(Danger)과 활성화된 복구 버튼을 보인다', () => {
		const json = panelJson({
			preset: { enabled: true, voice: 'edge:ko-1', channel: 'left' },
			voices: [],
			serviceReady: true,
			lang: 'ko'
		});
		const [, , , actionRow, resetRow] = rowsOf(json);

		expect(actionRow[0].label).toBe('낭독 끄기');
		expect(actionRow[0].style).toBe(ButtonStyle.Danger);
		expect(resetRow[0].disabled).toBe(false);
	});

	it('상태 본문에 음성·위치 값을 보여 준다', () => {
		const withValues = textsOf(
			panelJson({
				preset: { enabled: true, voice: 'edge:ko-1', channel: 'right' },
				voices: [voice('edge:ko-1', 'Nayeon')],
				serviceReady: true,
				lang: 'ko'
			})
		).join('\n');
		expect(withValues).toContain('켜짐');
		expect(withValues).toContain('Nayeon (edge)');
		expect(withValues).toContain('오른쪽');

		const withDefaults = textsOf(panelJson({ preset: DEFAULT_PRESET, voices: [], serviceReady: true, lang: 'ko' })).join('\n');
		expect(withDefaults).toContain('꺼짐');
		expect(withDefaults).toContain('가운데');
	});

	it('선택한 음성에 크레딧이 있으면 상태 본문에 보여 준다', () => {
		const text = textsOf(
			panelJson({
				preset: { enabled: true, voice: 'vv:1', channel: 'both' },
				voices: [voice('vv:1', 'ずんだもん', 'voicevox', { credit: 'VOICEVOX:ずんだもん' })],
				serviceReady: true,
				lang: 'ja'
			})
		).join('\n');
		expect(text).toContain('ずんだもん (voicevox)\n-# VOICEVOX:ずんだもん');
		expect(text).not.toContain('감정');
	});

	it('서비스가 준비되지 않았을 때만 준비 안내를 붙인다', () => {
		const ready = textsOf(panelJson({ preset: DEFAULT_PRESET, voices: [], serviceReady: true, lang: 'ko' })).join('\n');
		expect(ready).not.toContain('준비되지 않았어요');

		const notReady = textsOf(panelJson({ preset: DEFAULT_PRESET, voices: [], serviceReady: false, lang: 'ko' })).join('\n');
		expect(notReady).toContain('준비되지 않았어요');
	});
});

describe('buildVoiceOptions', () => {
	it('음성이 없으면 기본 음성 옵션만 두고, 현재 선택으로 표시한다', () => {
		const options = buildVoiceOptions(DEFAULT_PRESET, []).map((option) => option.toJSON());
		expect(options).toHaveLength(1);
		expect(options[0].value).toBe(TTS_VOICE_DEFAULT_VALUE);
		expect(options[0].default).toBe(true);
	});

	it('카탈로그 음성 중 현재 선택에 해당하는 옵션을 default로 표시한다', () => {
		const options = buildVoiceOptions({ ...DEFAULT_PRESET, voice: 'edge:ko-2' }, [voice('edge:ko-1', 'A'), voice('edge:ko-2', 'B')]).map(
			(option) => option.toJSON()
		);
		expect(options.map((option) => option.value)).toEqual([TTS_VOICE_DEFAULT_VALUE, 'edge:ko-1', 'edge:ko-2']);
		expect(options.find((option) => option.value === 'edge:ko-2')?.default).toBe(true);
		expect(options.find((option) => option.value === TTS_VOICE_DEFAULT_VALUE)?.default).toBe(false);
	});

	it('목록에 없는 저장된 음성은 현재 선택을 위해 끝에 붙인다', () => {
		const options = buildVoiceOptions({ ...DEFAULT_PRESET, voice: 'edge:gone' }, [voice('edge:ko-1')]).map((option) => option.toJSON());
		expect(options.at(-1)?.value).toBe('edge:gone');
		expect(options.at(-1)?.default).toBe(true);
	});

	it('사용할 수 없는 음성은 목록에서 건너뛴다', () => {
		const options = buildVoiceOptions(DEFAULT_PRESET, [voice('a'), voice('b', 'B', 'edge', { available: false })]).map((option) =>
			option.toJSON()
		);
		expect(options.map((option) => option.value)).toEqual([TTS_VOICE_DEFAULT_VALUE, 'a']);
	});

	it('저장된 음성이 사용 불가면 끝에 선택된 옵션으로 붙인다', () => {
		const options = buildVoiceOptions({ ...DEFAULT_PRESET, voice: 'b' }, [voice('a'), voice('b', 'B', 'edge', { available: false })]).map(
			(option) => option.toJSON()
		);
		expect(options.map((option) => option.value)).toEqual([TTS_VOICE_DEFAULT_VALUE, 'a', 'b']);
		expect(options.at(-1)).toMatchObject({ default: true, description: '지금 사용할 수 없어요', label: 'B' });
	});

	it('설명에 backend·언어·크레딧과 복제 음성 접두를 담는다', () => {
		const options = buildVoiceOptions(DEFAULT_PRESET, [
			voice('vv:1', 'Z', 'voicevox', { credit: 'VOICEVOX:Z' }),
			voice('c:1', 'Mine', 'qwen', { kind: 'clone' })
		]).map((option) => option.toJSON());
		expect(options[1].description).toBe('voicevox · ko-KR · VOICEVOX:Z');
		expect(options[2].description).toBe('복제 음성 · qwen · ko-KR');
	});

	it('옵션 개수는 Discord 한도 25개를 넘지 않는다', () => {
		const many = Array.from({ length: 100 }, (_, index) => voice(`edge:ko-${index}`, `Voice ${index}`));
		const options = buildVoiceOptions({ ...DEFAULT_PRESET, voice: 'edge:missing' }, many);
		expect(options.length).toBe(25);
		expect(options.at(-1)?.toJSON().value).toBe('edge:missing');
	});
});

describe('customId 계약', () => {
	it('패널 컴포넌트 customId를 ttsId 선언이 모두 해석한다', () => {
		const json = panelJson({ preset: DEFAULT_PRESET, voices: [], serviceReady: true, lang: 'ja' });
		const customIds = rowsOf(json)
			.flat()
			.map((component) => component.custom_id ?? '');

		expect(customIds.map((customId) => ttsId.decode(customId))).toEqual(
			['lang', 'voice', 'channel', 'toggle', 'reset'].map((action) => ({ action, lang: 'ja' }))
		);
	});
});

describe('패널 언어 customId', () => {
	it('언어를 customId에 실었다가 그대로 되돌려 읽는다', () => {
		expect(ttsId.decode(ttsId.encode('voice', { lang: 'ja' }))).toEqual({ action: 'voice', lang: 'ja' });
	});

	it('알 수 없는 언어는 기본 언어로 되돌린다', () => {
		expect(normalizePanelLang('xx')).toBe('ko');
		expect(normalizePanelLang(undefined)).toBe('ko');
	});
});
