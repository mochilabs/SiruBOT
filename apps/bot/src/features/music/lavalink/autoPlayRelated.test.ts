import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';
import { setConfigForTesting } from '../../../lib/config.ts';
import { makeTestConfig } from '../../../lib/config.testing.ts';
import { LavalinkManager, type Track } from 'lavalink-client';
import {
	normalizeTitle,
	titleSimilarity,
	pickBySimilarity,
	weightedPick,
	fetchRelatedCandidate,
	findRecommendations,
	addManualRecommendation,
	autoPlayRelated,
	getUserQueuedTracks,
	isRelatedTrack,
	queueRelatedUpfront
} from './autoPlayRelated.ts';
import { handleMixerNeedNext } from './handlers/mixerHandlers.ts';
import { RELATED_TRACK_REQUESTER_ID } from './requester.ts';
import { RelatedTrackHistory } from './player/relatedTrackHistory.ts';
import { CustomPlayer } from './player/customPlayer.ts';

const { container } = vi.hoisted(() => ({
	container: {
		logger: { trace: vi.fn(), debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
		relatedFetchInFlight: new Map(),
		playerNotifier: { updateController: vi.fn(), updateSoon: vi.fn() },
		mixerService: {
			isPreloaded: vi.fn(() => false),
			preloadUpcoming: vi.fn(async () => undefined),
			prepareNextAnalysis: vi.fn(async () => undefined),
			arm: vi.fn(async () => undefined),
			supportsOutgoingEnd: vi.fn(async () => false),
			invalidate: vi.fn(async () => undefined)
		},
		sponsorBlockService: {
			prefetch: vi.fn(),
			queueChanged: vi.fn(),
			outgoingEndPositionMs: vi.fn(() => undefined)
		},
		guildService: {},
		guildPlayback: { getRelated: vi.fn(async () => false) },
		guildMixer: {
			getMixerSettings: vi.fn(async () => ({
				silenceSkip: true,
				crossfadeEnabled: false,
				automixEnabled: false
			}))
		}
	}
}));

vi.mock('../../../services/guildSettings/playback.ts', async (orig) => ({ ...(await orig()), ...container.guildPlayback }));
vi.mock('../../../services/guildSettings/mixer.ts', async (orig) => ({ ...(await orig()), ...container.guildMixer }));

function track(title: string, identifier: string, duration = 100_000, extra: Record<string, unknown> = {}): Track {
	return {
		info: { title, identifier, duration, sourceName: 'youtube' },
		encoded: `enc-${identifier}`,
		...extra
	} as unknown as Track;
}

beforeEach(() => setConfigForTesting(makeTestConfig()));
afterEach(() => setConfigForTesting(null));

describe('isRelatedTrack', () => {
	it('null/undefined는 추천곡이 아니다', () => {
		expect(isRelatedTrack(null)).toBe(false);
		expect(isRelatedTrack(undefined)).toBe(false);
	});

	it('requester.id가 추천곡 센티널이면 true다', () => {
		expect(isRelatedTrack(track('related song', 'rel-1', 100_000, { requester: { id: RELATED_TRACK_REQUESTER_ID } }))).toBe(true);
	});

	it('일반 유저 트랙은 requester.id가 달라 false다', () => {
		expect(isRelatedTrack(track('user song', 'usr-1', 100_000, { requester: { id: '123456789012345678' } }))).toBe(false);
	});

	it('requester가 없는 트랙은 false다', () => {
		expect(isRelatedTrack(track('plain song', 'plain-1'))).toBe(false);
	});
});

describe('normalizeTitle', () => {
	it('strips bracketed suffixes, separators and special characters', () => {
		expect(normalizeTitle('Song Name (Official MV)')).toBe('song name');
		expect(normalizeTitle('Song Name [Lyrics]')).toBe('song name');
		expect(normalizeTitle('Artist - Topic')).toBe('artist');
		expect(normalizeTitle('Title | Official Audio')).toBe('title');
	});

	it('collapses whitespace and keeps unicode letters', () => {
		expect(normalizeTitle('  봄    사랑   노래  ')).toBe('봄 사랑 노래');
		expect(normalizeTitle('Hello!! World...')).toBe('hello world');
	});
});

describe('titleSimilarity', () => {
	it('returns 1 for identical titles and 0 for titles that normalize to empty', () => {
		expect(titleSimilarity('Nightcore', 'NIGHTCORE')).toBe(1);
		expect(titleSimilarity('(...)!!!', '[[[]]]')).toBe(0);
	});

	it('returns 0 when either side is too short to compare', () => {
		expect(titleSimilarity('ab', 'a')).toBe(0);
		expect(titleSimilarity('abcd', 'a')).toBe(0);
	});

	it('computes the dice coefficient of normalized bigrams', () => {
		expect(titleSimilarity('abcd', 'abce')).toBeCloseTo(2 / 3, 5);
		expect(titleSimilarity('abcd', 'wxyz')).toBe(0);
	});
});

describe('pickBySimilarity bands', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('empty candidates → null', () => {
		expect(pickBySimilarity(container as never, [], track('abcd', 'ref'))).toBeNull();
	});

	it('picks the mid-band candidate and drops too-similar and too-different ones', () => {
		const reference = track('abcd', 'ref', 100_000);
		const tooSimilar = track('abcd', 'dup', 100_000);
		const mid = track('abce', 'mid', 200_000);
		const tooDifferent = track('wxyz', 'diff', 1_000_000);

		const picked = pickBySimilarity(container as never, [tooSimilar, mid, tooDifferent], reference);
		expect(picked).toBe(mid);
	});

	it('relaxes only the lower bound when no mid-band candidate exists', () => {
		const reference = track('abcd', 'ref', 100_000);
		const unrelated = track('wxyz', 'diff', 1_000_000);
		expect(pickBySimilarity(container as never, [unrelated], reference)).toBe(unrelated);
	});

	it('falls back to all candidates when everything is too similar', () => {
		const reference = track('abcd', 'ref', 100_000);
		const identical = track('abcd', 'dup', 100_000);
		expect(pickBySimilarity(container as never, [identical], reference)).toBe(identical);
	});
});

