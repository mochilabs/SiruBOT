import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NodeHandler, guardNodeEvents, MIXER_IDLE_CARRIER_ID } from './nodeHandler.ts';
import { RelatedTrackHistory } from '../player/relatedTrackHistory.ts';
import type { Track } from 'lavalink-client';

const { getSubLogger, reportNodeEvent } = vi.hoisted(() => ({ getSubLogger: vi.fn(), reportNodeEvent: vi.fn() }));
const stubLogger = { trace: vi.fn(), debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };

const container: Record<string, any> = { logger: { getSubLogger }, playbackReporter: { reportNodeEvent } };

function makeHandler() {
	const nodeManager = { on: vi.fn(), nodes: new Map() };
	return new NodeHandler(container as never, nodeManager as never) as unknown as { [key: string]: any };
}

const NOW = new Date('2026-10-14T12:00:00Z').getTime();

describe('estimatePosition (crash-restore freshness)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(NOW);
		getSubLogger.mockReturnValue(stubLogger);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('returns 0 when there is no usable base position', () => {
		const handler = makeHandler();
		expect(handler.sessionRestore.estimatePosition({ position: 0, lastPosition: 0, lastPositionChange: NOW, savedAt: NOW })).toBe(0);
	});

	it('returns 0 when no timestamp is available to extrapolate from', () => {
		const handler = makeHandler();
		expect(handler.sessionRestore.estimatePosition({ position: 60_000, lastPosition: 60_000 })).toBe(0);
	});

	it('extrapolates the position by the elapsed time since the last known state', () => {
		const handler = makeHandler();
		const saved = { position: 60_000, lastPosition: 60_000, lastPositionChange: NOW - 10_000, savedAt: NOW - 10_000 };
		expect(handler.sessionRestore.estimatePosition(saved, 0)).toBe(70_000);
	});

	it('prefers lastPosition and lastPositionChange over position/savedAt', () => {
		const handler = makeHandler();
		const saved = { position: 1_000, lastPosition: 60_000, lastPositionChange: NOW - 30_000, savedAt: NOW - 600_000 };
		expect(handler.sessionRestore.estimatePosition(saved, 0)).toBe(90_000);
	});

	it('clamps a saved timestamp in the future back to the base position', () => {
		const handler = makeHandler();
		const saved = { position: 60_000, lastPosition: 60_000, lastPositionChange: NOW + 5_000, savedAt: NOW + 5_000 };
		expect(handler.sessionRestore.estimatePosition(saved, 0)).toBe(60_000);
	});

	it('stops counting once Discord would have dropped the voice, however long the bot was away', () => {
		const handler = makeHandler();
		const sevenHoursAgo = NOW - 7 * 60 * 60 * 1000;
		const saved = { position: 60_000, lastPosition: 60_000, lastPositionChange: sevenHoursAgo, savedAt: sevenHoursAgo };
		expect(handler.sessionRestore.estimatePosition(saved, 0)).toBe(150_000);
	});
});

describe('node event reporting (상태 페이지 최근 오류)', () => {
	beforeEach(() => {
		getSubLogger.mockReturnValue(stubLogger);
		reportNodeEvent.mockClear();
		Object.assign(container, {
			audio: {
				players: { filter: () => ({ values: () => ({ toArray: () => [] }) }) },
				nodeManager: { leastUsedNodes: () => [] }
			}
		});
	});

	it('reports node disconnect with the close reason', () => {
		const handler = makeHandler();
		handler.handleNodeDisconnect({ id: 'main', options: { id: 'main' } }, { code: 1006, reason: 'closed' });
		expect(reportNodeEvent).toHaveBeenCalledWith('main', 'node_disconnect', 'closed');
	});

	it('falls back to the close code when there is no reason text', () => {
		const handler = makeHandler();
		handler.handleNodeDisconnect({ id: 'main', options: { id: 'main' } }, { code: 1006 });
		expect(reportNodeEvent).toHaveBeenCalledWith('main', 'node_disconnect', 'code 1006');
	});

	it('reports node errors with the error message', () => {
		const handler = makeHandler();
		handler.handleNodeError({ id: 'main', options: { id: 'main' } }, new Error('boom'), {});
		expect(reportNodeEvent).toHaveBeenCalledWith('main', 'node_error', 'boom');
	});
});

