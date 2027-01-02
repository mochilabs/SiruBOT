import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setConfigForTesting } from '../../../../lib/config.ts';
import { makeTestConfig } from '../../../../lib/config.testing.ts';
import { container, ListenerStore } from '@sapphire/framework';
import { ChannelType, GatewayDispatchEvents, type GatewayDispatchPayload } from 'discord.js';
import { DefaultQueueStore, LavalinkManager, type Track } from 'lavalink-client';
import { Logger, type ILogObj } from 'tslog';
import { CustomPlayer } from '../player/customPlayer.ts';
import { RawEvent } from '../../discord/listeners/raw.ts';
import { SessionRestoreEngine } from './sessionRestore.ts';
import { NodeHandler } from './nodeHandler.ts';
import { PlayerHandler } from './playerHandler.ts';

const BOT_ID = '123456789012345678';
const GUILD_ID = '123456789012345679';
const VOICE_ID = '123456789012345680';

function voiceState(channelId: string | null, userId = BOT_ID): GatewayDispatchPayload {
	return {
		op: 0,
		s: 1,
		t: GatewayDispatchEvents.VoiceStateUpdate,
		d: {
			guild_id: GUILD_ID,
			user_id: userId,
			channel_id: channelId,
			session_id: 'discord-session',
			deaf: false,
			mute: false,
			self_deaf: true,
			self_mute: false,
			self_video: false,
			request_to_speak_timestamp: null,
			suppress: false
		}
	};
}

function track(identifier: string): Track {
	return {
		encoded: `encoded-${identifier}`,
		pluginInfo: {},
		info: {
			identifier,
			title: identifier,
			author: 'Siru',
			duration: 100_000,
			artworkUrl: null,
			uri: `https://youtube.com/watch?v=${identifier}`,
			sourceName: 'youtube',
			isSeekable: true,
			isStream: false,
			isrc: null
		}
	};
}

function setup(destroyPlayer = true) {
	const voice: { channelId: string | null } = { channelId: VOICE_ID };
	const sends: { channelId: string | null; player: CustomPlayer | undefined }[] = [];
	const queueStore = new DefaultQueueStore();
	queueStore.set(GUILD_ID, { current: null, previous: [], tracks: [] });
	const manager = new LavalinkManager<CustomPlayer>({
		nodes: [{ id: 'main', host: 'localhost', port: 2333, authorization: 'test' }],
		client: { id: BOT_ID },
		playerClass: CustomPlayer,
		playerOptions: { onDisconnect: { destroyPlayer, autoReconnect: true } },
		queueOptions: { queueStore },
		sendToShard: (_guildId, payload) => {
			sends.push({ channelId: payload.d.channel_id, player: manager.getPlayer(GUILD_ID) });
		}
	});
	manager.initiated = true;
	const node = manager.nodeManager.nodes.get('main');
	if (!node) throw new Error('Missing test node');
	node.sessionId = 'fresh-session';
	vi.spyOn(node, 'fetchStats').mockResolvedValue({ uptime: 0 } as never);
	const updatePlayer = vi.spyOn(node, 'updatePlayer').mockResolvedValue({
		guildId: GUILD_ID,
		volume: 100,
		paused: false,
		voice: { token: 'test', endpoint: 'localhost', sessionId: 'discord-session' },
		filters: {},
		state: { time: Date.now(), position: 0, connected: true, ping: 1 }
	});
	const logger = new Logger<ILogObj>({ type: 'hidden' });
	Object.assign(container, {
		audio: manager,
		logger,
		playbackReporter: { post: vi.fn(), reportNodeEvent: vi.fn() },
		client: { user: { id: BOT_ID }, guilds: { cache: new Map([[GUILD_ID, { available: true, members: { me: { voice } } }]]) } },
		mixerService: {
			markFiltersStale: vi.fn(),
			enableMixerFilter: vi.fn(async () => undefined),
			pushCrossfadeConfig: vi.fn(async () => undefined),
			reset: vi.fn(async () => undefined),
			reconcileAfterResume: vi.fn(async () => undefined)
		}
	});
	const raw = new RawEvent({ name: 'raw', path: import.meta.filename, root: process.cwd(), store: new ListenerStore() });
	const original = manager.createPlayer({ guildId: GUILD_ID, voiceChannelId: VOICE_ID, node: 'main' });
	const saved = { ...original.toJSON(), savedAt: Date.now() };
	manager.deletePlayer(GUILD_ID);
	const engine = new SessionRestoreEngine(container as never, logger);
	const restore = () => engine.recreateSavedPlayer(node, GUILD_ID, saved, { resetVoiceState: true });
	return { voice, sends, manager, node, raw, saved, engine, restore, queueStore, updatePlayer };
}

beforeEach(() => setConfigForTesting(makeTestConfig()));
afterEach(() => setConfigForTesting(null));

