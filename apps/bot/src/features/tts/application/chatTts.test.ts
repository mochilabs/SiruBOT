import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatTtsService, preprocessTtsText, TTS_CLIP_MAX_CHARS, TTS_MERGE_WINDOW_MS, TTS_OVERLAY_QUEUE_MAX, TTS_SOLO_QUEUE_MAX } from './chatTts.ts';
import { TTS_CLIP_REQUESTER_ID, type CustomPlayer } from '../../music/index.ts';
import { setConfigForTesting } from '../../../lib/config.ts';
import { makeTestConfig } from '../../../lib/config.testing.ts';
import { getTtsConfig } from '../ttsConfig.ts';
import type { TtsStream } from './ttsService.ts';
import type { Message, User } from 'discord.js';
import type { Track } from 'lavalink-client';

const mocks = vi.hoisted(() => ({
	logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() },
	ttsService: { prepare: vi.fn() },
	mixerService: { getState: vi.fn(), announce: vi.fn(), clearAnnounceQueue: vi.fn() },
	audioService: { ensurePlayback: vi.fn(), getOrCreatePlayer: vi.fn(), connectPlayer: vi.fn() },
	guildPlayback: { getTtsDuck: vi.fn(), getTtsAnnounceMode: vi.fn() },
	guildChatPolicy: { getTtsSettings: vi.fn() },
	audio: { getPlayer: vi.fn() },
	ttsPronunciation: { apply: vi.fn() }
}));

const deps = {
	logger: mocks.logger,
	tts: { prepare: mocks.ttsService.prepare, isEnabled: () => getTtsConfig() !== null },
	pronunciation: mocks.ttsPronunciation,
	mixer: mocks.mixerService,
	playback: mocks.audioService,
	settings: {
		getTtsDuck: mocks.guildPlayback.getTtsDuck,
		getTtsAnnounceMode: mocks.guildPlayback.getTtsAnnounceMode,
		getTtsSettings: mocks.guildChatPolicy.getTtsSettings
	},
	getPlayer: (guildId: string) => mocks.audio.getPlayer(guildId)
};

function ttsTrack(encoded: string, title = 'x'): Track {
	return {
		encoded,
		info: { title, identifier: `https://tts.example/tts/stream/${encoded}` },
		requester: { id: TTS_CLIP_REQUESTER_ID, username: '채팅 TTS' }
	} as unknown as Track;
}

function musicTrack(encoded: string): Track {
	return { encoded, info: { title: '노래' }, requester: { id: 'user-9' } } as unknown as Track;
}

function makePlayer() {
	return {
		guildId: 'guild-1',
		queue: { current: null as unknown, tracks: [] as unknown[], previous: [] as unknown[], add: vi.fn() },
		playing: false,
		search: vi.fn(async () => ({ loadType: 'track', tracks: [ttsTrack('enc-search')] })),
		getData: vi.fn(() => undefined),
		setData: vi.fn(),
		transitionState: {
			confirmedNowPlaying: null,
			stopByCommand: false,
			lastStartedEncoded: null,
			preloadConsumedAt: null,
			serverConsumedTrack: null
		}
	} as unknown as CustomPlayer & {
		queue: { current: unknown; tracks: unknown[]; previous: unknown[]; add: ReturnType<typeof vi.fn> };
		search: ReturnType<typeof vi.fn>;
		getData: ReturnType<typeof vi.fn>;
		setData: ReturnType<typeof vi.fn>;
	};
}

function makeMessage(overrides: { id?: string; guildId?: string; channelId?: string; userId?: string; content?: string } = {}): Message<true> {
	return {
		id: overrides.id ?? 'm1',
		guildId: overrides.guildId ?? 'guild-1',
		channelId: overrides.channelId ?? 'channel-1',
		content: overrides.content ?? '안녕하세요',
		author: { id: overrides.userId ?? 'user-1', bot: false } as User,
		mentions: { members: new Map(), users: new Map(), roles: new Map(), channels: new Map() },
		webhookId: null
	} as unknown as Message<true>;
}

function stream(url: string, overrides: Partial<TtsStream> = {}): TtsStream {
	return {
		streamUrl: url,
		streamId: 'sid',
		expiresAt: Date.now() + 600_000,
		voiceId: 'voice-default',
		backend: 'edge',
		fallbackFrom: null,
		...overrides
	};
}

