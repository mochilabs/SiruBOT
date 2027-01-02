import { ButtonStyle, ComponentType, MenuActionItemStyle } from 'discord.js';
import { emptyFilterState } from '@sirubot/utils/audioFilters';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import type { LyricSlot, PanelLyricFrame } from '../../lavalink/player/lyricCues.ts';
import { chapterWindow, controllerView, type PlaybackSource } from './controller.ts';
import { morePanel, type MorePanelState } from './playerMenu.ts';
import { autoplayEmoji } from './related.ts';
import { repeatEmoji } from './repeat.ts';
import { controllerId } from '../customIds.ts';
import { withoutClock } from '../../lavalink/player/panelEditPlan.ts';

const mocks = vi.hoisted(() => ({
	queued: vi.fn(),
	remaining: vi.fn(),
	nowPlaying: vi.fn(),
	chapterIndex: vi.fn(),
	dashboardUrl: null as string | null
}));

vi.mock('../../lavalink/player/customPlayer.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../lavalink/player/customPlayer.ts')>()),
	CustomPlayer: class CustomPlayer {}
}));
vi.mock('@sirubot/utils', async (importOriginal) => ({
	...(await importOriginal<typeof import('@sirubot/utils')>()),
	emoji: vi.fn((name: string) => name)
}));
const DASHBOARD = 'https://dash.example';
vi.mock('../../../../lib/config.ts', () => ({ getConfig: () => ({ links: { dashboardUrl: mocks.dashboardUrl } }) }));
vi.mock('../../lavalink/autoPlayRelated.ts', () => ({
	getUserQueuedTracks: mocks.queued,
	remainingUntilQueueEnd: mocks.remaining
}));
vi.mock('../../lavalink/player/nowPlaying.ts', () => ({ nowPlayingTrack: mocks.nowPlaying }));
vi.mock('../../lavalink/player/chapters.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../lavalink/player/chapters.ts')>()),
	currentChapterIndex: mocks.chapterIndex
}));
vi.mock('../../lavalink/requester.ts', () => ({
	RELATED_TRACK_REQUESTER_ID: 'related_track',
	TTS_CLIP_REQUESTER_ID: 'chat_tts_clip'
}));

const TRACK = {
	info: {
		identifier: 'track-a',
		title: '테스트 곡',
		author: '아티스트',
		duration: 180_000,
		isStream: false,
		uri: 'https://example.com/track',
		artworkUrl: 'https://example.com/art.jpg'
	},
	requester: { id: 'user-1' }
};

const CHAPTERS = [{ name: '1장', start: 0, end: 60_000 }];

interface PlainComponent {
	type: number;
	content?: string;
	custom_id?: string;
	emoji?: { name?: string };
	components?: PlainComponent[];
}

function player(overrides: Record<string, unknown> = {}): CustomPlayer {
	return {
		guildId: 'guild-1',
		paused: false,
		position: 30_000,
		volume: 50,
		repeatMode: 'off',
		chapters: [],
		voiceChannelId: 'voice-channel',
		queue: { current: TRACK, previous: [], tracks: [] },
		filterState: emptyFilterState(),
		...overrides
	} as unknown as CustomPlayer;
}

function actionRows(json: PlainComponent): PlainComponent[][] {
	return (json.components ?? []).filter((component) => component.type === 1).map((row) => row.components ?? []);
}

const song = (title: string, requester = 'user-2') => ({
	info: { identifier: title, title, author: '가수', duration: 180_000 },
	requester: { id: requester }
});

const queueSection = (json: PlainComponent) => json.components!.filter((component) => component.type === 9).at(-1);

function controllerJson(
	options: { player?: CustomPlayer; autoplay?: boolean; pinned?: boolean; lyric?: LyricSlot | null; source?: PlaybackSource } = {}
): PlainComponent {
	return controllerView({
		player: options.player ?? player(),
		volume: 50,
		autoplay: options.autoplay,
		pinned: options.pinned ?? true,
		source: options.source ?? { requester: '신청자', channel: { id: 'voice-1', name: '노래방' } },
		lyric: options.lyric
	}).toJSON() as unknown as PlainComponent;
}

function collectTexts(component: unknown): string[] {
	if (!component || typeof component !== 'object') return [];
	const node = component as Record<string, unknown>;
	const texts: string[] = [];
	if (typeof node.content === 'string') texts.push(node.content);
	for (const child of (node.components as unknown[] | undefined) ?? []) texts.push(...collectTexts(child));
	return texts;
}

const lines = (json: PlainComponent) => collectTexts(json).flatMap((text) => text.split('\n'));

