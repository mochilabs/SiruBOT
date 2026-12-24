import { createContainer, emoji, type AppEmojiFallbackKey } from '@sirubot/utils';
import { BOT_TAGLINE } from '@sirubot/utils/brand';
import { ONBOARDING_INTENTS, type OnboardingIntentId } from '@sirubot/utils/onboarding';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type ContainerBuilder } from 'discord.js';
import { onboardingId } from '../customIds.ts';

export const onboardingSettingsCustomId = onboardingId.encode('settings');
export const onboardingTourCustomId = onboardingId.encode('tour');

export interface WelcomeViewOptions {
	kind: 'first' | 'rejoin';
	guildId: string;
	dashboardUrl: string | null;
	supportServerUrl: string | null;
	/** 고른 목적의 비트예요. 서버에 저장하지 않고 버튼 ID에 담아요. */
	picked?: number;
}

export const pickedIntents = (picked: number): OnboardingIntentId[] =>
	ONBOARDING_INTENTS.filter((_, index) => picked & (1 << index)).map((intent) => intent.id);

function intentButtons({ guildId, picked = 0 }: WelcomeViewOptions): ActionRowBuilder<ButtonBuilder> {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		ONBOARDING_INTENTS.map((intent, index) => {
			const bit = 1 << index;
			return new ButtonBuilder()
				.setCustomId(onboardingId.encode('intent-toggle', { guildId, picked: picked ^ bit }))
				.setLabel(intent.label)
				.setEmoji(emoji(picked & bit ? 'success' : (intent.appEmoji as AppEmojiFallbackKey)))
				.setStyle(ButtonStyle.Secondary);
		})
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
	const picked = options.picked ?? 0;
	row.addComponents(
		new ButtonBuilder()
			.setCustomId(onboardingId.encode('intent-start', { guildId: options.guildId, picked }))
			.setLabel('시작하기')
			.setStyle(ButtonStyle.Primary)
			.setDisabled(pickedIntents(picked).length === 0)
	);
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
		return [`### ${emoji('music_note')} 다시 와 주셔서 고마워요!`, '기존 설정은 그대로 남아 있어요.'].join('\n');
	}
	const lines = [
		`### ${emoji('music_note')} 시루를 초대해 주셔서 고마워요!`,
		BOT_TAGLINE,
		'',
		'**무엇을 하려고 추가하셨나요?** 여러 개 골라도 돼요.'
	];
	if (options.supportServerUrl) lines.push('', `-# 문의는 [지원 서버](${options.supportServerUrl})로 남겨 주세요.`);
	return lines.join('\n');
}

export function welcomeView(options: WelcomeViewOptions): ContainerBuilder {
	const container = createContainer();
	container.addTextDisplayComponents((t) => t.setContent(bodyText(options)));
	if (options.kind === 'first') container.addActionRowComponents(intentButtons(options));
	container.addActionRowComponents(buttons(options));
	return container;
}