describe('weightedPick', () => {
	const items = [
		{ id: 'a', similarity: 0.6 },
		{ id: 'b', similarity: 0.3 },
		{ id: 'c', similarity: 0.1 }
	];

	it('maps the roll onto similarity-proportional slices', () => {
		expect(weightedPick(items, () => 0).id).toBe('a');
		expect(weightedPick(items, () => 0.59).id).toBe('a');
		expect(weightedPick(items, () => 0.61).id).toBe('b');
		expect(weightedPick(items, () => 0.95).id).toBe('c');
		expect(weightedPick(items, () => 0.999999).id).toBe('c');
	});

	it('still gives near-zero similarity a floor weight', () => {
		const zero = [
			{ id: 'x', similarity: 0 },
			{ id: 'y', similarity: 0 }
		];
		expect(weightedPick(zero, () => 0.75).id).toBe('y');
	});
});

describe('pickBySimilarity spread', () => {
	it('can pick beyond the top three candidates', () => {
		const reference = track('abcdefgh', 'ref', 100_000);
		const candidates = ['abcdefxy', 'abcdexyz', 'abcdwxyz', 'abcvwxyz', 'abuvwxyz'].map((title, i) => track(title, `c${i}`, 100_000));
		const picked = pickBySimilarity(container as never, candidates, reference, () => 0.999999);
		expect(picked?.info.identifier).toBe('c4');
	});
});