describe('fresh restore voice reconnect', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => {
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	it.each([true, false])('creates a player, leaves and reconnects once (destroyPlayer=%s)', async (destroyPlayer) => {
		const { voice, sends, manager, raw, restore, queueStore } = setup(destroyPlayer);
		const current = track('current');
		const next = track('next');
		queueStore.set(GUILD_ID, { current, tracks: [next], previous: [] });
		const restoring = restore();
		await vi.advanceTimersByTimeAsync(0);

		expect(sends.map((send) => send.channelId)).toEqual([null]);
		expect(sends[0].player).toBeInstanceOf(CustomPlayer);
		raw.run(voiceState(null));
		voice.channelId = null;
		await vi.advanceTimersByTimeAsync(100);
		const restored = await restoring;

		expect(sends.map((send) => send.channelId)).toEqual([null, VOICE_ID]);
		expect(manager.getPlayer(GUILD_ID)).toBe(restored);
		expect(restored.queue.current).toEqual(current);
		expect(restored.queue.tracks).toEqual([next]);
		expect(restored.resettingVoice).toBe(false);
	});

	it('does not reconnect if Discord never acknowledges the leave', async () => {
		const { sends, restore, raw, manager, queueStore } = setup();
		const current = track('current');
		queueStore.set(GUILD_ID, { current, tracks: [], previous: [] });
		const restoring = restore().catch((error: unknown) => error);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(await restoring).toMatchObject({ message: expect.stringContaining('voice leave not confirmed') });
		expect(sends.map((send) => send.channelId)).toEqual([null]);
		await raw.run(voiceState(null));
		expect(manager.getPlayer(GUILD_ID)).toBeUndefined();
		expect(queueStore.get(GUILD_ID)).toMatchObject({ current });
	});

	it('restores the queue, position, pause and filters only after reconnecting', async () => {
		const { engine, node, saved, voice, sends, manager, raw, queueStore, updatePlayer } = setup();
		const current = track('current');
		queueStore.set(GUILD_ID, { current, tracks: [track('next')], previous: [] });
		saved.lastPosition = 25_000;
		saved.lastPositionChange = Date.now();
		saved.paused = true;
		saved.filters.volume = 0.5;
		const restoring = engine.restoreFreshPlayer(node, GUILD_ID, saved, { resetVoiceState: true });
		await vi.advanceTimersByTimeAsync(0);
		expect(updatePlayer).not.toHaveBeenCalled();

		raw.run(voiceState(null));
		voice.channelId = null;
		await vi.advanceTimersByTimeAsync(100);
		await restoring;

		expect(sends.map((send) => send.channelId)).toEqual([null, VOICE_ID]);
		expect(updatePlayer).toHaveBeenCalledWith({
			guildId: GUILD_ID,
			noReplace: false,
			playerOptions: expect.objectContaining({ track: expect.objectContaining({ encoded: current.encoded }), position: 25_000, paused: true })
		});
		expect(manager.getPlayer(GUILD_ID)?.filterManager.data.volume).toBe(0.5);
	});

	it('disconnects the new player even if the cached Discord voice state is already empty', async () => {
		const { voice, sends, restore } = setup();
		voice.channelId = null;
		await restore();
		expect(sends.map((send) => send.channelId)).toEqual([null, VOICE_ID]);
	});

	it('propagates a failed disconnect without reconnecting', async () => {
		const { manager, restore } = setup();
		manager.options.sendToShard = vi.fn(() => {
			throw new Error('shard offline');
		});
		await expect(restore()).rejects.toThrow('shard offline');
		expect(manager.options.sendToShard).toHaveBeenCalledOnce();
	});

	it('keeps automatic reconnect enabled for ordinary disconnects', async () => {
		const { manager, raw, sends } = setup(false);
		manager.createPlayer({ guildId: GUILD_ID, voiceChannelId: VOICE_ID, node: 'main' });
		raw.run(voiceState(null));
		await vi.advanceTimersByTimeAsync(0);
		expect(sends.map((send) => send.channelId)).toEqual([VOICE_ID]);
	});

	it('continues forwarding other members leaving during a voice reset', async () => {
		const { manager, raw, sends } = setup();
		const player = manager.createPlayer({ guildId: GUILD_ID, voiceChannelId: VOICE_ID, node: 'main' });
		player.resettingVoice = true;
		const onLeave = vi.fn();
		manager.on('playerVoiceLeave', onLeave);
		raw.run(voiceState(null, 'other-user'));
		await vi.advanceTimersByTimeAsync(0);
		expect(onLeave).toHaveBeenCalledWith(player, 'other-user');
		expect(sends).toEqual([]);
	});

	it('forwards the new Discord voice handshake after reconnecting', async () => {
		const { manager, raw, updatePlayer } = setup();
		manager.createPlayer({ guildId: GUILD_ID, voiceChannelId: VOICE_ID, node: 'main' });
		await raw.run(voiceState(VOICE_ID));
		await raw.run({
			op: 0,
			s: 2,
			t: GatewayDispatchEvents.VoiceServerUpdate,
			d: { guild_id: GUILD_ID, endpoint: 'voice.example.test', token: 'new-token' }
		});
		expect(updatePlayer).toHaveBeenCalledWith({
			guildId: GUILD_ID,
			playerOptions: { voice: { sessionId: 'discord-session', channelId: VOICE_ID, endpoint: 'voice.example.test', token: 'new-token' } }
		});
	});

	it('recovers an orphan even when its shared node object already has the new session id', async () => {
		const { manager, node, saved, voice, raw, queueStore, updatePlayer } = setup();
		queueStore.set(GUILD_ID, { current: track('current'), tracks: [track('next')], previous: [] });
		const handler = new NodeHandler(container as never, manager.nodeManager);
		const orphan = manager.createPlayer({ guildId: GUILD_ID, voiceChannelId: VOICE_ID, node: 'main' });
		vi.spyOn(manager.nodeManager, 'leastUsedNodes').mockReturnValue([]);
		manager.nodeManager.emit('disconnect', node, { code: 1006, reason: 'offline' });
		vi.spyOn(node, 'connected', 'get').mockReturnValue(true);
		node.sessionId = 'new-session';
		const playerSaver = { listGuildIds: async () => [GUILD_ID], get: vi.fn(async () => saved), delete: vi.fn() };
		Object.assign(container, { redisStore: { getPlayerSaver: () => playerSaver } });
		vi.spyOn(handler.sessionRestore, 'isVoiceChannelOccupied').mockResolvedValue(true);

		const restoring = handler.sessionRestore.restoreFreshSession(node);
		await vi.advanceTimersByTimeAsync(0);
		raw.run(voiceState(null));
		voice.channelId = null;
		await vi.advanceTimersByTimeAsync(100);
		await restoring;

		expect(manager.getPlayer(GUILD_ID)).not.toBe(orphan);
		expect(manager.getPlayer(GUILD_ID)?.queue.current?.encoded).toBe('encoded-current');
		expect(updatePlayer).toHaveBeenCalledWith(expect.objectContaining({ playerOptions: expect.objectContaining({ track: expect.any(Object) }) }));
		expect(playerSaver.delete).not.toHaveBeenCalled();
		handler.cleanup();
	});

	it('does not replace a healthy player on a repeated fresh session restore', async () => {
		const { manager, node, saved } = setup();
		const handler = new NodeHandler(container as never, manager.nodeManager);
		const player = manager.createPlayer({ guildId: GUILD_ID, voiceChannelId: VOICE_ID, node: 'main' });
		vi.spyOn(node, 'connected', 'get').mockReturnValue(true);
		Object.assign(container, { redisStore: { getPlayerSaver: () => ({ listGuildIds: async () => [GUILD_ID], get: async () => saved }) } });
		await handler.sessionRestore.restoreFreshSession(node);
		expect(manager.getPlayer(GUILD_ID)).toBe(player);
		handler.cleanup();
	});
	it('does not reset voice state on bot restart fresh restore when there is no orphan player', async () => {
		const { manager, node, saved, queueStore, sends } = setup();
		queueStore.set(GUILD_ID, { current: track('current'), tracks: [], previous: [] });
		const handler = new NodeHandler(container as never, manager.nodeManager);
		vi.spyOn(node, 'connected', 'get').mockReturnValue(true);
		node.sessionId = 'new-session';
		Object.assign(container, { redisStore: { getPlayerSaver: () => ({ listGuildIds: async () => [GUILD_ID], get: async () => saved }) } });
		vi.spyOn(handler.sessionRestore, 'isVoiceChannelOccupied').mockResolvedValue(true);

		expect(manager.players.size).toBe(0);

		await handler.sessionRestore.restoreFreshSession(node);

		expect(sends.map((s) => s.channelId)).toEqual([VOICE_ID]);
		expect(manager.getPlayer(GUILD_ID)).toBeDefined();
		expect(manager.getPlayer(GUILD_ID)?.voiceChannelId).toBe(VOICE_ID);
		handler.cleanup();
	});

	it.each([true, false])('restores only players whose migration did not succeed (succeeded=%s)', async (migrationSucceeded) => {
		const { manager, node, saved, voice, raw, queueStore, sends } = setup();
		queueStore.set(GUILD_ID, { current: track('current'), tracks: [], previous: [] });
		const handler = new NodeHandler(container as never, manager.nodeManager);
		const player = manager.createPlayer({ guildId: GUILD_ID, voiceChannelId: VOICE_ID, node: 'main' });
		const target = manager.nodeManager.createNode({ id: 'other', host: 'localhost', port: 2334, authorization: 'test' });
		if (!target) throw new Error('Missing migration node');
		vi.spyOn(target, 'connected', 'get').mockReturnValue(true);
		vi.spyOn(manager.nodeManager, 'leastUsedNodes').mockReturnValue([target]);
		vi.spyOn(player, 'changeNode').mockImplementation(async () => {
			player.node = target;
			if (!migrationSucceeded) throw new Error('migration failed after switching the node reference');
			return target.id;
		});
		manager.nodeManager.emit('disconnect', node, { code: 1006, reason: 'offline' });
		await vi.advanceTimersByTimeAsync(0);
		vi.spyOn(node, 'connected', 'get').mockReturnValue(true);
		node.sessionId = 'new-session';
		Object.assign(container, { redisStore: { getPlayerSaver: () => ({ listGuildIds: async () => [GUILD_ID], get: async () => saved }) } });
		vi.spyOn(handler.sessionRestore, 'isVoiceChannelOccupied').mockResolvedValue(true);

		const restoring = handler.sessionRestore.restoreFreshSession(node);
		await vi.advanceTimersByTimeAsync(0);
		if (!migrationSucceeded) {
			await raw.run(voiceState(null));
			voice.channelId = null;
			await vi.advanceTimersByTimeAsync(100);
		}
		await restoring;

		if (migrationSucceeded) {
			expect(manager.getPlayer(GUILD_ID)).toBe(player);
			expect(sends).toEqual([]);
		} else {
			expect(manager.getPlayer(GUILD_ID)).not.toBe(player);
			expect(manager.getPlayer(GUILD_ID)?.node).toBe(node);
			expect(sends.at(-1)?.channelId).toBe(VOICE_ID);
		}
		handler.cleanup();
	});
});

