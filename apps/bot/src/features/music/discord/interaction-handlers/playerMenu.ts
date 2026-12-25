import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, type StringSelectMenuInteraction } from 'discord.js';
import type { Track } from 'lavalink-client';
import * as guildPlayback from '../../../../services/guildSettings/playback.ts';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { controllerId } from '../customIds.ts';
import { openLyrics } from '../managers/lyricsSession.ts';
import { openRecommendations } from '../managers/recommendSession.ts';
import { openTrackSave } from '../managers/trackSaveSession.ts';
import { closeEphemeralMenu, redrawController } from '../utils/controllerRefresh.ts';
import { saveToFavorites } from '../utils/favorites.ts';
import { GUARD_MESSAGES, guardPlayerAccess, replyGuardError } from '../utils/interactionGuards.ts';
import { openRecentTracks } from '../utils/panelIdleActions.ts';
import { setRepeat, shuffleQueue, toggleAutoplay } from '../utils/playerActions.ts';
import { filterView } from '../views/filter.ts';
import { isPlayerMenuChoice, seekModal, volumeModal, type PlayerMenuChoice } from '../views/playerMenu.ts';

const REPEAT_CHOICES = { 'repeat:queue': 'queue', 'repeat:track': 'track', 'repeat:off': 'off' } as const;

export default class PlayerMenuHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.SelectMenu });
	}

	public override parse(interaction: StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild() || controllerId.decode(interaction.customId)?.action !== 'more') return this.none();
		const choice = interaction.values[0];
		return isPlayerMenuChoice(choice) ? this.some(choice) : this.none();
	}

	public async run(interaction: StringSelectMenuInteraction<'cached'>, choice: PlayerMenuChoice) {
		const player = this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined;
		try {
			await this.open(interaction, choice, player);
		} finally {
			await closeEphemeralMenu(interaction);
			// 다시 그려야 고른 항목이 지워져 같은 항목을 또 고를 수 있어요.
			if (player?.queue.current) await redrawController(interaction, player).catch(() => null);
		}
	}

	private async open(interaction: StringSelectMenuInteraction<'cached'>, choice: PlayerMenuChoice, player: CustomPlayer | undefined) {
		switch (choice) {
			case 'recent':
				await openRecentTracks(interaction);
				return;
			case 'lyrics':
			case 'favorite':
			case 'save':
			case 'recommend': {
				const current = player?.queue.current;
				if (!player || !current) {
					await replyGuardError(interaction, GUARD_MESSAGES.noPlayer());
					return;
				}
				await this.openForTrack(interaction, choice, player, current);
				return;
			}
			case 'filter': {
				if (!(await guardPlayerAccess(interaction, player, { dj: true }))) return;
				await this.openFilter(interaction);
				return;
			}
			case 'repeat:queue':
			case 'repeat:track':
			case 'repeat:off':
			case 'shuffle':
			case 'autoplay': {
				if (!player) {
					await replyGuardError(interaction, GUARD_MESSAGES.noPlayer());
					return;
				}
				if (choice === 'shuffle') await shuffleQueue(interaction);
				else if (choice === 'autoplay') await toggleAutoplay(interaction);
				else await setRepeat(interaction, REPEAT_CHOICES[choice]);
				return;
			}
			case 'seek':
			case 'volume': {
				const guarded = await guardPlayerAccess(interaction, player, { dj: true });
				if (!guarded) return;
				await interaction.showModal(choice === 'seek' ? seekModal() : volumeModal(await this.volumeLevels(interaction.guildId)));
				return;
			}
		}
	}

	private async openForTrack(
		interaction: StringSelectMenuInteraction<'cached'>,
		choice: 'lyrics' | 'favorite' | 'save' | 'recommend',
		player: CustomPlayer,
		current: Track
	) {
		if (choice === 'favorite') await saveToFavorites(interaction, current);
		else if (choice === 'save') await openTrackSave(interaction, current);
		else if (choice === 'recommend') await openRecommendations(interaction, player, current);
		else {
			await interaction.deferReply();
			await openLyrics(interaction);
		}
	}

	private async openFilter(interaction: StringSelectMenuInteraction<'cached'>) {
		const { filters } = this.container;
		const state = filters.getState(interaction.guildId);
		if (!state) return;
		const userId = interaction.user.id;
		await interaction.reply({
			components: [filterView({ state, presetOwner: { userId, presets: await filters.listUserEqPresets(userId) } })],
			flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
		});
	}

	private async volumeLevels(guildId: string) {
		const store = this.container.guildService;
		const [music, tts, duck] = await Promise.all([
			guildPlayback.getVolume(store, guildId),
			guildPlayback.getTtsVolume(store, guildId),
			guildPlayback.getTtsDuck(store, guildId)
		]);
		return { music, tts, duck: Math.round(duck * 100) };
	}
}
