import { describe, expect, it } from 'vitest';
import { ButtonStyle } from 'discord.js';
import { TTS_VOICE_DEFAULT_VALUE, buildVoiceOptions, ttsPanelView, ttsServerView, normalizePanelLang, type TtsPanelProps } from './ttsView.ts';
import { ttsId, voiceLabId } from '../customIds.ts';
import type { TtsUserPreset } from '../../application/ttsUserSettings.ts';
import type { TtsVoice } from '../../application/ttsService.ts';

const DEFAULT_PRESET: TtsUserPreset = { enabled: false, voice: null, channel: 'both' };

function voice(id: string, name = id, backend = 'edge', extra: Partial<TtsVoice> = {}): TtsVoice {
	return {
		id,
		name,
		backend,
		languages: ['ko-KR'],
		available: true,
		credit: null,
		previewUrl: null,
		ttftP50Ms: null,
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
	groups?: { components: PlainComponent[] }[];
	components?: PlainComponent[];
}

const menuItems = (row: PlainComponent[]) => row.at(-1)!.groups!.flatMap((group) => group.components);

type PanelInput = Omit<TtsPanelProps, 'channelActive' | 'canManageServer' | 'canMakeVoice'> & Partial<TtsPanelProps>;

function panelJson(props: PanelInput): PlainComponent {
	return ttsPanelView({ channelActive: true, canManageServer: false, canMakeVoice: false, ...props }).toJSON() as unknown as PlainComponent;
}

function textsOf(json: PlainComponent): string[] {
	return (json.components ?? []).filter((c) => c.type === 10).map((c) => c.content ?? '');
}

function rowsOf(json: PlainComponent): PlainComponent[][] {
	return (json.components ?? []).filter((c) => c.type === 1).map((row) => row.components ?? []);
}

describe('ttsPanelView', () => {
	it('꺼져 있으면 켜기 버튼이 나오고, 바꾼 값이 없으면 되돌리기를 숨겨요', () => {
		const json = panelJson({ preset: DEFAULT_PRESET, voices: [], serviceReady: true, lang: 'ko' });
		const [langRow, selectRow, actionRow, ...rest] = rowsOf(json);

		expect(langRow[0].custom_id).toBe(ttsId.encode('lang', { lang: 'ko' }));
		expect(langRow[0].options?.find((option) => option.default)?.value).toBe('ko');
		expect(selectRow[0].custom_id).toBe(ttsId.encode('voice', { lang: 'ko' }));
		expect(rest).toEqual([]);
		expect(actionRow[0]).toMatchObject({
			custom_id: ttsId.encode('toggle', { lang: 'ko' }),
			label: '읽어주기 켜기',
			style: ButtonStyle.Primary
		});
		expect(menuItems(actionRow).map((item) => item.label)).toEqual(['발음 사전', '왼쪽', '가운데 (지금)', '오른쪽']);
	});

	it('켜져 있고 값을 바꿨으면 끄기와 되돌리기를 보여줘요', () => {
		const json = panelJson({ preset: { enabled: true, voice: 'edge:ko-1', channel: 'left' }, voices: [], serviceReady: true, lang: 'ko' });
		const actionRow = rowsOf(json)[2]!;
		expect(actionRow[0]).toMatchObject({ label: '읽어주기 끄기', style: ButtonStyle.Secondary });
		expect(menuItems(actionRow).map((item) => item.label)).toContain('기본값으로 되돌리기');
	});

	it('서버 읽어주기 설정은 관리자에게만 보이고, 채널이 꺼져 있으면 누가 켤 수 있는지 알려줘요', () => {
		const props = { preset: DEFAULT_PRESET, voices: [], serviceReady: true, lang: 'ko', channelActive: false };
		const member = panelJson(props);
		expect(menuItems(rowsOf(member)[2]!).map((item) => item.label)).not.toContain('서버 읽어주기 설정');
		expect(textsOf(member).join()).toContain('서버 관리자가 켤 수 있어요');
		const manager = panelJson({ ...props, canManageServer: true });
		expect(menuItems(rowsOf(manager)[2]!).map((item) => item.label)).toContain('서버 읽어주기 설정');
		expect(textsOf(manager).join()).toContain('서버 읽어주기 설정에서 켤 수 있어요');
	});

	it('목소리를 만들 수 있으면 버튼이 나오고, 덜 쓰는 동작은 메뉴에 모아요', () => {
		const json = panelJson({
			preset: { enabled: true, voice: 'lab:01', channel: 'left' },
			voices: [voice('lab:01', '새벽 *라디오*', 'voxcpm2')],
			serviceReady: true,
			lang: 'ko',
			canMakeVoice: true,
			canManageServer: true
		});
		const actions = rowsOf(json)[2]!;
		expect(actions.map((item) => item.label)).toEqual(['읽어주기 끄기', '목소리 만들기', undefined]);
		expect(actions[1]!.custom_id).toBe(voiceLabId.encode('list'));
		expect(menuItems(actions).map((item) => item.label)).toEqual([
			'발음 사전',
			'서버 읽어주기 설정',
			'기본값으로 되돌리기',
			'왼쪽 (지금)',
			'가운데',
			'오른쪽'
		]);
		expect(textsOf(json).join()).toContain('새벽 \\*라디오\\* (내가 만든 목소리)');
		expect(rowsOf(json)[1]![0]!.options![1]).toMatchObject({ label: '새벽 *라디오*', description: '내가 만든 목소리', default: true });
	});

	it('지운 목소리를 아직 쓰고 있어도 내부 ID를 보여주지 않아요', () => {
		const json = JSON.stringify(
			rowsOf(panelJson({ preset: { ...DEFAULT_PRESET, voice: 'lab:gone' }, voices: [], serviceReady: true, lang: 'ko' }))
		);
		expect(json).not.toContain('"label":"lab:gone"');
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
		expect(text).toContain('ずんだもん (voicevox)\n-# VOICEVOX:ずんだもん\n**위치**: 가운데');
		expect(text).not.toContain('감정');
	});

	it('서비스가 준비되지 않았을 때만 준비 안내를 붙인다', () => {
		const ready = textsOf(panelJson({ preset: DEFAULT_PRESET, voices: [], serviceReady: true, lang: 'ko' })).join('\n');
		expect(ready).not.toContain('아직 쓸 수 없어요');

		const notReady = textsOf(panelJson({ preset: DEFAULT_PRESET, voices: [], serviceReady: false, lang: 'ko' })).join('\n');
		expect(notReady).toContain('아직 쓸 수 없어요');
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

	it('설명에 backend, 언어, 크레딧을 담는다', () => {
		const options = buildVoiceOptions(DEFAULT_PRESET, [voice('vv:1', 'Z', 'voicevox', { credit: 'VOICEVOX:Z' })]).map((option) =>
			option.toJSON()
		);
		expect(options[1].description).toBe('voicevox, ko-KR, VOICEVOX:Z');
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
			.flatMap((component) => component.groups?.flatMap((group) => group.components) ?? [component])
			.map((component) => component.custom_id ?? '');

		expect(customIds.map((customId) => ttsId.decode(customId))).toEqual([
			...['lang', 'voice', 'toggle'].map((action) => ({ action, lang: 'ja' })),
			{ action: 'dictionary' },
			...['left', 'both', 'right'].map((side) => ({ action: 'channel', lang: 'ja', side }))
		]);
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

describe('ttsServerView', () => {
	const alerts = { join: true, leave: false, autoJoin: false };
	const view = (props: Partial<Parameters<typeof ttsServerView>[0]> = {}) =>
		ttsServerView({
			channelId: 'c1',
			channelActive: false,
			alerts,
			from: 'voice',
			backId: ttsId.encode('home'),
			...props
		}).toJSON() as unknown as PlainComponent;

	it('켜 둔 알림이 선택돼 있고, 채널이 꺼져 있으면 켜기 버튼이 나와요', () => {
		const [select, buttons] = rowsOf(view());
		expect(select![0]!.options!.filter((option) => option.default).map((option) => option.value)).toEqual(['join']);
		expect(buttons!.map((item) => item.label)).toEqual(['이 채널에서 읽어주기 켜기', '내 목소리로']);
		expect(buttons![0]!.style).toBe(ButtonStyle.Secondary);
	});

	it('설정에서 열었으면 설정으로 돌아가요', () => {
		const [, buttons] = rowsOf(view({ from: 'settings', backId: 'settings:v1:back', channelActive: true }));
		expect(buttons!.map((item) => item.label)).toEqual(['이 채널에서 읽어주기 끄기', '설정으로']);
		expect(ttsId.decode(buttons![0]!.custom_id!)).toEqual({ action: 'serverChannel', from: 'settings' });
	});
});