describe('resume of a player the client still holds', () => {
	afterEach(() => vi.restoreAllMocks());

	const serverPlayer = (paused: boolean, withTrack = true) =>
		({
			guildId: GUILD_ID,
			track: withTrack ? track('current') : undefined,
			volume: 100,
			paused,
			voice: { token: 'test', endpoint: 'localhost', sessionId: 'discord-session' },
			filters: {},
			state: { time: Date.now(), position: 30_000, connected: true, ping: 1 }
		}) as never;

	it.each([
		{ paused: false, withTrack: true, playing: true },
		{ paused: true, withTrack: true, playing: false },
		{ paused: false, withTrack: false, playing: false }
	])('restores playing=$playing from the resumed server state (paused=$paused, track=$withTrack)', async ({ paused, withTrack, playing }) => {
		const { manager, node, engine } = setup();
		Object.assign(container.mixerService, { ensureMixerFilter: vi.fn(async () => undefined) });
		const player = manager.createPlayer({ guildId: GUILD_ID, voiceChannelId: VOICE_ID, node: 'main' });
		// lavalink-client drops playing to false when the node socket closes.
		player.playing = false;
		player.paused = false;

		await engine.resumeSinglePlayer(node, serverPlayer(paused, withTrack), { delete: vi.fn() } as never, Date.now());

		expect(manager.getPlayer(GUILD_ID)).toBe(player);
		expect(player.playing).toBe(playing);
		expect(player.paused).toBe(paused);
	});
});

