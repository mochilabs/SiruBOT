import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction, type ContainerBuilder } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { notice } from '../../../../lib/notice.ts';
import type { VerifyScreen } from '../../application/verificationService.ts';
import { verifyId } from '../customIds.ts';
import { approveProblem, staffProblem } from '../securityDiscord.ts';
import { kickConfirmView, reviewDoneView, verifyScreenPayload } from '../views/securityMessages.ts';
import { answerModal } from '../views/verifyForm.ts';

type Press = NonNullable<ReturnType<typeof verifyId.decode>>;
const plain = { flags: [MessageFlags.IsComponentsV2] as const, allowedMentions: { parse: [] } };

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.Button })
export class VerifyHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const id = verifyId.decode(interaction.customId);
		return id && id.action !== 'form' ? this.some(id) : this.none();
	}

	public override async run(interaction: ButtonInteraction<'cached'>, press: Press) {
		switch (press.action) {
			case 'answer':
				return interaction.showModal(answerModal());
			case 'start':
			case 'help':
				return this.verify(interaction, press.action);
			case 'kickNo':
				return interaction.update({ components: [notice('그대로 뒀어요.')], ...plain });
			case 'approve':
			case 'kick':
			case 'kickYes':
				return this.review(interaction, press);
		}
	}

	private async verify(interaction: ButtonInteraction<'cached'>, action: 'start' | 'help') {
		// The posted message stays as it is; a private screen is redrawn in place.
		if (interaction.message.flags.has(MessageFlags.Ephemeral)) await interaction.deferUpdate();
		else await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		const { verificationService, securityService } = this.container;
		const { guildId, member } = interaction;
		const who = { id: member.id, name: member.displayName };
		const show = async (screen: VerifyScreen) => interaction.editReply(verifyScreenPayload(screen, await securityService.getSettings(guildId)));
		await show(action === 'start' ? await verificationService.start(guildId, who, show) : await verificationService.requestReview(guildId, who));
	}

	private async review(interaction: ButtonInteraction<'cached'>, press: Extract<Press, { userId: string }>) {
		if (press.action === 'kickYes') await interaction.deferUpdate();
		else await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		const answer = (view: ContainerBuilder) => interaction.editReply({ components: [view], ...plain });
		const { guild, guildId, member: staff } = interaction;
		const { userId } = press;

		if (press.action === 'approve') {
			const { gateRoleId } = await this.container.securityService.getSettings(guildId);
			const problem = approveProblem(staff, gateRoleId);
			if (problem) return answer(notice(problem));
			const member = await guild.members.fetch(userId).catch(() => null);
			if (!member) throw new AppError('not_found', '이미 서버를 나간 멤버예요.');
			const { roleId } = await this.container.verificationService.approve(guildId, { id: userId, name: member.displayName });
			await interaction.message.edit({ components: [reviewDoneView('approved', staff.id, userId, roleId)], ...plain });
			return answer(notice(`${emoji('success')} 들여보냈어요.`));
		}

		const problem = await staffProblem(staff, userId, 'kick');
		if (problem) return answer(notice(problem));
		if (press.action === 'kick') return answer(kickConfirmView(userId, interaction.message.id));
		await guild.members.kick(userId, `시루봇 보안: ${interaction.user.username} 님이 누름`);
		await interaction.channel?.messages
			.edit(press.messageId, { components: [reviewDoneView('kicked', staff.id, userId)], ...plain })
			.catch((error: unknown) => this.container.logger.warn(`[verify] 알림 고치기 실패: ${String(error)}`));
		return answer(notice(`${emoji('success')} 내보냈어요.`));
	}
}
