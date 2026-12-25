import { createContainer, emoji } from '@sirubot/utils';
import type { OnboardingIntentId } from '@sirubot/utils/onboarding';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type ApplicationCommand, type ContainerBuilder } from 'discord.js';
import { commandMention } from '../../lib/commandMention.ts';
import { onboardingId } from '../customIds.ts';

export interface WelcomeGuideOptions {
	guildId: string;
	intents: readonly OnboardingIntentId[];
	index: ReadonlyMap<string, ApplicationCommand>;
	/** 이 봇에 실제로 연결된 기능만 안내해요. */
	backends: { aiChat: boolean; tts: boolean };
	/** The admin shortcut stays off when only members see the guide. */
	showSetupButton: boolean;
}

function guideLines({ intents, index, backends }: WelcomeGuideOptions): string[] {
	const mention = (name: string) => commandMention(name, index);
	const lines: Record<OnboardingIntentId, string[]> = {
		music: [`${emoji('music_note')} ${mention('play')} 곡 이름, 노래 틀기`],
		ai: [
			...(backends.aiChat ? [`${emoji('speech')} 저를 멘션, AI와 대화`] : []),
			...(backends.tts ? [`${emoji('volume_up')} ${mention('tts')}, 채팅을 음성으로 듣기`] : [])
		],
		community: [`${emoji('calendar')} ${mention('checkin')}, 매일 출석하기`],
		alerts: []
	};
	const order = ['music', 'ai', 'community'] as const;
	return [...order.filter((id) => intents.includes(id)).flatMap((id) => lines[id]), `${emoji('help')} ${mention('help')}, 전체 기능 보기`];
}

export function welcomeGuideView(options: WelcomeGuideOptions): ContainerBuilder {
	const container = createContainer().addTextDisplayComponents((text) =>
		text.setContent([`### ${emoji('wave')} 시루와 함께해요!`, ...guideLines(options)].join('\n'))
	);
	if (!options.showSetupButton) return container;
	return container.addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(onboardingId.encode('setup', { guildId: options.guildId }))
				.setLabel('빠른 설정')
				.setEmoji(emoji('tools'))
				.setStyle(ButtonStyle.Secondary)
		)
	);
}
