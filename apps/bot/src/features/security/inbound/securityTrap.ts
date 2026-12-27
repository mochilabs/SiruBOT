import { container } from '@sapphire/framework';
import { securityTrapRpc } from '@sirubot/utils';
import { AppError } from '../../../lib/appError.ts';
import { discordApiErrorText } from '../../../lib/discordErrorText.ts';
import { createRedisResponder, type RedisBinding } from '../../../lib/redisResponder.ts';
import { SecurityPermissionError } from '../application/securityService.ts';

/** What the dashboard asks for: the trap channel needs the bot token, and only the bot knows its own permissions. */
export function createSecurityTrapResponder(): RedisBinding {
	return createRedisResponder(
		securityTrapRpc,
		async ({ request }) => {
			const { securityService } = container;
			const { guildId, op, channelId } = request;
			try {
				if (op === 'create') await securityService.setTrap(guildId, null);
				else if (op === 'use') {
					if (!channelId) throw new AppError('invalid_input', '채널을 골라 주세요.');
					await securityService.setTrap(guildId, channelId);
				} else if (op === 'repost') await securityService.repostWarning(guildId);
				else if (op === 'off') await securityService.disableTrap(guildId);
				else if (op === 'sync') return { status: await securityService.sync(guildId) };
			} catch (error) {
				if (error instanceof SecurityPermissionError) return { error: error.message, status: error.status };
				throw error;
			}
			return { status: securityService.status(await securityService.getSettings(guildId), guildId) };
		},
		{
			errorMessage: (_request, error) =>
				discordApiErrorText(error, {
					permission: '시루봇 권한이 모자라요. 서버 설정에서 봇 역할 권한을 확인해 주세요.',
					fallback: '함정 채널을 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.'
				})
		}
	);
}