function expectValidActionRows(rows: PlainComponent[][]): void {
	for (const row of rows) {
		expect(row.length).toBeGreaterThanOrEqual(1);
		expect(row.length).toBeLessThanOrEqual(5);
	}
}

describe('controllerView action rows', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.queued.mockReturnValue([]);
		mocks.remaining.mockReturnValue(0);
		mocks.nowPlaying.mockReturnValue(TRACK);
		mocks.chapterIndex.mockReturnValue(null);
	});

	it('고정 패널은 조작 버튼, 다음 곡, 더 보기 메뉴, 대기열 메뉴 순서예요', () => {
		const json = controllerJson();
		const rows = actionRows(json);

		expectValidActionRows(rows);
		expect(rows.map((row) => row.length)).toEqual([5, 5, 1, 1]);
		expect(json.components!.map((component) => component.type)).toEqual([9, 14, 1, 1, 14, 9, 1, 1]);
		expect(rows.slice(2).map(([menu]) => menu!.custom_id)).toEqual(['controller:v1:more', 'controller:v1:queuePick']);
	});

	it('대기열이 비어도 대기열 버튼과 메뉴의 자리를 지켜요', () => {
		const json = controllerJson();
		expect(queueSection(json)).toMatchObject({ accessory: { custom_id: 'controller:v1:queueView', label: '대기열' } });
		expect(collectTexts(json).at(-1)).toContain('대기 중인 곡이 없어요');
		expect(actionRows(json).at(-1)![0]).toMatchObject({ disabled: true, placeholder: '대기열이 비어 있어요' });
	});

	it('고정 패널은 대기열을 다섯 곡씩 넘겨 보고, 메뉴에는 보이는 곡만 나와요', () => {
		const clip = song('낭독', 'chat_tts_clip');
		const songs = Array.from({ length: 7 }, (_, index) => song(`노래${index + 1}`));
		mocks.queued.mockReturnValue([clip, ...songs]);
		const view = (panelQueuePage: CustomPlayer['panelQueuePage']) => {
			const json = controllerJson({ player: player({ panelQueuePage }) });
			const rows = actionRows(json);
			const menu = rows.at(-2)![0] as PlainComponent & { options: { label: string; description: string; value: string }[] };
			return { text: collectTexts(json).at(-1)!.split('\n'), menu, pages: rows.at(-1)! };
		};
		const first = view(null);
		expect(first.text[0]).toBe('-# up_next **다음 곡** (21분 남음)');
		expect(first.text.slice(1)).toEqual([1, 2, 3, 4, 5].map((number) => `-# ${number}\\. 노래${number}`));
		expect(first.pages).toMatchObject([
			{ custom_id: 'controller:v1:queuePage:0', emoji: { name: 'page_prev' }, disabled: true },
			{ custom_id: 'controller:v1:queuePageOpen', label: '1/2' },
			{ custom_id: 'controller:v1:queuePage:2', emoji: { name: 'page_next' }, disabled: false }
		]);

		const second = view({ page: 2, trackIdentifier: 'track-a' });
		expect(second.text).toEqual(['-# up_next **다음 곡** (21분 남음)', '-# 6\\. 노래6', '-# 7\\. 노래7']);
		expect(second.menu.options.map(({ label, description }) => `${label} (${description})`)).toEqual([
			'6. 노래6 (가수, 03:00)',
			'7. 노래7 (가수, 03:00)'
		]);
		// 낭독까지 센 자리라 여섯 번째 노래는 일곱 번째예요.
		expect(second.menu.options[0]!.value).toMatch(/^7\.[a-f0-9]{16}$/);
		expect(second.pages).toMatchObject([{ disabled: false }, { label: '2/2' }, { disabled: true }]);

		expect(view({ page: 2, trackIdentifier: 'track-b' }).pages[1]).toMatchObject({ label: '1/2' });
		expect(view({ page: 9, trackIdentifier: 'track-a' }).pages[1]).toMatchObject({ label: '2/2' });
	});

	it('일반 패널은 늘 버튼 한 줄이고, 대기열 버튼은 다음 곡 옆에 붙어요', () => {
		const ids = (rows: PlainComponent[][]) => rows.map((row) => row.map((component) => component.custom_id?.split(':')[2]));
		mocks.dashboardUrl = DASHBOARD;
		expect(ids(actionRows(controllerJson({ pinned: false })))).toEqual([['prev', 'pause', 'next', 'stop', 'more']]);
		mocks.queued.mockReturnValue([TRACK]);
		const withQueue = controllerJson({ pinned: false });
		expect(ids(actionRows(withQueue))).toEqual([['prev', 'pause', 'next', 'stop', 'more']]);
		expect(withQueue.components!.filter((component) => component.type === 9).at(-1)).toMatchObject({
			accessory: { custom_id: controllerId.encode('queueView'), label: '1곡' }
		});
		mocks.dashboardUrl = null;
	});

	it('더 보기 화면은 한 번만 누르면 되는 버튼이고, 켜고 끄는 버튼은 지금 상태를 보여줘요', () => {
		const buttons = (state: Partial<MorePanelState>) =>
			actionRows(
				morePanel({ canShuffle: true, autoplay: false, repeatMode: 'off', liveLyrics: null, ...state }).toJSON() as unknown as PlainComponent
			).flat() as Array<PlainComponent & { label: string; disabled?: boolean }>;
		const labels = (state: Partial<MorePanelState>) => buttons(state).map((button) => button.label);
		expect(labels({})).toEqual([
			'가사',
			'담기',
			'추천 곡',
			'플레이리스트',
			'필터',
			'볼륨',
			'최근 곡',
			'시간 이동',
			'섞기',
			'반복 꺼짐',
			'자동재생 꺼짐'
		]);
		expect(labels({ repeatMode: 'track', autoplay: true }).slice(-2)).toEqual(['한 곡 반복', '자동재생 켜짐']);
		expect(labels({ liveLyrics: false }).at(-1)).toBe('실시간 가사 꺼짐');
		expect(labels({ liveLyrics: true }).at(-1)).toBe('실시간 가사 켜짐');
		expect(buttons({ canShuffle: false }).find((button) => button.label === '섞기')?.disabled).toBe(true);
	});

	it('챕터가 있으면 챕터 행을 추가한다', () => {
		mocks.chapterIndex.mockReturnValue(0);
		const rows = actionRows(controllerJson({ player: player({ chapters: CHAPTERS, chaptersTrackIdentifier: 'vid' }) }));

		expectValidActionRows(rows);
		expect(rows).toHaveLength(5);
		expect(rows[2]!.map((menu) => menu.custom_id)).toEqual(['controller:v1:chapterPick']);
		const menu = rows[2]![0] as PlainComponent & { options: { label: string; value: string }[]; placeholder: string };
		expect(menu.options).toEqual([expect.objectContaining({ label: '1. 1장', value: '0:0:vid' })]);
		expect(menu.placeholder).toBe('▸ 1/1: 1장 (00:00 ~ 01:00)');
	});
});

