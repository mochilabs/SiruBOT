import { container } from '@sapphire/framework';
import { MUSIC_VOLUME_MAX, MUSIC_VOLUME_MIN } from '@sirubot/utils/playerLimits';
import { ChatInputCommandInteraction, MessageFlags, type SlashCommandBuilder } from 'discord.js';
import * as view from '../views/volume.ts';
import * as guildPlayback from '../../../../services/guildSettings/playback.ts';
import { actorFromMember } from '../../application/actor.ts';

export const name = 'volume' as const;
export const description = '노래 소리 크기를 바꿔요. 비우면 지금 볼륨을 보여줘요.';
export const descriptionEn = 'Set the player volume.';
export const preconditions = ['NodeAvailable', 'VoiceConnected', 'SameVoiceChannel', 'SongPlaying', 'DJOrAlone'];
export const shortReply = true;

export const addOptions = (builder: SlashCommandBuilder) =>
	builder.addIntegerOption((option) =>
		option
			.setName('level')
			.setNameLocalizations({ ko: '크기' })
			.setDescription(`Volume from ${MUSIC_VOLUME_MIN} to ${MUSIC_VOLUME_MAX}.`)
			.setDescriptionLocalizations({ ko: `${MUSIC_VOLUME_MIN}부터 ${MUSIC_VOLUME_MAX}까지 쓸 수 있어요.` })
			.setMinValue(MUSIC_VOLUME_MIN)
			.setMaxValue(MUSIC_VOLUME_MAX)
	);

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	await interaction.deferReply();
	const level = interaction.options.getInteger('level');
	await interaction.editReply({
		components: [level === null ? await currentVolumes(interaction.guildId) : await changeVolume(interaction, level)],
		flags: [MessageFlags.IsComponentsV2]
	});
}

async function changeVolume(interaction: ChatInputCommandInteraction<'cached'>, level: number) {
	const { volume, playing } = await container.music.setVolume(actorFromMember(interaction.member), level);
	return view.volumeUpdated({ volume, isPlaying: playing });
}

async function currentVolumes(guildId: string) {
	const [volume, ttsVolume, ttsDuck] = await Promise.all([
		guildPlayback.getVolume(container.guildService, guildId),
		guildPlayback.getTtsVolume(container.guildService, guildId),
		guildPlayback.getTtsDuck(container.guildService, guildId)
	]);
	return view.volumeOverview({ volume, ttsVolume, ttsDuck });
}