describe('node migration (노드 끊김 → 다른 노드로 이전)', () => {
	function setup(hadMixer: boolean) {
		const player = { guildId: 'g1', node: { id: 'dead' }, changeNode: vi.fn().mockResolvedValue('alive') };
		const mixerService = {
			hasMixerFilter: vi.fn().mockReturnValue(hadMixer),
			markFiltersStale: vi.fn(),
			ensureMixerFilter: vi.fn().mockResolvedValue(undefined),
			rebuildMixerChain: vi.fn().mockResolvedValue(undefined),
			reset: vi.fn().mockResolvedValue(undefined)
		};
		Object.assign(container, {
			mixerService,
			audio: {
				players: { filter: () => ({ values: () => ({ toArray: () => [player] }) }) },
				nodeManager: { leastUsedNodes: () => [{ id: 'alive' }] }
			}
		});
		return { player, mixerService };
	}

	beforeEach(() => getSubLogger.mockReturnValue(stubLogger));

	it('믹서를 쓰던 플레이어는 이전 뒤 체인을 재구성한다(필터 재전송 + seek)', async () => {
		const { player, mixerService } = setup(true);
		makeHandler().handleNodeDisconnect({ id: 'dead', options: { id: 'dead' } }, { code: 1006 });
		await vi.waitFor(() => expect(mixerService.reset).toHaveBeenCalled());
		expect(player.changeNode).toHaveBeenCalled();
		expect(mixerService.rebuildMixerChain).toHaveBeenCalledWith(player);
		expect(mixerService.ensureMixerFilter).not.toHaveBeenCalled();
	});

	it('믹서 필터가 없던 플레이어는 seek 없이 필터만 보장한다', async () => {
		const { player, mixerService } = setup(false);
		makeHandler().handleNodeDisconnect({ id: 'dead', options: { id: 'dead' } }, { code: 1006 });
		await vi.waitFor(() => expect(mixerService.reset).toHaveBeenCalled());
		expect(mixerService.ensureMixerFilter).toHaveBeenCalledWith(player);
		expect(mixerService.rebuildMixerChain).not.toHaveBeenCalled();
	});
});

describe('mixer op handling (raw + error)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		getSubLogger.mockReturnValue(stubLogger);
		reportNodeEvent.mockClear();
		stubLogger.debug.mockClear();
		stubLogger.error.mockClear();
		Object.assign(container, {
			mixerService: { observeMixerEvent: vi.fn() }
		});
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('mixer op를 MixerService에 넘기고 ready 복구는 돌리지 않는다', () => {
		const handler = makeHandler();
		const payload = { op: 'mixer', type: 'overlapEnd', reason: 'aborted', guildId: '123' };
		handler.handleNodeRaw({ id: 'main', options: { id: 'main' }, sessionId: 's1' }, payload);

		expect(container.mixerService.observeMixerEvent).toHaveBeenCalledWith(payload);
		expect(handler.sessionRestore.restoreTimers.size).toBe(0);
	});

	it('다른 노드로 옮긴 플레이어의 옛 노드 mixer op는 무시한다', () => {
		Object.assign(container, { audio: { getPlayer: () => ({ node: { id: 'other' } }) } });
		makeHandler().handleNodeRaw(
			{ id: 'main', options: { id: 'main' }, sessionId: 's1' },
			{ op: 'mixer', type: 'MixerAdvancedEvent', guildId: '123' }
		);
		expect(container.mixerService.observeMixerEvent).not.toHaveBeenCalled();
	});

	it('ready op는 여전히 세션 복구 타이머를 건다', () => {
		const handler = makeHandler();
		handler.handleNodeRaw({ id: 'main', options: { id: 'main' }, sessionId: 's1' }, { op: 'ready', resumed: true });

		expect(container.mixerService.observeMixerEvent).not.toHaveBeenCalled();
		expect(handler.sessionRestore.restoreTimers.size).toBe(1);
	});

	it('lavalink-client가 모르는 mixer op 오류는 debug로만 남긴다', () => {
		const handler = makeHandler();
		handler.handleNodeError({ id: 'main', options: { id: 'main' } }, new Error('Unexpected op "mixer" with data'), { op: 'mixer' });

		expect(stubLogger.debug).toHaveBeenCalled();
		expect(stubLogger.error).not.toHaveBeenCalled();
		expect(reportNodeEvent).not.toHaveBeenCalled();
	});
});

