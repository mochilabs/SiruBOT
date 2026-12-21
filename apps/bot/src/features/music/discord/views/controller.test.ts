import { emptyFilterState } from '@sirubot/utils/audioFilters';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { chapterWindow, controllerView } from './controller.ts';
import { repeatEmoji } from './repeat.ts';
import { controllerId } from '../customIds.ts';

const mocks = vi.hoisted(() => ({ queued: vi.fn(), remaining: vi.fn(), nowPlaying: vi.fn(), chapter: vi.fn(), chapterIndex: vi.fn() }));

vi.mock('../../lavalink/player/customPlayer.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../lavalink/player/customPlayer.ts')>()),
	CustomPlayer: class CustomPlayer {}
}));
vi.mock('@sirubot/utils', async (importOriginal) => ({
	...(await importOriginal<typeof import('@sirubot/utils')>()),
	emoji: vi.fn((name: string) => name)
}));
vi.mock('../../lavalink/autoPlayRelated.ts', () => ({
	getUserQueuedTracks: mocks.queued,
	remainingUntilQueueEnd: mocks.remaining
}));
vi.mock('../../lavalink/player/nowPlaying.ts', () => ({ nowPlayingTrack: mocks.nowPlaying }));
vi.mock('../../lavalink/player/chapters.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../lavalink/player/chapters.ts')>()),
	currentChapter: mocks.chapter,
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
		paused: false,
		position: 30_000,
		volume: 50,
		repeatMode: 'off',
		chapters: [],
		node: { id: 'node-1' },
		voiceChannelId: 'voice-channel',
		queue: { current: TRACK, previous: [], tracks: [] },
		filterState: emptyFilterState(),
		...overrides
	} as unknown as CustomPlayer;
}

function actionRows(json: PlainComponent): PlainComponent[][] {
	return (json.components ?? []).filter((component) => component.type === 1).map((row) => row.components ?? []);
}

function controllerJson(options: { player?: CustomPlayer; nowPlayingCardUrl?: string } = {}): PlainComponent {
	return controllerView({
		player: options.player ?? player(),
		volume: 50,
		nowPlayingCardUrl: options.nowPlayingCardUrl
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
		mocks.chapter.mockReturnValue(null);
		mocks.chapterIndex.mockReturnValue(null);
	});

	it('대기열도 챕터도 없으면 기본 2줄 컨트롤러만 보낸다', () => {
		const rows = actionRows(controllerJson());

		expectValidActionRows(rows);
		expect(rows).toHaveLength(2);
		expect(rows[0]).toHaveLength(5);
		expect(rows[1]).toHaveLength(5);
	});

	it('대기열이 미리보기(5곡)를 넘으면 대기열 보기 행을 추가한다', () => {
		mocks.queued.mockReturnValue(Array.from({ length: 6 }, () => TRACK));
		const rows = actionRows(controllerJson());

		expectValidActionRows(rows);
		expect(rows).toHaveLength(3);
		expect(rows[2]!.map((button) => button.custom_id)).toEqual(['controller:v1:queueView']);
	});

	it('대기열이 5곡 이하이면 대기열 보기 버튼을 만들지 않는다', () => {
		mocks.queued.mockReturnValue(Array.from({ length: 5 }, () => TRACK));
		const rows = actionRows(controllerJson());

		expectValidActionRows(rows);
		expect(rows).toHaveLength(2);
	});

	it('챕터가 있으면 챕터 행을 추가한다', () => {
		mocks.chapterIndex.mockReturnValue(0);
		const rows = actionRows(controllerJson({ player: player({ chapters: CHAPTERS, chaptersTrackIdentifier: 'vid' }) }));

		expectValidActionRows(rows);
		expect(rows).toHaveLength(3);
		expect(rows[2]!.map((menu) => menu.custom_id)).toEqual(['controller:v1:chapterPick']);
		const menu = rows[2]![0] as PlainComponent & { options: { label: string; value: string }[]; placeholder: string };
		expect(menu.options).toEqual([expect.objectContaining({ label: '1. 1장', value: '0:0:vid' })]);
		expect(menu.placeholder).toBe('현재 1/1: 1장');
	});

	it('챕터와 대기열이 있으면 챕터 행과 대기열 보기 행을 만든다', () => {
		mocks.queued.mockReturnValue(Array.from({ length: 6 }, () => TRACK));
		mocks.chapterIndex.mockReturnValue(0);
		const rows = actionRows(controllerJson({ player: player({ chapters: CHAPTERS }) }));

		expectValidActionRows(rows);
		expect(rows).toHaveLength(4);
		expect(rows[2]!.map((menu) => menu.custom_id)).toEqual(['controller:v1:chapterPick']);
		expect(rows[3]!.map((button) => button.custom_id)).toEqual(['controller:v1:queueView']);
	});

	it('카드 모드에서도 ActionRow 길이 제약을 지킨다', () => {
		const rows = actionRows(controllerJson({ nowPlayingCardUrl: 'attachment://card.png' }));

		expectValidActionRows(rows);
		expect(rows).toHaveLength(2);
	});

	it('카드 모드에서는 노드·볼륨·추천 곡 footer와 대기열 텍스트를 카드에 맡긴다', () => {
		mocks.queued.mockReturnValue([TRACK, TRACK]);
		mocks.remaining.mockReturnValue(60_000);
		const json = controllerJson({ nowPlayingCardUrl: 'attachment://card.png' });
		expect(collectTexts(json)).toEqual([]);
		expect(actionRows(json)).toHaveLength(2);
	});

	it('카드 모드에서 대기열이 카드의 다음 곡 3개보다 길면 대기열 보기 버튼만 남긴다', () => {
		mocks.queued.mockReturnValue([TRACK, TRACK, TRACK, TRACK]);
		mocks.remaining.mockReturnValue(60_000);
		const json = controllerJson({ nowPlayingCardUrl: 'attachment://card.png' });
		expect(collectTexts(json)).toEqual([]);
		expect(
			actionRows(json)
				.at(-1)!
				.map((button) => button.custom_id)
		).toEqual(['controller:v1:queueView']);
	});
});

