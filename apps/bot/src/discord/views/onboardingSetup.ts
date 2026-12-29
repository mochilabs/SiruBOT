import { createContainer, emoji } from '@sirubot/utils';
import { getOnboardingIntent, type OnboardingIntentId } from '@sirubot/utils/onboarding';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ChannelType,
	type ApplicationCommand,
	type ContainerBuilder
} from 'discord.js';
import { commandMention } from '../../lib/commandMention.ts';
import { onboardingId } from '../customIds.ts';
import { onOff } from '../../lib/onOff.ts';

export interface OnboardingSetupState {
	panelChannelId: string | null;
	welcomeChannelId: string | null;
	/** 이 봇에 AI가 없으면 null이에요. */
	aiEnabled: boolean | null;
}

export interface OnboardingSetupOptions {
	guildId: string;
	intents: readonly OnboardingIntentId[];
	index: ReadonlyMap<string, ApplicationCommand>;
	dashboardUrl: string | null;
	/** Channel selects and toggles only work where the interaction has a guild; a DM gets links only. */
	interactive: boolean;
	state: OnboardingSetupState;
}

const channelLabel = (id: string | null) => (id ? `<#${id}>` : '아직 정하지 않았어요');

function stateLine(intent: OnboardingIntentId, { state, dashboardUrl }: OnboardingSetupOptions): string | null {
	switch (intent) {
		case 'music':
			return `음악 고정 패널 채널: ${channelLabel(state.panelChannelId)}`;
		case 'community':
			return `환영 메시지 채널: ${channelLabel(state.welcomeChannelId)}`;
		case 'ai':
			return state.aiEnabled === null ? null : `서버 전체 AI 대화: ${onOff(state.aiEnabled)}`;
		case 'alerts':
			return dashboardUrl ? '방송과 영상 알림: 대시보드에서 채널을 연결해요' : null;
	}
}

function channelSelect(customId: string, placeholder: string, current: string | null): ActionRowBuilder<ChannelSelectMenuBuilder> {
	const select = new ChannelSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder).setChannelTypes(ChannelType.GuildText);
	if (current) select.setDefaultChannels(current);
	return new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(select);
}

const toggle = (customId: string, label: string) => new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(ButtonStyle.Secondary);

/** 알림은 대시보드에서만 할 수 있어서, 골랐으면 그 탭을 먼저 열어요. */
function dashboardLink({ dashboardUrl, guildId, intents }: OnboardingSetupOptions): ButtonBuilder | null {
	const target = intents.includes('alerts') ? 'alerts' : intents[0];
	if (!dashboardUrl || !target) return null;
	return new ButtonBuilder()
		.setURL(`${dashboardUrl}/servers/${guildId}?tab=${getOnboardingIntent(target).dashboardTab}&from=onboarding`)
		.setLabel('대시보드에서 마저 하기')
		.setStyle(ButtonStyle.Link);
}

function setupButtons(options: OnboardingSetupOptions): ButtonBuilder[] {
	const { interactive, intents, state } = options;
	const buttons: ButtonBuilder[] = [];
	if (interactive && intents.includes('ai') && state.aiEnabled !== null) {
		const next = state.aiEnabled ? 'off' : 'on';
		buttons.push(toggle(onboardingId.encode('ai-toggle', { enabled: next }), next === 'on' ? 'AI 대화 켜기' : 'AI 대화 끄기'));
	}
	if (interactive && intents.includes('community') && state.welcomeChannelId) {
		buttons.push(toggle(onboardingId.encode('welcome-disable'), '환영 메시지 끄기'));
	}
	const link = dashboardLink(options);
	return link ? [...buttons, link] : buttons;
}

export function onboardingSetupView(options: OnboardingSetupOptions): ContainerBuilder {
	const { intents, interactive, state } = options;
	const states = intents.map((intent) => stateLine(intent, options)).filter((line) => line !== null);
	const lines = [`### ${emoji('tools')} 빠른 설정`, '고른 목적에 맞춰 첫 설정만 모았어요. 나머지는 나중에 해도 괜찮아요.', ...states];
	if (!interactive || states.length === 0)
		lines.push(`서버 채널에서 ${commandMention('settings', options.index)}을 쓰면 모든 설정을 바꿀 수 있어요.`);

	const view = createContainer().addTextDisplayComponents((text) => text.setContent(lines.join('\n')));
	if (interactive && intents.includes('music')) {
		view.addActionRowComponents(channelSelect(onboardingId.encode('music-panel'), '음악 패널 채널을 골라요', state.panelChannelId));
	}
	if (interactive && intents.includes('community')) {
		view.addActionRowComponents(channelSelect(onboardingId.encode('welcome-channel'), '환영 메시지 채널을 골라요', state.welcomeChannelId));
	}
	const buttons = setupButtons(options);
	return buttons.length > 0 ? view.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)) : view;
}