describe('controllerView 라벨·타이틀', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.queued.mockReturnValue([]);
		mocks.remaining.mockReturnValue(0);
		mocks.nowPlaying.mockReturnValue(TRACK);
		mocks.chapterIndex.mockReturnValue(null);
	});

	it('신청한 사람은 이름만, 음성 채널은 그 채널로 가는 링크로 보여요', () => {
		const line = (requester: string | null, channelName: string | null) =>
			lines(controllerJson({ source: { requester, channel: channelName === null ? null : { id: 'voice-1', name: channelName } } })).find(
				(text) => text.includes('user') || text.includes('headphone')
			);
		const link = '(https://discord.com/channels/guild-1/voice-1)';
		expect(line('신청자', '노래방')).toBe(`-# user 신청자  headphone [노래방]${link}`);
		expect(line(null, '3sadan18yeondae2daedaehq')).toBe(`-# headphone [3sadan18yeondae2daed]${link}`);
		expect(line('당면', '3sadan18yeondae2daedaehq')).toBe(`-# user 당면  headphone [3sadan18yeondae2]${link}`);
		expect(line('당면', '[밤] *방*\\')).toBe(`-# user 당면  headphone [\\[밤\\] \\*방\\*\\\\]${link}`);
		expect(line('*별* <@1>', null)).toBe('-# user \\*별\\* \\<@1>');
		expect(line(null, null)).toBeUndefined();
	});

	it('켜 둔 필터를 이름으로 보여요', () => {
		const texts = collectTexts(controllerJson({ player: player({ filterState: { ...emptyFilterState(), toggles: ['nightcore'] } }) })).join('\n');
		expect(texts).toContain('나이트코어');
		expect(texts).not.toMatch(/\bnightcore\b/);
	});

	it('필터 줄에는 이름마다 그림이 한 번만 나와요', () => {
		const eqPreset = { kind: 'builtin', id: 'bass', name: '베이스', modified: false } as const;
		const lineOf = (toggles: 'nightcore'[]) =>
			collectTexts(controllerJson({ player: player({ filterState: { ...emptyFilterState(), toggles, eqPreset } }) }))
				.flatMap((text) => text.split('\n'))
				.find((text) => text.includes('EQ'));
		expect(lineOf([])).toBe('-# spectrum EQ 베이스');
		expect(lineOf(['nightcore'])).toBe('-# flash 나이트코어, spectrum EQ 베이스');
	});

	it('실시간 방송이면 진행 바 대신 라이브라고 보여요', () => {
		const streamTrack = { ...TRACK, info: { ...TRACK.info, isStream: true, duration: 0 } };
		mocks.nowPlaying.mockReturnValue(streamTrack);
		expect(collectTexts(controllerJson()).join('\n')).toContain('라이브');
	});

	it('제목, 아티스트, 신청한 사람과 채널, 진행 시간 순서로 나와요', () => {
		const texts = collectTexts(controllerJson());
		expect(texts).toEqual([
			'### [테스트 곡](https://example.com/track)',
			'-# artist 아티스트\n-# user 신청자  headphone [노래방](https://discord.com/channels/guild-1/voice-1)',
			expect.stringContaining('00:30'),
			'-# up_next **다음 곡**\n-# 대기 중인 곡이 없어요'
		]);
	});

	it('일반 패널은 낭독을 빼고 다음 세 곡까지 보여요', () => {
		const songs = Array.from({ length: 7 }, (_, index) => song(`노래${index + 1}`));
		mocks.queued.mockReturnValue([song('낭독', 'chat_tts_clip'), ...songs]);
		const texts = collectTexts(controllerJson({ pinned: false }));
		expect(texts.at(-1)!.split('\n')).toEqual(['-# up_next **다음 곡** (21분 남음)', '-# 1\\. 노래1', '-# 2\\. 노래2', '-# 3\\. 노래3']);
		expect(texts.slice(0, -1).join('\n')).not.toContain('노래1');
	});

	it('20분이 넘는 영상은 원래 제목을 더 길게 보여주고 끝에 ...를 붙여요', () => {
		const title = '[최신가요 실시간 인기차트] 2026년 12월 22일 4주차, 멜론차트 X, 노래모음 KPOP 플레이리스트 멜론 종합차트';
		const shown = '[최신가요 실시간 인기차트] 2026년 12월 22일 4주차...';
		const video = (duration: number) => ({ ...TRACK, info: { ...TRACK.info, title, sourceName: 'youtube', duration } });
		const long = video(447 * 60_000);
		mocks.nowPlaying.mockReturnValue(long);
		mocks.queued.mockReturnValue([long, video(180_000)]);
		const texts = collectTexts(controllerJson({ pinned: false }));
		expect(texts[0]).toBe(`### [${shown}](https://example.com/track)`);
		expect(texts.at(-1)!.split('\n').slice(1)).toEqual([`-# 1\\. ${shown}`, '-# 2\\. 최신가요 실시간']);
	});

	it('다음 곡의 남은 시간에는 라이브를 세지 않고, 라이브만 있으면 빼요', () => {
		const live = { ...song('방송'), info: { ...song('방송').info, isStream: true, duration: Number.MAX_SAFE_INTEGER } };
		const heading = (tracks: unknown[]) => {
			mocks.queued.mockReturnValue(tracks);
			return collectTexts(controllerJson({ pinned: false }))
				.at(-1)!
				.split('\n')[0];
		};
		expect(heading([live, song('노래')])).toBe('-# up_next **다음 곡** (3분 남음)');
		expect(heading([live])).toBe('-# up_next **다음 곡**');
	});

	it('지금 곡, 가사, 다음 곡, 버튼 사이를 선으로 나눠요', () => {
		const gaps = controllerJson({ pinned: false }).components!.filter((component) => component.type === 14);
		expect(gaps).toEqual([expect.objectContaining({ divider: true })]);
		const types = (options: Parameters<typeof controllerJson>[0]) => controllerJson(options).components!.map((component) => component.type);
		const lyric: PanelLyricFrame = { cue: 1, previous: ['앞'], current: ['줄'], translation: null, next: ['뒤'] };
		expect(types({ pinned: false })).toEqual([9, 14, 1]);
		mocks.queued.mockReturnValue([TRACK]);
		expect(types({ pinned: false })).toEqual([9, 14, 9, 14, 1]);
		expect(types({ lyric })).toEqual([9, 14, 10, 14, 1, 1, 14, 9, 1, 1]);
	});

	it('신청한 곡이 없으면 자동재생이 골라 둔 다음 추천 곡 하나를 따로 보여요', () => {
		const recommended = (title: string) => ({ info: { title, duration: 180_000 }, requester: { id: 'related_track' } });
		const clip = { info: { title: '낭독' }, requester: { id: 'chat_tts_clip' } };
		const card = (tracks: unknown[]) => controllerJson({ pinned: false, player: player({ queue: { current: TRACK, previous: [], tracks } }) });
		const ready = card([clip, recommended('추천1'), recommended('추천2')]);
		expect(collectTexts(ready).at(-1)).toBe('-# sparkle **다음 추천 곡**  추천1 (03:00)');
		expect(ready.components!.map((component) => component.type)).toEqual([9, 14, 10, 14, 1]);
		expect(collectTexts(card([])).join('\n')).not.toContain('추천');
		const pinned = controllerJson({ player: player({ queue: { current: TRACK, previous: [], tracks: [recommended('추천1')] } }) });
		expect(collectTexts(pinned).at(-1)).toBe('-# sparkle **다음 추천 곡**  추천1');
		expect(queueSection(pinned)).toMatchObject({ accessory: { label: '대기열' } });
		mocks.queued.mockReturnValue([TRACK]);
		expect(collectTexts(card([TRACK, recommended('추천1')])).join('\n')).not.toContain('추천');
	});

	it('고정 패널 맨 아래는 큐가 1쪽이면 서버·대시보드 버튼, 2쪽 이상이면 쪽 버튼과 더보기(•••) 메뉴로 보여요', () => {
		const bottom = (pinned = true) => actionRows(controllerJson({ pinned, player: player({ node: { id: 'NODE-1' } }) })).at(-1)!;
		const node = { label: 'NODE-1', custom_id: controllerId.encode('voiceServer') };
		const link = { url: `${DASHBOARD}/player/guild-1` };
		expect(bottom()).toMatchObject([node]);
		mocks.dashboardUrl = DASHBOARD;
		expect(bottom()).toMatchObject([node, { ...link, label: '대시보드' }]);
		mocks.queued.mockReturnValue(Array.from({ length: 6 }, () => TRACK));
		const paged = bottom();
		expect(paged).toMatchObject([
			{},
			{ label: '1/2' },
			{},
			{
				type: ComponentType.OverflowMenu,
				groups: [
					{
						components: [
							{
								type: ComponentType.MenuActionItem,
								style: MenuActionItemStyle.Default,
								custom_id: node.custom_id,
								label: '음성 서버 (NODE-1)'
							},
							{
								type: ComponentType.MenuActionItem,
								style: MenuActionItemStyle.Link,
								url: link.url,
								label: '대시보드'
							}
						]
					}
				]
			}
		]);
		expect(bottom(false).map((button) => button.custom_id)).not.toContain(node.custom_id);
		mocks.dashboardUrl = null;
	});

	it('가사·챕터·큐 페이지·더보기 메뉴가 모두 켜져도 총 컴포넌트 수는 40개를 넘지 않아요', () => {
		const countComponents = (node: unknown): number => {
			if (!node || typeof node !== 'object') return 0;
			const record = node as Record<string, unknown>;
			let count = typeof record.type === 'number' ? 1 : 0;
			for (const child of (record.components as unknown[] | undefined) ?? []) count += countComponents(child);
			for (const item of (record.items as unknown[] | undefined) ?? []) count += countComponents(item);
			for (const group of (record.groups as unknown[] | undefined) ?? []) count += countComponents(group);
			if (record.accessory) count += countComponents(record.accessory);
			return count;
		};
		mocks.dashboardUrl = DASHBOARD;
		mocks.queued.mockReturnValue(Array.from({ length: 6 }, () => TRACK));
		mocks.chapterIndex.mockReturnValue(0);
		const lyric: PanelLyricFrame = { cue: 1, previous: ['앞'], current: ['줄'], translation: null, next: ['뒤'] };
		const json = controllerJson({
			pinned: true,
			lyric,
			player: player({ node: { id: 'NODE-1' }, chapters: CHAPTERS, chaptersTrackIdentifier: 'vid' })
		});
		expect(countComponents(json)).toBeLessThanOrEqual(40);
		mocks.dashboardUrl = null;
	});

	it.each([
		['related_track', '-# sparkle 추천 곡  headphone [노래방](https://discord.com/channels/guild-1/voice-1)'],
		['chat_tts_clip', '-# 채팅 TTS  headphone [노래방](https://discord.com/channels/guild-1/voice-1)']
	])('봇이 넣은 곡(%s)은 신청한 사람 대신 종류를 보여요', (id, line) => {
		const track = { ...TRACK, requester: { id } };
		mocks.nowPlaying.mockReturnValue(track);
		const texts = collectTexts(controllerJson()).join('\n');
		expect(texts).toContain(line);
		expect(texts).not.toContain('<@');
	});

	it('짧은 URL이면 타이틀에 원본 링크를 건다', () => {
		const texts = collectTexts(controllerJson());

		expect(texts.some((text) => text.includes('### [테스트 곡](https://example.com/track)'))).toBe(true);
	});

	it('유튜브 곡은 영상 제목에서 곡명만 꺼내서 보여요', () => {
		const video = { ...TRACK, info: { ...TRACK.info, sourceName: 'youtube', title: '아티스트 - 밤 산책 (Official Music Video)' } };
		mocks.nowPlaying.mockReturnValue(video);
		mocks.queued.mockReturnValue([video]);
		const texts = collectTexts(controllerJson({ pinned: false }));
		expect(texts[0]).toBe('### [밤 산책](https://example.com/track)');
		expect(texts[1]!.split('\n')[0]).toBe('-# artist 아티스트');
		expect(texts.at(-1)).toContain('1\\. 밤 산책');
	});

	it('가수를 알 수 없는 자막 영상이면 올린 채널을 가수로 보여주지 않아요', () => {
		const video = { ...TRACK, info: { ...TRACK.info, sourceName: 'youtube', title: '밤 산책 [가사/해석]', author: '노래 번역하는 고양이' } };
		mocks.nowPlaying.mockReturnValue(video);
		const texts = collectTexts(controllerJson({ pinned: false }));
		expect(texts[0]).toContain('밤 산책');
		expect(texts.join('\n')).not.toContain('고양이');
	});

	it('ISRC로 확인된 곡명과 가수가 있으면 먼저 쓰고, 다른 곡의 것은 쓰지 않아요', () => {
		const names = { title: 'Lemon', artist: '米津玄師' };
		const heading = (identifier: string) => lines(controllerJson({ player: player({ verifiedNames: { ...names, identifier } }) })).slice(0, 2);
		expect(heading('track-a')).toEqual(['### [Lemon](https://example.com/track)', '-# artist 米津玄師']);
		expect(heading('track-b')).toEqual(['### [테스트 곡](https://example.com/track)', '-# artist 아티스트']);
	});

	it('URL이 너무 길면 타이틀 링크를 걸지 않는다', () => {
		const longUri = `https://example.com/${'a'.repeat(80)}`;
		mocks.nowPlaying.mockReturnValue({ ...TRACK, info: { ...TRACK.info, uri: longUri } });

		const texts = collectTexts(controllerJson());

		expect(texts.some((text) => text.includes('### 테스트 곡'))).toBe(true);
		expect(texts.some((text) => text.includes(longUri))).toBe(false);
	});

	it('진행 바 왼쪽에 지금 시간, 오른쪽에 곡 시간을 둔다', () => {
		const texts = collectTexts(controllerJson());
		expect(texts.some((text) => text.includes('00:30 ■□□□□ 03:00'))).toBe(true);
	});

	it('시간만 흐른 화면은 시간을 빼면 같고, 볼륨이 바뀌면 달라요', () => {
		const screen = (over: Record<string, unknown>) => withoutClock(JSON.stringify(controllerJson({ player: player(over) })));
		expect(screen({ position: 90_000 })).toBe(screen({ position: 30_000 }));
		expect(screen({ paused: true })).not.toBe(screen({}));
	});

	it('볼륨은 진행 시간 옆에, 대기열 곡 수는 버튼에 보여요', () => {
		mocks.queued.mockReturnValue([TRACK, TRACK, TRACK]);
		const json = controllerJson();
		expect(collectTexts(json).join('\n')).toMatch(/03:00 {2}\S+\u00a050%/);
		expect(queueSection(json)).toMatchObject({ accessory: { label: '3곡' } });
	});

	it('반복 버튼이 없는 일반 패널은 반복이 켜졌을 때만 볼륨 옆에 그림을 보여요', () => {
		const text = (pinned: boolean, repeatMode: string) => collectTexts(controllerJson({ pinned, player: player({ repeatMode }) })).join('\n');
		expect(text(false, 'track')).toMatch(/50% {2}repeat_one$/m);
		expect(text(false, 'off')).toMatch(/50%$/m);
		expect(text(true, 'track')).toMatch(/50%$/m);
	});

	it('지금 챕터는 메뉴 안내 글에만 보여요', () => {
		mocks.chapterIndex.mockReturnValue(0);
		const json = controllerJson({ player: player({ chapters: CHAPTERS, chaptersTrackIdentifier: 'vid' }) });
		expect(actionRows(json)[2]![0]).toMatchObject({ placeholder: '▸ 1/1: 1장 (00:00 ~ 01:00)' });
		expect(collectTexts(json).join('\n')).not.toContain('1장');
	});

	it('지금 챕터의 이름이 길면 줄여서 시작과 끝 시간이 보이게 해요', () => {
		mocks.chapterIndex.mockReturnValue(0);
		const chapters = [{ name: '꽃, 바람, 그대(MITSUKIYOP/새빛)', start: 492_000, end: 760_000 }];
		const json = controllerJson({ player: player({ chapters, chaptersTrackIdentifier: 'vid' }) });
		expect(actionRows(json)[2]![0]).toMatchObject({ placeholder: '▸ 1/1: 꽃, 바람, 그대... (08:12 ~ 12:40)' });
	});

	it('일반 패널도 챕터 메뉴를 버튼 줄 아래에 바로 보여요', () => {
		mocks.chapterIndex.mockReturnValue(0);
		const rows = (chapters: unknown[]) =>
			actionRows(controllerJson({ pinned: false, player: player({ chapters, chaptersTrackIdentifier: 'vid' }) }));
		expect(rows(CHAPTERS)).toHaveLength(2);
		expect(rows(CHAPTERS)[1]).toEqual([
			expect.objectContaining({ custom_id: 'controller:v1:chapterPick', placeholder: '▸ 1/1: 1장 (00:00 ~ 01:00)' })
		]);
		expect(rows([])).toHaveLength(1);
	});

	it('자동재생은 버튼 색이 아니라 이모지로 켜짐과 꺼짐을 보여요', () => {
		const autoplayButton = (autoplay: boolean) => actionRows(controllerJson({ autoplay }))[1]![3];
		const icon = (autoplay: boolean) => ({ name: autoplayEmoji(autoplay), animated: false });
		expect(autoplayEmoji(true)).not.toBe(autoplayEmoji(false));
		expect(autoplayButton(true)).toMatchObject({ emoji: icon(true), style: ButtonStyle.Secondary });
		expect(autoplayButton(false)).toMatchObject({ emoji: icon(false), style: ButtonStyle.Secondary });
	});

	it('필터를 안 켰으면 글은 네 줄이고, 가운뎃점을 쓰지 않아요', () => {
		const text = collectTexts(controllerJson({ pinned: false })).join('\n');
		expect(text.split('\n')).toHaveLength(4);
		expect(text).not.toContain('·');
	});

	it('track-repeat off 아이콘은 slash가 포함된 별도 앱 이모지를 사용한다', () => {
		const json = controllerJson();
		const repeatButton = actionRows(json)[0]![4] as unknown as Record<string, unknown>;
		expect(repeatButton.emoji).toEqual({ name: repeatEmoji('off'), animated: false });
	});
});