describe('resume of a node whose players moved away', () => {
	afterEach(() => vi.restoreAllMocks());

	function setupMoved() {
		const base = setup();
		const other = base.manager.nodeManager.createNode({ id: 'other', host: 'localhost', port: 2334, authorization: 'test' })!;
		const player = base.manager.createPlayer({ guildId: GUILD_ID, voiceChannelId: VOICE_ID, node: 'main' });
		player.playing = true;
		const playerSaver = { get: vi.fn(async () => base.saved), delete: vi.fn(async () => undefined), listGuildIds: vi.fn(async () => []) };
		Object.assign(container, { redisStore: { getPlayerSaver: () => playerSaver } });
		Object.assign(container.mixerService, { ensureMixerFilter: vi.fn(async () => undefined) });
		const destroyOnMain = vi.spyOn(base.node, 'destroyPlayer').mockResolvedValue(undefined as never);
		const destroyOnOther = vi.spyOn(other, 'destroyPlayer').mockResolvedValue(undefined as never);
		const left = (connected: boolean) =>
			[
				{
					guildId: GUILD_ID,
					track: track('current'),
					volume: 100,
					paused: true,
					filters: {},
					state: { time: Date.now(), position: 1, connected }
				}
			] as never;
		const resume = (connected: boolean) =>
			base.engine.handleResumedPlayers(base.node, { resumed: true, sessionId: 's', op: 'ready' }, left(connected));
		return { ...base, other, player, playerSaver, destroyOnMain, destroyOnOther, resume };
	}

	it.each([true, false])('destroys the server player left behind and keeps the saved copy (connected=%s)', async (connected) => {
		const { manager, other, player, playerSaver, destroyOnMain, resume } = setupMoved();
		player.node = other;

		await resume(connected);

		expect(destroyOnMain).toHaveBeenCalledExactlyOnceWith(GUILD_ID);
		expect(playerSaver.delete).not.toHaveBeenCalled();
		expect(manager.getPlayer(GUILD_ID)).toBe(player);
		expect(player.node).toBe(other);
		expect(player.playing).toBe(true);
	});

	it('takes the player back when its migration had failed', async () => {
		const { node, other, engine, player, destroyOnMain, destroyOnOther, resume } = setupMoved();
		engine.markOrphanPlayers([player]);
		player.node = other;

		await resume(true);

		expect(destroyOnMain).not.toHaveBeenCalled();
		expect(destroyOnOther).toHaveBeenCalledExactlyOnceWith(GUILD_ID);
		expect(player.node).toBe(node);
		expect(player.paused).toBe(true);
	});
});

