import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Guild } from '@sirubot/prisma';
import { GuildService } from './guildService.ts';
import * as guildPlayback from './guildSettings/playback.ts';
import * as guildChatPolicy from './guildSettings/chatPolicy.ts';

const { upsert, findUnique } = vi.hoisted(() => ({ upsert: vi.fn(), findUnique: vi.fn() }));

const db = { guild: { upsert, findUnique } } as never;
vi.mock('@sirubot/utils', async () => {
	const { MemoryCache } = await import('../../../../packages/utils/src/memoryCache.ts');
	const { normalizeCustomCommandPrefix } = await import('../../../../packages/utils/src/customCommand.ts');
	// vitest vi.mock 팩토리는 호이스팅되므로 동적 import가 필요해요
	const { normalizeEmbedFixSites, normalizeEmbedFixTranslateLang } = await import('../../../../packages/utils/src/chatTools.ts');
	return { MemoryCache, normalizeCustomCommandPrefix, normalizeEmbedFixSites, normalizeEmbedFixTranslateLang };
});

function guild(id = 'guild', volume = 10): Guild {
	return { id, volume, repeat: 'off', djRoleId: null } as Guild;
}

describe('GuildService concurrent reads', () => {
	beforeEach(() => {
		upsert.mockReset();
		findUnique.mockReset();
		findUnique.mockResolvedValue(null);
	});

	it('shares a cold lookup across concurrent commands and then uses the cache', async () => {
		const row = guild();
		upsert.mockResolvedValue(row);
		const service = new GuildService({ db });
		const result = await Promise.all([
			service.getGuild('guild'),
			guildPlayback.getVolume(service, 'guild'),
			guildPlayback.getRepeat(service, 'guild')
		]);
		expect(result).toEqual([row, 10, 'off']);
		expect(upsert).toHaveBeenCalledTimes(1);
		expect(await service.getGuild('guild')).toBe(row);
		expect(upsert).toHaveBeenCalledTimes(1);
	});

	it('does not share reads between different guilds', async () => {
		upsert.mockImplementation(({ where }: { where: { id: string } }) => Promise.resolve(guild(where.id)));
		const service = new GuildService({ db });
		const result = await Promise.all([service.getGuild('one'), service.getGuild('two')]);
		expect(result.map((row) => row.id)).toEqual(['one', 'two']);
		expect(upsert).toHaveBeenCalledTimes(2);
	});

	it('allows a new lookup after a shared lookup fails', async () => {
		upsert.mockRejectedValueOnce(new Error('database unavailable')).mockResolvedValue(guild());
		const service = new GuildService({ db });
		const results = await Promise.allSettled([service.getGuild('guild'), service.getGuild('guild')]);
		expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
		expect(upsert).toHaveBeenCalledTimes(1);
		expect(await guildPlayback.getVolume(service, 'guild')).toBe(10);
		expect(upsert).toHaveBeenCalledTimes(2);
	});

	it('keeps a setter result when an older read completes later', async () => {
		let finishRead!: (row: Guild) => void;
		findUnique.mockReturnValueOnce(new Promise<Guild>((resolve) => (finishRead = resolve)));
		upsert.mockResolvedValueOnce(guild('guild', 25));
		const service = new GuildService({ db });
		const pending = service.getGuild('guild');
		await guildPlayback.updateVolume(service, 'guild', 25);
		finishRead(guild('guild', 10));
		expect((await pending).volume).toBe(25);
		expect(await guildPlayback.getVolume(service, 'guild')).toBe(25);
		expect(upsert).toHaveBeenCalledTimes(1);
	});
});

