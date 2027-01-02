import { afterEach, describe, expect, it, vi } from 'vitest';
import { LavalinkManager, type Track } from 'lavalink-client';
import { Logger, type ILogObj } from 'tslog';
import { AudioService } from '../../application/audioService.ts';
import { CustomPlayer } from '../player/customPlayer.ts';
import { MIXER_IDLE_CARRIER_ID } from './idleCarrier.ts';
import { NodeHandler } from './nodeHandler.ts';

const GUILD_ID = '1';

const serverTrack = (identifier: string) => ({
	encoded: `enc-${identifier}`,
	info: { identifier, title: identifier, author: 'a', length: 60_000, isStream: false, isSeekable: true, position: 0, uri: null, sourceName: 's' },
	pluginInfo: {},
	userData: {}
});

const trackStart = (identifier: string) => ({ op: 'event', type: 'TrackStartEvent', guildId: GUILD_ID, track: serverTrack(identifier) });

/** Uses the real lavalink-client: the library, not the handler, decides which node events exist. */
function setup() {
	const manager = new LavalinkManager<CustomPlayer>({
		nodes: [{ id: 'main', host: 'localhost', port: 2333, authorization: 'test' }],
		client: { id: '2' },
		autoSkip: false,
		playerClass: CustomPlayer,
		sendToShard: () => undefined
	});
	manager.initiated = true;
	const node = manager.nodeManager.nodes.get('main')!;
	node.sessionId = 'session';
	const patches: { path: string; body: { track?: { encoded?: string } } }[] = [];
	vi.spyOn(node, 'request').mockImplementation((async (path: string, modify?: (options: Record<string, unknown>) => void) => {
		const options: Record<string, unknown> = { path, headers: {} };
		modify?.(options);
		if (options.method === 'PATCH') patches.push({ path: String(options.path), body: JSON.parse(String(options.body)) });
		return { guildId: GUILD_ID, paused: false, state: {}, track: serverTrack(MIXER_IDLE_CARRIER_ID) };
	}) as never);

	const logger = new Logger<ILogObj>({ type: 'hidden' });
	const handler = new NodeHandler({ audio: manager, logger } as never, manager.nodeManager);
	const player = manager.createPlayer({ guildId: GUILD_ID, voiceChannelId: '3', node: 'main' });
	const audio = new AudioService({
		logger,
		guildService: {} as never,
		getAudio: () => manager,
		getClient: () => ({}) as never,
		getMixerService: () =>
			({ getOverlapTrackIdentifier: () => null, isOverlapActive: () => false, primeForPlay: async () => undefined }) as never,
		lavalink: { logger } as never
	});
	const receive = (payload: unknown) => (node as unknown as { handleEvent(payload: unknown): Promise<void> }).handleEvent(payload);
	return { manager, node, handler, player, audio, patches, receive };
}

afterEach(() => vi.restoreAllMocks());

describe('mixer 무음 캐리어 (TTS 단독 재생)', () => {
	it('캐리어가 시작돼도 재생 중인 곡으로 보지 않는다', async () => {
		const { player, node, receive } = setup();
		await receive(trackStart(MIXER_IDLE_CARRIER_ID));
		expect(player.playing).toBe(false);
		expect(player.queue.current).toBeNull();
		expect((await node.fetchPlayer(GUILD_ID)) as { track: unknown }).toMatchObject({ track: null });
	});

	it('캐리어가 도는 동안 신청한 곡은 대기열에 머물지 않고 바로 재생한다', async () => {
		const { player, audio, patches, receive } = setup();
		await receive(trackStart(MIXER_IDLE_CARRIER_ID));

		const { wasIdle } = await audio.enqueueTrack(player, serverTrack('song') as unknown as Track);
		await audio.ensurePlayback(player);

		expect(wasIdle).toBe(true);
		expect(patches).toHaveLength(1);
		expect(patches[0].body.track?.encoded).toBe('enc-song');
		expect(patches[0].path).not.toContain('noReplace=true');
		expect(player.queue.tracks).toHaveLength(0);
	});

	it('일반 곡의 시작 이벤트는 그대로 처리한다', async () => {
		const { player, receive } = setup();
		await receive(trackStart('song'));
		expect(player.playing).toBe(true);
	});
});
