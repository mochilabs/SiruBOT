import {
	addSeparator,
	CUSTOM_COMMAND_ACCENT_COLOR_VALUES,
	CUSTOM_COMMAND_COLLAPSIBLE_CONTENT_MAX_CHARS,
	CUSTOM_COMMAND_COLLAPSIBLE_EMPTY_CONTENT,
	createContainer,
	createThumbnail,
	emoji,
	type CustomCommandDesign
} from '@sirubot/utils';
import {
	CollapsibleBuilder,
	CollapsibleItemBuilder,
	MediaGalleryBuilder,
	MediaGalleryItemBuilder,
	SectionBuilder,
	TextDisplayBuilder,
	type ContainerBuilder
} from 'discord.js';
import { notice } from '../../../../lib/notice.ts';

const COLLAPSIBLE_MAX_ITEMS = 10;
const COLLAPSIBLE_TEXT_MAX_CHARS = 100;

function clampCollapsibleText(raw: string): string {
	return raw.trim().slice(0, COLLAPSIBLE_TEXT_MAX_CHARS);
}

export function customCommandDesignView(design: CustomCommandDesign, substitute: (text: string) => string): ContainerBuilder {
	const container = createContainer();
	if (design.accentColor) container.setAccentColor(CUSTOM_COMMAND_ACCENT_COLOR_VALUES[design.accentColor]);
	for (const item of design.items) {
		switch (item.kind) {
			case 'text':
				container.addTextDisplayComponents(new TextDisplayBuilder().setContent(substitute(item.content)));
				break;
			case 'separator':
				addSeparator(container);
				break;
			case 'section': {
				const section = new SectionBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(substitute(item.content)));
				section.setThumbnailAccessory(createThumbnail(item.thumbnailUrl));
				container.addSectionComponents(section);
				break;
			}
			case 'media': {
				const gallery = new MediaGalleryBuilder();
				for (const url of item.urls) gallery.addItems(new MediaGalleryItemBuilder().setURL(url));
				container.addMediaGalleryComponents(gallery);
				break;
			}
			case 'collapsible': {
				const entries = item.items.slice(0, COLLAPSIBLE_MAX_ITEMS);
				if (entries.length === 0) break;
				const collapsible = new CollapsibleBuilder().addItems(
					entries.map((entry) => {
						const label = clampCollapsibleText(substitute(entry.title)) || '항목';
						const description = entry.description !== undefined ? clampCollapsibleText(substitute(entry.description)) : '';
						const content = substitute(entry.content).slice(0, CUSTOM_COMMAND_COLLAPSIBLE_CONTENT_MAX_CHARS);
						const builder = new CollapsibleItemBuilder()
							.setLabel(label)
							.addTextDisplayComponents(
								new TextDisplayBuilder().setContent(content.trim() ? content : CUSTOM_COMMAND_COLLAPSIBLE_EMPTY_CONTENT)
							);
						if (description) builder.setDescription(description);
						return builder;
					})
				);
				container.addCollapsibleComponents(collapsible);
				break;
			}
		}
	}
	return container;
}

export interface CustomCommandListItem {
	/** 채팅이나 명령어 입력창에 그대로 쓰는 모양이에요. */
	usage: string;
	description: string;
}

export function customCommandListView(commands: readonly CustomCommandListItem[]): ContainerBuilder {
	if (commands.length === 0) {
		return notice(`${emoji('info')} 아직 서버 명령어가 없어요. 서버 관리자가 대시보드에서 만들 수 있어요.`);
	}
	const lines = commands.map(({ usage, description }) => `\`${usage}\` ${description || '설명 없음'}`);
	return notice([`### ${emoji('dashboard')} 서버 명령어 ${commands.length}개`, ...lines].join('\n')).addTextDisplayComponents((text) =>
		text.setContent('-# 대시보드에서 만들고 바꿀 수 있어요.')
	);
}
