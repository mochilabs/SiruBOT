import { createContainer, createThumbnail, emoji, type GreetingKind } from '@sirubot/utils';
import { ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, SectionBuilder, TextDisplayBuilder } from 'discord.js';

export type GreetingMessagePart = TextDisplayBuilder | SectionBuilder | MediaGalleryBuilder;

function partsToContainer(parts: GreetingMessagePart[], accentColor: string | null): ContainerBuilder {
	const container = createContainer(accentColor);
	for (const part of parts) {
		if (part instanceof TextDisplayBuilder) container.addTextDisplayComponents(part);
		else if (part instanceof SectionBuilder) container.addSectionComponents(part);
		else container.addMediaGalleryComponents(part);
	}
	return container;
}

export type GreetingViewInput = {
	kind: GreetingKind;
	isTest: boolean;
	content: string;
	imageFilename: string | null;
	avatarUrl: string | null;
	layout: 'container' | 'components';
	accentColor: string | null;
};

export function greetingComponents(input: GreetingViewInput): (ContainerBuilder | GreetingMessagePart)[] {
	const { kind, isTest, content, imageFilename, avatarUrl, layout, accentColor } = input;
	const parts: GreetingMessagePart[] = [];
	if (isTest) {
		const name = kind === 'welcome' ? '환영' : '작별';
		parts.push(new TextDisplayBuilder().setContent(`-# ${emoji('eye')} 관리자 확인용이에요. 실제 ${name} 메시지에는 이 줄이 없어요.`));
	}
	if (content.trim().length > 0) {
		if (!imageFilename && avatarUrl) {
			const section = new SectionBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(content));
			section.setThumbnailAccessory(createThumbnail(avatarUrl));
			parts.push(section);
		} else {
			parts.push(new TextDisplayBuilder().setContent(content));
		}
	}
	if (imageFilename) {
		parts.push(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${imageFilename}`)));
	}
	return layout === 'container' ? [partsToContainer(parts, accentColor)] : parts;
}
