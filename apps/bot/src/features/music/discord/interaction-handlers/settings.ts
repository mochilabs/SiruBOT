import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import {
	MessageFlags,
	type ButtonInteraction,
	type StringSelectMenuInteraction,
	type RoleSelectMenuInteraction,
	type ChannelSelectMenuInteraction
} from 'discord.js';
import { settingsId } from '../customIds.ts';
import { settingsPageOf } from '../settings/links.ts';
import { renderSettings } from '../settings/render.ts';
import { SETTINGS_ACTIONS, isSettingsModalAction } from '../settings/index.ts';
import type { SettingsComponentAction, SettingsContext, SettingsEntry, SettingsInteraction } from '../settings/types.ts';
import { checkManageGuild } from '../utils/permissionCheck.ts';
import { errorView } from '../../../../lib/errorView.ts';
import { missingPermissionMessage } from '../../../../lib/manageGuild.ts';

export { SETTINGS_ACTIONS };

export default class SettingsInteractionHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, {
			...options,
			interactionHandlerType: InteractionHandlerTypes.MessageComponent
		});
	}

	public override parse(interaction: ButtonInteraction | StringSelectMenuInteraction | RoleSelectMenuInteraction | ChannelSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const decoded = settingsId.decode(interaction.customId);
		if (!decoded || isSettingsModalAction(decoded.action)) return this.none();
		if (interaction.isStringSelectMenu() && settingsPageOf(interaction.customId, interaction.values)) return this.none();
		return this.some({ action: decoded.action });
	}

	public async run(interaction: SettingsInteraction, { action }: { action: SettingsComponentAction }) {
		if (!checkManageGuild(interaction.member)) {
			await interaction.reply({
				flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
				components: [errorView(missingPermissionMessage())]
			});
			return;
		}

		const ctx: SettingsContext = { interaction, guildId: interaction.guildId, channelId: interaction.channelId, services: this.container };
		const entry: SettingsEntry = SETTINGS_ACTIONS[action];

		// 모달은 응답 자체여야 하므로 deferUpdate 전에 연다.
		if ('preDefer' in entry) {
			await entry.preDefer(ctx);
			return;
		}

		await interaction.deferUpdate();

		const mode = typeof entry.mode === 'function' ? entry.mode(ctx) : entry.mode;
		const result = await entry.apply?.(ctx);

		await renderSettings(interaction, mode, result ?? undefined);
	}
}