describe('controllerView 라벨·타이틀', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.queued.mockReturnValue([]);
		mocks.remaining.mockReturnValue(0);
		mocks.nowPlaying.mockReturnValue(TRACK);
		mocks.chapter.mockReturnValue(null);
		mocks.chapterIndex.mockReturnValue(null);
	});

	it('재생 라벨은 음성 채널 멘션 뒤에 상태를 표시한다', () => {
		const texts = collectTexts(controllerJson());
		expect(texts.some((text) => text.includes('<#voice-channel> 에서 재생 중'))).toBe(true);
		expect(texts.some((text) => text.includes('🔊 <#'))).toBe(false);
		expect(texts.some((text) => text.includes('<#text-channel>'))).toBe(false);
	});

	it('shows active filters with their labels in the footer', () => {
		const texts = collectTexts(controllerJson({ player: player({ filterState: { ...emptyFilterState(), toggles: ['nightcore'] } }) })).join('\n');
		expect(texts).toContain('나이트코어');
		expect(texts).not.toMatch(/\bnightcore\b/);
	});

	it('일시정지하면 라벨 상태가 일시정지로 바뀐다', () => {
		const texts = collectTexts(controllerJson({ player: player({ paused: true }) }));
		expect(texts.some((text) => text.includes('<#voice-channel> 에서 일시정지됨'))).toBe(true);
		expect(texts.some((text) => text.includes('<#voice-channel> 에서 재생 중'))).toBe(false);
		expect(texts.some((text) => text.includes('(00:30 / 03:00)'))).toBe(true);
	});

	it('스트리밍이면 라벨 상태가 실시간이 된다', () => {
		const streamTrack = { ...TRACK, info: { ...TRACK.info, isStream: true, duration: 0 } };
		mocks.nowPlaying.mockReturnValue(streamTrack);
		const texts = collectTexts(controllerJson({ player: player({ queue: { current: streamTrack, previous: [], tracks: [] } }) }));
		expect(texts.some((text) => text.includes('<#voice-channel> 에서 실시간으로 재생 중'))).toBe(true);
		expect(texts.some((text) => text.includes('라이브'))).toBe(true);
	});

	it('보이스 채널을 알 수 없으면 재생 라벨을 붙이지 않는다', () => {
		const texts = collectTexts(controllerJson({ player: player({ voiceChannelId: undefined }) }));
		expect(texts.some((text) => text.includes('<#') && text.includes('재생 중'))).toBe(false);
		expect(texts.some((text) => text.includes('(00:30 / 03:00)'))).toBe(true);
	});

	it('아티스트 줄은 이모지와 괄호 없이 아티스트 이름만 표시한다', () => {
		const texts = collectTexts(controllerJson());
		expect(texts.some((text) => text.includes('artist_l 아티스트'))).toBe(true);
		expect(texts.some((text) => text.includes('(아티스트)'))).toBe(false);
	});

	it('신청자는 footer 맨 마지막에 아이콘과 함께 표시한다', () => {
		const texts = collectTexts(controllerJson());
		const footer = texts.find((text) => text.startsWith('-# ') && text.includes('<@user-1>'));
		expect(footer).toBeDefined();
		expect(footer).toContain('50%');
		expect(footer?.trimEnd().endsWith('<@user-1>')).toBe(true);
		expect(footer).toContain('user');
	});

	it('추천곡 인디케이터는 아티스트 줄이 아닌 footer에 표시한다', () => {
		const relatedTrack = { ...TRACK, requester: { id: 'related_track' } };
		mocks.nowPlaying.mockReturnValue(relatedTrack);
		const texts = collectTexts(controllerJson({ player: player({ queue: { current: relatedTrack, previous: [], tracks: [] } }) }));

		const artistLine = texts.find((text) => text.includes('artist_l 아티스트'));
		expect(artistLine).toBeDefined();
		expect(artistLine).not.toContain('추천곡');
		expect(artistLine).not.toContain('추천 곡');

		const footer = texts.find((text) => text.startsWith('-# ') && text.includes('추천 곡'));
		expect(footer).toBeDefined();
		expect(footer?.trimEnd().endsWith('sparkle 추천 곡')).toBe(true);
	});

	it('짧은 URL이면 타이틀에 원본 링크를 건다', () => {
		const texts = collectTexts(controllerJson());

		expect(texts.some((text) => text.includes(`### **[테스트 곡](https://example.com/track)**`))).toBe(true);
	});

	it('URL이 너무 길면 타이틀 링크를 걸지 않는다', () => {
		const longUri = `https://example.com/${'a'.repeat(80)}`;
		mocks.nowPlaying.mockReturnValue({ ...TRACK, info: { ...TRACK.info, uri: longUri } });

		const texts = collectTexts(controllerJson());

		expect(texts.some((text) => text.includes(`### **테스트 곡**`))).toBe(true);
		expect(texts.some((text) => text.includes(longUri))).toBe(false);
	});

	it('진행바를 재생 시간 앞에 배치한다', () => {
		const texts = collectTexts(controllerJson());
		expect(texts.some((text) => text.includes('■□□□□  (00:30 / 03:00)') || text.includes('■□□□□ (00:30 / 03:00)'))).toBe(true);
	});

	it('대기열이 없으면 divider를 렌더하지 않는다', () => {
		const json = controllerJson();
		expect((json.components ?? []).some((component) => component.type === 14)).toBe(false);
	});

	it('대기열 요약은 divider 다음 컨텐츠보다 먼저 나타난다', () => {
		mocks.queued.mockReturnValue([TRACK]);
		mocks.remaining.mockReturnValue(60_000);

		const components = controllerJson().components ?? [];
		const summaryIndex = components.findIndex((component) => component.type === 10 && component.content?.includes('대기열 1곡 (1분 남음)'));
		const dividerIndex = components.findIndex((component) => component.type === 14);
		const texts = collectTexts(controllerJson());
		const footer = texts.find((text) => text.startsWith('-# ') && text.includes('50%'));

		expect(summaryIndex).toBeGreaterThanOrEqual(0);
		expect(dividerIndex).toBe(summaryIndex + 1);
		expect(footer).toBeDefined();
		expect(footer).not.toContain('대기열');
	});

	it('track-repeat off 아이콘은 slash가 포함된 별도 앱 이모지를 사용한다', () => {
		const json = controllerJson();
		const repeatButton = actionRows(json)[0]![4] as unknown as Record<string, unknown>;
		expect(repeatButton.emoji).toEqual({ name: repeatEmoji('off'), animated: false });
	});
});

