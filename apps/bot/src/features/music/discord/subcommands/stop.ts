import { container } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ChatInputCommandInteraction, MessageFlags, SlashCommandSubcommandBuilder } from 'discord.js';
import * as view from '../views/stop.ts';
import { deletePanelNoticeLater } from '../../lavalink/panelNotice.ts';
import { confirm } from '../../../../lib/confirmation.ts';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { actorFromMember } from '../../application/actor.ts';

export const name = 'stop';
export const ko = COMMAND_NAMES.stop;
export const description = '대기열을 정리하고 노래를 멈춰요.';
export const descriptionEn = 'Clear the queue and stop playing.';
export const preconditions = ['NodeAvailable', 'VoiceConnected', 'SameVoiceChannel', 'SongPlaying', 'DJOrAlone'];

export function build(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	return sub.setName(name).setNameLocalizations({ ko }).setDescription(descriptionEn).setDescriptionLocalizations({ ko: description });
}

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	const player = container.audio.getPlayer(interaction.guildId);
	const queued = player ? getUserQueuedTracks(player).length : 0;
	const needsConfirm = queued >= view.STOP_CONFIRM_MIN_QUEUED;
	await interaction.deferReply({ flags: needsConfirm ? [MessageFlags.Ephemeral] : [] });
	if (needsConfirm) {
		const { confirmed } = await confirm(interaction, view.stopConfirmation(queued));
		if (!confirmed) return;
	}
	await container.music.stop(actorFromMember(interaction.member));

	const payload = { components: [view.stop()], flags: [MessageFlags.IsComponentsV2] as const };
	if (needsConfirm) await interaction.deleteReply().catch(() => null);
	const reply = needsConfirm ? await interaction.followUp(payload) : await interaction.editReply(payload);
	await deletePanelNoticeLater(container.guildService, interaction.guildId, reply, container.guildJobScheduler);
}