/** 비동기 체인(dispatch chain)을 비운다 — fake 타이머 여부에 맞춰 동작한다 */
async function flushAsync(): Promise<void> {
	if (vi.isFakeTimers()) {
		await vi.advanceTimersByTimeAsync(0);
		return;
	}
	await new Promise<void>((resolve) => setImmediate(resolve));
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((r) => {
		resolve = r;
	});
	return { promise, resolve };
}

const resolvers = { memberName: () => null, roleName: () => null, channelName: () => null };

beforeEach(() => {
	vi.clearAllMocks();
	mocks.mixerService.announce.mockResolvedValue({ guildId: 'guild-1', id: 1, position: 1, queueLength: 1 });
	mocks.mixerService.getState.mockResolvedValue({ announcementsQueued: 0 });
	mocks.audioService.ensurePlayback.mockResolvedValue(undefined);
	mocks.ttsService.prepare.mockImplementation(async (text: string) =>
		stream(`https://tts.example/tts/stream/${encodeURIComponent(text.slice(0, 8))}`)
	);
	mocks.ttsPronunciation.apply.mockImplementation(async (_guildId: string, text: string) => text);
	mocks.audio.getPlayer.mockReturnValue(undefined);
	mocks.guildPlayback.getTtsAnnounceMode.mockResolvedValue('sequential');
	mocks.mixerService.clearAnnounceQueue.mockResolvedValue(0);
});

afterEach(() => {
	setConfigForTesting(null);
	vi.useRealTimers();
});

describe('preprocessTtsText (명세 4.5 전처리 표)', () => {
	it('collapses newlines and repeated spaces', () => {
		expect(preprocessTtsText('안녕\n\n  하세요   반갑습니다', resolvers)).toBe('안녕 하세요 반갑습니다');
	});

	it('resolves user mentions to the nickname and falls back to 사용자', () => {
		const named = { ...resolvers, memberName: (id: string) => (id === '1' ? '철수' : null) };
		expect(preprocessTtsText('<@1> 안녕 <@!2>', named)).toBe('철수 안녕 사용자');
	});

	it('resolves role mentions and falls back to 역할', () => {
		const named = { ...resolvers, roleName: (id: string) => (id === '1' ? '관리자' : null) };
		expect(preprocessTtsText('<@&1> 분 <@&2> 소', named)).toBe('관리자 분 역할 소');
	});

	it('replaces @everyone and @here with 모두', () => {
		expect(preprocessTtsText('@everyone 다 모여 @here 지금', resolvers)).toBe('모두 다 모여 모두 지금');
	});

	it('keeps custom emoji names only', () => {
		expect(preprocessTtsText('<:party:123>와 <a:wave:456>', resolvers)).toBe('party와 wave');
	});

	it('keeps unicode emoji as-is', () => {
		expect(preprocessTtsText('안녕 👋 반가워 🎵', resolvers)).toBe('안녕 👋 반가워 🎵');
	});

	it('replaces URLs with 링크', () => {
		expect(preprocessTtsText('봐 https://example.com/a?b=1 과 www.example.com 도', resolvers)).toBe('봐 링크 과 링크 도');
	});

	it('strips inline code and code block markers but reads the content', () => {
		expect(preprocessTtsText('`const a` 은\n```\nconst b\n```\n다', resolvers)).toBe('const a 은 const b 다');
	});

	it('strips quote markers but reads the content', () => {
		expect(preprocessTtsText('> 인용문\n>>> 여러 줄 인용', resolvers)).toBe('인용문 여러 줄 인용');
	});

	it('strips spoiler markers but reads the content', () => {
		expect(preprocessTtsText('||스포일러|| 내용', resolvers)).toBe('스포일러 내용');
	});

	it('resolves channel mentions and falls back to 채널', () => {
		const named = { ...resolvers, channelName: (id: string) => (id === '1' ? '일반' : null) };
		expect(preprocessTtsText('<#1> 에서 <#2> 로', named)).toBe('일반 에서 채널 로');
	});

	it('returns empty for whitespace-only input', () => {
		expect(preprocessTtsText('   ', resolvers)).toBe('');
	});
});

