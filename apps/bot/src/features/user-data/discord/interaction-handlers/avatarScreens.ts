import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import { sharedAvatar, showAvatar } from '../avatarPanel.ts';
import { avatarId } from '../customIds.ts';

type ParsedId = NonNullable<ReturnType<typeof avatarId.decode>>;

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.Button })
export class AvatarScreensHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction) {
		const id = avatarId.decode(interaction.customId);
		return id ? this.some(id) : this.none();
	}

	public override async run(interaction: ButtonInteraction, id: ParsedId) {
		const { screenTurns } = this.container;
		const loadUser = () => interaction.client.users.fetch(id.userId);
		if (id.action === 'show') {
			return screenTurns.run(interaction, async () => {
				await interaction.deferUpdate();
				await showAvatar(interaction, await loadUser(), id);
			});
		}
		await interaction.deferUpdate();
		await screenTurns.shareOnce(interaction, async () => interaction.followUp(await sharedAvatar(interaction, await loadUser(), id.kind)));
	}
}
