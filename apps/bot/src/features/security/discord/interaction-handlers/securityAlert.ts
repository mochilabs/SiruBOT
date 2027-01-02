import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, PermissionFlagsBits, type ButtonInteraction } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { notice } from '../../../../lib/notice.ts';
import { securityId } from '../customIds.ts';
import { staffProblem } from '../securityDiscord.ts';
import { banConfirmView, evidenceGoneView, evidenceView, resolvedView } from '../views/securityMessages.ts';

type Action = NonNullable<ReturnType<typeof securityId.decode>>;
const plain = { flags: [MessageFlags.IsComponentsV2] as const, allowedMentions: { parse: [] } };

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.Button })
export class SecurityAlertHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const id = securityId.decode(interaction.customId);
		return id ? this.some(id) : this.none();
	}

	public override async run(interaction: ButtonInteraction<'cached'>, id: Action) {
		if (id.action === 'banNo') {
			await interaction.update({ components: [notice('그대로 뒀어요.')], ...plain });
			return;
		}
		// The confirm screen is private and turns into the result; every other press answers privately.
		if (id.action === 'banYes') await interaction.deferUpdate();
		else await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		const answer = (view: ReturnType<typeof notice>) => interaction.editReply({ components: [view], ...plain });

		const { member, guild, guildId } = interaction;
		if (id.action === 'evidence' && !member.permissions.has(PermissionFlagsBits.ManageMessages)) {
			return answer(notice(`${emoji('error')} 메시지 관리 권한이 있는 멤버만 볼 수 있어요.`));
		}
		const incident = await this.container.securityService.getIncident(guildId, id.incidentId);
		if (!incident) return answer(evidenceGoneView());
		const { userId, evidence } = incident;

		if (id.action === 'evidence') {
			const visible = evidence.filter(({ channelId }) =>
				guild.channels.cache.get(channelId)?.permissionsFor(member).has(PermissionFlagsBits.ViewChannel)
			);
			return answer(evidenceView(visible));
		}

		const problem = await staffProblem(member, userId, id.action === 'release' ? 'timeout' : 'ban');
		if (problem) return answer(notice(problem));
		if (id.action === 'ban') return answer(banConfirmView(userId, id.incidentId));

		const reason = `시루봇 보안: ${interaction.user.username} 님이 누름`;
		if (id.action === 'release') await (await guild.members.fetch(userId)).timeout(null, reason);
		else await guild.bans.create(userId, { reason });
		await this.resolveAlert(interaction, id.action === 'release' ? 'released' : 'banned', userId, id.incidentId);
		return answer(notice(`${emoji('success')} ${id.action === 'release' ? '타임아웃을 풀었어요.' : '차단했어요.'}`));
	}

	private async resolveAlert(interaction: ButtonInteraction<'cached'>, kind: 'released' | 'banned', userId: string, incidentId: string) {
		const alert = await this.container.securityService.getAlert(interaction.guildId, incidentId);
		const channel = alert && interaction.guild.channels.cache.get(alert.channelId);
		if (!alert || !channel?.isTextBased()) return;
		await channel.messages
			.edit(alert.messageId, { components: [resolvedView(kind, interaction.user.id, userId, incidentId)], ...plain })
			.catch((error: unknown) => this.container.logger.warn(`[security] 알림 고치기 실패: ${String(error)}`));
	}
}
