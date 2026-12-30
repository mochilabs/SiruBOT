import { container, UserError } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { ChatInputCommandInteraction, MessageFlags, SlashCommandSubcommandBuilder } from 'discord.js';
import { addManualRecommendation, getInFlightRelatedFetch } from '../../lavalink/autoPlayRelated.ts';
import { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { recommendAdded } from '../views/related.ts';
import { errorView } from '../../../../lib/errorView.ts';
import { josa } from '../../../../lib/josa.ts';

export const name = 'recommend';
export const ko = '추천';
export const description = '현재 곡 기반의 추천 곡을 대기열에 추가해요.';
export const descriptionEn = 'Queue tracks related to the current one.';
export const preconditions = ['NodeAvailable', 'VoiceConnected', 'SameVoiceChannel', 'SongPlaying', 'DJOrAlone'];

export function build(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	return sub
		.setName(name)
		.setNameLocalizations({ ko })
		.setDescription(descriptionEn)
		.setDescriptionLocalizations({ ko: '현재 재생 중인 곡과 비슷한 추천 곡을 대기열에 추가해요.' })
		.addIntegerOption((option) =>
			option
				.setName('count')
				.setNameLocalizations({ ko: '개수' })
				.setDescription('How many recommendations to add')
				.setDescriptionLocalizations({ ko: '추가할 추천 곡 개수 (1~5)' })
				.setRequired(false)
				.setMinValue(1)
				.setMaxValue(5)
		);
}

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	const player = container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined;
	const current = player?.queue.current;
	if (!player || !current) {
		throw new UserError({
			identifier: 'RecommendCommandNoPlayer',
			message: `${emoji('error')} 현재 재생 중인 곡이 없어요.`,
			context: { ephemeral: true }
		});
	}

	if (getInFlightRelatedFetch(container.lavalink, interaction.guildId)) {
		throw new UserError({
			identifier: 'RecommendCommandBusy',
			message: `${emoji('error')} 추천 곡을 이미 준비 중이에요. 잠시 후 다시 시도해 주세요.`,
			context: { ephemeral: true }
		});
	}

	const count = interaction.options.getInteger('count') ?? 1;

	await interaction.deferReply();

	const added = await addManualRecommendation(container.lavalink, player, current, count, {
		requester: { id: interaction.user.id, username: interaction.user.username },
		enqueue: (tracks) => container.audioService.enqueueTrack(player, tracks)
	});

	if (added.length === 0) {
		await interaction.editReply({
			components: [
				errorView(
					`${emoji('error')} **${current.info.title}**${josa(current.info.title, '과/와')} 어울리는 곡을 찾지 못했어요. 유튜브 곡을 듣고 있을 때만 추천할 수 있어요.`
				)
			],
			flags: [MessageFlags.IsComponentsV2]
		});
		return;
	}

	await interaction.editReply({
		components: [recommendAdded(added.map((track) => track.info.title))],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { users: [], roles: [] }
	});
	container.playerNotifier.updateController(player);
}
