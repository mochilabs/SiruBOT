import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction, type ChannelSelectMenuInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { assertCanManageGuild } from '../../../../lib/manageGuild.ts';
import { settingsPageOf } from '../../../music/index.ts';
import { ticketSettingsId } from '../customIds.ts';
import { ticketSettingsView } from '../views/ticket.ts';

type SettingsInteraction = ButtonInteraction<'cached'> | ChannelSelectMenuInteraction<'cached'> | StringSelectMenuInteraction<'cached'>;
type Step = { action: 'open' } | { action: 'channel'; channelId: string } | { action: 'post'; channelId: string } | { action: 'menu' };

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.MessageComponent })
export class TicketSettingsHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction | ChannelSelectMenuInteraction | StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		if (interaction.isStringSelectMenu()) {
			return settingsPageOf(interaction.customId, interaction.values) === 'ticket' ? this.some<Step>({ action: 'open' }) : this.none();
		}
		const id = ticketSettingsId.decode(interaction.customId);
		if (!id) return this.none();
		if (id.action !== 'channel') return this.some<Step>(id);
		return interaction.isChannelSelectMenu() ? this.some<Step>({ action: 'channel', channelId: interaction.values[0]! }) : this.none();
	}

	public override async run(interaction: SettingsInteraction, step: Step) {
		assertCanManageGuild(interaction);
		await interaction.deferUpdate();
		const feedback = await this.apply(interaction, step);

		const { ticketService } = this.container;
		const { guildId, channelId } = interaction;
		const [config, openTicket] = await Promise.all([ticketService.getConfig(guildId), ticketService.getOpenTicket(guildId, channelId)]);
		const view = ticketSettingsView({
			guildId,
			enabled: config?.enabled ?? false,
			postedChannelId: config?.panelMessageId ? config.panelChannelId : null,
			targetChannelId: 'channelId' in step ? step.channelId : channelId,
			isTicketChannel: openTicket !== null,
			feedback
		});
		await interaction.editReply({ components: [view], flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });
	}

	private async apply(interaction: SettingsInteraction, step: Step): Promise<string | undefined> {
		const { ticketService, logger } = this.container;
		try {
			if (step.action === 'post') {
				await ticketService.postPanel(interaction.guild, step.channelId);
				return `${emoji('success')} <#${step.channelId}>에 티켓 패널을 올렸어요.`;
			}
			if (step.action === 'menu') {
				await ticketService.repostMenu(interaction.guild, interaction.channelId);
				return `${emoji('success')} 티켓 메뉴를 다시 올렸어요.`;
			}
			return undefined;
		} catch (error) {
			if (error instanceof AppError) return `${emoji('error')} ${error.message}`;
			logger.error(`[ticket] ${step.action} failed (guild ${interaction.guildId}): ${error}`);
			return `${emoji('error')} 올리지 못했어요. 시루가 그 채널에 메시지를 보낼 수 있는지 확인해 주세요.`;
		}
	}
}
