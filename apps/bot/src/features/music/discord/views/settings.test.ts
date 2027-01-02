import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setConfigForTesting } from '../../../../lib/config.ts';
import { makeTestConfig } from '../../../../lib/config.testing.ts';
import type { Guild } from '@sirubot/prisma';
import { ButtonStyle, ComponentType } from 'discord.js';
import { settingsId } from '../customIds.ts';
import { musicNavDescription } from '../settings/core.ts';
import { MUSIC_SUBPAGES, SETTINGS_SCREENS, type SettingsScreen } from '../settings/types.ts';
import { settingsView } from './settings.ts';

const GUILD = {
	volume: 100,
	repeat: 'off',
	related: false,
	enableController: true,
	silenceSkip: true,
	normalizationEnabled: false,
	crossfadeMs: 4000,
	automixEnabled: true,
	automixMaxTempoChange: 0.06,
	automixMinConfidence: 0.5,
	ttsAnnounceMode: 'queue',
	sponsorBlockSegments: ['sponsor', 'intro'],
	djRoleId: '123',
	aiEnabled: false,
	aiEnabledChannelIds: [],
	aiDisabledChannelIds: [],
	disabledModules: [],
	embedFixSites: [],
	embedFixSuppressOriginal: false,
	embedFixTranslateLang: 'off',
	ttsEnabled: false,
	ttsEnabledChannelIds: [],
	ttsDisabledChannelIds: [],
	ttsJoinAnnounce: false,
	ttsLeaveAnnounce: false,
	ttsAutoJoin: false,
	flightEnabled: false,
	flightEnabledChannelIds: [],
	flightDisabledChannelIds: [],
	jtcTemplate: '{user}',
	jtcUserLimit: 0
} as unknown as Guild;

interface Json {
	type: number;
	custom_id?: string;
	style?: number;
	components?: Json[];
	options?: Array<{ value: string; label: string; description?: string; default?: boolean }>;
}

const rows = (screen: SettingsScreen) =>
	(settingsView(GUILD, screen).toJSON().components as unknown as Json[]).filter((c) => c.type === ComponentType.ActionRow);

const ids = (view: unknown) => [...JSON.stringify(view).matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);

const countAll = (c: Json): number => 1 + (c.components ?? []).reduce((n, child) => n + countAll(child), 0);

