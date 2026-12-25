import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, PermissionFlagsBits, type ButtonInteraction } from 'discord.js';
import { openSettingsPanel } from '../../features/music/index.ts';
import { AI_ENABLE_CONFIRM } from '../../lib/aiEnableConfirm.ts';
import { commandCode } from '../../lib/commandMention.ts';
import { getConfig } from '../../lib/config.ts';
import { confirmInFollowUp } from '../../lib/confirmation.ts';
import { missingPermissionMessage } from '../../lib/manageGuild.ts';
import { notice } from '../../lib/notice.ts';
import * as guildChatPolicy from '../../services/guildSettings/chatPolicy.ts';
import * as guildGreeting from '../../services/guildSettings/greeting.ts';
import { onboardingId } from '../customIds.ts';
import { openHelp } from '../help/helpScreen.ts';
import {
	buildSetupCard,
	canManageOnboarding,
	confirmToggle,
	recordOnboardingUsage,
	replyRefusal,
	startWithIntents
} from '../onboarding/onboardingFlow.ts';
import { pickedIntents, welcomeView } from '../views/welcome.ts';

type OnboardingButton = Extract<
	NonNullable<ReturnType<typeof onboardingId.decode>>,
	{ action: 'intent-toggle' | 'intent-start' | 'settings' | 'tour' | 'setup' | 'ai-toggle' | 'welcome-disable' }
>;

const BUTTON_ACTIONS = new Set<string>(['intent-toggle', 'intent-start', 'settings', 'tour', 'setup', 'ai-toggle', 'welcome-disable']);

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.Button })
export class OnboardingButtonHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction) {
		const decoded = onboardingId.decode(interaction.customId);
		return decoded && BUTTON_ACTIONS.has(decoded.action) ? this.some(decoded as OnboardingButton) : this.none();
	}

	public override async run(interaction: ButtonInteraction, decoded: OnboardingButton) {
		if (decoded.action === 'tour') {
			await openHelp(interaction);
			return;
		}
		if (decoded.action === 'intent-toggle' || decoded.action === 'intent-start') {
			await this.pickIntents(interaction, decoded);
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
				components: [notice(`${emoji('warning')} 서버 채널에서 ${commandCode('settings', '을/를')} 입력해 주세요.`)],
				flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
			});
			return;
		}
		if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
			await interaction.reply({
				components: [notice(missingPermissionMessage())],
				flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
			});
			return;
		}
		await openSettingsPanel(interaction);
	}

	private async pickIntents(
		interaction: ButtonInteraction,
		{ action, guildId, picked }: Extract<OnboardingButton, { action: 'intent-toggle' | 'intent-start' }>
	) {
		if (!(await canManageOnboarding(interaction, guildId))) {
			await replyRefusal(interaction, guildId);
			return;
		}
		if (action === 'intent-start') {
			await startWithIntents(interaction, guildId, pickedIntents(picked));
			return;
		}
		const { dashboardUrl, supportServerUrl } = getConfig().links;
		await interaction.update({ components: [welcomeView({ kind: 'first', guildId, dashboardUrl, supportServerUrl, picked })] });
	}

	private async openSetup(interaction: ButtonInteraction, guildId: string) {
		if (!(await canManageOnboarding(interaction, guildId))) {
			await replyRefusal(interaction, guildId);
			return;
		}
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await interaction.editReply({ components: [await buildSetupCard(guildId, interaction.inGuild())], flags: [MessageFlags.IsComponentsV2] });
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
		await interaction.deferUpdate();
		await guildChatPolicy.setFeatureDefaultEnabled(this.container.guildService, guildId, 'ai', false);
		recordOnboardingUsage(guildId, 'step.ai-toggle');
		await interaction.editReply({ components: [await buildSetupCard(guildId, true)] });
		await confirmToggle(interaction, `${emoji('robot')} AI 채팅을 껐어요.`);
	}

	private async disableWelcome(interaction: ButtonInteraction) {
		const guildId = interaction.guildId;
		if (!guildId || !(await canManageOnboarding(interaction, guildId))) {
			await replyRefusal(interaction, guildId);
			return;
		}
		await interaction.deferUpdate();
		await guildGreeting.disableWelcomeGreeting(this.container.guildService, guildId);
		recordOnboardingUsage(guildId, 'step.welcome-disable');
		await interaction.editReply({ components: [await buildSetupCard(guildId, true)] });
		await confirmToggle(interaction, `${emoji('success')} 환영 메시지를 껐어요.`);
	}
}