describe('resume whose player list could not be fetched', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => {
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	function setupEmpty(savedNodeId = 'main') {
		const base = setup();
		const playerSaver = {
			listGuildIds: vi.fn(async () => [GUILD_ID]),
			get: vi.fn(async () => ({ ...base.saved, nodeId: savedNodeId })),
			delete: vi.fn(async () => undefined)
		};
		Object.assign(container, { redisStore: { getPlayerSaver: () => playerSaver } });
		const fetchAll = vi.spyOn(base.node, 'fetchAllPlayers');
		const resumeSingle = vi.spyOn(base.engine, 'resumeSinglePlayer').mockResolvedValue(undefined);
		const restoreFresh = vi.spyOn(base.engine, 'restoreFreshGuild').mockResolvedValue(undefined);
		const resume = async () => {
			const running = base.engine.handleResumedPlayers(base.node, { resumed: true, sessionId: 's', op: 'ready' }, []);
			await vi.advanceTimersByTimeAsync(30_000);
			await running;
		};
		return { ...base, fetchAll, resumeSingle, restoreFresh, resume };
	}

	it('asks again and resumes the players it finds', async () => {
		const { fetchAll, resumeSingle, restoreFresh, resume } = setupEmpty();
		const serverPlayer = { guildId: GUILD_ID, track: track('current'), paused: false, volume: 100, state: { time: Date.now(), connected: true } };
		fetchAll.mockRejectedValueOnce(new Error('rest down')).mockResolvedValue([serverPlayer] as never);

		await resume();

		expect(fetchAll).toHaveBeenCalledTimes(2);
		expect(resumeSingle).toHaveBeenCalledOnce();
		expect(restoreFresh).not.toHaveBeenCalled();
	});

	it('restores from the saved copies when the list never arrives', async () => {
		const { node, fetchAll, restoreFresh, resume } = setupEmpty();
		fetchAll.mockRejectedValue(new Error('rest down'));

		await resume();

		expect(restoreFresh).toHaveBeenCalledOnce();
		expect(restoreFresh.mock.calls[0]!.slice(0, 2)).toEqual([node, GUILD_ID]);
	});

	it('does not touch players saved on another node', async () => {
		const { fetchAll, restoreFresh, resume } = setupEmpty('other');
		await resume();
		expect(fetchAll).not.toHaveBeenCalled();
		expect(restoreFresh).not.toHaveBeenCalled();
	});

	it('accepts an empty list the server confirms', async () => {
		const { fetchAll, restoreFresh, resume } = setupEmpty();
		fetchAll.mockResolvedValue([] as never);
		await resume();
		expect(restoreFresh).not.toHaveBeenCalled();
	});
});

