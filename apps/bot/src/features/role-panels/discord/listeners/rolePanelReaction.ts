import { container, Events, Listener } from '@sapphire/framework';
import { ApplyOptions } from '@sapphire/decorators';
import { MessageFlags, type MessageReaction, type PartialMessageReaction, type PartialUser, type User } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { notice } from '../../../../lib/notice.ts';
import { isModuleEnabled } from '../../../../services/guildSettings/modules.ts';
import { rolePanelEmojiKey } from '@sirubot/utils/rolePanel';

type ReactionAction = 'grant' | 'revoke';

async function handleReaction(reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser, action: ReactionAction): Promise<void> {
	if (user.bot) return;
	const service = container.rolePanelService;
	try {
		if (reaction.message.guildId && !(await isModuleEnabled(container.guildService, reaction.message.guildId, 'community'))) return;
		const message = reaction.message.partial ? await reaction.message.fetch() : reaction.message;
		const guild = message.guild;
		if (!guild) return;
		if (!(await isModuleEnabled(container.guildService, guild.id, 'community'))) return;

		const panel = await service.findReactionPanel(guild.id, message.id);
		if (!panel) return;

		const resolved = reaction.partial ? await reaction.fetch() : reaction;
		const key = rolePanelEmojiKey(resolved.emoji.id ? `<:x_x:${resolved.emoji.id}>` : (resolved.emoji.name ?? ''));
		const button = panel.buttons.find((candidate) => candidate.emoji && rolePanelEmojiKey(candidate.emoji) === key);

		const selfKey = `${message.id}:${user.id}:${key}`;
		if (!button) {
			// 패널에 없는 이모지로 단 반응은 치워서 패널이 어지러워지지 않게 해요.
			if (action === 'grant') {
				service.markSelfRemoved(selfKey);
				await resolved.users.remove(user.id).catch(() => service.clearSelfRemoved(selfKey));
			}
			return;
		}
		if (action === 'revoke' && service.hasSelfRemoved(selfKey)) {
			service.clearSelfRemoved(selfKey);
			return;
		}

		const member = await guild.members.fetch(user.id).catch(() => null);
		if (!member) return;

		const result = await service.applyRole(guild, member, panel.id, button.roleId, action);
		if (result.ok || action === 'revoke') return;

		service.markSelfRemoved(selfKey);
		await resolved.users.remove(user.id).catch(() => service.clearSelfRemoved(selfKey));
		await user
			.send({
				components: [notice(`${emoji('error')} **${guild.name}** 역할 패널: ${result.reason}`)],
				flags: [MessageFlags.IsComponentsV2]
			})
			.catch(() => null);
	} catch (error) {
		container.logger.warn(`[rolePanel] reaction ${action} failed: ${error instanceof Error ? error.message : String(error)}`);
	}
}

// 한 파일에 리스너가 둘이라 이름을 따로 줘요 — 이름이 같으면 나중에 로드된 쪽이 앞의 쪽을 unload해요 (Sapphire Store.insert).
@ApplyOptions<Listener.Options>({ name: 'rolePanelReactionAdd', event: Events.MessageReactionAdd })
export class RolePanelReactionAddListener extends Listener {
	public override run(reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser): Promise<void> {
		return container.rolePanelService.enqueueReaction(`${reaction.message.guildId}:${user.id}`, () => handleReaction(reaction, user, 'grant'));
	}
}

@ApplyOptions<Listener.Options>({ name: 'rolePanelReactionRemove', event: Events.MessageReactionRemove })
export class RolePanelReactionRemoveListener extends Listener {
	public override run(reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser): Promise<void> {
		return container.rolePanelService.enqueueReaction(`${reaction.message.guildId}:${user.id}`, () => handleReaction(reaction, user, 'revoke'));
	}
}