describe('handleReadyOp (ready op → 엔진 위임)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		getSubLogger.mockReturnValue(stubLogger);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('다음 턴에 세션을 저장하고 resume을 연장한 뒤 fresh 복구를 트리거한다', async () => {
		const handler = makeHandler();
		const engine = handler.sessionRestore;
		const saveNodeSession = vi.fn(async () => undefined);
		const restoreFreshSession = vi.fn(async () => undefined);
		engine.saveNodeSession = saveNodeSession;
		engine.restoreFreshSession = restoreFreshSession;
		const updateSession = vi.fn().mockResolvedValue(undefined);
		const node = { id: 'main', sessionId: 's2', options: { id: 'main' }, updateSession };

		engine.handleReadyOp(node, true);

		expect(saveNodeSession).not.toHaveBeenCalled();
		expect(engine.restoreTimers.size).toBe(1);

		await vi.advanceTimersByTimeAsync(0);

		expect(saveNodeSession).toHaveBeenCalledWith(node);
		expect(updateSession).toHaveBeenCalledWith(true, 300);
		expect(restoreFreshSession).toHaveBeenCalledWith(node);
		expect(engine.restoreTimers.size).toBe(0);
	});

	it('이전 세션을 이어(resumed=true) 쓰면 fresh 복구는 하지 않는다', async () => {
		const handler = makeHandler();
		const engine = handler.sessionRestore;
		const restoreFreshSession = vi.fn(async () => undefined);
		engine.restoreFreshSession = restoreFreshSession;

		engine.handleReadyOp({ id: 'main', sessionId: 's2', options: { id: 'main' }, updateSession: vi.fn().mockResolvedValue(undefined) }, false);
		await vi.advanceTimersByTimeAsync(0);

		expect(restoreFreshSession).not.toHaveBeenCalled();
	});
});

