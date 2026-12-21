import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { sanitizeIntents } from '@sirubot/utils/onboarding';
import type { ChannelSelectMenuInteraction, StringSelectMenuInteraction } from 'discord.js';
import { setMusicPanelChannel } from '../../features/music/index.ts';
import { confirmInFollowUp } from '../../lib/confirmation.ts';
import { notice } from '../../lib/notice.ts';
import * as guildChannels from '../../services/guildSettings/channels.ts';
import * as guildGreeting from '../../services/guildSettings/greeting.ts';
import { onboardingId } from '../customIds.ts';
import {
	botCanPostIn,
	buildGuide,
	buildSetupCard,
	canManageOnboarding,
	guideEdit,
	recordOnboardingUsage,
	replyRefusal,
	V2_EPHEMERAL_FLAGS
} from '../onboarding/onboardingFlow.ts';

type SelectInteraction = StringSelectMenuInteraction | ChannelSelectMenuInteraction;
type OnboardingSelect = Extract<NonNullable<ReturnType<typeof onboardingId.decode>>, { action: 'intent' | 'music-panel' | 'welcome-channel' }>;

const SELECT_ACTIONS = new Set<string>(['intent', 'music-panel', 'welcome-channel']);

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.SelectMenu })
export class OnboardingSelectHandler extends InteractionHandler {
	public override parse(interaction: SelectInteraction) {
		const decoded = onboardingId.decode(interaction.customId);
		return decoded && SELECT_ACTIONS.has(decoded.action) ? this.some(decoded as OnboardingSelect) : this.none();
	}

	public override async run(interaction: SelectInteraction, decoded: OnboardingSelect) {
		if (decoded.action === 'intent' && interaction.isStringSelectMenu()) {
			await this.chooseIntents(interaction, decoded.guildId);
			return;
		}
		if (interaction.isChannelSelectMenu()) await this.applyChannel(interaction, decoded.action === 'music-panel');
	}

	private async chooseIntents(interaction: StringSelectMenuInteraction, guildId: string) {
		if (!(await canManageOnboarding(interaction, guildId))) {
			await replyRefusal(interaction, guildId);
			return;
		}
		const intents = sanitizeIntents(interaction.values);
		if (intents.length === 0) return;
		await interaction.deferUpdate();
		await this.container.guildLifecycle.setIntents(guildId, intents);
		for (const id of intents) recordOnboardingUsage(guildId, `intent.${id}`);
		await interaction.editReply(guideEdit(await buildGuide(guildId, intents, true)));
		await interaction.followUp({ components: [await buildSetupCard(guildId, interaction.inGuild())], flags: V2_EPHEMERAL_FLAGS });
	}

	private async applyChannel(interaction: ChannelSelectMenuInteraction, isMusicPanel: boolean) {
		const { guildId, guild } = interaction;
		const channelId = interaction.values[0];
		if (!guildId || !guild || !channelId || !(await canManageOnboarding(interaction, guildId))) {
			await replyRefusal(interaction, guildId);
			return;
		}
		if (!botCanPostIn(guild, channelId)) {
			await interaction.reply({
				components: [notice(`${emoji('warning')} 시루가 <#${channelId}>에 메시지를 보낼 수 없어요. 채널 권한을 확인해 주세요.`)],
				flags: V2_EPHEMERAL_FLAGS
			});
			return;
		}
		await interaction.deferUpdate();
		if (isMusicPanel) {
			const settings = this.container.guildService;
			await setMusicPanelChannel(
				{
					getPanelChannel: (id) => guildChannels.getPanelChannel(settings, id),
					setPanelChannel: (id, channel) => guildChannels.setPanelChannel(settings, id, channel),
					syncPanel: (id, previous) => this.container.lavalink.playerNotifier.syncPanel(id, previous)
				},
				guildId,
				channelId
			);
		} else {
			const result = await confirmInFollowUp(interaction, {
				title: '환영 메시지 채널을 설정할까요?',
				body: `앞으로 새 멤버가 들어오면 <#${channelId}> 채널에 기본 환영 카드가 전송돼요.`,
				confirmLabel: '이 채널로 켜기',
				cancelLabel: '취소'
			});
			if (!result.confirmed) return;
			await guildGreeting.enableWelcomeGreeting(this.container.guildService, guildId, channelId);
			recordOnboardingUsage(guildId, 'step.welcome-channel');
			await interaction.editReply({ components: [await buildSetupCard(guildId, true)] });
			await result.finish(notice(`${emoji('success')} <#${channelId}> 채널에서 환영 메시지를 켰어요.`));
			return;
		}
		recordOnboardingUsage(guildId, 'step.music-panel');
		await interaction.editReply({ components: [await buildSetupCard(guildId, true)] });
	}
}
