import { addSeparator, createContainer, emoji, type AppEmojiFallbackKey } from '@sirubot/utils';
import { getOnboardingIntent, type OnboardingIntent, type OnboardingIntentId } from '@sirubot/utils/onboarding';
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

export interface OnboardingSetupState {
	panelChannelId: string | null;
	welcomeChannelId: string | null;
	aiEnabled: boolean;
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

function dashboardLink(options: OnboardingSetupOptions, intent: OnboardingIntent): ButtonBuilder | null {
	if (!options.dashboardUrl) return null;
	return new ButtonBuilder()
		.setURL(`${options.dashboardUrl}/servers/${options.guildId}?tab=${intent.dashboardTab}&from=onboarding`)
		.setLabel('대시보드에서 마저 하기')
		.setEmoji(emoji('globe'))
		.setStyle(ButtonStyle.Link);
}

function channelSelect(customId: string, placeholder: string, current: string | null): ActionRowBuilder<ChannelSelectMenuBuilder> {
	const select = new ChannelSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder).setChannelTypes(ChannelType.GuildText);
	if (current) select.setDefaultChannels(current);
	return new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(select);
}

function sectionText(intent: OnboardingIntent, options: OnboardingSetupOptions): string {
	const heading = `### ${emoji(intent.appEmoji as AppEmojiFallbackKey)} ${intent.label}`;
	const { state } = options;
	switch (intent.id) {
		case 'music':
			return [heading, `음악 고정 패널 채널: ${channelLabel(state.panelChannelId)}`, '-# 이 채널에 곡 이름만 써도 바로 재생돼요.'].join('\n');
		case 'community':
			return [heading, `환영 메시지 채널: ${channelLabel(state.welcomeChannelId)}`, '-# 고르면 기본 환영 카드가 바로 켜져요.'].join('\n');
		case 'ai':
			return [heading, `서버 전체 AI 대화: ${state.aiEnabled ? '켜짐' : '꺼짐'}`, '-# 채널별로 켜고 끄는 건 대시보드에서 해요.'].join('\n');
		case 'alerts':
			return [heading, '방송·영상 알림은 연결할 채널과 소스를 골라야 해서 대시보드에서 설정해요.'].join('\n');
	}
}

function addSection(container: ContainerBuilder, intent: OnboardingIntent, options: OnboardingSetupOptions): void {
	container.addTextDisplayComponents((t) => t.setContent(sectionText(intent, options)));
	const row = new ActionRowBuilder<ButtonBuilder>();

	if (options.interactive) {
		if (intent.id === 'music') {
			container.addActionRowComponents(channelSelect(onboardingId.encode('music-panel'), '음악 패널 채널 선택', options.state.panelChannelId));
		} else if (intent.id === 'community') {
			container.addActionRowComponents(
				channelSelect(onboardingId.encode('welcome-channel'), '환영 메시지 채널 선택', options.state.welcomeChannelId)
			);
			if (options.state.welcomeChannelId) {
				row.addComponents(
					new ButtonBuilder()
						.setCustomId(onboardingId.encode('welcome-disable'))
						.setLabel('환영 메시지 끄기')
						.setStyle(ButtonStyle.Secondary)
				);
			}
		} else if (intent.id === 'ai') {
			const turnOn = !options.state.aiEnabled;
			row.addComponents(
				new ButtonBuilder()
					.setCustomId(onboardingId.encode('ai-toggle', { enabled: turnOn ? 'on' : 'off' }))
					.setLabel(turnOn ? '서버 전체 AI 대화 켜기' : '서버 전체 AI 대화 끄기')
					.setStyle(turnOn ? ButtonStyle.Success : ButtonStyle.Secondary)
			);
		}
	}
	const link = dashboardLink(options, intent);
	if (link) row.addComponents(link);
	if (row.components.length > 0) container.addActionRowComponents(row);
}

export function onboardingSetupView(options: OnboardingSetupOptions): ContainerBuilder {
	const container = createContainer();
	container.addTextDisplayComponents((t) =>
		t.setContent(`## 빠른 설정 ${emoji('tools')}\n고른 목적에 맞춰 첫 설정만 모았어요. 나머지는 나중에 해도 괜찮아요.`)
	);
	for (const id of options.intents) {
		addSeparator(container);
		addSection(container, getOnboardingIntent(id), options);
	}
	addSeparator(container);
	container.addTextDisplayComponents((t) => t.setContent(`-# 다른 설정은 ${commandMention('settings', options.index)}에서 언제든 바꿀 수 있어요.`));
	return container;
}