describe('settings 뷰: 음악 하위 이동', () => {
	beforeEach(() => setConfigForTesting(makeTestConfig()));
	afterEach(() => setConfigForTesting(null));

	it('첫 화면 이동 셀렉트는 8개 항목이고 음악이 첫 번째예요', () => {
		const nav = rows('main')[0].components![0];
		expect(nav.options!.map((o) => o.value)).toEqual(['music', 'channel', 'jtc', 'ai', 'chatTools', 'tts', 'rolePanels', 'ticket', 'security']);
		expect(nav.options![0].label).toBe('음악');
		expect(nav.options!.every((o) => (o.description ?? '').length <= 100)).toBe(true);
	});

	it.each(MUSIC_SUBPAGES)('%s 화면은 하위 이동 셀렉트에 현재 화면이 선택돼 있고 행이 5개 이하예요', (screen) => {
		const view = settingsView(GUILD, screen).toJSON();
		const actionRows = (view.components as unknown as Json[]).filter((c) => c.type === ComponentType.ActionRow);
		const nav = actionRows[0].components![0];
		expect(nav.custom_id).toBe(settingsId.encode('navigate'));
		expect(nav.options!.map((o) => o.value)).toEqual([...MUSIC_SUBPAGES]);
		expect(nav.options!.filter((o) => o.default).map((o) => o.value)).toEqual([screen]);
		expect(actionRows.length).toBeLessThanOrEqual(5);
		expect(countAll(view as unknown as Json)).toBeLessThanOrEqual(40);
		const last = actionRows.at(-1)!.components!;
		expect(last.some((c) => c.custom_id === settingsId.encode('back'))).toBe(true);
	});

	it('음악 외 화면에는 하위 이동 줄이 없어요', () => {
		for (const screen of ['channel', 'jtc', 'ai', 'chatTools'] as const) {
			const values = rows(screen).flatMap((r) => r.components!.flatMap((c) => c.options?.map((o) => o.value) ?? []));
			expect(values).not.toContain('sponsorblock');
		}
	});

	it.each(SETTINGS_SCREENS)('%s 화면은 5줄, 한 줄에 버튼 5개를 넘지 않고 파란 버튼은 하나까지예요', (screen) => {
		const actionRows = rows(screen);
		expect(actionRows.length).toBeLessThanOrEqual(5);
		for (const row of actionRows) expect(row.components!.length).toBeLessThanOrEqual(5);
		expect(actionRows.flatMap((row) => row.components!).filter((c) => c.style === ButtonStyle.Primary).length).toBeLessThanOrEqual(1);
	});

	const actionsOn = (screen: SettingsScreen, guild: Partial<Guild> = {}, channelId?: string) =>
		ids(settingsView({ ...GUILD, ...guild } as Guild, screen, { channelId })).map((id) => settingsId.decode(id)?.action);

	it('겹침 시간은 크로스페이드일 때만 고쳐요', () => {
		expect(actionsOn('audio')).not.toContain('editCrossfade');
		expect(actionsOn('audio', { automixEnabled: false, crossfadeEnabled: true })).toContain('editCrossfade');
	});

	it('정해 둔 값이 없으면 해제 버튼을 숨겨요', () => {
		expect(actionsOn('dj')).toContain('removeDj');
		expect(actionsOn('dj', { djRoleId: null })).not.toContain('removeDj');
		expect(actionsOn('channel')).not.toContain('removeText');
		expect(actionsOn('chatTools')).not.toContain('resetCounting');
	});

	it('고정 패널 가사는 봇에서 켜져 있고 고정 패널이 있을 때만 바꿀 수 있어요', () => {
		const panel = { panelChannelId: '7', panelLyrics: true };
		expect(actionsOn('music')).not.toContain('togglePanelLyrics');
		const view = settingsView({ ...GUILD, ...panel } as Guild, 'music').toJSON().components as unknown as Json[];
		const buttons = view
			.filter((c) => c.type === ComponentType.ActionRow)
			.slice(-2)
			.flatMap((row) => row.components!);
		expect(buttons.map((c) => settingsId.decode(c.custom_id!)?.action)).toEqual([
			'toggleController',
			'toggleRelated',
			'toggleRepeat',
			'togglePanelLyrics',
			'toggleFairQueue',
			'back'
		]);
		setConfigForTesting(makeTestConfig({ NOTIFIER_PANEL_LYRICS: 'false' }));
		expect(actionsOn('music', panel)).not.toContain('togglePanelLyrics');
	});

	it('임베드 복구 설정은 이 채널에서 켰을 때만 열 수 있어요', () => {
		expect(actionsOn('chatTools', { embedFixEnabled: false, embedFixEnabledChannelIds: ['c1'], embedFixDisabledChannelIds: [] }, 'c1')).toContain(
			'openEmbedFix'
		);
		expect(
			actionsOn('chatTools', { embedFixEnabled: false, embedFixEnabledChannelIds: ['c1'], embedFixDisabledChannelIds: [] }, 'c2')
		).not.toContain('openEmbedFix');
	});

	it('첫 화면은 켠 것과 끈 것을 나눠 보여줘요', () => {
		const text = JSON.stringify(settingsView(GUILD, 'main', { rolePanelCount: 2, ticketPanelChannelId: '9' }));
		expect(text).toContain('🟢 **켜짐**: DJ 역할 <@&123>');
		expect(text).toContain('⚪ **꺼짐**: AI 채팅, 고정 패널, 카운팅, 임시 음성');
		expect(text).toContain('역할 패널: 2개');
	});

	const textOf = (screen: SettingsScreen, guild: Partial<Guild> = {}) =>
		(settingsView({ ...GUILD, ...guild } as Guild, screen).toJSON().components[0] as { content: string }).content;

	it('반복은 켜고 끄는 말로 보여줘요', () => {
		expect(textOf('music')).toContain('컨트롤러: 켜짐\n자동재생: 꺼짐\n한 곡 반복: 꺼짐');
		expect(textOf('music', { repeat: 'track' })).toContain('한 곡 반복: 켜짐');
		expect(textOf('music', { repeat: 'queue' })).toContain('전체 반복: 켜짐');
	});

	it('고정 패널이 있으면 컨트롤러 설정이 패널에는 닿지 않는다고 알려요', () => {
		expect(textOf('music', { enableController: false, panelChannelId: '77' })).toContain('<#77>에는 이 설정과 관계없이');
		expect(textOf('music')).not.toContain('이 설정과 관계없이');
	});

	it('겹침 시간은 소수점이 필요할 때만 써요', () => {
		const crossfade = { automixEnabled: false, crossfadeEnabled: true };
		expect(textOf('audio', { ...crossfade, crossfadeMs: 3000 })).toContain('(3초)');
		expect(textOf('audio', { ...crossfade, crossfadeMs: 2500 })).toContain('(2.5초)');
	});

	it('임시 음성은 켰을 때만 입장용 채널과 방 설정을 보여줘요', () => {
		const off = textOf('jtc', { jtcEnabled: false, jtcMarkerChannelId: null });
		expect(off).toContain('임시 음성: 꺼짐');
		expect(off).toContain('카테고리를 먼저 골라 주세요');
		const on = textOf('jtc', { jtcEnabled: true, jtcMarkerChannelId: '77' });
		expect(on).toContain('<#77>에 들어가면 내 방을 만들어 줘요.');
		expect(on).toContain('임시 음성: 켜짐\n인원: 무제한\n방 이름: `{user}`');
	});
});

describe('musicNavDescription', () => {
	it('곡 전환·무음 스킵·DJ·스폰서블록을 한 줄로 요약해요 (100자 이하)', () => {
		const text = musicNavDescription(GUILD);
		expect(text).toContain('무음 스킵 켜짐');
		expect(text).toContain('DJ 설정됨');
		expect(text).toContain('스폰서블록 2개 구간');
		expect(text.length).toBeLessThanOrEqual(100);
	});

	it('꺼진 상태도 요약해요', () => {
		const text = musicNavDescription({ ...GUILD, silenceSkip: false, djRoleId: null, sponsorBlockSegments: [] } as unknown as Guild);
		expect(text).toContain('무음 스킵 꺼짐');
		expect(text).toContain('DJ 미설정');
		expect(text).toContain('스폰서블록 꺼짐');
	});
});
