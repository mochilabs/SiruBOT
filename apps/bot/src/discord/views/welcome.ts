import { addSeparator, createContainer, emoji } from '@sirubot/utils';
import { BOT_TAGLINE } from '@sirubot/utils/brand';
import { ONBOARDING_INTENTS } from '@sirubot/utils/onboarding';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, type ContainerBuilder } from 'discord.js';
import { onboardingId } from '../customIds.ts';

export const onboardingSettingsCustomId = onboardingId.encode('settings');
export const onboardingTourCustomId = onboardingId.encode('tour');

export interface WelcomeViewOptions {
	kind: 'first' | 'rejoin';
	guildId: string;
	dashboardUrl: string | null;
	supportServerUrl: string | null;
}

function intentSelect(guildId: string): ActionRowBuilder<StringSelectMenuBuilder> {
	return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
		new StringSelectMenuBuilder()
			.setCustomId(onboardingId.encode('intent', { guildId }))
			.setPlaceholder('목적을 골라 주세요 (여러 개 가능)')
			.setMinValues(1)
			.setMaxValues(ONBOARDING_INTENTS.length)
			.addOptions(
				ONBOARDING_INTENTS.map((intent) => ({
					label: intent.label,
					description: intent.description,
					value: intent.id,
					emoji: intent.emoji
				}))
			)
	);
}

function buttons(options: WelcomeViewOptions): ActionRowBuilder<ButtonBuilder> {
	const row = new ActionRowBuilder<ButtonBuilder>();
	if (options.kind === 'rejoin') {
		return row.addComponents(
			new ButtonBuilder()
				.setCustomId(onboardingSettingsCustomId)
				.setLabel('서버 설정 시작')
				.setEmoji(emoji('tools'))
				.setStyle(ButtonStyle.Primary)
		);
	}
	if (options.dashboardUrl) {
		row.addComponents(
			new ButtonBuilder()
				.setURL(`${options.dashboardUrl}/servers/${options.guildId}/onboarding`)
				.setLabel('대시보드 열기')
				.setEmoji(emoji('globe'))
				.setStyle(ButtonStyle.Link)
		);
	}
	return row.addComponents(
		new ButtonBuilder().setCustomId(onboardingTourCustomId).setLabel('기능 둘러보기').setEmoji(emoji('mag')).setStyle(ButtonStyle.Secondary)
	);
}

function bodyText(options: WelcomeViewOptions): string {
	if (options.kind === 'rejoin') {
		return [`### 다시 와 주셔서 고마워요! ${emoji('music_note')}`, '기존 설정은 그대로 남아 있어요.'].join('\n');
	}
	const lines = [`### 시루를 초대해 주셔서 고마워요! ${emoji('music_note')}`, BOT_TAGLINE, '', '**무엇을 하려고 추가하셨나요?**'];
	if (options.supportServerUrl) lines.push('', `-# 문의는 [지원 서버](${options.supportServerUrl})로 남겨 주세요.`);
	return lines.join('\n');
}

export function welcomeView(options: WelcomeViewOptions): ContainerBuilder {
	const container = createContainer();
	container.addTextDisplayComponents((t) => t.setContent(bodyText(options)));
	if (options.kind === 'first') container.addActionRowComponents(intentSelect(options.guildId));
	addSeparator(container);
	container.addActionRowComponents(buttons(options));
	return container;
}
