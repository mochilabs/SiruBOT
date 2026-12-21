import { emoji, createContainer } from '@sirubot/utils';
import { MediaGalleryBuilder, MediaGalleryItemBuilder } from 'discord.js';

export function avatarView(label: string, avatarUrl: string, note?: string) {
	const container = createContainer()
		.addTextDisplayComponents((t) => t.setContent(`### ${emoji('frame')} ${label}`))
		.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(avatarUrl)));
	if (note) container.addTextDisplayComponents((t) => t.setContent(`-# ${note}`));
	return container;
}