describe('mixer reconcile after restore (재시작 뒤 예열 슬롯 복구)', () => {
	beforeEach(() => {
		getSubLogger.mockReturnValue(stubLogger);
		reportNodeEvent.mockClear();
	});

	it.each([true, false])('restores session song exclusions before connecting (resume=%s)', async (restoreFilters) => {
		const handler = makeHandler();
		const history = new RelatedTrackHistory();
		const played: Track = {
			encoded: 'played',
			pluginInfo: {},
			info: {
				identifier: 'played-id',
				title: 'Played',
				author: 'Siru',
				duration: 100_000,
				sourceName: 'youtube',
				uri: 'https://youtube.com/watch?v=played-id',
				artworkUrl: null,
				isrc: null,
				isStream: false,
				isSeekable: true
			}
		};
		history.remember(played);
		const restoredHistory = new RelatedTrackHistory();
		const player = {
			relatedTrackHistory: restoredHistory,
			connect: vi.fn(async () => expect(restoredHistory.has(played)).toBe(true)),
			queue: { utils: { sync: vi.fn(async () => undefined) } },
			filterManager: { data: {} }
		};
		Object.assign(container, { audio: { createPlayer: vi.fn(() => player) } });
		await handler.sessionRestore.recreateSavedPlayer(
			{ id: 'main' },
			'g1',
			{ options: {}, relatedTrackHistory: history.toJSON(), filters: {} },
			{ restoreFilters }
		);
		expect(player.connect).toHaveBeenCalledOnce();
	});

	it('기존 플레이어도 resume 시 저장된 믹서 설정을 복원한다', async () => {
		const handler = makeHandler();
		const player = { guildId: 'g1' };
		const ensureMixerFilter = vi.fn().mockResolvedValue(undefined);
		const playerSaver = { get: vi.fn() };
		Object.assign(container, { audio: { players: new Map([['g1', player]]) }, mixerService: { ensureMixerFilter } });
		await handler.sessionRestore.resumeSinglePlayer({}, { guildId: 'g1' }, playerSaver, NOW);
		expect(ensureMixerFilter).toHaveBeenCalledWith(player);
		expect(playerSaver.get).not.toHaveBeenCalled();
	});

	it('session resume 복구가 끝나면 mixer 상태를 서버와 맞춘다', async () => {
		const handler = makeHandler();
		const createdPlayer: Record<string, unknown> & {
			queue: { current: null };
			paused: boolean;
			playing: boolean;
			lastPosition: number;
			lastPositionChange: number;
			ping: Record<string, unknown>;
			currentEpoch?: number;
		} = { queue: { current: null }, paused: false, playing: false, lastPosition: 0, lastPositionChange: 0, ping: {} };
		handler.sessionRestore.recreateSavedPlayer = vi.fn().mockResolvedValue(createdPlayer);
		const reset = vi.fn().mockResolvedValue(undefined);
		Object.assign(container, {
			audio: {
				players: new Map(),
				options: {},
				utils: { buildTrack: vi.fn().mockReturnValue({ info: { identifier: 'a' }, requester: {} }) }
			},
			client: { user: { id: 'bot' } },
			mixerService: { reset }
		});

		const node = { options: { id: 'main' } };
		const lavalinkPlayer = {
			guildId: 'g1',
			state: { time: NOW, position: 10_000, connected: true, ping: 1 },
			volume: 100,
			paused: false,
			track: { encoded: 'x' }
		};
		const playerSaver = { get: vi.fn().mockResolvedValue({ options: {} }), delete: vi.fn() };

		await handler.sessionRestore.resumeSinglePlayer(node, lavalinkPlayer, playerSaver, NOW);

		expect(reset).toHaveBeenCalledTimes(1);
		expect(reset).toHaveBeenCalledWith(createdPlayer, createdPlayer.currentEpoch);
	});

	it('resume 복구에서 reset이 실패해도 복구 자체는 완료된다', async () => {
		const handler = makeHandler();
		const createdPlayer: Record<string, unknown> & {
			queue: { current: null };
			paused: boolean;
			playing: boolean;
			lastPosition: number;
			lastPositionChange: number;
			ping: Record<string, unknown>;
			currentEpoch?: number;
		} = { queue: { current: null }, paused: false, playing: false, lastPosition: 0, lastPositionChange: 0, ping: {} };
		handler.sessionRestore.recreateSavedPlayer = vi.fn().mockResolvedValue(createdPlayer);
		const reset = vi.fn().mockRejectedValue(new Error('mixer unreachable'));
		Object.assign(container, {
			audio: {
				players: new Map(),
				options: {},
				utils: { buildTrack: vi.fn().mockReturnValue({ info: { identifier: 'a' }, requester: {} }) }
			},
			client: { user: { id: 'bot' } },
			mixerService: { reset }
		});

		const node = { options: { id: 'main' } };
		const lavalinkPlayer = {
			guildId: 'g1',
			state: { time: NOW, position: 10_000, connected: true, ping: 1 },
			volume: 100,
			paused: false,
			track: null
		};
		const playerSaver = { get: vi.fn().mockResolvedValue({ options: {} }), delete: vi.fn() };

		await expect(handler.sessionRestore.resumeSinglePlayer(node, lavalinkPlayer, playerSaver, NOW)).resolves.toBeUndefined();
		expect(reset).toHaveBeenCalledTimes(1);
	});

	it('fresh 복구가 끝나면 mixer 상태를 서버와 맞춘다', async () => {
		const handler = makeHandler();
		const createdPlayer = {
			queue: { current: { info: { duration: 100_000 } } },
			play: vi.fn().mockResolvedValue(null),
			seek: vi.fn().mockResolvedValue(null),
			pause: vi.fn().mockResolvedValue(null),
			destroy: vi.fn(),
			filterManager: { data: {}, equalizerBands: [] },
			currentEpoch: 11
		};
		handler.sessionRestore.recreateSavedPlayer = vi.fn().mockResolvedValue(createdPlayer);
		const reset = vi.fn().mockResolvedValue(undefined);
		Object.assign(container, {
			mixerService: {
				reset,
				markFiltersStale: vi.fn(),
				enableMixerFilter: vi.fn().mockResolvedValue(null),
				pushCrossfadeConfig: vi.fn().mockResolvedValue(null)
			},
			redisStore: { getPlayerSaver: vi.fn() }
		});

		const saved = { paused: false, position: 50_000, lastPosition: 50_000, lastPositionChange: NOW - 1_000, savedAt: NOW - 1_000 };

		await handler.sessionRestore.restoreFreshPlayer({ options: { id: 'main' } }, 'g1', saved);

		expect(createdPlayer.play).toHaveBeenCalledWith({
			noReplace: false,
			position: 50_000,
			paused: false
		});
		expect(reset).toHaveBeenCalledTimes(1);
		expect(reset).toHaveBeenCalledWith(createdPlayer, createdPlayer.currentEpoch);
	});

	it('fresh 복구 시 recreateSavedPlayer에 resetVoiceState 옵션을 전달한다', async () => {
		const handler = makeHandler();
		const createdPlayer = {
			queue: { current: { info: { duration: 100_000 } } },
			play: vi.fn().mockResolvedValue(null),
			seek: vi.fn().mockResolvedValue(null),
			pause: vi.fn().mockResolvedValue(null),
			destroy: vi.fn(),
			filterManager: { data: {}, equalizerBands: [] },
			currentEpoch: 11
		};
		handler.sessionRestore.recreateSavedPlayer = vi.fn().mockResolvedValue(createdPlayer);
		Object.assign(container, {
			mixerService: {
				reset: vi.fn().mockResolvedValue(undefined),
				markFiltersStale: vi.fn(),
				enableMixerFilter: vi.fn().mockResolvedValue(null),
				pushCrossfadeConfig: vi.fn().mockResolvedValue(null)
			},
			redisStore: { getPlayerSaver: vi.fn() }
		});
		const saved = { paused: false, position: 0, lastPosition: 0, lastPositionChange: NOW, savedAt: NOW };

		await handler.sessionRestore.restoreFreshPlayer({ options: { id: 'main' } }, 'g1', saved, { resetVoiceState: true });

		expect(handler.sessionRestore.recreateSavedPlayer).toHaveBeenCalledWith({ options: { id: 'main' } }, 'g1', saved, { resetVoiceState: true });

		await handler.sessionRestore.restoreFreshPlayer({ options: { id: 'main' } }, 'g1', saved);
		expect(handler.sessionRestore.recreateSavedPlayer).toHaveBeenLastCalledWith({ options: { id: 'main' } }, 'g1', saved, {
			resetVoiceState: false
		});
	});
});

