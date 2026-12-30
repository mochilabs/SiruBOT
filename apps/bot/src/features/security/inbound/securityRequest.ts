import { container } from '@sapphire/framework';
import { securityRpc } from '@sirubot/utils';
import { AppError } from '../../../lib/appError.ts';
import { discordApiErrorText } from '../../../lib/discordErrorText.ts';
import { isModuleEnabled } from '../../../services/guildSettings/modules.ts';
import { createRedisResponder, type RedisBinding } from '../../../lib/redisResponder.ts';
import { SecurityPermissionError } from '../application/securityService.ts';

/** What the dashboard asks for: the trap channel needs the bot token, and only the bot knows its own permissions. */
export function createSecurityResponder(): RedisBinding {
	return createRedisResponder(
		securityRpc,
		async ({ request }) => {
			const { securityService } = container;
			const { guildId, op, channelId, roleId, userId } = request;
			try {
				if (op === 'create') await securityService.setTrap(guildId, null);
				else if (op === 'use') {
					if (!channelId) throw new AppError('invalid_input', '채널을 골라 주세요.');
					await securityService.setTrap(guildId, channelId);
				} else if (op === 'repost') await securityService.repostWarning(guildId);
				else if (op === 'off') await securityService.disableTrap(guildId);
				else if (op === 'gateOn') {
					if (!channelId || !roleId) throw new AppError('invalid_input', '채널과 역할을 골라 주세요.');
					await securityService.setGate(guildId, channelId, roleId);
				} else if (op === 'gateRepost') await securityService.repostGate(guildId);
				else if (op === 'gateOff') await securityService.disableGate(guildId);
				else if (op === 'verified') {
					if (!userId) throw new AppError('invalid_input', '누구인지 알 수 없어요.');
					if (!(await isModuleEnabled(container.guildService, guildId, 'security'))) {
						throw new AppError('unavailable', '이 서버는 지금 새 멤버 인증을 쉬고 있어요. 서버 운영진에게 말해 주세요.');
					}
					await container.verificationService.completeLink(guildId, userId);
				} else if (op === 'sync') return { status: await securityService.sync(guildId) };
			} catch (error) {
				if (error instanceof SecurityPermissionError) return { error: error.message, status: error.status };
				throw error;
			}
			return { status: securityService.status(await securityService.getSettings(guildId), guildId) };
		},
		{
			errorMessage: (_request, error) =>
				discordApiErrorText(error, {
					permission: '시루 권한이 모자라요. 서버 설정에서 시루 역할의 권한을 확인해 주세요.',
					fallback: '보안 설정을 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.'
				})
		}
	);
}