describe('ChatTtsService — 자동 조인', () => {
	it('joins the voice channel once for concurrent calls and returns the player', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		mocks.audioService.getOrCreatePlayer.mockResolvedValue(player);
		mocks.audioService.connectPlayer.mockResolvedValue(undefined);

		const [a, b] = await Promise.all([
			service.ensureVoiceSession('guild-1', 'vc-1', 'text-1'),
			service.ensureVoiceSession('guild-1', 'vc-1', 'text-1')
		]);

		expect(a).toBe(player);
		expect(b).toBe(player);
		expect(mocks.audioService.getOrCreatePlayer).toHaveBeenCalledTimes(1);
		expect(mocks.audioService.getOrCreatePlayer).toHaveBeenCalledWith('guild-1', 'vc-1', 'text-1');
		expect(mocks.audioService.connectPlayer).toHaveBeenCalledWith(player);
	});

	it('returns null and allows a retry when the join fails', async () => {
		const service = new ChatTtsService(deps);
		mocks.audioService.getOrCreatePlayer.mockRejectedValueOnce(new Error('no permission'));

		expect(await service.ensureVoiceSession('guild-1', 'vc-1', 'text-1')).toBeNull();

		const player = makePlayer();
		mocks.audioService.getOrCreatePlayer.mockResolvedValue(player);
		expect(await service.ensureVoiceSession('guild-1', 'vc-1', 'text-1')).toBe(player);
	});

	it('연결에 실패하면 이번에 만든 플레이어를 정리해서 다음 입장 때 다시 시도할 수 있어요', async () => {
		const service = new ChatTtsService(deps);
		const player = { ...makePlayer(), connected: false, destroy: vi.fn().mockResolvedValue(undefined) };
		mocks.audio.getPlayer.mockReturnValueOnce(undefined).mockReturnValue(player);
		mocks.audioService.getOrCreatePlayer.mockResolvedValue(player);
		mocks.audioService.connectPlayer.mockRejectedValueOnce(new Error('timeout'));

		expect(await service.ensureVoiceSession('guild-1', 'vc-1', 'text-1')).toBeNull();
		expect(player.destroy).toHaveBeenCalledOnce();
	});

	it.each([
		['원래 있던 플레이어', true, []],
		['그사이 곡이 담긴 플레이어', false, [{}]]
	])('%s는 연결에 실패해도 없애지 않아요', async (_name, existed, tracks) => {
		const service = new ChatTtsService(deps);
		const base = makePlayer();
		const player = { ...base, connected: false, queue: { ...base.queue, tracks }, destroy: vi.fn().mockResolvedValue(undefined) };
		mocks.audio.getPlayer.mockReturnValueOnce(existed ? player : undefined).mockReturnValue(player);
		mocks.audioService.getOrCreatePlayer.mockResolvedValue(player);
		mocks.audioService.connectPlayer.mockRejectedValueOnce(new Error('timeout'));

		expect(await service.ensureVoiceSession('guild-1', 'vc-1', 'text-1')).toBeNull();
		expect(player.destroy).not.toHaveBeenCalled();
	});
});

