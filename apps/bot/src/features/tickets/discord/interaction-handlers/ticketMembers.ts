import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction, type StringSelectMenuInteraction, type UserSelectMenuInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { ticketId } from '../customIds.ts';
import { ticketMembersView } from '../views/ticket.ts';

type MembersInteraction = ButtonInteraction<'cached'> | UserSelectMenuInteraction<'cached'> | StringSelectMenuInteraction<'cached'>;
type Change = { type: 'add' | 'remove'; userId: string };

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.MessageComponent })
export class TicketMembersHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction | UserSelectMenuInteraction | StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const action = ticketId.decode(interaction.customId)?.action;
		if (action === 'members') return this.some<Change | null>(null);
		if (interaction.isButton()) return this.none();
		const userId = interaction.values[0]!;
		if (action === 'addMember') return this.some<Change | null>({ type: 'add', userId });
		if (action === 'removeMember') return this.some<Change | null>({ type: 'remove', userId });
		return this.none();
	}

	public override async run(interaction: MembersInteraction, change: Change | null) {
		if (change) await interaction.deferUpdate();
		else await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });

		const feedback = change ? await this.apply(interaction, change) : undefined;
		const { ticketService } = this.container;
		const { guild, member, channelId } = interaction;
		const ticket = await ticketService.getOpenTicket(guild.id, channelId);
		if (!ticket) throw new AppError('not_found', `${emoji('error')} 열려 있는 티켓 채널이 아니에요.`, { ephemeral: true });
		if (!(await ticketService.canManageMembers(guild, ticket, member))) {
			throw new AppError('forbidden', `${emoji('error')} 티켓 신청자와 스태프만 사람을 추가하거나 뺄 수 있어요.`, { ephemeral: true });
		}
		const invited = await Promise.all(
			ticketService.invitedMemberIds(guild, ticket).map(async (id) => {
				const invitee = await guild.members.fetch(id).catch(() => null);
				return { id, name: invitee?.displayName ?? '나간 멤버' };
			})
		);
		await interaction.editReply({
			components: [ticketMembersView({ ownerId: ticket.ownerId, claimedById: ticket.claimedById, invited, feedback })],
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] }
		});
	}

	private async apply(interaction: MembersInteraction, { type, userId }: Change): Promise<string> {
		const { guild, channelId, member } = interaction;
		const result = await this.container.ticketService.modifyMemberAccess(guild, channelId, userId, type, member);
		if (!result.ok) return `${emoji('error')} ${result.reason}`;
		return `${emoji('success')} <@${userId}> 님을 ${type === 'add' ? '추가했어요' : '뺐어요'}.`;
	}
}
