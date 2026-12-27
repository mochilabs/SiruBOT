import { emoji } from '@sirubot/utils';
import { SECURITY_TIMEOUT_MINUTES, type SecurityAction } from '@sirubot/utils/security';
import {
	ChannelType,
	DiscordAPIError,
	PermissionFlagsBits,
	PermissionsBitField,
	RESTJSONErrorCodes,
	type Client,
	type Guild,
	type GuildMember,
	type Message,
	type MessageCreateOptions,
	type MessageEditOptions
} from 'discord.js';
import type { AppLogger } from '../../../lib/appLogger.ts';
import { ownedGuildChannel } from '../../../lib/guildChannelChecks.ts';
import type { DeletedMessage, SecurityDiscordPort, SecurityKind, SecurityPermission } from '../application/securityService.ts';

const TRAP_CHANNEL_NAME = '글-쓰지-마세요';
const BAN_DELETE_SECONDS = 60 * 60;
const CONTENT_MAX_LENGTH = 300;

const PERMISSIONS: Record<SecurityPermission, { flag: bigint; label: string }> = {
	manageMessages: { flag: PermissionFlagsBits.ManageMessages, label: '메시지 관리' },
	timeout: { flag: PermissionFlagsBits.ModerateMembers, label: '멤버 타임아웃' },
	kick: { flag: PermissionFlagsBits.KickMembers, label: '멤버 추방' },
	ban: { flag: PermissionFlagsBits.BanMembers, label: '멤버 차단' },
	manageChannels: { flag: PermissionFlagsBits.ManageChannels, label: '채널 관리' }
};
const REASONS: Record<SecurityKind, string> = { spam: '시루봇 보안: 도배', trap: '시루봇 보안: 함정 채널에 글을 씀' };

export interface SecurityDiscordDeps {
	getClient: () => Client;
	logger: AppLogger;
}

const isCode = (error: unknown, ...codes: number[]) => error instanceof DiscordAPIError && codes.includes(Number(error.code));

function describe(message: Message): string {
	const extras = [
		message.attachments.size > 0 ? `(첨부 파일 ${message.attachments.size}개)` : '',
		message.stickers.size > 0 ? `(스티커 ${message.stickers.size}개)` : ''
	];
	return [message.content.slice(0, CONTENT_MAX_LENGTH), ...extras].filter(Boolean).join(' ') || '(내용 없음)';
}