describe('ChatTtsService — 병합 창·간격 (명세 4.4)', () => {
	it('prepares the first message immediately without a merge delay', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		mocks.audio.getPlayer.mockReturnValue(player);

		await service.handleMessage(makeMessage(), '첫 메시지');
		await flushAsync();

		expect(mocks.ttsService.prepare).toHaveBeenCalledWith('첫 메시지', {
			voiceId: undefined,
			guildId: 'guild-1',
			userId: 'user-1',
			idempotencyKey: 'msg-m1',
			prefetch: false
		});
	});

	it('merges messages arriving inside the 3s window into one clip', async () => {
		vi.useFakeTimers();
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		mocks.audio.getPlayer.mockReturnValue(player);

		await service.handleMessage(makeMessage(), '첫 번째');
		await flushAsync();
		await service.handleMessage(makeMessage(), '두 번째');
		await service.handleMessage(makeMessage(), '세 번째');
		expect(mocks.ttsService.prepare).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(TTS_MERGE_WINDOW_MS);
		expect(mocks.ttsService.prepare).toHaveBeenCalledTimes(2);
		expect(mocks.ttsService.prepare).toHaveBeenLastCalledWith('두 번째 세 번째', {
			voiceId: undefined,
			guildId: 'guild-1',
			userId: 'user-1',
			idempotencyKey: 'msg-m1',
			prefetch: false
		});
	});

	it('stop() clears pending merge-window timers and ignores later messages', async () => {
		vi.useFakeTimers();
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		mocks.audio.getPlayer.mockReturnValue(player);

		await service.handleMessage(makeMessage(), '첫 번째');
		await flushAsync();
		await service.handleMessage(makeMessage(), '두 번째');
		expect(vi.getTimerCount()).toBeGreaterThan(0);
		expect(mocks.ttsService.prepare).toHaveBeenCalledTimes(1);

		await service.stop();
		expect(vi.getTimerCount()).toBe(0);
		await service.handleMessage(makeMessage(), '세 번째');
		expect(vi.getTimerCount()).toBe(0);
		await vi.advanceTimersByTimeAsync(TTS_MERGE_WINDOW_MS * 2);
		expect(mocks.ttsService.prepare).toHaveBeenCalledTimes(1);
	});

	it('passes the user voice to prepare', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		mocks.audio.getPlayer.mockReturnValue(player);

		await service.handleMessage(makeMessage(), '프리셋 적용', {
			enabled: true,
			voice: 'edge:ko-KR-YoonNeural',
			channel: 'both'
		});
		await flushAsync();

		expect(mocks.ttsService.prepare).toHaveBeenCalledWith('프리셋 적용', {
			voiceId: 'edge:ko-KR-YoonNeural',
			guildId: 'guild-1',
			userId: 'user-1',
			idempotencyKey: 'msg-m1',
			prefetch: false
		});
	});

	it('drops a user message once their per-minute character budget is spent, without affecting others', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		mocks.audio.getPlayer.mockReturnValue(player);
		const long = '가'.repeat(200);

		await service.handleMessage(makeMessage({ userId: 'spammer' }), long);
		await flushAsync();
		await service.handleMessage(makeMessage({ userId: 'spammer' }), long);
		await flushAsync();
		await service.handleMessage(makeMessage({ userId: 'other' }), '다른 사람');
		await flushAsync();

		expect(mocks.ttsService.prepare).toHaveBeenCalledTimes(2);
		expect(mocks.ttsService.prepare).toHaveBeenLastCalledWith('다른 사람', {
			voiceId: undefined,
			guildId: 'guild-1',
			userId: 'other',
			idempotencyKey: 'msg-m1',
			prefetch: false
		});
	});

	it('carries the preset of the batch-seeding message through a merge batch', async () => {
		vi.useFakeTimers();
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		mocks.audio.getPlayer.mockReturnValue(player);

		await service.handleMessage(makeMessage(), '첫 발화');
		await flushAsync();
		await service.handleMessage(makeMessage(), '배치 시작', { enabled: true, voice: 'melo:KR', channel: 'both' });
		await service.handleMessage(makeMessage(), '이어 말하기');
		await vi.advanceTimersByTimeAsync(TTS_MERGE_WINDOW_MS);

		expect(mocks.ttsService.prepare).toHaveBeenLastCalledWith('배치 시작 이어 말하기', {
			voiceId: 'melo:KR',
			guildId: 'guild-1',
			userId: 'user-1',
			idempotencyKey: 'msg-m1',
			prefetch: false
		});
	});

	it('drops messages arriving after the merge window closed (late input race)', async () => {
		vi.useFakeTimers();
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		mocks.audio.getPlayer.mockReturnValue(player);

		await service.handleMessage(makeMessage(), '첫 메시지');
		await flushAsync();
		await service.handleMessage(makeMessage(), '배치 시작');
		vi.setSystemTime(Date.now() + TTS_MERGE_WINDOW_MS + 1000);

		await service.handleMessage(makeMessage(), '창 밖 입력');
		await flushAsync();

		expect(mocks.ttsService.prepare).toHaveBeenCalledTimes(1);
		expect(mocks.logger.warn).toHaveBeenCalled();
	});

	it('truncates clips to 200 characters', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		mocks.audio.getPlayer.mockReturnValue(player);

		await service.handleMessage(makeMessage(), '글자'.repeat(250));
		await flushAsync();

		const text = mocks.ttsService.prepare.mock.calls[0][0] as string;
		expect(text).toHaveLength(TTS_CLIP_MAX_CHARS);
	});
});