describe('resume of a saved player after a bot restart', () => {
	afterEach(() => vi.restoreAllMocks());

	async function resumeWith(serverTrack: Track, queue: { current: Track; tracks: Track[] }, voiceLost?: { occupied: boolean }) {
		const { manager, node, engine, queueStore, saved, sends } = setup();
		const destroyPlayer = vi.spyOn(node, 'destroyPlayer').mockResolvedValue(undefined as never);
		const discard = vi.spyOn(engine, 'discardSavedPlayer').mockResolvedValue();
		vi.spyOn(engine, 'isVoiceChannelOccupied').mockResolvedValue(voiceLost?.occupied ?? false);
		await queueStore.set(GUILD_ID, { ...queue, previous: [] });
		Object.assign(container.mixerService, { ensureMixerFilter: vi.fn(async () => undefined), getState: vi.fn(async () => null) });
		const lavalinkPlayer = {
			guildId: GUILD_ID,
			track: serverTrack,
			volume: 100,
			paused: false,
			voice: { token: 'test', endpoint: 'localhost', sessionId: 'discord-session' },
			filters: {},
			state: { time: Date.now(), position: 30_000, connected: !voiceLost, ping: 1 }
		};
		const playerSaver = { get: vi.fn(async () => saved), delete: vi.fn() };
		Object.assign(container, {
			redisStore: { getQueueStore: () => ({ get: async () => queueStore.get(GUILD_ID) }), getPlayerSaver: () => playerSaver }
		});
		const resumed = { resumed: true, sessionId: 'fresh-session', op: 'ready' } as const;
		await engine.handleResumedPlayers(node, resumed, [lavalinkPlayer as never]);
		const player = manager.getPlayer(GUILD_ID);
		if (!player) return { gone: true, destroyed: destroyPlayer.mock.calls.length, discarded: discard.mock.calls.length };
		expect(player.position).toBeGreaterThanOrEqual(30_000);
		expect(sends.map((send) => send.channelId)).toEqual([VOICE_ID]);
		const restored = player.queue;
		return {
			current: restored.current?.info.identifier,
			tracks: restored.tracks.map((entry) => entry.info?.identifier),
			previous: restored.previous.map((entry) => entry.info.identifier)
		};
	}

	it('keeps the whole queue when the current song is queued again later', async () => {
		await expect(resumeWith(track('a'), { current: track('a'), tracks: [track('b'), track('c'), track('a'), track('d')] })).resolves.toEqual({
			current: 'a',
			tracks: ['b', 'c', 'a', 'd'],
			previous: []
		});
	});

	it('moves to the song the server advanced to while the bot was away', async () => {
		await expect(resumeWith(track('b'), { current: track('a'), tracks: [track('b'), track('c')] })).resolves.toEqual({
			current: 'b',
			tracks: ['c'],
			previous: ['a']
		});
	});

	it('does not drop the songs in front of the one the server is playing', async () => {
		await expect(resumeWith(track('c'), { current: track('a'), tracks: [track('b'), track('c'), track('d')] })).resolves.toEqual({
			current: 'c',
			tracks: ['b', 'd'],
			previous: ['a']
		});
	});

	it('rejoins and keeps the position when voice dropped while the bot was away', async () => {
		await expect(resumeWith(track('a'), { current: track('a'), tracks: [track('b')] }, { occupied: true })).resolves.toEqual({
			current: 'a',
			tracks: ['b'],
			previous: []
		});
	});

	it('removes the player when voice dropped and nobody is in the channel', async () => {
		await expect(resumeWith(track('a'), { current: track('a'), tracks: [] }, { occupied: false })).resolves.toEqual({
			gone: true,
			destroyed: 1,
			discarded: 1
		});
	});
});

