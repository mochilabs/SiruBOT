import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ButtonInteraction, MenuActionItemInteraction } from 'discord.js';
import { ttsId } from '../customIds.ts';
import { openTtsDictionaryPanel } from '../ttsDictionaryPanel.ts';
import { applyTtsPanelUpdate, openTtsPanel, openTtsServerPanel, toggleTtsChannel } from '../ttsPanel.ts';

type ParsedId = NonNullable<ReturnType<typeof ttsId.decode>>;

const BUTTON_ACTIONS: ReadonlySet<ParsedId['action']> = new Set(['toggle', 'reset', 'channel', 'dictionary', 'home', 'server', 'serverChannel']);

@ApplyOptions<InteractionHandler.Options>({
	interactionHandlerType: InteractionHandlerTypes.MessageComponent
})
export class TtsPanelButtonHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction | MenuActionItemInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const decoded = ttsId.decode(interaction.customId);
		return decoded && BUTTON_ACTIONS.has(decoded.action) ? this.some(decoded) : this.none();
	}

	public override async run(interaction: ButtonInteraction<'cached'> | MenuActionItemInteraction<'cached'>, id: ParsedId) {
		switch (id.action) {
			case 'toggle': {
				const preset = await this.container.ttsUserSettings.get(interaction.guildId, interaction.user.id);
				await applyTtsPanelUpdate(interaction, { enabled: !preset.enabled }, id.lang);
				return;
			}
			case 'reset':
				await applyTtsPanelUpdate(interaction, { voice: null, channel: 'both' }, id.lang);
				return;
			case 'channel':
				await applyTtsPanelUpdate(interaction, { channel: id.side }, id.lang);
				return;
			case 'serverChannel':
				await toggleTtsChannel(interaction, id.from);
				return;
			case 'home':
				await interaction.deferUpdate();
				await openTtsPanel(interaction);
				return;
			case 'server':
				await interaction.deferUpdate();
				await openTtsServerPanel(interaction, 'voice');
				return;
			case 'dictionary':
				await interaction.deferUpdate();
				await openTtsDictionaryPanel(interaction);
		}
	}
}
