import { container } from '@sapphire/framework';
import { guildSettingsInvalidateEvent } from '@sirubot/utils';
import { PANEL_SETTING_KEYS } from '@sirubot/utils/guildSettingsContract';
import { createRedisEventListener, type RedisBinding } from '../../../lib/redisResponder.ts';

const PANEL_KEY_SET = new Set<string>(PANEL_SETTING_KEYS);

export function createGuildSettingsInvalidationListener(): RedisBinding {
	return createRedisEventListener(guildSettingsInvalidateEvent, ({ event, logger }) => {
		const { guildId, changedKeys, reason } = event;
		// 무효화 전에 이전 채널을 읽어야 패널 이동 여부를 알 수 있어요
		const previousPanelChannelId = container.guildService.peekCached(guildId)?.panelChannelId ?? null;
		container.guildService.invalidate(guildId);
		container.starboardService.invalidateSettings(guildId);
		container.securityService.invalidate(guildId);
		container.customCommandStore.clearGuildCustomCommandsCache(guildId);
		void container.customSlashRegistry.syncGuildSlashCommands(guildId, logger);
		logger.debug(`길드 설정 캐시 무효화: ${guildId}`);

		void container.musicSettingsSync.syncFromInvalidation(guildId, changedKeys, reason);

		const touchesPanel = reason === 'panel' || Boolean(changedKeys?.some((key) => PANEL_KEY_SET.has(key)));
		if (touchesPanel && container.client.guilds.cache.has(guildId)) {
			void container.lavalink.playerNotifier.syncPanel(guildId, previousPanelChannelId);
		}
	});
}
