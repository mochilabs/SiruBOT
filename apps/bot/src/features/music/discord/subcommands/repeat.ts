import { container } from '@sapphire/framework';
import { ChatInputCommandInteraction, MessageFlags, type SlashCommandBuilder } from 'discord.js';
import * as view from '../views/repeat.ts';
import * as guildPlayback from '../../../../services/guildSettings/playback.ts';
import { actorFromMember } from '../../application/actor.ts';

export const name = 'repeat' as const;
export const description = '반복을 켜거나 꺼요. 비우면 지금 설정을 보여줘요.';
export const descriptionEn = 'Set the repeat mode.';
export const preconditions = ['NodeAvailable', 'VoiceConnected', 'SameVoiceChannel', 'SongPlaying', 'DJOrAlone'];
export const shortReply = true;

export const addOptions = (builder: SlashCommandBuilder) =>
	builder.addStringOption((option) =>
		option
			.setName('mode')
			.setDescription('Repeat mode to use.')
			.setNameLocalizations({ ko: '모드' })
			.setDescriptionLocalizations({ ko: '반복할 범위를 골라요.' })
			.addChoices([
				{ name: 'off', name_localizations: { ko: '끄기' }, value: 'off' },
				{ name: 'queue', name_localizations: { ko: '전체 곡' }, value: 'queue' },
				{ name: 'track', name_localizations: { ko: '한 곡' }, value: 'track' }
			])
	);

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	const mode = interaction.options.getString('mode');

	if (mode == null) {
		const repeat = await guildPlayback.getRepeat(container.guildService, interaction.guildId);
		await interaction.reply({
			components: [view.repeatCurrent({ mode: repeat })],
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { users: [interaction.user.id], roles: [] }
		});
		return;
	}

	const { mode: repeatUpdated } = await container.music.setRepeat(actorFromMember(interaction.member), mode);

	await interaction.reply({
		components: [view.repeatUpdated({ mode: repeatUpdated })],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { users: [interaction.user.id], roles: [] }
	});
}