describe('restore before the guilds have arrived', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => {
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	/** discord.js lists a guild as unavailable from READY on, and fills it in when GUILD_CREATE arrives. */
	function arrange() {
		const env = setup();
		const guild = { available: false, members: { me: { voice: env.voice } }, listeners: 0 };
		const channel = {
			type: ChannelType.GuildVoice,
			members: {
				some: (test: (member: unknown) => boolean) =>
					Array(guild.listeners)
						.fill({ user: { bot: false } })
						.some(test)
			}
		};
		const cache = new Map([[GUILD_ID, guild]]);
		const playerSaver = { listGuildIds: async () => [GUILD_ID], get: vi.fn(async () => env.saved), delete: vi.fn(async () => undefined) };
		const deleteQueue = vi.fn(async () => undefined);
		Object.assign(container, {
			client: { user: { id: BOT_ID }, guilds: { cache }, channels: { cache: new Map(), fetch: async () => channel } },
			redisStore: { getPlayerSaver: () => playerSaver, getQueueStore: () => ({ delete: deleteQueue, get: async () => null }) }
		});
		Object.assign(container.mixerService, { ensureMixerFilter: vi.fn(async () => undefined), getState: vi.fn(async () => null) });
		const destroyPlayer = vi.spyOn(env.node, 'destroyPlayer').mockResolvedValue(undefined as never);
		const connected = vi.spyOn(env.node, 'connected', 'get').mockReturnValue(true);
		env.queueStore.set(GUILD_ID, { current: track('a'), tracks: [track('b')], previous: [] });
		const arrive = () => Object.assign(guild, { available: true, listeners: 1 });
		const serverPlayer = (identifier: string | null, connected = true) =>
			({
				guildId: GUILD_ID,
				track: identifier ? track(identifier) : null,
				volume: 100,
				paused: false,
				filters: {},
				state: { time: Date.now(), position: 30_000, connected, ping: 1 }
			}) as never;
		const resume = (player: never) => env.engine.handleResumedPlayers(env.node, { resumed: true, sessionId: 's', op: 'ready' }, [player]);
		return { ...env, cache, connected, playerSaver, deleteQueue, destroyPlayer, arrive, serverPlayer, resume };
	}

	it('waits for the voice members instead of throwing the saved player away', async () => {
		const { engine, node, manager, playerSaver, deleteQueue, arrive } = arrange();

		const restoring = engine.restoreFreshSession(node);
		await vi.advanceTimersByTimeAsync(2_000);
		expect(manager.getPlayer(GUILD_ID)).toBeUndefined();
		arrive();
		await vi.advanceTimersByTimeAsync(1_000);
		await restoring;

		expect(manager.getPlayer(GUILD_ID)?.queue.current?.info.identifier).toBe('a');
		expect(playerSaver.delete).not.toHaveBeenCalled();
		expect(deleteQueue).not.toHaveBeenCalled();
	});

	it('takes over a player whose voice dropped, with the song the server has by then', async () => {
		const { node, manager, playerSaver, destroyPlayer, arrive, serverPlayer, resume } = arrange();
		vi.spyOn(node, 'fetchPlayer').mockResolvedValue(serverPlayer('b', false));

		await resume(serverPlayer('a', false));
		expect(manager.getPlayer(GUILD_ID)).toBeUndefined();
		arrive();
		await vi.advanceTimersByTimeAsync(1_000);

		expect(manager.getPlayer(GUILD_ID)?.queue.current?.info.identifier).toBe('b');
		expect(playerSaver.delete).not.toHaveBeenCalled();
		expect(destroyPlayer).not.toHaveBeenCalled();
	});

	it('resumes from the listed player when asking again fails', async () => {
		const { node, manager, arrive, serverPlayer, resume } = arrange();
		vi.spyOn(node, 'fetchPlayer').mockRejectedValue(new Error('rest down'));

		await resume(serverPlayer('a'));
		arrive();
		await vi.advanceTimersByTimeAsync(1_000);

		expect(manager.getPlayer(GUILD_ID)?.queue.current?.info.identifier).toBe('a');
	});

	it.each([
		['the node is gone', (env: ReturnType<typeof arrange>) => void env.connected.mockReturnValue(false)],
		['the node has a new session', (env: ReturnType<typeof arrange>) => void (env.node.sessionId = 'another-session')]
	])('leaves the player to the next ready when %s', async (_name, breakNode) => {
		const env = arrange();
		vi.spyOn(env.node, 'fetchPlayer').mockRejectedValue(new Error('The node is not connected'));

		await env.resume(env.serverPlayer('a'));
		breakNode(env);
		env.arrive();
		await vi.advanceTimersByTimeAsync(1_000);

		expect(env.manager.getPlayer(GUILD_ID)).toBeUndefined();
		expect(env.playerSaver.delete).not.toHaveBeenCalled();
	});

	it('restores from the saved copy when the server no longer has the player', async () => {
		const { engine, node, arrive, serverPlayer, resume } = arrange();
		vi.spyOn(node, 'request').mockRejectedValue(new Error('Node Request resulted into an error, request-PATH: /x'));
		const restoreFresh = vi.spyOn(engine, 'restoreFreshGuild').mockResolvedValue(undefined);

		await resume(serverPlayer('a'));
		arrive();
		await vi.advanceTimersByTimeAsync(1_000);

		expect(restoreFresh.mock.calls[0]!.slice(0, 2)).toEqual([node, GUILD_ID]);
	});

	it('takes the player over once a guild is back from a long outage', async () => {
		const { node, manager, destroyPlayer, arrive, serverPlayer, resume } = arrange();
		vi.spyOn(node, 'fetchPlayer').mockImplementation(async () => serverPlayer('a'));

		await resume(serverPlayer('a'));
		await vi.advanceTimersByTimeAsync(400_000);
		expect(destroyPlayer).not.toHaveBeenCalled();
		arrive();
		await vi.advanceTimersByTimeAsync(6_000);

		expect(manager.getPlayer(GUILD_ID)?.queue.current?.info.identifier).toBe('a');
	});

	it('drops the player of a guild the bot has left', async () => {
		const { cache, playerSaver, destroyPlayer, serverPlayer, resume } = arrange();
		cache.clear();

		await resume(serverPlayer('a'));
		await vi.advanceTimersByTimeAsync(100_000);

		expect(destroyPlayer).toHaveBeenCalledOnce();
		expect(playerSaver.delete).toHaveBeenCalledOnce();
	});

	describe('when the server has no song left', () => {
		function arrangeStopped(lastPosition: number) {
			const env = arrange();
			Object.assign(env.saved, { lastPosition, lastPositionChange: Date.now() });
			const ended = vi.fn();
			env.manager.on('trackEnd', ended);
			const endedSongs = () => ended.mock.calls.map((call) => call[2].track.info.identifier);
			return { ...env, endedSongs };
		}

		it('moves on when the song had ended', async () => {
			const { manager, arrive, serverPlayer, resume, endedSongs } = arrangeStopped(99_000);
			arrive();

			await resume(serverPlayer(null));
			await vi.advanceTimersByTimeAsync(0);

			expect(endedSongs()).toEqual(['a']);
			expect(manager.getPlayer(GUILD_ID)?.queue.current?.info.identifier).toBe('b');
		});

		it('goes on from the saved position when Lavalink had dropped the song', async () => {
			const { arrive, serverPlayer, resume, endedSongs, updatePlayer } = arrangeStopped(40_000);
			arrive();

			await resume(serverPlayer(null, false));
			await vi.advanceTimersByTimeAsync(0);

			expect(endedSongs()).toEqual([]);
			expect(updatePlayer).toHaveBeenCalledWith(
				expect.objectContaining({
					playerOptions: expect.objectContaining({ track: expect.objectContaining({ encoded: 'encoded-a' }), position: 40_000 })
				})
			);
		});

		it('ends the song it last saw, not the saved one', async () => {
			const { node, queueStore, arrive, serverPlayer, resume, endedSongs } = arrangeStopped(40_000);
			queueStore.set(GUILD_ID, { current: track('a'), tracks: [track('b'), track('c')], previous: [] });
			vi.spyOn(node, 'fetchPlayer').mockResolvedValue(serverPlayer(null));

			await resume(serverPlayer('b'));
			arrive();
			await vi.advanceTimersByTimeAsync(1_000);

			expect(endedSongs()).toEqual(['b']);
		});

		it('leaves a song alone that someone started during the resume', async () => {
			const { manager, arrive, serverPlayer, resume, endedSongs } = arrangeStopped(99_000);
			arrive();
			Object.assign(container.mixerService, {
				reset: vi.fn(async () => {
					manager.getPlayer(GUILD_ID)!.queue.current = track('b');
				})
			});

			await resume(serverPlayer(null));
			await vi.advanceTimersByTimeAsync(0);

			expect(endedSongs()).toEqual([]);
		});
	});
});

