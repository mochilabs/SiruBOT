import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { StringSelectMenuInteraction } from 'discord.js';
import { settingsPageOf } from '../../../music/index.ts';
import { normalizeTtsChannel } from '../../application/ttsUserSettings.ts';
import { ttsId } from '../customIds.ts';
import { applyTtsPanelUpdate, openTtsServerPanel, setTtsServerAlerts } from '../ttsPanel.ts';
import { TTS_ALERTS, TTS_VOICE_DEFAULT_VALUE } from '../views/ttsView.ts';

type Run = (interaction: StringSelectMenuInteraction<'cached'>) => Promise<void>;

function resolveRun(customId: string, values: string[]): Run | null {
	if (settingsPageOf(customId, values) === 'tts') {
		return async (interaction) => {
			await interaction.deferUpdate();
			await openTtsServerPanel(interaction, 'settings');
		};
	}
	const id = ttsId.decode(customId);
	const value = values[0]!;
	switch (id?.action) {
		case 'lang':
			return (interaction) => applyTtsPanelUpdate(interaction, null, value);
		case 'voice':
			return (interaction) => applyTtsPanelUpdate(interaction, { voice: value === TTS_VOICE_DEFAULT_VALUE ? null : value }, id.lang);
		case 'channel':
			return (interaction) => applyTtsPanelUpdate(interaction, { channel: normalizeTtsChannel(value) }, id.lang);
		case 'serverAlerts':
			return (interaction) => setTtsServerAlerts(interaction, id.from, new Set(TTS_ALERTS.filter((alert) => values.includes(alert))));
		default:
			return null;
	}
}

@ApplyOptions<InteractionHandler.Options>({
	interactionHandlerType: InteractionHandlerTypes.SelectMenu
})
export class TtsPanelSelectHandler extends InteractionHandler {
	public override parse(interaction: StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const run = resolveRun(interaction.customId, interaction.values);
		return run ? this.some(run) : this.none();
	}

	public override async run(interaction: StringSelectMenuInteraction<'cached'>, run: Run) {
		await run(interaction);
	}
}