describe('fetchRelatedCandidate hard exclusions', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	function makePlayer(searchResult: { loadType: string; tracks: Track[] }) {
		const search = vi.fn(async () => searchResult);
		return {
			node: { search },
			relatedTrackHistory: new RelatedTrackHistory(),
			queue: {
				current: track('current song', 'current-id', 90_000),
				previous: [track('past song', 'previous-id', 80_000)],
				tracks: [track('waiting song', 'waiting-id', 70_000)]
			}
		} as unknown as Parameters<typeof fetchRelatedCandidate>[1];
	}

	it('hard-excludes current/previous/queued identifiers from the search results', async () => {
		const reference = track('abcd', 'ref', 100_000);
		const midCandidate = track('abce', 'fresh-mid', 200_000);
		const player = makePlayer({
			loadType: 'search',
			tracks: [
				track('current song', 'current-id', 90_000),
				track('past song', 'previous-id', 80_000),
				track('waiting song', 'waiting-id', 70_000),
				track('abcd', 'ref', 100_000),
				midCandidate
			]
		});

		const selected = await fetchRelatedCandidate(container as never, player, reference);
		expect(selected).toBe(midCandidate);
	});

	it('finds several distinct recommendations with one search and leaves out the excluded ones', async () => {
		const reference = track('abcd', 'ref', 100_000);
		const player = makePlayer({
			loadType: 'search',
			tracks: [track('abce', 'first', 200_000), track('abcf', 'second', 200_000), track('abcg', 'third', 200_000)]
		});
		const requester = { id: 'user-1', username: 'user' };

		const found = await findRecommendations(container as never, player, reference, { count: 5, requester, exclude: ['first'] });

		expect(found.map((entry) => entry.info.identifier).sort()).toEqual(['second', 'third']);
		expect(found.every((entry) => entry.requester === requester)).toBe(true);
		expect(player.node.search).toHaveBeenCalledOnce();
		expect(player.queue.tracks).not.toContain(found[0]);
	});

	it('returns null when every candidate is hard-excluded', async () => {
		const reference = track('abcd', 'ref', 100_000);
		const player = makePlayer({
			loadType: 'search',
			tracks: [track('current song', 'current-id', 90_000), track('past song', 'previous-id', 80_000)]
		});

		expect(await fetchRelatedCandidate(container as never, player, reference)).toBeNull();
	});

	it('does not recommend a played track after it leaves the 25-track queue history', async () => {
		const played = track('first song', 'first-id');
		const player = makePlayer({ loadType: 'playlist', tracks: [played] });
		player.queue.current = null;
		player.queue.previous.splice(0);
		await fetchRelatedCandidate(container as never, player, played);

		player.queue.previous.push(...Array.from({ length: 25 }, (_, i) => track(`later song ${i}`, `later-${i}`)));
		expect(await fetchRelatedCandidate(container as never, player, player.queue.previous[0])).toBeNull();
	});

	it('excludes another upload of a played recording before similarity fallbacks', async () => {
		const played = track('Siru - Blue Hour (Official Video)', 'original-id');
		played.info.author = 'Siru - Topic';
		const otherUpload = track('Siru - Blue Hour [Lyrics]', 'other-upload-id');
		otherUpload.info.author = 'SIRU';
		const player = makePlayer({ loadType: 'playlist', tracks: [otherUpload] });
		player.queue.previous.splice(0, player.queue.previous.length, played);

		expect(await fetchRelatedCandidate(container as never, player, track('another song', 'ref'))).toBeNull();
	});

	it('keeps distinct songs with the same artist prefix eligible', async () => {
		const played = track('Siru - Blue Hour', 'original-id');
		played.info.author = 'Siru';
		const differentSong = track('Siru - Afterglow', 'new-id');
		differentSong.info.author = 'Siru';
		const player = makePlayer({ loadType: 'playlist', tracks: [differentSong] });
		player.queue.previous.splice(0, player.queue.previous.length, played);

		expect(await fetchRelatedCandidate(container as never, player, track('another song', 'ref'))).toBe(differentSong);
	});

	it.each([
		{ title: 'Blue Hour (Live)', author: 'Siru', duration: 100_000 },
		{ title: 'Blue Hour', author: 'Another Artist', duration: 100_000 },
		{ title: 'Blue Hour', author: 'Siru', duration: 200_000 }
	])('keeps distinct recordings eligible: %j', async ({ title, author, duration }) => {
		const played = track('Blue Hour', 'original-id');
		played.info.author = 'Siru';
		const differentRecording = track(title, 'other-id', duration);
		differentRecording.info.author = author;
		const player = makePlayer({ loadType: 'playlist', tracks: [differentRecording] });
		player.queue.previous.splice(0, player.queue.previous.length, played);
		expect(await fetchRelatedCandidate(container as never, player, track('another song', 'ref'))).toBe(differentRecording);
	});

	it('excludes the same ISRC even when the upload metadata differs', async () => {
		const played = track('Blue Hour', 'original-id');
		played.info.isrc = 'US-AAA-26-00001';
		const otherUpload = track('another upload title', 'other-id');
		otherUpload.info.isrc = 'usaaa2600001';
		const player = makePlayer({ loadType: 'playlist', tracks: [otherUpload] });
		player.queue.previous.splice(0, player.queue.previous.length, played);
		expect(await fetchRelatedCandidate(container as never, player, track('another song', 'ref'))).toBeNull();
	});

	it('allows a removed, unplayed queued track to be recommended later', async () => {
		const waiting = track('waiting song', 'waiting-id');
		const player = makePlayer({ loadType: 'playlist', tracks: [waiting] });
		const reference = track('another song', 'ref');
		expect(await fetchRelatedCandidate(container as never, player, reference)).toBeNull();
		player.queue.tracks.splice(0);
		expect(await fetchRelatedCandidate(container as never, player, reference)).toBe(waiting);
	});

	it('does not permanently exclude an unplayed current track from a queue shift', async () => {
		const waiting = track('waiting song', 'waiting-id');
		const player = makePlayer({ loadType: 'playlist', tracks: [waiting] });
		player.queue.current = waiting;
		player.queue.tracks.splice(0);
		const reference = track('another song', 'ref');
		expect(await fetchRelatedCandidate(container as never, player, reference)).toBeNull();
		player.queue.current = null;
		expect(await fetchRelatedCandidate(container as never, player, reference)).toBe(waiting);
	});

	it.each([undefined, null, ['invalid', 123]])('accepts legacy or malformed saved history: %j', async (saved) => {
		const candidate = track('new song', 'new-id');
		const player = makePlayer({ loadType: 'playlist', tracks: [candidate] });
		player.relatedTrackHistory.restore(saved);
		expect(await fetchRelatedCandidate(container as never, player, track('another song', 'ref'))).toBe(candidate);
	});

	it('retains session exclusions through real queue truncation and player serialization', async () => {
		const manager = new LavalinkManager<CustomPlayer>({
			nodes: [{ id: 'test', host: 'localhost', port: 2333, authorization: 'test' }],
			sendToShard: () => undefined,
			client: { id: '123456789012345678' },
			playerClass: CustomPlayer
		});
		const original = manager.createPlayer({ guildId: '123456789012345679', voiceChannelId: '123456789012345680', node: 'test' });
		const played = track('first song', 'first-id');
		original.relatedTrackHistory.remember(played);
		original.queue.previous.push(...Array.from({ length: 25 }, (_, i) => track(`later song ${i}`, `later-${i}`)), played);
		await original.queue.utils.save();
		expect(original.queue.previous).toHaveLength(25);
		expect(original.queue.previous).not.toContain(played);

		const restored = makePlayer({ loadType: 'playlist', tracks: [played] });
		restored.relatedTrackHistory.restore(JSON.parse(JSON.stringify(original.toJSON().relatedTrackHistory)));
		expect(await fetchRelatedCandidate(container as never, restored, track('another song', 'ref'))).toBeNull();
		const nextSession = makePlayer({ loadType: 'playlist', tracks: [played] });
		expect(await fetchRelatedCandidate(container as never, nextSession, track('another song', 'ref'))).toBe(played);
	});

	it('returns null on error or empty search results', async () => {
		const reference = track('abcd', 'ref', 100_000);
		expect(await fetchRelatedCandidate(container as never, makePlayer({ loadType: 'empty', tracks: [] }), reference)).toBeNull();

		const errorPlayer = {
			relatedTrackHistory: new RelatedTrackHistory(),
			node: {
				search: vi.fn(async () => {
					throw new Error('node down');
				})
			},
			queue: { current: null, previous: [], tracks: [] }
		} as unknown as Parameters<typeof fetchRelatedCandidate>[1];
		expect(await fetchRelatedCandidate(container as never, errorPlayer, reference)).toBeNull();
	});
});

