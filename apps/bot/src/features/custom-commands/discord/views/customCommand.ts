import { addSeparator, CUSTOM_COMMAND_ACCENT_COLOR_VALUES, createContainer, createThumbnail, emoji, type CustomCommandDesign } from '@sirubot/utils';
import { MediaGalleryBuilder, MediaGalleryItemBuilder, SectionBuilder, TextDisplayBuilder, type ContainerBuilder } from 'discord.js';
import { notice } from '../../../../lib/notice.ts';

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
