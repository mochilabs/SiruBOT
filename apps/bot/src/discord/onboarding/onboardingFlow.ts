import { container } from '@sapphire/framework';
import { usageFeatureKey } from '@sirubot/utils/modules';
import { getOnboardingIntent, type OnboardingIntentId } from '@sirubot/utils/onboarding';
import { MessageFlags, PermissionFlagsBits, type Guild, type Message, type MessageComponentInteraction } from 'discord.js';
import { getChatConfig } from '../../features/ai-chat/index.ts';
import { getConfig } from '../../lib/config.ts';
import { missingPermissionMessage } from '../../lib/manageGuild.ts';
import { notice } from '../../lib/notice.ts';
import * as guildChannels from '../../services/guildSettings/channels.ts';
import * as guildChatPolicy from '../../services/guildSettings/chatPolicy.ts';
import * as guildGreeting from '../../services/guildSettings/greeting.ts';
import { getDisabledModules } from '../../services/guildSettings/modules.ts';
import { onboardingId } from '../customIds.ts';
import { fetchCommandIndex } from '../utils/commandMentions.ts';
import { onboardingSetupView, type OnboardingSetupState } from '../views/onboardingSetup.ts';
import { welcomeGuideView } from '../views/welcomeGuide.ts';

export const V2_FLAGS = [MessageFlags.IsComponentsV2] as const;
export const V2_EPHEMERAL_FLAGS = [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral] as const;

/** 켜고 끄는 버튼의 결과는 누른 사람에게만 따로 알려요. */
export async function confirmToggle(interaction: MessageComponentInteraction, message: string): Promise<void> {
	await interaction.followUp({ components: [notice(message)], flags: V2_EPHEMERAL_FLAGS, allowedMentions: { parse: [] } });
}

export function recordOnboardingUsage(guildId: string, name: string): void {
	container.usageRecorder?.record(guildId, usageFeatureKey('onboarding', name));
}

async function resolveGuild(guildId: string): Promise<Guild | null> {
	return container.client.guilds.cache.get(guildId) ?? (await container.client.guilds.fetch(guildId).catch(() => null));
}

/** In a guild: Manage Server. In a DM there are no member permissions, so only the owner counts. */
export async function canManageOnboarding(interaction: MessageComponentInteraction, guildId: string): Promise<boolean> {
	if (interaction.inGuild()) {
		return interaction.guildId === guildId && Boolean(interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild));
	}
	const guild = await resolveGuild(guildId);
	return guild?.ownerId === interaction.user.id;
}

/** 서버가 끈 기능에 기대는 목적은 안내와 설정 카드에서 빼요. */
async function usableIntents(guildId: string, intents: readonly OnboardingIntentId[]): Promise<OnboardingIntentId[]> {
	const disabled = await getDisabledModules(container.guildService, guildId);
	return intents.filter((id) => !getOnboardingIntent(id).modules.some((moduleId) => disabled.includes(moduleId)));
}

export async function buildGuide(guildId: string, intents: readonly OnboardingIntentId[], showSetupButton: boolean) {
	const [usable, index] = await Promise.all([usableIntents(guildId, intents), fetchCommandIndex(guildId)]);
	const backends = { aiChat: getChatConfig() !== null, tts: container.ttsService.isEnabled() };
	return welcomeGuideView({ guildId, intents: usable, index, backends, showSetupButton });
}

export async function replyRefusal(interaction: MessageComponentInteraction, guildId: string | null): Promise<void> {
	const refusal = notice(missingPermissionMessage());
	const guide = guildId ? await buildGuide(guildId, (await container.guildLifecycle.getOnboarding(guildId)).intents, false) : null;
	await interaction.reply({
		components: guide ? [refusal, guide] : [refusal],
		flags: V2_EPHEMERAL_FLAGS,
		allowedMentions: { parse: [] }
	});
}

async function readSetupState(guildId: string): Promise<OnboardingSetupState> {
	const store = container.guildService;
	const [panelChannelId, welcome, ai] = await Promise.all([
		guildChannels.getPanelChannel(store, guildId),
		guildGreeting.getWelcomeGreeting(store, guildId),
		guildChatPolicy.getAiSettings(store, guildId)
	]);
	return {
		panelChannelId,
		welcomeChannelId: welcome?.enabled ? welcome.channelId : null,
		aiEnabled: getChatConfig() === null ? null : ai.enabled
	};
}

export async function buildSetupCard(guildId: string, interactive: boolean) {
	const [intents, state, index] = await Promise.all([
		container.guildLifecycle.getOnboarding(guildId).then((saved) => usableIntents(guildId, saved.intents)),
		readSetupState(guildId),
		fetchCommandIndex(guildId)
	]);
	return onboardingSetupView({ guildId, intents, index, dashboardUrl: getConfig().links.dashboardUrl, interactive, state });
}

export function botCanPostIn(guild: Guild, channelId: string): boolean {
	const me = guild.members.me;
	const channel = guild.channels.cache.get(channelId);
	if (!me || !channel) return false;
	return channel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]) ?? false;
}

export function showsIntentSelect(message: Pick<Message, 'components'>): boolean {
	const needle = `${onboardingId.prefix}intent`;
	return JSON.stringify(message.components.map((c) => c.toJSON())).includes(needle);
}

export function guideEdit(view: ReturnType<typeof welcomeGuideView>) {
	return { components: [view], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] } };
}

/** Saves the purposes, turns the welcome message into the member guide and opens the setup card. */
export async function startWithIntents(
	interaction: MessageComponentInteraction,
	guildId: string,
	intents: readonly OnboardingIntentId[]
): Promise<void> {
	await interaction.deferUpdate();
	await container.guildLifecycle.setIntents(guildId, [...intents]);
	for (const id of intents) recordOnboardingUsage(guildId, `intent.${id}`);
	await interaction.editReply(guideEdit(await buildGuide(guildId, intents, true)));
	await interaction.followUp({ components: [await buildSetupCard(guildId, interaction.inGuild())], flags: V2_EPHEMERAL_FLAGS });
}

/** Turns an already-sent "pick a purpose" message into the member guide once the purposes are known. */
export async function syncWelcomeMessage(guildId: string, log: { debug(m: string): void; warn(m: string): void }): Promise<void> {
	const guild = container.client.guilds.cache.get(guildId);
	if (!guild) return;
	const { intents, welcomeChannelId, welcomeMessageId } = await container.guildLifecycle.getOnboarding(guildId);
	if (intents.length === 0 || !welcomeChannelId || !welcomeMessageId) return;
	const channel = guild.channels.cache.get(welcomeChannelId);
	if (!channel?.isTextBased()) return;
	try {
		const message = await channel.messages.fetch(welcomeMessageId);
		if (!showsIntentSelect(message)) return;
		await message.edit(guideEdit(await buildGuide(guildId, intents, true)));
		log.debug(`환영 메시지를 멤버용 안내로 바꿨어요 (guild ${guildId})`);
	} catch (error) {
		log.warn(`환영 메시지를 갱신하지 못했어요 (guild ${guildId}): ${error}`);
	}
}