describe('autoPlayRelated transition gate', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	function gatePlayer(transitionState: Record<string, unknown> = {}, previous: unknown[] = []) {
		return {
			guildId: 'g',
			repeatMode: 'off',
			transitionState,
			queue: { current: null, tracks: [], previous }
		} as unknown as CustomPlayer;
	}

	it('skips right after a preheated slot was consumed', async () => {
		await autoPlayRelated(container as never, gatePlayer({ preloadConsumedAt: Date.now() }), track('Current', 'current-id'));
		expect(container.guildPlayback.getRelated).not.toHaveBeenCalled();
	});

	it('runs normally outside the confirm window', async () => {
		await autoPlayRelated(container as never, gatePlayer({ preloadConsumedAt: Date.now() - 60_000 }), track('Current', 'current-id'));
		expect(container.guildPlayback.getRelated).toHaveBeenCalled();
	});

	it('safely handles null lastPlayedTrack when no reference track is available in queue', async () => {
		const player = gatePlayer();
		await expect(autoPlayRelated(container as never, player, null)).resolves.not.toThrow();
		expect(container.guildPlayback.getRelated).not.toHaveBeenCalled();
	});

	it('falls back to player.queue.previous[0] when lastPlayedTrack is null', async () => {
		const prev = track('Previous', 'prev-id');
		const player = gatePlayer({}, [prev]);
		await autoPlayRelated(container as never, player, null);
		expect(container.guildPlayback.getRelated).toHaveBeenCalled();
	});
});