describe('restoreFreshSession (샤드 소유 필터 · 병렬 복구)', () => {
	const SHARD1_GUILD = String(1n << 22n);
	const SHARD0_GUILD = String(2n << 22n);

	beforeEach(() => {
		getSubLogger.mockReturnValue(stubLogger);
	});

	afterEach(() => {
		(container as unknown as Record<string, unknown>).shardInfo = undefined;
	});

	it('다른 샤드(레플리카) 소유 길드는 복구 후보에서 제외한다', async () => {
		const handler = makeHandler();
		const restoreFreshGuild = vi.fn(async (_node: unknown, guildId: string) => {
			void guildId;
		});
		handler.sessionRestore.restoreFreshGuild = restoreFreshGuild;
		Object.assign(container, {
			shardInfo: { shardIds: [0], shardCount: 2 },
			client: { guilds: { cache: new Map([[SHARD0_GUILD, { available: true }]]) } },
			redisStore: { getPlayerSaver: () => ({ listGuildIds: async () => [SHARD0_GUILD, SHARD1_GUILD] }) }
		});

		await handler.sessionRestore.restoreFreshSession({ options: { id: 'main' } });

		expect(restoreFreshGuild).toHaveBeenCalledTimes(1);
		expect(restoreFreshGuild.mock.calls[0][1]).toBe(SHARD0_GUILD);
	});

	it('샤드 정보가 없으면(단일 인스턴스) 모든 길드를 후보로 남긴다', async () => {
		const handler = makeHandler();
		const restoreFreshGuild = vi.fn(async (_node: unknown, guildId: string) => {
			void guildId;
		});
		handler.sessionRestore.restoreFreshGuild = restoreFreshGuild;
		Object.assign(container, {
			shardInfo: undefined,
			client: { guilds: { cache: new Map([[SHARD0_GUILD, { available: true }]]) } },
			redisStore: { getPlayerSaver: () => ({ listGuildIds: async () => [SHARD0_GUILD, SHARD1_GUILD] }) }
		});

		await handler.sessionRestore.restoreFreshSession({ options: { id: 'main' } });

		expect(restoreFreshGuild).toHaveBeenCalledTimes(2);
	});
});

