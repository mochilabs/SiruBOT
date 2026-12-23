import { addSeparator, createContainer, emoji } from '@sirubot/utils';
import { BOT_TAGLINE } from '@sirubot/utils/brand';
import { getOnboardingIntent, type OnboardingIntentId } from '@sirubot/utils/onboarding';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type ApplicationCommand, type ContainerBuilder } from 'discord.js';
import { commandMention } from '../../lib/commandMention.ts';
import { onboardingId } from '../customIds.ts';

export interface WelcomeGuideOptions {
	guildId: string;
	intents: readonly OnboardingIntentId[];
	index: ReadonlyMap<string, ApplicationCommand>;
	/** The admin shortcut stays off when only members see the guide. */
	showSetupButton: boolean;
}

function hintLines(options: WelcomeGuideOptions): string[] {
	const hints = options.intents.flatMap((id) => getOnboardingIntent(id).memberHints);
	return [...hints, `${commandMention('help', options.index)}로 할 수 있는 일을 카테고리별로 볼 수 있어요.`].map((line) => `- ${line}`);
}

export function welcomeGuideView(options: WelcomeGuideOptions): ContainerBuilder {
	const container = createContainer();
	container.addTextDisplayComponents((t) =>
		t.setContent([`### ${emoji('music_note')} 시루와 함께해요!`, BOT_TAGLINE, '', '**이렇게 써 보세요**', ...hintLines(options)].join('\n'))
	);
	if (options.showSetupButton) {
		addSeparator(container);
		container.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder()
					.setCustomId(onboardingId.encode('setup', { guildId: options.guildId }))
					.setLabel('빠른 설정 열기')
					.setEmoji(emoji('tools'))
					.setStyle(ButtonStyle.Secondary)
			)
		);
	}
	return container;
}