describe('controllerView 실시간 가사 칸', () => {
	const FRAME: PanelLyricFrame = { cue: 1, previous: ['앞 줄'], current: ['지금 줄'], translation: null, next: ['다음 줄'] };

	beforeEach(() => {
		vi.resetAllMocks();
		mocks.queued.mockReturnValue([TRACK, TRACK]);
		mocks.nowPlaying.mockReturnValue(TRACK);
		mocks.chapterIndex.mockReturnValue(0);
	});

	it('곡 정보와 다음 곡 사이에 나와요', () => {
		const [lyrics, upNext] = collectTexts(controllerJson({ lyric: FRAME })).slice(-2);
		expect(lyrics!.split('\n')).toEqual(['-# 앞 줄', expect.stringMatching(/^\*\*.+ 지금 줄\*\*$/), '-# 다음 줄']);
		expect(upNext).toContain('다음 곡');
		expect(collectTexts(controllerJson({ pinned: false, lyric: FRAME })).at(-2)).toBe(lyrics);
		expect(controllerJson({ lyric: null })).toEqual(controllerJson());
	});

	it('찾는 중이거나 가사가 없으면 한 줄로 알려요', () => {
		const notice = (lyric: LyricSlot) => collectTexts(controllerJson({ pinned: false, lyric })).at(-2);
		expect(notice('searching')).toContain('찾고 있어요');
		expect(notice('missing')).toContain('실시간 가사가 없어요');
	});

	it('간주는 음표를 늘어놓지 않고 움직이는 그림 한 줄로 보여요', () => {
		const lyric = { ...FRAME, previous: [], current: [] };
		expect(collectTexts(controllerJson({ lyric })).at(-2)).toBe('music_notes loading\n-# 다음 줄');
	});

	it('번역이 있는 곡은 지금 줄 아래에 한 줄을 더해요', () => {
		const lines = collectTexts(controllerJson({ lyric: { ...FRAME, translation: ['번역'] } }))
			.at(-2)!
			.split('\n');
		expect(lines).toHaveLength(4);
		expect(lines[2]).toBe('-# 번역');
	});

	it('나눠 둔 줄을 그대로 쓰고, 꾸밈 기호와 링크와 멘션은 글자 그대로 보여줘요', () => {
		const lyric = { ...FRAME, previous: ['긴 가사의', '두 번째 줄'], current: ['*별* <@1>', '[글](https://a.b)'], next: ['_밑줄_'] };
		expect(collectTexts(controllerJson({ lyric })).at(-2)!.split('\n')).toEqual([
			'-# 긴 가사의',
			'-# 두 번째 줄',
			'**music_notes \\*별\\* \\<@1>**',
			expect.stringMatching(/^\*\*pad \\\[글\].*\*\*$/),
			'-# \\_밑줄\\_'
		]);
	});

	it('가사 칸이 생기거나 바뀌어도 버튼과 메뉴는 ID까지 그대로예요', () => {
		const withChapters = player({ chapters: CHAPTERS, chaptersTrackIdentifier: 'vid' });
		const rows = (lyric: PanelLyricFrame | null, pinned = true) =>
			controllerJson({ player: withChapters, lyric, pinned }).components!.filter((component) => component.type === 1) as Array<{
				id?: number;
				components: Array<{ id?: number }>;
			}>;
		expect(rows(FRAME)).toEqual(rows(null));
		expect(rows(FRAME, false)).toEqual(rows(null, false));
		expect(rows(FRAME, false).every((row) => Number.isInteger(row.id))).toBe(true);
		const ids = rows(FRAME).flatMap((row) => [row.id, ...row.components.map((component) => component.id)]);
		expect(ids.every(Number.isInteger)).toBe(true);
		expect(new Set(ids).size).toBe(ids.length);
	});
});