describe('ChatTtsService — 모드 결정 (명세 4.2)', () => {
	it('overlays via mixer announce when music is playing', async () => {
		mocks.guildPlayback.getTtsDuck.mockResolvedValue(0.35);
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		player.queue.current = musicTrack('music');
		mocks.audio.getPlayer.mockReturnValue(player);

		await service.handleMessage(makeMessage(), '읽어줘');
		await flushAsync();

		expect(mocks.mixerService.announce).toHaveBeenCalledWith(player, expect.stringContaining('https://tts.example'), 0.35, 'sequential', 'both');
		expect(mocks.guildPlayback.getTtsDuck).toHaveBeenCalledWith('guild-1');
		expect(player.search).not.toHaveBeenCalled();
	});

	it('passes the user stereo position to the mixer announce', async () => {
		mocks.guildPlayback.getTtsDuck.mockResolvedValue(0.35);
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		player.queue.current = musicTrack('music');
		mocks.audio.getPlayer.mockReturnValue(player);

		await service.handleMessage(makeMessage(), '왼쪽에서 읽어줘', { enabled: true, voice: null, channel: 'left' });
		await flushAsync();

		expect(mocks.mixerService.announce).toHaveBeenCalledWith(player, expect.stringContaining('https://tts.example'), 0.35, 'sequential', 'left');
	});

	it('rejects overlay clips when too many announcements are queued', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		player.queue.current = musicTrack('music');
		mocks.audio.getPlayer.mockReturnValue(player);
		mocks.mixerService.getState.mockResolvedValue({ announcementsQueued: TTS_OVERLAY_QUEUE_MAX + 1 });

		await service.handleMessage(makeMessage(), '읽어줘');
		await flushAsync();

		expect(mocks.mixerService.announce).not.toHaveBeenCalled();
		expect(mocks.logger.warn).toHaveBeenCalled();
	});

	it('still announces when mixer state lookup fails', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		player.queue.current = musicTrack('music');
		mocks.audio.getPlayer.mockReturnValue(player);
		mocks.mixerService.getState.mockRejectedValue(new Error('boom'));

		await service.handleMessage(makeMessage(), '읽어줘');
		await flushAsync();

		expect(mocks.mixerService.announce).toHaveBeenCalled();
	});

	it('announces through the mixer (idle carrier) when no music is playing, keeping the stereo position', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		mocks.audio.getPlayer.mockReturnValue(player);
		mocks.guildPlayback.getTtsDuck.mockResolvedValue(0.35);

		await service.handleMessage(makeMessage(), '노래 없이 읽기', { enabled: true, voice: null, channel: 'right' });
		await flushAsync();

		expect(mocks.mixerService.announce).toHaveBeenCalledWith(player, expect.stringContaining('https://tts.example'), 0.35, 'sequential', 'right');
		expect(player.search).not.toHaveBeenCalled();
		expect(player.queue.add).not.toHaveBeenCalled();
	});

	it('queues solo clips while a TTS clip is active and drops the oldest beyond 5', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		player.queue.current = ttsTrack('enc-playing');
		mocks.audio.getPlayer.mockReturnValue(player);

		for (let i = 0; i < TTS_SOLO_QUEUE_MAX + 2; i++) {
			await service.handleMessage(makeMessage({ userId: `user-${i}` }), `클립 ${i}`);
			await flushAsync();
		}

		expect(player.search).not.toHaveBeenCalled();
		expect(await service.seedNextSoloClip(player)).toBe(true);
		// 상한을 넘긴 앞의 두 클립(0, 1)은 버려진다
		expect(player.queue.add.mock.calls[0][0].info.title).toBe('TTS: 클립 2');
	});
});