describe('controllerView 챕터(에피소드) 줄', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.queued.mockReturnValue([]);
		mocks.remaining.mockReturnValue(0);
		mocks.nowPlaying.mockReturnValue(TRACK);
		mocks.chapter.mockReturnValue(null);
		mocks.chapterIndex.mockReturnValue(null);
	});

	it('챕터가 00:00부터 시작하면 시각 범위만 보여준다', () => {
		mocks.chapter.mockReturnValue({ name: '1화', start: 0, end: 234_000, duration: 234_000 });

		const texts = collectTexts(controllerJson());

		expect(texts.some((text) => text.includes('chapter_l 1화 (00:00~03:54)'))).toBe(true);
		expect(texts.some((text) => text.includes('(03:54)'))).toBe(false);
	});

	it('챕터 구간을 이모지와 괄호로 표시한다', () => {
		mocks.chapter.mockReturnValue({ name: '1화', start: 0, end: 60_000, duration: 60_000 });
		const texts = collectTexts(controllerJson());
		expect(texts.some((text) => text.includes('chapter_l 1화 (00:00~01:00)'))).toBe(true);
	});

	it('영상 중간부터 시작하는 챕터도 길이 표기 없이 시각 범위만 보여준다', () => {
		mocks.chapter.mockReturnValue({ name: '2화', start: 60_000, end: 120_000, duration: 60_000 });

		const texts = collectTexts(controllerJson());

		expect(texts.some((text) => text.includes('chapter_l 2화 (01:00~02:00)'))).toBe(true);
		expect(texts.some((text) => text.includes('(01:00)'))).toBe(false);
	});
});

describe('controllerView customId round trip', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.nowPlaying.mockReturnValue(TRACK);
		mocks.queued.mockReturnValue(Array.from({ length: 6 }, () => TRACK));
		mocks.remaining.mockReturnValue(0);
		mocks.chapter.mockReturnValue(null);
		mocks.chapterIndex.mockReturnValue(0);
	});

	it.each([
		['off', 'queue'],
		['queue', 'track'],
		['track', 'off']
	] as const)('반복 버튼은 %s 상태에서 누르면 %s 로 바뀌는 ID를 담아요', (current, next) => {
		const json = controllerView({ player: player({ repeatMode: current }) }).toJSON() as unknown as PlainComponent;
		expect(controllerId.decode(actionRows(json)[0]![4]!.custom_id!)).toEqual({ action: 'repeat', mode: next });
	});

	it('모든 버튼의 customId를 controllerId 선언이 해석해요', () => {
		const json = controllerView({ player: player({ chapters: CHAPTERS, repeatMode: 'track' }) }).toJSON() as unknown as PlainComponent;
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
			{ action: 'queueView' }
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
