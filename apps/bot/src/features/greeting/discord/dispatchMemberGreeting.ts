import type { GreetingKind } from '@sirubot/utils';
import type { Guild, GuildMember, PartialGuildMember } from 'discord.js';
import type { AppLogger } from '../../../lib/appLogger.ts';
import type { GuildService } from '../../../services/guildService.ts';
import { isMessageFeatureEnabled } from '../../../services/guildSettings/modules.ts';
import type { GreetingMemberInfo, MemberGreetingService } from '../application/memberGreetingService.ts';

const KIND_LABELS: Record<GreetingKind, string> = { welcome: '환영', goodbye: '작별' };

export interface DispatchMemberGreetingDeps {
	guildService: GuildService;
	memberGreetingService: Pick<MemberGreetingService, 'dispatch'>;
	logger: Pick<AppLogger, 'warn'>;
}

export async function dispatchMemberGreeting(
	deps: DispatchMemberGreetingDeps,
	guild: Guild,
	kind: GreetingKind,
	member: GuildMember | PartialGuildMember
): Promise<void> {
	if (!(await isMessageFeatureEnabled(deps.guildService, guild.id, 'greeting').catch(() => true))) return;
	const payload: GreetingMemberInfo = {
		user: { id: member.id, username: member.user?.username ?? member.displayName },
		displayName: member.displayName,
		mention: member.toString(),
		avatarUrl: member.displayAvatarURL({ size: 256, extension: 'png' })
	};
	try {
		await deps.memberGreetingService.dispatch(guild, kind, payload);
	} catch (error) {
		deps.logger.warn(`${KIND_LABELS[kind]} 인사 처리 실패 (guild ${guild.id}): ${error}`);
	}
}