describe('ChatTtsService — 스로틀·주문 (명세 4.4)', () => {
	it('drops clips over the guild per-minute character budget', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		mocks.audio.getPlayer.mockReturnValue(player);

		const long = '가'.repeat(TTS_CLIP_MAX_CHARS);
		for (let i = 0; i < 7; i++) {
			await service.handleMessage(makeMessage({ userId: `user-${i}` }), long);
			await flushAsync();
		}

		// 200자 * 6 = 1200 > 1000 — 6번째부터 버려진다
		expect(mocks.ttsService.prepare).toHaveBeenCalledTimes(5);
		expect(mocks.logger.warn).toHaveBeenCalled();
	});

	it('dispatches clips in message order even when synthesis finishes out of order', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		player.queue.current = musicTrack('music');
		mocks.audio.getPlayer.mockReturnValue(player);

		const first = deferred<TtsStream>();
		const second = deferred<TtsStream>();
		mocks.ttsService.prepare.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);

		await service.handleMessage(makeMessage({ userId: 'user-a' }), '첫째');
		await flushAsync();
		await service.handleMessage(makeMessage({ userId: 'user-b' }), '둘째');
		await flushAsync();

		second.resolve(stream('https://tts.example/tts/stream/second'));
		await flushAsync();
		first.resolve(stream('https://tts.example/tts/stream/first'));
		await flushAsync();

		expect(mocks.mixerService.announce.mock.calls.map((call) => call[1])).toEqual([
			'https://tts.example/tts/stream/first',
			'https://tts.example/tts/stream/second'
		]);
	});

	it('runs at most 2 syntheses concurrently per guild', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		mocks.audio.getPlayer.mockReturnValue(player);

		const gates = [deferred<TtsStream>(), deferred<TtsStream>(), deferred<TtsStream>()];
		let call = 0;
		mocks.ttsService.prepare.mockImplementation(() => gates[call++].promise);

		for (const userId of ['user-a', 'user-b', 'user-c']) {
			await service.handleMessage(makeMessage({ userId }), '동시 합성');
			await flushAsync();
		}
		expect(mocks.ttsService.prepare).toHaveBeenCalledTimes(2);

		gates[0].resolve(stream('https://tts.example/tts/stream/1'));
		await flushAsync();
		expect(mocks.ttsService.prepare).toHaveBeenCalledTimes(3);
	});

	it('silently drops the clip when synthesis fails', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		mocks.audio.getPlayer.mockReturnValue(player);
		mocks.ttsService.prepare.mockRejectedValue(new Error('quota'));

		await expect(service.handleMessage(makeMessage(), '실패')).resolves.toBeUndefined();
		await flushAsync();

		expect(mocks.mixerService.announce).not.toHaveBeenCalled();
		expect(player.search).not.toHaveBeenCalled();
	});
});

describe('ChatTtsService — 단독 큐 drain·scrub·keep-alive', () => {
	it('drains remaining solo clips to overlay announces in order when music starts', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		player.queue.current = ttsTrack('enc-playing');
		mocks.audio.getPlayer.mockReturnValue(player);

		await service.handleMessage(makeMessage({ userId: 'user-a' }), '하나');
		await flushAsync();
		await service.handleMessage(makeMessage({ userId: 'user-b' }), '둘');
		await flushAsync();

		await service.drainSoloQueueToAnnounce(player);
		expect(mocks.mixerService.announce.mock.calls.map((call) => call[1])).toEqual([
			expect.stringContaining('%ED%95%98%EB%82%98'),
			expect.stringContaining('%EB%91%98')
		]);
	});

	it('seeds the next solo clip into the queue and skips unresolvable clips', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		player.queue.current = ttsTrack('enc-playing');
		mocks.audio.getPlayer.mockReturnValue(player);

		await service.handleMessage(makeMessage({ userId: 'user-a' }), '깨지는 클립');
		await flushAsync();
		await service.handleMessage(makeMessage({ userId: 'user-b' }), '살아남는 클립');
		await flushAsync();

		player.queue.current = null;
		player.search.mockRejectedValueOnce(new Error('resolve failed')).mockResolvedValueOnce({ loadType: 'track', tracks: [ttsTrack('enc-ok')] });

		expect(await service.seedNextSoloClip(player)).toBe(true);
		expect(player.queue.add).toHaveBeenCalledWith(expect.objectContaining({ encoded: 'enc-ok' }));
		expect(await service.seedNextSoloClip(player)).toBe(false);
	});

	it('scrubs TTS leftovers and promotes the next track when current ended', () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		const ended = ttsTrack('enc-ended');
		const nextMusic = musicTrack('music');
		player.queue.current = ended;
		player.queue.tracks = [ttsTrack('enc-repeat-leftover'), nextMusic];
		player.queue.previous = [ttsTrack('enc-prev')];

		service.scrubTtsClips(player, ended);

		// 잔재는 제거되고, 끝난 current의 다음 트랙이 current로 승격된다
		expect(player.queue.tracks).toEqual([]);
		expect(player.queue.current).toBe(nextMusic);
		expect(player.queue.previous).toEqual([]);
	});

	it('keeps current when a duplicate event arrives after the next clip started', () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		const nextClip = ttsTrack('enc-next');
		player.queue.current = nextClip;

		service.scrubTtsClips(player, ttsTrack('enc-ended'));

		expect(player.queue.current).toBe(nextClip);
	});

	it('detects TTS ends by event track or confirmed now-playing', () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();

		expect(service.isTtsEnded(player, ttsTrack('enc-a'))).toBe(true);
		expect(service.isTtsEnded(player, musicTrack('music'))).toBe(false);
		player.transitionState.confirmedNowPlaying = ttsTrack('enc-b');
		expect(service.isTtsEnded(player, null)).toBe(true);
	});

	it('cancels the idle destroy timer when TTS is enabled for the guild', async () => {
		setConfigForTesting(makeTestConfig({ SIRU_TTS_URL: 'http://tts.invalid', SIRU_TTS_DEFAULT_VOICE: 'edge:ko-KR-SunHiNeural' }));
		try {
			const service = new ChatTtsService(deps);
			const player = makePlayer();
			const handle = setTimeout(() => null, 10_000);
			player.getData.mockReturnValue(handle);
			mocks.guildChatPolicy.getTtsSettings.mockResolvedValue({ enabled: true, enabledChannelIds: [], disabledChannelIds: [] });

			await service.keepAliveForTts(player);

			expect(player.setData).toHaveBeenCalledWith('internal_queueempty', undefined);
			clearTimeout(handle);
		} finally {
			setConfigForTesting(null);
		}
	});

	it('does not touch the idle timer when TTS is off for the guild', async () => {
		setConfigForTesting(makeTestConfig({ SIRU_TTS_URL: 'http://tts.invalid', SIRU_TTS_DEFAULT_VOICE: 'edge:ko-KR-SunHiNeural' }));
		try {
			const service = new ChatTtsService(deps);
			const player = makePlayer();
			mocks.guildChatPolicy.getTtsSettings.mockResolvedValue({ enabled: false, enabledChannelIds: [], disabledChannelIds: [] });

			await service.keepAliveForTts(player);

			expect(player.setData).not.toHaveBeenCalled();
		} finally {
			setConfigForTesting(null);
		}
	});
});