export function createSecurityDiscord(deps: SecurityDiscordDeps): SecurityDiscordPort {
	const guildOf = (guildId: string): Guild | undefined => deps.getClient().guilds.cache.get(guildId);
	const textChannel = (guildId: string, channelId: string) => {
		const channel = ownedGuildChannel(deps.getClient(), guildId, channelId);
		return channel?.isTextBased() ? channel : null;
	};
	const memberOf = async (guildId: string, userId: string): Promise<GuildMember | null> =>
		(await guildOf(guildId)
			?.members.fetch(userId)
			.catch(() => null)) ?? null;
	const warn = (what: string, error: unknown) =>
		deps.logger.warn(`[security] ${what} 실패: ${error instanceof Error ? error.message : String(error)}`);

	const canPunish = (member: GuildMember, action: SecurityAction): boolean => {
		switch (action) {
			case 'timeout':
				return member.moderatable;
			case 'kick':
				return member.kickable;
			case 'ban':
				return member.bannable;
			default:
				return true;
		}
	};

	return {
		guildName: (guildId) => guildOf(guildId)?.name ?? '서버',

		async sweep(guildId, userId, since) {
			const channels = [...(guildOf(guildId)?.channels.cache.values() ?? [])];
			const deleted = await Promise.all(
				channels.map(async (channel): Promise<DeletedMessage[]> => {
					if (!channel.isTextBased()) return [];
					const messages = [...channel.messages.cache.values()].filter(
						(message) => message.author?.id === userId && message.createdTimestamp >= since
					);
					if (messages.length === 0) return [];
					const found = messages.map((message) => ({ messageId: message.id, channelId: channel.id, content: describe(message) }));
					try {
						if (messages.length === 1) await messages[0]!.delete();
						else await channel.bulkDelete(messages.map((message) => message.id));
						return found;
					} catch (error) {
						if (isCode(error, RESTJSONErrorCodes.UnknownMessage)) return found;
						warn(`글 지우기 (채널 ${channel.id})`, error);
						return [];
					}
				})
			);
			return deleted.flat();
		},

		async deleteMessage(channelId, messageId) {
			const channel = deps.getClient().channels.cache.get(channelId);
			if (!channel?.isTextBased() || channel.isDMBased()) return;
			await channel.messages.delete(messageId).catch((error: unknown) => {
				if (!isCode(error, RESTJSONErrorCodes.UnknownMessage)) warn(`초대 링크 지우기 (채널 ${channelId})`, error);
			});
		},

		async canPunish(guildId, userId, action) {
			const member = await memberOf(guildId, userId);
			return member !== null && canPunish(member, action);
		},

		async punish(guildId, userId, action, kind) {
			const member = await memberOf(guildId, userId);
			if (!member) return false;
			const reason = REASONS[kind];
			try {
				if (action === 'timeout') await member.timeout(SECURITY_TIMEOUT_MINUTES * 60_000, reason);
				else if (action === 'kick') await member.kick(reason);
				else if (action === 'ban') await member.ban({ reason, deleteMessageSeconds: kind === 'trap' ? BAN_DELETE_SECONDS : 0 });
				return true;
			} catch (error) {
				warn(`${action} (guild ${guildId})`, error);
				return false;
			}
		},

		async dm(userId, payload) {
			try {
				const user = await deps.getClient().users.fetch(userId);
				const sent = await user.send(payload);
				return async () => {
					await sent.delete().catch(() => undefined);
				};
			} catch (error) {
				if (!isCode(error, RESTJSONErrorCodes.CannotSendMessagesToThisUser)) warn('안내 DM', error);
				return null;
			}
		},

		async send(guildId, channelId, payload: MessageCreateOptions) {
			const channel = textChannel(guildId, channelId);
			if (!channel?.isSendable()) return null;
			try {
				return (await channel.send(payload)).id;
			} catch (error) {
				warn(`보내기 (채널 ${channelId})`, error);
				return null;
			}
		},

		async edit(guildId, channelId, messageId, payload) {
			const channel = textChannel(guildId, channelId);
			if (!channel) return 'failed';
			try {
				await channel.messages.edit(messageId, payload as MessageEditOptions);
				return 'ok';
			} catch (error) {
				if (isCode(error, RESTJSONErrorCodes.UnknownMessage)) return 'gone';
				warn(`고치기 (채널 ${channelId})`, error);
				return 'failed';
			}
		},

		async remove(guildId, channelId, messageId) {
			await textChannel(guildId, channelId)
				?.messages.delete(messageId)
				.catch(() => undefined);
		},

		async inviteGuildId(guildId, code) {
			if (guildOf(guildId)?.vanityURLCode?.toLowerCase() === code.toLowerCase()) return guildId;
			try {
				return (await deps.getClient().fetchInvite(code)).guild?.id ?? null;
			} catch (error) {
				return isCode(error, RESTJSONErrorCodes.UnknownInvite) ? null : undefined;
			}
		},

		async trapChannelProblem(guildId, channelId) {
			const guild = guildOf(guildId);
			const channel = guild?.channels.cache.get(channelId);
			if (!guild || channel?.type !== ChannelType.GuildText) return '일반 텍스트 채널만 함정으로 쓸 수 있어요.';
			if ([guild.rulesChannelId, guild.systemChannelId, guild.publicUpdatesChannelId].includes(channelId)) {
				return '규칙이나 시스템 메시지가 올라오는 채널은 함정으로 쓸 수 없어요.';
			}
			const me = guild.members.me;
			const allowed = me && channel.permissionsFor(me).has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]);
			return allowed ? null : '시루봇이 그 채널을 보거나 글을 쓸 수 없어요. 채널 권한을 확인해 주세요.';
		},

		async createTrapChannel(guildId) {
			const guild = guildOf(guildId)!;
			const channel = await guild.channels.create({
				name: TRAP_CHANNEL_NAME,
				type: ChannelType.GuildText,
				reason: '시루봇 보안: 허니팟 켜기',
				permissionOverwrites: [
					{ id: guild.roles.everyone.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
					{ id: guild.members.me!.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] }
				]
			});
			return channel.id;
		},

		async deleteChannel(guildId, channelId) {
			await guildOf(guildId)
				?.channels.delete(channelId)
				.catch(() => undefined);
		},

		permissionStatus(guildId, needed) {
			const guild = guildOf(guildId);
			const me = guild?.members.me;
			if (!guild || !me) return { missingPermissions: [], permissionUrl: null };
			const missing = needed.map((name) => PERMISSIONS[name]).filter(({ flag }) => !me.permissions.has(flag));
			if (missing.length === 0) return { missingPermissions: [], permissionUrl: null };
			// Adding the bot again replaces the permissions of its own role, so the ones it has are asked for too.
			const wanted = new PermissionsBitField([guild.roles.botRoleFor(me)?.permissions ?? me.permissions, ...missing.map(({ flag }) => flag)]);
			const query = new URLSearchParams({
				client_id: guild.client.application.id,
				permissions: String(wanted.bitfield),
				scope: 'bot applications.commands',
				guild_id: guildId,
				disable_guild_select: 'true'
			});
			return {
				missingPermissions: missing.map(({ label }) => label),
				permissionUrl: `https://discord.com/oauth2/authorize?${query}`
			};
		}
	};
}

/** Staff can only act on members below them, as in Discord itself. */
export async function staffProblem(staff: GuildMember, userId: string, action: 'timeout' | 'ban'): Promise<string | null> {
	const needed = action === 'ban' ? PERMISSIONS.ban : PERMISSIONS.timeout;
	if (!staff.permissions.has(needed.flag)) return `${emoji('error')} ${needed.label} 권한이 있는 멤버만 쓸 수 있어요.`;
	if (!staff.guild.members.me?.permissions.has(needed.flag)) return `${emoji('error')} 시루봇에게 ${needed.label} 권한이 없어요.`;
	const target = await staff.guild.members.fetch(userId).catch(() => null);
	if (!target) return action === 'ban' ? null : `${emoji('error')} 이미 서버를 나간 멤버예요.`;
	const above = staff.id === staff.guild.ownerId || staff.roles.highest.comparePositionTo(target.roles.highest) > 0;
	if (!above) return `${emoji('error')} 나보다 역할이 같거나 높은 멤버에게는 쓸 수 없어요.`;
	return canStaffReach(target, action) ? null : `${emoji('error')} 시루봇보다 역할이 높은 멤버예요. 디스코드에서 직접 해 주세요.`;
}

const canStaffReach = (target: GuildMember, action: 'timeout' | 'ban'): boolean => (action === 'ban' ? target.bannable : target.moderatable);