describe('controllerView customId round trip', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.nowPlaying.mockReturnValue(TRACK);
		mocks.queued.mockReturnValue(Array.from({ length: 6 }, () => TRACK));
		mocks.remaining.mockReturnValue(0);
		mocks.chapterIndex.mockReturnValue(0);
	});

	it.each([
		['off', 'queue'],
		['queue', 'track'],
		['track', 'off']
	] as const)('반복 버튼은 %s 상태에서 누르면 %s 로 바뀌는 ID를 담아요', (current, next) => {
		const json = controllerView({ player: player({ repeatMode: current }), pinned: true }).toJSON() as unknown as PlainComponent;
		expect(controllerId.decode(actionRows(json)[0]![4]!.custom_id!)).toEqual({ action: 'repeat', mode: next });
	});

	it('모든 버튼의 customId를 controllerId 선언이 해석해요', () => {
		const json = controllerView({
			player: player({ chapters: CHAPTERS, repeatMode: 'track' }),
			pinned: true
		}).toJSON() as unknown as PlainComponent;
		const ids = actionRows(json)
			.flat()
			.map((button) => button.custom_id!);
		expect(ids.map((id) => controllerId.decode(id))).toEqual([
			{ action: 'prev' },
			{ action: 'pause' },
			{ action: 'next' },
			{ action: 'stop' },
			{ action: 'repeat', mode: 'off' },
			{ action: 'volume', direction: 'down' },
			{ action: 'volume', direction: 'up' },
			{ action: 'shuffle' },
			{ action: 'autoplay' },
			{ action: 'favorite' },
			{ action: 'chapterPick' },
			{ action: 'more' },
			{ action: 'queuePick' },
			{ action: 'queuePage', page: 0 },
			{ action: 'queuePageOpen' },
			{ action: 'queuePage', page: 2 }
		]);
	});
});

describe('chapterWindow', () => {
	it('shows every chapter up to 25', () => {
		expect(chapterWindow(25, 24)).toEqual({ start: 0, end: 25 });
	});

	it('centers the current chapter when there are more than 25', () => {
		expect(chapterWindow(40, 20)).toEqual({ start: 8, end: 33 });
		expect(chapterWindow(40, 2)).toEqual({ start: 0, end: 25 });
		expect(chapterWindow(40, 39)).toEqual({ start: 15, end: 40 });
		expect(chapterWindow(40, null)).toEqual({ start: 0, end: 25 });
	});
});