describe('queueRelatedUpfront with 자동 믹스 (gapless=false)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(container.guildPlayback.getRelated).mockResolvedValue(true);
		vi.mocked(container.guildMixer.getMixerSettings).mockResolvedValue({
			silenceSkip: false,
			crossfadeEnabled: true,
			automixEnabled: true
		});
	});

	function createPlayerWithCandidate(recommendedTrack: Track) {
		const currentTrack = track('abcd', 'ref-1', 100_000);
		const tracks: Track[] = [];
		const player = {
			guildId: 'g-upfront',
			playing: true,
			repeatMode: 'off',
			transitionState: { stopByCommand: false },
			currentEpoch: 1,
			mixerRuntime: {
				pending: new Map(),
				lastTargetUid: null,
				invalidateTimer: null
			},
			relatedTrackHistory: new RelatedTrackHistory(),
			node: {
				search: vi.fn(async () => ({
					loadType: 'playlist',
					tracks: [recommendedTrack]
				}))
			},
			queue: {
				current: currentTrack,
				previous: [] as Track[],
				tracks,
				add: vi.fn(async (t: Track) => {
					tracks.push(t);
				})
			}
		};
		return { player, currentTrack };
	}

	it('gapless=false, crossfade=true, automix=true이고 빈 큐일 때 추천곡을 큐에 추가하고 예열한다', async () => {
		const recommended = track('abce', 'rec-1', 200_000);
		const { player, currentTrack } = createPlayerWithCandidate(recommended);

		const added = await queueRelatedUpfront(container as never, player as never, currentTrack);

		expect(added).toBe(recommended);
		expect(player.queue.tracks).toHaveLength(1);
		expect(player.queue.tracks[0]).toBe(recommended);
		expect(container.playerNotifier.updateSoon).toHaveBeenCalledExactlyOnceWith(player);
		expect(container.mixerService.preloadUpcoming).toHaveBeenCalledWith(player);
	});

	it('같은 조건에서 handleMixerNeedNext 호출 시 추천곡으로 비어있지 않게 arm한다', async () => {
		const recommended = track('abce', 'rec-1', 200_000);
		const { player, currentTrack } = createPlayerWithCandidate(recommended);

		await queueRelatedUpfront(container as never, player as never, currentTrack);
		await handleMixerNeedNext(container as never, player as never, {
			remainingMs: 2000,
			currentTrackEncoded: currentTrack.encoded!
		});

		expect(container.mixerService.arm).toHaveBeenCalledWith(
			player,
			expect.objectContaining({
				isEmpty: false,
				encodedTrack: recommended.encoded
			}),
			expect.any(String)
		);
	});

	it('유저 곡이 추천곡 뒤에 추가된 뒤에도 removeStaleRelatedTracks가 앞쪽 추천곡까지 모두 제거한다', async () => {
		const { removeStaleRelatedTracks } = await import('./autoPlayRelated.ts');
		const rec1 = { ...track('rec-1', 'rec-1'), requester: { id: RELATED_TRACK_REQUESTER_ID, username: null } };
		const rec2 = { ...track('rec-2', 'rec-2'), requester: { id: RELATED_TRACK_REQUESTER_ID, username: null } };
		const rec3 = { ...track('rec-3', 'rec-3'), requester: { id: RELATED_TRACK_REQUESTER_ID, username: null } };
		const user1 = { ...track('user-1', 'user-1'), requester: { id: 'user-1', username: 'u' } };
		const user2 = { ...track('user-2', 'user-2'), requester: { id: 'user-2', username: 'u' } };
		const tracks = [rec1, rec2, user1, rec3, user2];
		const player = {
			guildId: 'g-1',
			queue: {
				tracks,
				splice: vi.fn(async (start: number, count: number) => tracks.splice(start, count))
			}
		} as unknown as Parameters<typeof removeStaleRelatedTracks>[1];

		const removed = await removeStaleRelatedTracks(container as never, player);

		expect(removed).toBe(3);
		expect(tracks).toEqual([user1, user2]);
	});

	it('검색 중 관련곡 설정이 꺼지거나 반복 모드가 켜지면 추천곡을 큐에 추가하지 않는다', async () => {
		const recommended = track('abce', 'rec-2', 200_000);
		const { player, currentTrack } = createPlayerWithCandidate(recommended);
		vi.mocked(container.guildPlayback.getRelated).mockResolvedValueOnce(true).mockResolvedValueOnce(false);

		const added = await queueRelatedUpfront(container as never, player as never, currentTrack);

		expect(added).toBeNull();
		expect(player.queue.tracks).toHaveLength(0);
	});
});