describe('ChatTtsService — v3 stream 수명·idempotency·로그', () => {
	async function queueSoloClip(service: ChatTtsService, player: ReturnType<typeof makePlayer>, userId: string, text: string) {
		await service.handleMessage(makeMessage({ userId }), text);
		await flushAsync();
		void player;
	}

	it('uses the first message id of a merged batch as the idempotency key', async () => {
		vi.useFakeTimers();
		const service = new ChatTtsService(deps);
		mocks.audio.getPlayer.mockReturnValue(makePlayer());

		await service.handleMessage(makeMessage({ id: 'first' }), '첫 발화');
		await flushAsync();
		await service.handleMessage(makeMessage({ id: 'batch-a' }), '배치 하나');
		await service.handleMessage(makeMessage({ id: 'batch-b' }), '배치 둘');
		await vi.advanceTimersByTimeAsync(TTS_MERGE_WINDOW_MS);

		expect(mocks.ttsService.prepare).toHaveBeenLastCalledWith(
			'배치 하나 배치 둘',
			expect.objectContaining({ idempotencyKey: 'msg-batch-a', prefetch: false })
		);
	});

	it('re-prepares an expiring queued clip with prefetch and no idempotency key before seeding', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		player.queue.current = ttsTrack('enc-playing');
		mocks.audio.getPlayer.mockReturnValue(player);
		mocks.ttsService.prepare.mockResolvedValueOnce(stream('https://tts.example/tts/stream/old', { expiresAt: Date.now() + 5_000 }));
		await queueSoloClip(service, player, 'user-a', '곧 만료');

		player.queue.current = null;
		mocks.ttsService.prepare.mockResolvedValueOnce(stream('https://tts.example/tts/stream/fresh'));
		expect(await service.seedNextSoloClip(player)).toBe(true);

		expect(mocks.ttsService.prepare).toHaveBeenCalledTimes(2);
		expect(mocks.ttsService.prepare).toHaveBeenLastCalledWith('곧 만료', {
			voiceId: undefined,
			guildId: 'guild-1',
			userId: 'user-a',
			idempotencyKey: undefined,
			prefetch: true
		});
		expect(player.search).toHaveBeenCalledWith({ query: 'https://tts.example/tts/stream/fresh' }, expect.anything());
	});

	it('does not re-prepare a queued clip that is not about to expire', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		player.queue.current = ttsTrack('enc-playing');
		mocks.audio.getPlayer.mockReturnValue(player);
		await queueSoloClip(service, player, 'user-a', '충분히 남음');

		player.queue.current = null;
		expect(await service.seedNextSoloClip(player)).toBe(true);

		expect(mocks.ttsService.prepare).toHaveBeenCalledTimes(1);
	});

	it('skips an expiring clip whose re-prepare fails and tries the next one', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		player.queue.current = ttsTrack('enc-playing');
		mocks.audio.getPlayer.mockReturnValue(player);
		mocks.ttsService.prepare.mockResolvedValueOnce(stream('https://tts.example/tts/stream/old', { expiresAt: Date.now() + 1_000 }));
		await queueSoloClip(service, player, 'user-a', '만료 임박');
		await queueSoloClip(service, player, 'user-b', '멀쩡한 클립');

		player.queue.current = null;
		mocks.ttsService.prepare.mockRejectedValueOnce(new Error('router down'));
		expect(await service.seedNextSoloClip(player)).toBe(true);

		expect(player.search).toHaveBeenCalledTimes(1);
		expect(player.search.mock.calls[0][0].query).toContain('tts/stream/');
		expect(player.queue.add.mock.calls[0][0].info.title).toBe('TTS: 멀쩡한 클립');
	});

	it('announces the refreshed URL when draining an expiring clip', async () => {
		const service = new ChatTtsService(deps);
		const player = makePlayer();
		player.queue.current = ttsTrack('enc-playing');
		mocks.audio.getPlayer.mockReturnValue(player);
		mocks.guildPlayback.getTtsDuck.mockResolvedValue(0.35);
		mocks.ttsService.prepare.mockResolvedValueOnce(stream('https://tts.example/tts/stream/old', { expiresAt: Date.now() + 2_000 }));
		await queueSoloClip(service, player, 'user-a', '드레인');

		mocks.ttsService.prepare.mockResolvedValueOnce(stream('https://tts.example/tts/stream/fresh'));
		await service.drainSoloQueueToAnnounce(player);

		expect(mocks.ttsService.prepare).toHaveBeenLastCalledWith('드레인', expect.objectContaining({ prefetch: true, idempotencyKey: undefined }));
		expect(mocks.mixerService.announce).toHaveBeenCalledTimes(1);
		expect(mocks.mixerService.announce.mock.calls[0][1]).toBe('https://tts.example/tts/stream/fresh');
	});

	it('warns once per fallback cause even when it repeats', async () => {
		const service = new ChatTtsService(deps);
		mocks.audio.getPlayer.mockReturnValue(makePlayer());
		mocks.ttsService.prepare.mockImplementation(async () => stream('https://tts.example/tts/stream/fb', { fallbackFrom: 'ko-voice' }));

		await service.handleMessage(makeMessage({ userId: 'user-a' }), '하나');
		await flushAsync();
		await service.handleMessage(makeMessage({ userId: 'user-b' }), '둘');
		await flushAsync();

		const fallbackWarns = mocks.logger.warn.mock.calls.filter(([message]) => String(message).includes('언어 폴백'));
		expect(mocks.ttsService.prepare).toHaveBeenCalledTimes(2);
		expect(fallbackWarns).toHaveLength(1);
	});

	it('redacts stream tokens from logged errors', async () => {
		const service = new ChatTtsService(deps);
		const token = '0123456789abcdef0123456789abcdef';
		mocks.audio.getPlayer.mockReturnValue(makePlayer());
		mocks.ttsService.prepare.mockRejectedValue(new Error(`fetch failed http://r/tts/stream/${token}`));

		await service.handleMessage(makeMessage(), '토큰 노출');
		await flushAsync();

		const logged = Object.values(mocks.logger)
			.flatMap((fn) => fn.mock.calls)
			.flat()
			.map(String)
			.join('\n');
		expect(logged).toContain('[chatTts]');
		expect(logged).not.toContain(token);
		expect(logged).toContain('/tts/stream/[redacted]');
	});
});
