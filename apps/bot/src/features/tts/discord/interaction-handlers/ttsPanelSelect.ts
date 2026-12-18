import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { StringSelectMenuInteraction } from 'discord.js';
import type { TtsUserSettingsService } from '../../application/ttsUserSettings.ts';
import { normalizeTtsChannel, normalizeTtsEmotion } from '../../application/ttsUserSettings.ts';
import { applyTtsPanelUpdate } from '../ttsPanel.ts';
import { normalizePanelLang, TTS_VOICE_DEFAULT_VALUE } from '../views/ttsView.ts';
import { ttsId } from '../customIds.ts';

@ApplyOptions<InteractionHandler.Options>({
	interactionHandlerType: InteractionHandlerTypes.SelectMenu
})
export class TtsPanelSelectHandler extends InteractionHandler {
	public override parse(interaction: StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const value = interaction.values[0];
		const decoded = ttsId.decode(interaction.customId);
		if (!decoded) return this.none();
		const lang = normalizePanelLang(decoded.lang);
		if (decoded.action === 'lang') return this.some({ patch: null, lang: value });
		if (decoded.action === 'voice') return this.some({ patch: { voice: value === TTS_VOICE_DEFAULT_VALUE ? null : value }, lang });
		if (decoded.action === 'channel') return this.some({ patch: { channel: normalizeTtsChannel(value) }, lang });
		if (decoded.action === 'emotion') return this.some({ patch: { emotion: normalizeTtsEmotion(value) }, lang });
		return this.none();
	}

	public override async run(
		interaction: StringSelectMenuInteraction<'cached'>,
		{ patch, lang }: { patch: Parameters<TtsUserSettingsService['set']>[2] | null; lang: string }
	) {
		await applyTtsPanelUpdate(this.container, interaction, patch, lang);
	}
}
