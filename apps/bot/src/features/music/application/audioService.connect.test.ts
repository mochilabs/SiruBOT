import { describe, expect, it, vi } from 'vitest';
import { AudioService } from './audioService.ts';

function makeService(options: { botVoice?: string | null; canConnect?: boolean; existing?: unknown } = {}) {
	const voiceChannel = { isVoiceBased: () => true, permissionsFor: () => ({ has: () => options.canConnect ?? true }) };
	const guild = {
		channels: { cache: new Map([['voice', voiceChannel]]) },
		members: { me: { voice: { channelId: options.botVoice ?? null } } }
	};
	return new AudioService({
		logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
		guildService: {} as never,
		getAudio: () => ({ getPlayer: () => options.existing }) as never,
		getClient: () => ({ guilds: { cache: new Map([['g', guild]]) } }) as never,
		getMixerService: () => ({}) as never,
		lavalink: {} as never
	});
}

function makePlayer(overrides: Record<string, unknown> = {}) {
	return {
		guildId: 'g',
		voiceChannelId: 'voice',
		options: { voiceChannelId: 'voice' },
		connected: false,
		resettingVoice: false,
		queue: { current: null, tracks: [] },
		connect: vi.fn(async () => undefined),
		destroy: vi.fn(async () => undefined),
		...overrides
	} as any;
}

describe('connectPlayer 실패', () => {
	it('권한이 없으면 곡이 없는 플레이어를 정리하고 이유를 알린다', async () => {
		const player = makePlayer();
		await expect(makeService({ canConnect: false }).connectPlayer(player)).rejects.toMatchObject({ kind: 'forbidden' });
		expect(player.destroy).toHaveBeenCalledOnce();
	});

	it('접속 요청이 실패해도 정리하고, 정리 실패는 원래 오류를 가리지 않는다', async () => {
		const player = makePlayer({
			connect: vi.fn(async () => Promise.reject(new Error('shard offline'))),
			destroy: vi.fn(async () => Promise.reject(new Error('node down')))
		});
		await expect(makeService().connectPlayer(player)).rejects.toMatchObject({ kind: 'unavailable' });
		expect(player.destroy).toHaveBeenCalledOnce();
	});

	it.each([
		['재생 중이던 곡', { current: {}, tracks: [] }],
		['대기 중인 곡', { current: null, tracks: [{}] }]
	])('%s이 있으면 플레이어를 남긴다', async (_label, queue) => {
		const player = makePlayer({ queue });
		await expect(makeService({ canConnect: false }).connectPlayer(player)).rejects.toMatchObject({ kind: 'forbidden' });
		expect(player.destroy).not.toHaveBeenCalled();
	});
});

describe('getOrCreatePlayer: 남아 있는 플레이어', () => {
	it('봇이 음성 채널에 없으면 요청자의 채널로 바꾼다', async () => {
		const player = makePlayer();
		await makeService({ existing: player }).getOrCreatePlayer('g', 'other', 'text');
		expect(player.voiceChannelId).toBe('other');
		expect(player.options.voiceChannelId).toBe('other');
	});

	it.each([
		['봇이 이미 음성 채널에 있으면', 'voice', {}],
		['음성 세션을 다시 맺는 중이면', null, { resettingVoice: true }]
	])('%s 채널을 바꾸지 않는다', async (_label, botVoice, overrides) => {
		const player = makePlayer(overrides);
		await makeService({ existing: player, botVoice }).getOrCreatePlayer('g', 'other', 'text');
		expect(player.voiceChannelId).toBe('voice');
	});
});
