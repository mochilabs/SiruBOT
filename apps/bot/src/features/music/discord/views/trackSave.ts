import { createContainer, emoji, type AppEmojiFallbackKey } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import type { Track } from 'lavalink-client';
import { truncateText } from '../../../../lib/text.ts';
import { trackSaveId } from '../customIds.ts';

export interface SaveTarget {
	id: string;
	name: string;
	trackCount: number;
}

interface TrackSaveOptions {
	/** 즐겨찾기에는 이미 담아서 고를 목록에서 뺐어요. */
	inFavorites?: boolean;
	feedback?: string;
}

export function trackSaveView(track: Track, targets: readonly SaveTarget[], { inFavorites = false, feedback }: TrackSaveOptions = {}) {
	const select = new StringSelectMenuBuilder()
		.setCustomId(trackSaveId.encode('pick'))
		.setPlaceholder('담을 플레이리스트를 골라요')
		.addOptions(targets.map(({ id, name, trackCount }) => ({ label: truncateText(`${name} (${trackCount}곡)`, 100), value: id })));
	const lines = [
		`### ${emoji('inbox_tray')} 어디에 담을까요?`,
		`**${truncateText(track.info.title, 100)}**, ${truncateText(track.info.author, 60)}`,
		inFavorites ? null : '-# 즐겨찾기도 플레이리스트예요.',
		targets.length === 0 ? '-# 아직 다른 플레이리스트가 없어요. 새로 만들면 바로 담아요.' : null,
		feedback
	];
	const view = createContainer().addTextDisplayComponents((text) => text.setContent(lines.filter(Boolean).join('\n')));
	if (targets.length > 0) view.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select));
	const create = saveButton('create', '새 플레이리스트', 'folder');
	return view.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(create));
}

/** 하트로 담은 결과예요. 여기서 다른 목록에도 담을 수 있어요. */
export const favoriteSavedView = (message: string) =>
	createContainer().addSectionComponents((section) =>
		section.addTextDisplayComponents((text) => text.setContent(message)).setButtonAccessory(saveButton('other', '다른 목록', 'inbox_tray'))
	);

const saveButton = (action: 'create' | 'other', label: string, icon: AppEmojiFallbackKey) =>
	new ButtonBuilder().setCustomId(trackSaveId.encode(action)).setLabel(label).setEmoji(emoji(icon)).setStyle(ButtonStyle.Secondary);