describe('fresh 복구 신선도 판정 (세션 시작 시점 기준)', () => {
	const SIX_HOURS = 6 * 60 * 60 * 1000;

	beforeEach(() => {
		getSubLogger.mockReturnValue(stubLogger);
		Object.assign(container, { audio: { players: new Map() } });
	});

	function stubRestore(handler: ReturnType<typeof makeHandler>) {
		handler.sessionRestore.isVoiceChannelOccupied = vi.fn(async () => true);
		handler.sessionRestore.restoreFreshPlayer = vi.fn(async () => undefined);
		handler.sessionRestore.discardSavedPlayer = vi.fn(async () => undefined);
	}

	it('복구가 세션 시작 뒤로 밀려도 신선도는 세션 시작 시점으로 판정한다', async () => {
		const handler = makeHandler();
		stubRestore(handler);
		const now = Date.now();
		const sessionStartedAt = now - 70 * 60_000;
		const savedAt = sessionStartedAt - (SIX_HOURS - 5 * 60_000);
		const playerSaver = { get: vi.fn(async () => ({ savedAt, voiceChannelId: 'vc-1' })), delete: vi.fn() };

		await handler.sessionRestore.restoreFreshGuild(
			{ options: { id: 'main' } },
			'g1',
			playerSaver as never,
			sessionStartedAt,
			Promise.resolve(true)
		);

		expect(handler.sessionRestore.discardSavedPlayer).not.toHaveBeenCalled();
		expect(handler.sessionRestore.restoreFreshPlayer).toHaveBeenCalled();
	});

	it('세션 시작 시점에도 이미 6h를 넘긴 기록은 폐기한다', async () => {
		const handler = makeHandler();
		stubRestore(handler);
		const sessionStartedAt = Date.now();
		const savedAt = sessionStartedAt - SIX_HOURS - 1;
		const playerSaver = { get: vi.fn(async () => ({ savedAt, voiceChannelId: 'vc-1' })), delete: vi.fn() };

		await handler.sessionRestore.restoreFreshGuild(
			{ options: { id: 'main' } },
			'g1',
			playerSaver as never,
			sessionStartedAt,
			Promise.resolve(true)
		);

		expect(handler.sessionRestore.discardSavedPlayer).toHaveBeenCalled();
		expect(handler.sessionRestore.restoreFreshPlayer).not.toHaveBeenCalled();
	});

	it('길드 캐시가 안 오면 기록을 지우지 않고 다음 재시작으로 넘긴다', async () => {
		const handler = makeHandler();
		stubRestore(handler);
		const sessionStartedAt = Date.now();
		const playerSaver = { get: vi.fn(async () => ({ savedAt: sessionStartedAt, voiceChannelId: 'vc-1' })), delete: vi.fn() };

		await handler.sessionRestore.restoreFreshGuild(
			{ options: { id: 'main' } },
			'g1',
			playerSaver as never,
			sessionStartedAt,
			Promise.resolve(false)
		);

		expect(handler.sessionRestore.restoreFreshPlayer).not.toHaveBeenCalled();
		expect(handler.sessionRestore.discardSavedPlayer).not.toHaveBeenCalled();
		expect(playerSaver.delete).not.toHaveBeenCalled();
	});
});

