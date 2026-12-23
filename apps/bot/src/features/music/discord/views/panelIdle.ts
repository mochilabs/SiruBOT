import { createContainer, emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import { truncateText } from '../../../../lib/text.ts';
import { panelId, searchId } from '../customIds.ts';

export interface PanelRecentTrack {
	id: string;
	title: string;
	artist: string;
	url: string;
}

export interface PanelIdleOptions {
	/** 고정 패널이면 채널에 글을 썼을 때의 동작을 알려줘요. */
	inputMode: 'play' | 'select' | null;
	recent: PanelRecentTrack[];
	dashboardUrl: string | null;
	guildId: string;
}

const INPUT_HINTS = {
	play: '-# 이 채널에 곡 제목이나 링크만 써도 재생돼요.',
	select: '-# 이 채널에 곡 제목을 쓰면 검색 결과 5개에서 고를 수 있어요.'
} as const;

export function panelIdleView({ inputMode, recent, dashboardUrl, guildId }: PanelIdleOptions) {
	const lines = [
		'### 재생 중인 곡이 없어요',
		recent.length > 0 ? '최근 들은 곡을 고르거나 노래를 찾아보세요.' : '노래를 찾아 첫 곡을 틀어 보세요.',
		inputMode && INPUT_HINTS[inputMode]
	];
	const container = createContainer().addTextDisplayComponents((text) => text.setContent(lines.filter(Boolean).join('\n')));

	if (recent.length > 0) {
		const select = new StringSelectMenuBuilder()
			.setCustomId(panelId.encode('recent'))
			.setPlaceholder('다시 들을 곡을 골라요')
			.addOptions(
				recent.map((track) => ({
					label: truncateText(track.title, 100),
					description: truncateText(track.artist, 100) || undefined,
					value: track.id
				}))
			);
		container.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select));
	}

	const buttons = [
		new ButtonBuilder().setCustomId(searchId.encode('open')).setLabel('노래 찾기').setEmoji(emoji('mag')).setStyle(ButtonStyle.Primary),
		new ButtonBuilder()
			.setCustomId(panelId.encode('playlist'))
			.setLabel('내 플레이리스트')
			.setEmoji(emoji('folder'))
			.setStyle(ButtonStyle.Secondary)
	];
	if (dashboardUrl) {
		buttons.push(
			new ButtonBuilder()
				.setURL(`${dashboardUrl}/servers/${guildId}`)
				.setLabel('대시보드 열기')
				.setEmoji(emoji('globe'))
				.setStyle(ButtonStyle.Link)
		);
	}
	return container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));
}
