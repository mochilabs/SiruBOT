import { emoji, createContainer } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MediaGalleryBuilder, MediaGalleryItemBuilder } from 'discord.js';
import { profileId, type ProfileStyle } from '../../../../lib/screenIds.ts';
import { avatarId } from '../customIds.ts';

export type AvatarKind = 'user' | 'server';

export interface AvatarPicture {
	userId: string;
	name: string;
	kind: AvatarKind;
	url: string;
	hasServerAvatar: boolean;
}

function avatarPictureView({ userId, name, kind, url }: AvatarPicture) {
	const label = kind === 'server' ? '서버 아바타' : '아바타';
	return createContainer()
		.addTextDisplayComponents((text) => text.setContent(`### ${emoji('frame')} <@${userId}> 님의 ${label}`))
		.addMediaGalleryComponents(
			new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(url).setDescription(`${name} 님의 ${label}`))
		);
}

export function avatarScreenView(picture: AvatarPicture, options: { style: ProfileStyle; showProfileLink: boolean; note?: string }) {
	const { userId, kind, hasServerAvatar } = picture;
	const { style, showProfileLink, note } = options;
	const view = avatarPictureView(picture);
	if (note) view.addTextDisplayComponents((text) => text.setContent(`-# ${note}`));

	const button = (customId: string, label: string) => new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(ButtonStyle.Secondary);
	const buttons: ButtonBuilder[] = [];
	if (hasServerAvatar) {
		buttons.push(
			kind === 'server'
				? button(avatarId.encode('show', { userId, kind: 'user', style }), '기본 아바타 보기').setEmoji(emoji('user'))
				: button(avatarId.encode('show', { userId, kind: 'server', style }), '서버 아바타 보기').setEmoji(emoji('house'))
		);
	}
	buttons.push(button(avatarId.encode('share', { userId, kind }), '채널에 보여주기'));
	if (showProfileLink) buttons.push(button(profileId.encode('card', { userId, style }), '프로필로'));
	return view.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));
}

export function sharedAvatarView(picture: AvatarPicture, sharerId: string) {
	return avatarPictureView(picture).addTextDisplayComponents((text) => text.setContent(`<@${sharerId}> 님이 보여줬어요.`));
}
