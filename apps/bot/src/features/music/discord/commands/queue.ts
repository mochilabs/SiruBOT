import { queueSelectionValue, resolveQueueSelection } from '../utils/queueSelection.ts';
import { confirmAction } from '../../../../lib/confirmation.ts';
import { ApplyOptions } from '@sapphire/decorators';
import { Command, UserError } from '@sapphire/framework';
import { ApplicationIntegrationType, AutocompleteInteraction, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { actorFromMember } from '../../application/actor.ts';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import * as view from '../views/queue.ts';
import { respondQueuedTracks } from '../utils/autocomplete.ts';
import { runSubcommandPreconditions } from '../../../../lib/subcommandDispatcher.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'queue',
	description: 'View and manage the music queue.',
	fullCategory: ['음악'],
	preconditions: ['TextChannelAllowed']
})
export class QueueCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: '대기열' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '음악 대기열을 보거나 관리해요.' })
				.addSubcommand((sub) =>
					sub
						.setName('list')
						.setNameLocalizations({ ko: '목록' })
						.setDescription('View the current queue.')
						.setDescriptionLocalizations({ ko: '현재 대기열을 확인해요.' })
						.addIntegerOption((option) =>
							option
								.setName('page')
								.setMinValue(1)
								.setNameLocalizations({ ko: '페이지' })
								.setDescription('Page number to display.')
								.setDescriptionLocalizations({ ko: '표시할 페이지 번호에요.' })
						)
				)
				.addSubcommand((sub) =>
					sub
						.setName('shuffle')
						.setNameLocalizations({ ko: '셔플' })
						.setDescription('Shuffle the queue.')
						.setDescriptionLocalizations({ ko: '대기열을 셔플해요.' })
				)
				.addSubcommand((sub) =>
					sub
						.setName('clear')
						.setNameLocalizations({ ko: '비우기' })
						.setDescription('Clear the entire queue.')
						.setDescriptionLocalizations({ ko: '대기열을 전부 비워요.' })
				)
				.addSubcommand((sub) =>
					sub
						.setName('remove')
						.setNameLocalizations({ ko: '제거' })
						.setDescription('Remove a track from the queue.')
						.setDescriptionLocalizations({ ko: '대기열에서 곡을 제거해요.' })
						.addStringOption((option) =>
							option
								.setName('position')
								.setNameLocalizations({ ko: '번호' })
								.setDescription('The position of the track to remove.')
								.setDescriptionLocalizations({ ko: '제거할 곡을 선택해 주세요. 번호나 제목으로 찾을 수 있어요.' })

								.setRequired(true)
								.setAutocomplete(true)
						)
				)
				.addSubcommand((sub) =>
					sub
						.setName('move')
						.setNameLocalizations({ ko: '이동' })
						.setDescription('Move a track to a different position.')
						.setDescriptionLocalizations({ ko: '곡의 위치를 이동해요.' })
						.addStringOption((option) =>
							option
								.setName('from')
								.setNameLocalizations({ ko: '원래위치' })
								.setDescription('Current position of the track.')
								.setDescriptionLocalizations({ ko: '이동할 곡의 현재 위치에요.' })

								.setRequired(true)
								.setAutocomplete(true)
						)
						.addStringOption((option) =>
							option
								.setName('to')
								.setNameLocalizations({ ko: '이동위치' })
								.setDescription('New position for the track.')
								.setDescriptionLocalizations({ ko: '선택한 곡의 현재 위치로 옮겨요.' })

								.setRequired(true)
								.setAutocomplete(true)
						)
				);
		});
	}

	public override async autocompleteRun(interaction: AutocompleteInteraction) {
		return respondQueuedTracks(interaction);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) return;

		const subcommand = interaction.options.getSubcommand(true);
		if (subcommand !== 'list') {
			await runSubcommandPreconditions(this, interaction, ['NodeAvailable', 'VoiceConnected', 'SameVoiceChannel', 'DJOrAlone']);
		}

		switch (subcommand) {
			case 'list':
				await this.handleList(interaction);
				break;
			case 'shuffle':
				await this.handleShuffle(interaction);
				break;
			case 'clear':
				await this.handleClear(interaction);
				break;
			case 'remove':
				await this.handleRemove(interaction);
				break;
			case 'move':
				await this.handleMove(interaction);
				break;
		}
	}

	private async handleList(interaction: ChatInputCommandInteraction<'cached'>) {
		const player = this.container.audio.getPlayer(interaction.guildId);
		if (!player || getUserQueuedTracks(player).length === 0) {
			await interaction.reply({
				components: [view.queueEmpty()],
				flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
			});
			return;
		}

		const totalPages = Math.ceil(getUserQueuedTracks(player).length / view.QUEUE_PAGE_SIZE);
		const page = Math.min(interaction.options.getInteger('page') ?? 1, totalPages);

		await interaction.reply({
			components: [view.queueList({ player, page, totalPages, authorId: interaction.user.id })],
			flags: [MessageFlags.IsComponentsV2]
		});
	}

	private async handleShuffle(interaction: ChatInputCommandInteraction<'cached'>) {
		await interaction.deferReply();
		const { count } = await this.container.queueControl.shuffle(actorFromMember(interaction.member));
		await interaction.editReply({
			components: [view.queueShuffled({ count })],
			flags: [MessageFlags.IsComponentsV2]
		});
	}

	private async handleClear(interaction: ChatInputCommandInteraction<'cached'>) {
		const player = this.container.audio.getPlayer(interaction.guildId);
		if (!player || getUserQueuedTracks(player).length === 0) {
			throw new UserError({
				identifier: 'queue_empty',
				message: `${emoji('info')} 대기열이 비어있어요.`,
				context: { ephemeral: true }
			});
		}

		const count = getUserQueuedTracks(player).length;
		const selection = queueSelectionValue(player, 0);
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		if (
			!(await confirmAction(
				interaction,
				'대기열을 비울까요?',
				`대기 중인 ${count}곡을 제거해요. 현재 곡은 계속 재생하고, 자동재생 설정도 유지해요.`
			))
		)
			return;
		await runSubcommandPreconditions(this, interaction, ['VoiceConnected', 'SameVoiceChannel', 'DJOrAlone']);
		resolveQueueSelection(player, selection);
		await this.container.queueControl.clear(actorFromMember(interaction.member));

		await interaction.editReply({
			components: [view.queueCleared({ count })],
			flags: [MessageFlags.IsComponentsV2]
		});
	}

	private async handleRemove(interaction: ChatInputCommandInteraction<'cached'>) {
		await interaction.deferReply();
		const player = this.container.audio.getPlayer(interaction.guildId);
		if (!player) return;

		const index = resolveQueueSelection(player, interaction.options.getString('position', true));
		const { track, position } = await this.container.queueControl.remove(actorFromMember(interaction.member), index);
		await interaction.editReply({
			components: [view.queueRemoved({ track, position })],
			flags: [MessageFlags.IsComponentsV2]
		});
	}

	private async handleMove(interaction: ChatInputCommandInteraction<'cached'>) {
		await interaction.deferReply();
		const player = this.container.audio.getPlayer(interaction.guildId);
		if (!player) return;

		const fromIndex = resolveQueueSelection(player, interaction.options.getString('from', true));
		const toIndex = resolveQueueSelection(player, interaction.options.getString('to', true));
		const { track, from, to } = await this.container.queueControl.move(actorFromMember(interaction.member), fromIndex, toIndex);

		await interaction.editReply({
			components: [view.queueMoved({ track, from, to })],
			flags: [MessageFlags.IsComponentsV2]
		});
	}
}
