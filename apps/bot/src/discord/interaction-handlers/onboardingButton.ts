import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, PermissionFlagsBits, type ButtonInteraction } from 'discord.js';
import { openSettingsPanel } from '../../features/music/index.ts';
import { AI_ENABLE_CONFIRM } from '../../lib/aiEnableConfirm.ts';
import { confirmInFollowUp } from '../../lib/confirmation.ts';
import { notice } from '../../lib/notice.ts';
import * as guildChatPolicy from '../../services/guildSettings/chatPolicy.ts';
import * as guildGreeting from '../../services/guildSettings/greeting.ts';
import { onboardingId } from '../customIds.ts';
import { runHelpSession } from '../help/helpSession.ts';
import { buildSetupCard, canManageOnboarding, recordOnboardingUsage, replyRefusal, V2_EPHEMERAL_FLAGS } from '../onboarding/onboardingFlow.ts';

type OnboardingButton = Extract<
	NonNullable<ReturnType<typeof onboardingId.decode>>,
	{ action: 'settings' | 'tour' | 'setup' | 'ai-toggle' | 'welcome-disable' }
>;

const BUTTON_ACTIONS = new Set<string>(['settings', 'tour', 'setup', 'ai-toggle', 'welcome-disable']);

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.Button })
export class OnboardingButtonHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction) {
		const decoded = onboardingId.decode(interaction.customId);
		return decoded && BUTTON_ACTIONS.has(decoded.action) ? this.some(decoded as OnboardingButton) : this.none();
	}

	public override async run(interaction: ButtonInteraction, decoded: OnboardingButton) {
		if (decoded.action === 'tour') {
			await runHelpSession(interaction);
			return;
		}
		if (decoded.action === 'setup') {
			await this.openSetup(interaction, decoded.guildId);
			return;
		}
		if (decoded.action === 'ai-toggle') {
			await this.toggleAi(interaction, decoded.enabled === 'on');
			return;
		}
		if (decoded.action === 'welcome-disable') {
			await this.disableWelcome(interaction);
			return;
		}

		if (!interaction.inCachedGuild()) {
			await interaction.reply({
				components: [notice(`${emoji('warning')} 서버 채널에서 \`/설정\`을 입력해 주세요.`)],
				flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
			});
			return;
		}
		if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
			await interaction.reply({
				components: [notice(`${emoji('error')} 서버 설정은 서버 관리 권한이 있는 분만 열 수 있어요.`)],
				flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
			});
			return;
		}
		await openSettingsPanel(interaction, { ephemeral: true });
	}

	private async openSetup(interaction: ButtonInteraction, guildId: string) {
		if (!(await canManageOnboarding(interaction, guildId))) {
			await replyRefusal(interaction, guildId);
			return;
		}
		await interaction.reply({ components: [await buildSetupCard(guildId, interaction.inGuild())], flags: V2_EPHEMERAL_FLAGS });
	}

	private async toggleAi(interaction: ButtonInteraction, enabled: boolean) {
		const guildId = interaction.guildId;
		if (!guildId || !(await canManageOnboarding(interaction, guildId))) {
			await replyRefusal(interaction, guildId);
			return;
		}
		if (enabled) {
			await interaction.deferUpdate();
			const result = await confirmInFollowUp(interaction, AI_ENABLE_CONFIRM);
			if (!result.confirmed) return;
			await guildChatPolicy.setFeatureDefaultEnabled(this.container.guildService, guildId, 'ai', true);
			recordOnboardingUsage(guildId, 'step.ai-toggle');
			await interaction.editReply({ components: [await buildSetupCard(guildId, true)] });
			await result.finish(notice(`${emoji('robot')} AI 채팅을 켰어요.`));
			return;
		}
		await guildChatPolicy.setFeatureDefaultEnabled(this.container.guildService, guildId, 'ai', false);
		recordOnboardingUsage(guildId, 'step.ai-toggle');
		await interaction.update({ components: [await buildSetupCard(guildId, true)] });
	}

	private async disableWelcome(interaction: ButtonInteraction) {
		const guildId = interaction.guildId;
		if (!guildId || !(await canManageOnboarding(interaction, guildId))) {
			await replyRefusal(interaction, guildId);
			return;
		}
		await guildGreeting.disableWelcomeGreeting(this.container.guildService, guildId);
		recordOnboardingUsage(guildId, 'step.welcome-disable');
		await interaction.update({ components: [await buildSetupCard(guildId, true)] });
	}
}
