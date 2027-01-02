import { notice } from '../../lib/notice.ts';
import { ApplyOptions } from '@sapphire/decorators';
import { Command, UserError } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags, PermissionFlagsBits, RESTJSONErrorCodes } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { findMessagesToPurge, MAX_AGE_MS, type PurgeFilter } from '../utils/purgeMessages.ts';
import { confirm } from '../../lib/confirmation.ts';
import { missingPermissionMessage } from '../../lib/manageGuild.ts';
import { thrownCode } from '../../lib/thrownError.ts';
import * as guildChannels from '../../services/guildSettings/channels.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'purge',
	description: 'Bulk-delete recent messages in this channel (within 14 days).',
	fullCategory: ['일반']
})
export class PurgeCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.purge })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '최근 14일 이내의 메시지를 확인한 뒤 지워요.' })
				.addIntegerOption((option) =>
					option
						.setName('amount')
						.setNameLocalizations({ ko: '수량' })
						.setDescription('Number of messages to delete (1-100).')
						.setDescriptionLocalizations({ ko: '지울 메시지 수예요. (1~100)' })
						.setRequired(true)
						.setMinValue(1)
						.setMaxValue(100)
				)
				.addUserOption((option) =>
					option
						.setName('user')
						.setNameLocalizations({ ko: '대상' })
						.setDescription('Delete only messages sent by this user (optional).')
						.setDescriptionLocalizations({ ko: '이 사용자의 메시지만 지워요. (선택)' })
				)
				.addStringOption((option) =>
					option
						.setName('keyword')
						.setNameLocalizations({ ko: '키워드' })
						.setDescription('Delete only messages containing this keyword, case-insensitive (optional).')
						.setDescriptionLocalizations({ ko: '이 단어가 들어간 메시지만 지워요. 대소문자는 구분하지 않아요. (선택)' })
						.setMaxLength(100)
				)
				.addStringOption((option) =>
					option
						.setName('kind')
						.setNameLocalizations({ ko: '종류' })
						.setDescription('Filter by message type (optional).')
						.setDescriptionLocalizations({ ko: '특정 종류의 메시지만 지워요. (선택)' })
						.addChoices(
							{ name: 'Messages by Siru', name_localizations: { ko: '시루가 보낸 메시지' }, value: 'bot' },
							{ name: 'Messages with attachments', name_localizations: { ko: '첨부파일 있는 메시지' }, value: 'attachment' },
							{ name: 'Messages with links', name_localizations: { ko: '링크 있는 메시지' }, value: 'link' }
						)
				)
				.addIntegerOption((option) =>
					option
						.setName('days')
						.setNameLocalizations({ ko: '기간' })
						.setDescription('Delete only messages from the last N days (1-14, optional).')
						.setDescriptionLocalizations({ ko: '최근 며칠 안의 메시지만 지워요. (1~14, 선택)' })
						.setMinValue(1)
						.setMaxValue(14)
				);
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			throw new UserError({
				identifier: 'purge_not_in_guild',
				message: `${emoji('error')} 서버 안에서만 사용할 수 있어요.`,
				context: { ephemeral: true }
			});
		}

		if (!(interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages) ?? false)) {
			throw new UserError({
				identifier: 'purge_no_permission',
				message: missingPermissionMessage('메시지 관리'),
				context: { ephemeral: true }
			});
		}

		const channel = interaction.channel;
		if (!channel || !('bulkDelete' in channel) || typeof channel.bulkDelete !== 'function') {
			throw new UserError({
				identifier: 'purge_unsupported_channel',
				message: `${emoji('error')} 이 채널에서는 메시지를 한꺼번에 지울 수 없어요.`,
				context: { ephemeral: true }
			});
		}

		const amount = interaction.options.getInteger('amount', true);
		const target = interaction.options.getUser('user');
		const keyword = interaction.options.getString('keyword')?.trim() || undefined;
		const days = interaction.options.getInteger('days');
		const kind = interaction.options.getString('kind');
		const botOnly = kind === 'bot';
		if (botOnly && target) {
			throw new UserError({
				identifier: 'purge_bot_and_user',
				message: `${emoji('error')} 대상 사용자와 시루가 보낸 메시지 조건은 함께 쓸 수 없어요.`,
				context: { ephemeral: true }
			});
		}
		const filter: PurgeFilter = {
			userId: target?.id,
			keyword,
			botId: botOnly ? interaction.client.user.id : undefined,
			hasAttachment: kind === 'attachment' ? true : undefined,
			hasLink: kind === 'link' ? true : undefined,
			sinceMs: days ? days * DAY_MS : undefined
		};
		const conditions = describeFilter(filter, target?.username);

		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });

		try {
			const panelMessageId = await guildChannels.getPanelMessage(this.container.guildService, interaction.guildId).catch(() => null);
			const result = await findMessagesToPurge(
				async (limit, before) => [...(await channel.messages.fetch({ limit, before })).values()],
				amount,
				filter
			);
			const targets = panelMessageId ? result.messages.filter((message) => message.id !== panelMessageId) : result.messages;
			const found = targets.length;
			if (found === 0) {
				await this.show(
					interaction,
					`${emoji('trash')} 지울 메시지가 없어요. 조건에 맞는 메시지가 없거나, 14일이 지난 메시지는 지울 수 없어요.`
				);
				return;
			}
			const answer = await confirm(interaction, {
				title: `메시지 ${found}개를 지울까요?`,
				body: [
					`조건: ${conditions || '이 채널의 최근 메시지'}`,
					`최근 ${result.scanned}개를 확인했어요. 14일이 지난 메시지는 빼요.${result.limitReached ? ' 한 번에 최근 1,000개까지만 찾아요.' : ''} 되돌릴 수 없어요.`
				].join('\n'),
				confirmLabel: `${found}개 지우기`
			});
			if (!answer.confirmed) return;
			const deleted = (
				await channel.bulkDelete(
					targets.filter((message) => Date.now() - message.createdTimestamp < MAX_AGE_MS),
					true
				)
			).size;
			await this.show(
				interaction,
				deleted < found
					? `${emoji('trash')} ${found}개 중 ${deleted}개를 지웠어요. ${found - deleted}개는 지우지 못했어요.`
					: `${emoji('trash')} 메시지 ${deleted}개를 지웠어요.`
			);
		} catch (error) {
			const code = thrownCode(error);
			const forbidden = code === RESTJSONErrorCodes.MissingPermissions || code === RESTJSONErrorCodes.MissingAccess;
			if (!forbidden) this.container.logger.error(`[purge] failed (guild ${interaction.guildId}): ${error}`);
			await this.show(
				interaction,
				forbidden
					? `${emoji('error')} 시루에게 이 채널에서 메시지를 지울 권한이 없어요. 메시지 관리와 메시지 기록 보기 권한을 확인해 주세요.`
					: `${emoji('error')} 메시지를 지우지 못했어요. 잠시 후 다시 시도해 주세요.`
			).catch(() => undefined);
		}
	}

	private async show(interaction: ChatInputCommandInteraction, text: string): Promise<void> {
		await interaction.editReply({ flags: [MessageFlags.IsComponentsV2], components: [notice(text)] });
	}
}

function describeFilter(filter: PurgeFilter, targetName?: string) {
	const parts: string[] = [];
	if (filter.userId) parts.push(targetName ? `${targetName} 님` : '대상 사용자');
	if (filter.botId) parts.push('시루가 보낸 메시지');
	if (filter.keyword) parts.push(`키워드 "${filter.keyword}"`);
	if (filter.hasAttachment) parts.push('첨부파일');
	if (filter.hasLink) parts.push('링크');
	if (filter.sinceMs !== undefined) parts.push(`최근 ${filter.sinceMs / DAY_MS}일`);
	return parts.join(', ');
}