describe('position of a fresh restore', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	function arrange() {
		const env = setup();
		env.queueStore.set(GUILD_ID, { current: track('current'), tracks: [], previous: [] });
		let record: any = { ...env.saved, lastPosition: 25_000, lastPositionChange: Date.now(), savedAt: Date.now() };
		Object.assign(container, {
			redisStore: {
				getPlayerSaver: () => ({
					set: async (player: CustomPlayer) => {
						if (!player.restoring) record = { ...player.toJSON(), savedAt: Date.now() };
					},
					get: async () => record,
					delete: async () => void (record = null)
				})
			},
			guildService: { getGuild: async () => ({ volume: 100, repeat: 'off' }) }
		});
		vi.spyOn(env.node, 'request').mockResolvedValue({} as never);
		new PlayerHandler(container as never, env.manager);
		return { ...env, restoreIt: () => env.engine.restoreFreshPlayer(env.node, GUILD_ID, record), record: () => record };
	}

	it('keeps the saved record when play() fails', async () => {
		const { restoreIt, record, updatePlayer } = arrange();
		updatePlayer.mockImplementation(async (data: any) => {
			if (data.playerOptions?.track) throw new Error('node died');
			return {} as never;
		});

		await expect(restoreIt()).rejects.toThrow('node died');
		await new Promise((resolve) => setImmediate(resolve));

		expect(record().lastPosition).toBe(25_000);
	});

	it('arms the restored position for trackStart and saves again', async () => {
		const { restoreIt, manager } = arrange();

		await restoreIt();

		const player = manager.getPlayer(GUILD_ID)!;
		expect(player.restoring).toBe(false);
		expect(player.mixerRuntime.armedStart).toEqual({ encoded: 'encoded-current', startMs: 25_000 });
	});

	it.each([
		['the server played on', -600_000, false, 30_000],
		['the server restarted since the save', -1_000, false, 10_000],
		['the server uptime is unknown', undefined, false, 10_000],
		['the player was paused', -600_000, true, 10_000]
	])('estimates when %s', (_name, startedOffset, paused, expected) => {
		vi.useFakeTimers({ now: 1_000_000 });
		const { engine } = setup();

		const position = engine.estimatePosition(
			{ lastPosition: 10_000, lastPositionChange: Date.now() - 20_000, paused },
			startedOffset === undefined ? undefined : Date.now() + startedOffset
		);

		expect(position).toBe(expected);
	});

	it('stops counting once Discord would have dropped the voice', () => {
		vi.useFakeTimers({ now: 1_000_000 });
		const { engine } = setup();

		expect(engine.estimatePosition({ lastPosition: 0, savedAt: Date.now() - 600_000 }, 0)).toBe(90_000);
	});

	it('reconnects with the session id the node has now', async () => {
		const { engine, node } = setup();
		node.options.sessionId = 'from-boot';

		await engine.saveNodeSession(node);

		expect(node.options.sessionId).toBe('fresh-session');
	});
});
