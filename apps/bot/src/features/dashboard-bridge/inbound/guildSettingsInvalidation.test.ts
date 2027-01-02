import { beforeEach, describe, expect, it, vi } from 'vitest';

const { clearGuildCustomCommandsCache, syncGuildSlashCommands, containerStub } = vi.hoisted(() => {
	const clearGuildCustomCommandsCache = vi.fn();
	const syncGuildSlashCommands = vi.fn(async () => undefined);
	return {
		clearGuildCustomCommandsCache,
		syncGuildSlashCommands,
		containerStub: {
			customCommandStore: { clearGuildCustomCommandsCache },
			customSlashRegistry: { syncGuildSlashCommands },
			guildService: { invalidate: vi.fn(), peekCached: vi.fn() },
			client: { guilds: { cache: { has: vi.fn().mockReturnValue(false) } } },
			lavalink: { playerNotifier: { syncPanel: vi.fn() } },
			securityService: { invalidate: vi.fn() },
			starboardService: { invalidateSettings: vi.fn() },
			musicSettingsSync: { syncFromInvalidation: vi.fn(async () => undefined) }
		}
	};
});

vi.mock('@sapphire/framework', () => ({ container: containerStub }));

import { GUILD_SETTINGS_INVALIDATE_CHANNEL } from '@sirubot/utils';
import { createRedisSigning, wrapRedisMessage } from '@sirubot/utils/redisEnvelope';
import type { RedisRuntime } from '../../../lib/redisResponder.ts';
import { createGuildSettingsInvalidationListener } from './guildSettingsInvalidation.ts';

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };

const SIGNING = createRedisSigning('test-signing-key');
const runtime: RedisRuntime = { logger, signing: SIGNING, publisher: { publish: vi.fn() }, resolveGuild: () => undefined };
const listener = createGuildSettingsInvalidationListener();
const receiveRaw = (raw: string) => listener.handle(raw, runtime);
const receive = (payload: unknown) => receiveRaw(wrapRedisMessage(SIGNING, GUILD_SETTINGS_INVALIDATE_CHANNEL, payload));

beforeEach(() => {
	vi.clearAllMocks();
	containerStub.client.guilds.cache.has.mockReturnValue(false);
	containerStub.guildService.peekCached.mockReturnValue(undefined);
});

describe('길드 설정 무효화 리스너 (pub/sub 캐시 무효화)', () => {
	it('유효한 페이로드는 길드 캐시·커스텀 명령어 캐시·슬래시 등록을 함께 무효화한다', async () => {
		expect(listener.channel).toBe('sirubot:guild-settings:invalidate');
		await receive({ guildId: '1234567890' });

		expect(containerStub.guildService.invalidate).toHaveBeenCalledWith('1234567890');
		expect(containerStub.starboardService.invalidateSettings).toHaveBeenCalledWith('1234567890');
		expect(clearGuildCustomCommandsCache).toHaveBeenCalledWith('1234567890');
		expect(syncGuildSlashCommands).toHaveBeenCalledWith('1234567890', logger);
		expect(containerStub.musicSettingsSync.syncFromInvalidation).toHaveBeenCalledWith('1234567890', undefined, undefined);
	});

	it('형식이 깨진 페이로드는 조용히 무시한다', async () => {
		await receiveRaw(wrapRedisMessage(SIGNING, GUILD_SETTINGS_INVALIDATE_CHANNEL, 'not json'));
		await receive({ guildId: '' });
		await receive({ guildId: 'x'.repeat(40) });
		await receive({ noGuildId: true });

		expect(containerStub.guildService.invalidate).not.toHaveBeenCalled();
		expect(clearGuildCustomCommandsCache).not.toHaveBeenCalled();
		expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining('형식 불일치'));
	});

	it('changedKeys와 reason을 캐시 무효화 직후 musicSettingsSync에 그대로 전달한다', async () => {
		const order: string[] = [];
		containerStub.guildService.invalidate.mockImplementation(() => order.push('invalidate'));
		containerStub.musicSettingsSync.syncFromInvalidation.mockImplementation(async () => {
			order.push('sync');
		});

		await receive({ guildId: 'g2', reason: 'music', changedKeys: ['repeat', 'volume'] });

		expect(order).toEqual(['invalidate', 'sync']);
		expect(containerStub.musicSettingsSync.syncFromInvalidation).toHaveBeenCalledWith('g2', ['repeat', 'volume'], 'music');
	});

	it('믹서와 패널 설정이 함께 바뀌면 둘 다 독립적으로 동기화한다', async () => {
		containerStub.client.guilds.cache.has.mockReturnValue(true);
		containerStub.guildService.peekCached.mockReturnValue({ panelChannelId: 'old-ch' });

		await receive({ guildId: 'g-both', reason: 'mixer', changedKeys: ['crossfadeEnabled', 'panelChannelId'] });

		expect(containerStub.musicSettingsSync.syncFromInvalidation).toHaveBeenCalledWith('g-both', ['crossfadeEnabled', 'panelChannelId'], 'mixer');
		expect(containerStub.lavalink.playerNotifier.syncPanel).toHaveBeenCalledWith('g-both', 'old-ch');
	});

	it('서명된 채널이므로 서명 없는 평문 페이로드는 무시해요', async () => {
		await receiveRaw(JSON.stringify({ guildId: 'g-plain' }));
		expect(containerStub.guildService.invalidate).not.toHaveBeenCalled();
	});
});
