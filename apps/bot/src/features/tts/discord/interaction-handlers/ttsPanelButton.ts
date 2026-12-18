import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import { applyTtsPanelUpdate } from '../ttsPanel.ts';
import { normalizePanelLang } from '../views/ttsView.ts';
import { ttsId } from '../customIds.ts';

@ApplyOptions<InteractionHandler.Options>({
	interactionHandlerType: InteractionHandlerTypes.Button
})
export class TtsPanelButtonHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const decoded = ttsId.decode(interaction.customId);
		if (!decoded || (decoded.action !== 'toggle' && decoded.action !== 'reset')) return this.none();
		return this.some({ action: decoded.action, lang: normalizePanelLang(decoded.lang) });
	}

	public override async run(interaction: ButtonInteraction<'cached'>, { action, lang }: { action: 'toggle' | 'reset'; lang: string }) {
		if (action === 'toggle') {
			const preset = await this.container.ttsUserSettings.get(interaction.guildId, interaction.user.id);
			await applyTtsPanelUpdate(this.container, interaction, { enabled: !preset.enabled }, lang);
			return;
		}
		await applyTtsPanelUpdate(this.container, interaction, { voice: null, channel: 'both', emotion: 'neutral' }, lang);
	}
}