describe('GuildService invalidation', () => {
	beforeEach(() => {
		upsert.mockReset();
		findUnique.mockReset();
		findUnique.mockResolvedValue(null);
	});

	it('invalidates cached guild so the next get re-reads from DB', async () => {
		upsert.mockResolvedValue(guild());
		const service = new GuildService({ db });
		await service.getGuild('guild');
		service.invalidate('guild');
		await service.getGuild('guild');
		expect(upsert).toHaveBeenCalledTimes(2);
	});

	it('does not re-seed stale value from an in-flight read that started before invalidation', async () => {
		let finishRead!: (row: Guild) => void;
		upsert.mockReturnValueOnce(new Promise<Guild>((resolve) => (finishRead = resolve))).mockResolvedValueOnce(guild('guild', 30));
		const service = new GuildService({ db });
		const pending = service.getGuild('guild');
		service.invalidate('guild');
		finishRead(guild('guild', 10));
		await pending;
		expect(upsert).toHaveBeenCalledTimes(1);
		const fresh = await service.getGuild('guild');
		expect(fresh.volume).toBe(30);
		expect(upsert).toHaveBeenCalledTimes(2);
	});

	it('does not re-seed stale when a later getGuild shares an in-flight read that predates invalidation', async () => {
		let finishRead!: (row: Guild) => void;
		upsert.mockReturnValueOnce(new Promise<Guild>((resolve) => (finishRead = resolve))).mockResolvedValueOnce(guild('guild', 30));
		const service = new GuildService({ db });
		const pendingA = service.getGuild('guild');
		service.invalidate('guild');
		const sharedPromise = service.getGuild('guild');
		finishRead(guild('guild', 10));
		const [pendingResult, shared] = await Promise.all([pendingA, sharedPromise]);
		expect(pendingResult).toBe(shared);
		expect(upsert).toHaveBeenCalledTimes(1);
		await service.getGuild('guild');
		await service.getGuild('guild');
		expect(upsert).toHaveBeenCalledTimes(2);
	});

	it('caches the result of a read started after invalidation', async () => {
		upsert.mockResolvedValue(guild('guild', 20));
		const service = new GuildService({ db });
		await service.getGuild('guild');
		service.invalidate('guild');
		await service.getGuild('guild');
		await service.getGuild('guild');
		expect(upsert).toHaveBeenCalledTimes(2);
	});
});

describe('GuildService chat tools (채팅 유틸)', () => {
	beforeEach(() => {
		upsert.mockReset();
		findUnique.mockReset();
		findUnique.mockResolvedValue(null);
	});

	it('getChatToolSettings: 저장된 기본값·채널 값을 읽고 두 목록에 걸친 채널은 꺼짐으로 봐요', async () => {
		upsert.mockResolvedValueOnce({
			...guild(),
			emojiEnlargeEnabled: false,
			emojiEnlargeEnabledChannelIds: ['a'],
			emojiEnlargeDisabledChannelIds: [],
			quoteEnabled: true,
			quoteEnabledChannelIds: [],
			quoteDisabledChannelIds: ['b'],
			embedFixEnabled: false,
			embedFixEnabledChannelIds: ['c'],
			embedFixDisabledChannelIds: ['c'],
			embedFixSites: ['x', 'x', 'unknown'],
			embedFixSuppressOriginal: true,
			embedFixTranslateLang: 'ko',
			countingEnabled: true,
			countingChannelId: 'c',
			flightEnabled: false,
			flightEnabledChannelIds: ['f'],
			flightDisabledChannelIds: []
		} as Guild);
		const service = new GuildService({ db });
		await expect(guildChatPolicy.getChatToolSettings(service, 'guild')).resolves.toEqual({
			emojiEnlarge: { enabled: false, enabledChannelIds: ['a'], disabledChannelIds: [] },
			quote: { enabled: true, enabledChannelIds: [], disabledChannelIds: ['b'] },
			embedFix: { enabled: false, enabledChannelIds: [], disabledChannelIds: ['c'] },
			embedFixSites: ['x'],
			embedFixSuppressOriginal: true,
			embedFixTranslateLang: 'ko',
			countingEnabled: true,
			countingChannelId: 'c',
			flight: { enabled: false, enabledChannelIds: ['f'], disabledChannelIds: [] }
		});
	});

	it('setCountingChannel: 지정하면 켜지고 null을 넘기면 꺼요', async () => {
		upsert.mockResolvedValueOnce({ ...guild(), countingEnabled: true, countingChannelId: 'chan' } as Guild);
		const service = new GuildService({ db });
		await expect(guildChatPolicy.setCountingChannel(service, 'guild', 'chan')).resolves.toEqual({
			countingEnabled: true,
			countingChannelId: 'chan'
		});
		expect(upsert.mock.calls[0][0].update).toEqual({ countingChannelId: 'chan', countingEnabled: true });

		upsert.mockReset();
		findUnique.mockReset();
		findUnique.mockResolvedValue(null);
		upsert.mockResolvedValueOnce({ ...guild(), countingEnabled: false, countingChannelId: null } as Guild);
		await expect(guildChatPolicy.setCountingChannel(service, 'guild', null)).resolves.toEqual({
			countingEnabled: false,
			countingChannelId: null
		});
		expect(upsert.mock.calls[0][0].update).toEqual({ countingChannelId: null, countingEnabled: false });
	});

	it('setCountingEnabled: on/off만 바꿔요', async () => {
		upsert.mockResolvedValueOnce({ ...guild(), countingEnabled: true, countingChannelId: 'chan' } as Guild);
		const service = new GuildService({ db });
		await expect(guildChatPolicy.setCountingEnabled(service, 'guild', true)).resolves.toBe(true);
		expect(upsert.mock.calls[0][0].update).toEqual({ countingEnabled: true });
	});
});
