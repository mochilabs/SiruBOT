import { createContainer, emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import type { Track } from 'lavalink-client';
import { truncateText } from '../../../../lib/text.ts';
import { trackSaveId } from '../customIds.ts';

export interface SaveTarget {
	id: string;
	name: string;
	trackCount: number;
}

export function trackSaveView(track: Track, targets: readonly SaveTarget[], feedback?: string) {
	const select = new StringSelectMenuBuilder()
		.setCustomId(trackSaveId.encode('pick'))
		.setPlaceholder('담을 플레이리스트를 골라요')
		.addOptions(targets.map(({ id, name, trackCount }) => ({ label: truncateText(`${name} (${trackCount}곡)`, 100), value: id })));
	const lines = [
		`### ${emoji('inbox_tray')} 어디에 담을까요?`,
		`**${truncateText(track.info.title, 100)}** · ${truncateText(track.info.author, 60)}`,
		'-# 즐겨찾기도 플레이리스트예요.',
		feedback
	];
	return createContainer()
		.addTextDisplayComponents((text) => text.setContent(lines.filter(Boolean).join('\n')))
		.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select))
		.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder()
					.setCustomId(trackSaveId.encode('create'))
					.setLabel('새 플레이리스트')
					.setEmoji(emoji('folder'))
					.setStyle(ButtonStyle.Secondary)
			)
		);
}