describe('guardNodeEvents (mixer 무음 캐리어)', () => {
	function makeNode() {
		const handleEvent = vi.fn().mockResolvedValue(undefined);
		const node = { handleEvent } as never as { handleEvent: (payload: unknown) => Promise<void> };
		guardNodeEvents(node as never);
		return { node, handleEvent };
	}

	it('캐리어의 Track* 이벤트는 라이브러리로 넘기지 않는다', async () => {
		const { node, handleEvent } = makeNode();
		for (const type of ['TrackStartEvent', 'TrackEndEvent', 'TrackStuckEvent', 'TrackExceptionEvent']) {
			await node.handleEvent({ type, guildId: '1', track: { info: { identifier: MIXER_IDLE_CARRIER_ID } } });
		}
		expect(handleEvent).not.toHaveBeenCalled();
	});

	it('fetchPlayer 결과에서 캐리어 트랙을 숨긴다', async () => {
		const fetchPlayer = vi.fn().mockResolvedValue({ guildId: '1', paused: false, track: { info: { identifier: MIXER_IDLE_CARRIER_ID } } });
		const node = { handleEvent: vi.fn(), fetchPlayer } as never as { fetchPlayer: (guildId: string) => Promise<{ track: unknown }> };
		guardNodeEvents(node as never);
		expect((await node.fetchPlayer('1')).track).toBeNull();
	});

	it('fetchPlayer는 일반 트랙을 그대로 돌려준다', async () => {
		const player = { guildId: '1', paused: false, track: { info: { identifier: 'abc' } } };
		const node = { handleEvent: vi.fn(), fetchPlayer: vi.fn().mockResolvedValue(player) } as never as {
			fetchPlayer: (guildId: string) => Promise<unknown>;
		};
		guardNodeEvents(node as never);
		expect(await node.fetchPlayer('1')).toBe(player);
	});

	it('다른 노드로 옮긴 플레이어의 옛 노드 이벤트는 넘기지 않는다', async () => {
		const handleEvent = vi.fn().mockResolvedValue(undefined);
		const players: Record<string, unknown> = { moved: { node: { id: 'other' } }, here: { node: { id: 'main' } } };
		const node = { id: 'main', handleEvent, _LManager: { getPlayer: (guildId: string) => players[guildId] } } as never as {
			handleEvent: (payload: unknown) => Promise<void>;
		};
		guardNodeEvents(node as never);

		await node.handleEvent({ type: 'TrackEndEvent', guildId: 'moved', track: { info: { identifier: 'abc' } } });
		await node.handleEvent({ type: 'WebSocketClosedEvent', guildId: 'moved' });
		expect(handleEvent).not.toHaveBeenCalled();

		await node.handleEvent({ type: 'TrackEndEvent', guildId: 'here', track: { info: { identifier: 'abc' } } });
		expect(handleEvent).toHaveBeenCalledOnce();
	});

	it('일반 트랙과 다른 이벤트는 그대로 통과시킨다', async () => {
		const { node, handleEvent } = makeNode();
		await node.handleEvent({ type: 'TrackStartEvent', guildId: '1', track: { info: { identifier: 'abc' } } });
		await node.handleEvent({ type: 'WebSocketClosedEvent', guildId: '1' });
		expect(handleEvent).toHaveBeenCalledTimes(2);
	});
});
