import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	prepare: vi.fn(),
	announce: vi.fn(),
	queueAdd: vi.fn(),
	ensurePlayback: vi.fn(),
	search: vi.fn()
}));

const deps = {
	logger: { debug: vi.fn(), info: vi.fn(), error: vi.fn(), warn: vi.fn() },
	tts: { prepare: mocks.prepare, isEnabled: () => true },
	pronunciation: { apply: async (_guildId: string, text: string) => text },
	mixer: {
		announce: mocks.announce,
		getState: async () => ({ announcementsQueued: 0 }),
		clearAnnounceQueue: vi.fn()
	} as never,
	playback: { ensurePlayback: mocks.ensurePlayback, getOrCreatePlayer: vi.fn(), connectPlayer: vi.fn() },
	settings: {
		getTtsDuck: async () => 0.35,
		getTtsVolume: async () => 100,
		getTtsAnnounceMode: async () => 'sequential' as const,
		getTtsSettings: async () => ({ enabled: true, enabledChannelIds: [], disabledChannelIds: [] })
	},
	getPlayer: () => undefined
};

import { ChatTtsService } from './chatTts.ts';

function stream(url: string, voiceId = 'voice-a') {
	return { streamUrl: url, streamId: 'sid', expiresAt: Date.now() + 600_000, voiceId, backend: 'edge', fallbackFrom: null };
}

const options = { userId: 'user-1' };
const preset = { enabled: false, voice: null, channel: 'both' as const };

function playerWith(tracks: unknown[], current: unknown = null) {
	return {
		guildId: 'g1',
		queue: { tracks, current },
		search: mocks.search,
		connected: true,
		voiceChannelId: 'vc'
	};
}

describe('speakNow 한도', () => {
	it('1분 글자 한도를 넘으면 합성하지 않고 알려요', async () => {
		mocks.prepare.mockReset().mockResolvedValue(stream('https://tts.example/clip'));
		mocks.announce.mockResolvedValue({ guildId: 'g1', id: 1, position: 1, queueLength: 1 });
		const service = new ChatTtsService(deps);
		const player = playerWith([], { info: { identifier: 'music-track' } }) as never;
		const speak = () => service.speakNow(player, '가'.repeat(100), preset, options);
		await speak();
		await speak();
		await speak();
		await expect(speak()).rejects.toMatchObject({ code: 'rate_limited' });
		expect(mocks.prepare).toHaveBeenCalledTimes(3);
	});

	it('안내 대기열이 가득하면 합성하기 전에 거절해요', async () => {
		mocks.prepare.mockReset();
		const mixer = { getState: async () => ({ announcementsQueued: 99 }), announce: mocks.announce, clearAnnounceQueue: vi.fn() } as never;
		const service = new ChatTtsService({ ...deps, mixer });
		const player = playerWith([], { info: { identifier: 'music-track' } }) as never;
		await expect(service.speakNow(player, '안녕', preset, options)).rejects.toMatchObject({ code: 'queue_full' });
		expect(mocks.prepare).not.toHaveBeenCalled();
	});
});

describe('speakNow', () => {
	it('오버레이 예약 실패를 성공으로 알리지 않아요', async () => {
		mocks.prepare.mockResolvedValue(stream('https://tts.example/clip'));
		mocks.announce.mockRejectedValue(new Error('offline'));
		const service = new ChatTtsService(deps);
		await expect(service.speakNow(playerWith([], { info: { identifier: 'music' } }) as never, '안녕', preset, options)).rejects.toThrow();
	});
	it('음악이 재생 중이면 오버레이로 문장을 읽어요', async () => {
		mocks.prepare.mockResolvedValue(stream('https://tts.example/clip'));
		mocks.announce.mockResolvedValue({ guildId: 'g1', id: 1, position: 1, queueLength: 1 });

		const service = new ChatTtsService(deps);
		const player = playerWith([], { info: { identifier: 'music-track' } });

		await expect(service.speakNow(player as never, '안녕하세요', preset, options)).resolves.toEqual({ mode: 'overlay', voiceId: 'voice-a' });
		expect(mocks.announce).toHaveBeenCalledWith(player, 'https://tts.example/clip', 0.35, 'sequential', 'both', 1);
	});

	it('음악이 없으면 mixer announce(무음 캐리어)로 읽어요', async () => {
		mocks.prepare.mockResolvedValue(stream('https://tts.example/clip'));
		mocks.search.mockResolvedValue({ tracks: [{ info: { title: 'clip' } }] });
		mocks.queueAdd.mockResolvedValue(undefined);

		const service = new ChatTtsService(deps);
		const player = playerWith([]) as unknown as { queue: { tracks: unknown[]; add: unknown }; search: unknown };
		(player.queue as { add: unknown }).add = mocks.queueAdd;

		await expect(service.speakNow(player as never, '안녕하세요', preset, options)).resolves.toEqual({ mode: 'solo', voiceId: 'voice-a' });
		expect(mocks.announce).toHaveBeenCalledWith(player, 'https://tts.example/clip', 0.35, 'sequential', 'both', 1);
		expect(mocks.queueAdd).not.toHaveBeenCalled();
	});

	it('voiceOverride가 프리셋 음성보다 우선하고 결과 voiceId를 돌려줘요', async () => {
		mocks.prepare.mockClear();
		mocks.prepare.mockResolvedValue(stream('https://tts.example/clip', 'voice-override'));
		mocks.announce.mockResolvedValue({ guildId: 'g1', id: 1, position: 1, queueLength: 1 });
		const service = new ChatTtsService(deps);
		const player = playerWith([], { info: { identifier: 'music-track' } });

		await expect(
			service.speakNow(
				player as never,
				'안녕',
				{ ...preset, voice: 'preset-voice' },
				{ userId: 'user-1', voiceOverride: 'voice-override', idempotencyKey: 'k1' }
			)
		).resolves.toEqual({ mode: 'overlay', voiceId: 'voice-override' });
		expect(mocks.prepare).toHaveBeenCalledWith('안녕', {
			voiceId: 'voice-override',
			guildId: 'g1',
			userId: 'user-1',
			idempotencyKey: 'k1',
			prefetch: false
		});
	});
});
