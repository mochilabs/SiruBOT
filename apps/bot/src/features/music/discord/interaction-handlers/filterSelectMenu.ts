import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { findBuiltinEqPreset } from '@sirubot/utils/audioFilters';
import { MessageFlags, type StringSelectMenuInteraction } from 'discord.js';
import { filterPresetOwnerId, filterView } from '../views/filter.ts';
import { filterId } from '../customIds.ts';
import { actorFromMember } from '../../application/actor.ts';
import { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { GUARD_MESSAGES, guardPlayerAccess, replyGuardError } from '../utils/interactionGuards.ts';

export default class FilterInteractionHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, {
			...options,
			interactionHandlerType: InteractionHandlerTypes.SelectMenu
		});
	}

	public override parse(interaction: StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const decoded = filterId.decode(interaction.customId);
		if (decoded?.action === 'userEq') return this.some({ action: 'userEq' as const, owner: decoded.owner });
		if (decoded?.action !== 'select' && decoded?.action !== 'eq') return this.none();
		return this.some({ action: decoded.action, owner: null });
	}

	public async run(
		interaction: StringSelectMenuInteraction<'cached'>,
		{ action, owner }: { action: 'select' | 'eq' | 'userEq'; owner: string | null }
	) {
		const value = interaction.values[0] ?? '';
		// 내 프리셋이 든 메뉴에도 기본 프리셋이 함께 있어서, 고른 값으로 구분해요.
		const isUserPreset = action === 'userEq' && !findBuiltinEqPreset(value);
		if (isUserPreset && owner !== interaction.user.id) {
			await replyGuardError(interaction, GUARD_MESSAGES.presetOwnerOnly);
			return;
		}
		await interaction.deferUpdate();
		const player = await guardPlayerAccess(
			interaction,
			this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined,
			GUARD_MESSAGES.djOnlyFilter
		);
		if (!player) return;

		const actor = actorFromMember(interaction.member);
		const { filters } = this.container;
		const state =
			action === 'select'
				? await filters.setToggles(actor, interaction.values)
				: isUserPreset
					? await filters.applyUserEqPreset(actor, value)
					: await filters.applyBuiltinEqPreset(actor, value);

		const ownerId = filterPresetOwnerId(interaction.message);
		await interaction.editReply({
			components: [
				filterView({ state, presetOwner: ownerId ? { userId: ownerId, presets: await filters.listUserEqPresets(ownerId) } : undefined })
			],
			flags: [MessageFlags.IsComponentsV2]
		});
	}
}