describe('addManualRecommendation (/음악 추천)', () => {
	const requester = { id: 'user-1', username: 'user' };

	function setup(candidates: Track[]) {
		const current = track('현재 곡', 'ref-1');
		const tracks: Track[] = [];
		const player = {
			guildId: 'g-manual',
			playing: true,
			transitionState: { stopByCommand: false },
			relatedTrackHistory: new RelatedTrackHistory(),
			node: { search: vi.fn(async () => ({ loadType: 'playlist', tracks: candidates })) },
			queue: { current: current as Track | null, previous: [] as Track[], tracks }
		};
		const enqueue = vi.fn(async (picked: Track[]) => {
			tracks.push(...picked);
		});
		const run = (count: number) => addManualRecommendation(container as never, player as never, current, count, { requester, enqueue });
		return { player, enqueue, run };
	}

	it('추천한 곡을 명령을 쓴 사람의 신청곡으로 넣어 대기열에 보이게 한다', async () => {
		const { player, enqueue, run } = setup([track('추천 하나', 'rec-1'), track('추천 둘', 'rec-2')]);

		const added = await run(2);

		expect(added.map((entry) => entry.info.identifier).sort()).toEqual(['rec-1', 'rec-2']);
		expect(enqueue).toHaveBeenCalledOnce();
		expect(getUserQueuedTracks(player as never)).toHaveLength(2);
		expect(added.every((entry) => (entry.requester as { id: string }).id === 'user-1')).toBe(true);
	});

	it('추천을 찾는 사이 정지했거나 다른 곡으로 넘어갔으면 넣지 않는다', async () => {
		const stopped = setup([track('추천', 'rec-1')]);
		stopped.player.transitionState.stopByCommand = true;
		await expect(stopped.run(1)).resolves.toEqual([]);
		expect(stopped.enqueue).not.toHaveBeenCalled();

		const moved = setup([track('추천', 'rec-1')]);
		moved.player.queue.current = track('다음 곡', 'other');
		await expect(moved.run(1)).resolves.toEqual([]);
		expect(moved.enqueue).not.toHaveBeenCalled();
	});

	it('찾은 추천이 없으면 대기열을 건드리지 않는다', async () => {
		const { enqueue, run } = setup([]);
		await expect(run(3)).resolves.toEqual([]);
		expect(enqueue).not.toHaveBeenCalled();
	});
});
