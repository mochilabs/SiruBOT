import { container } from '@sapphire/framework';
import type { RepliableInteraction, User } from 'discord.js';
import type { ProfileStyle } from '../../../lib/screenIds.ts';
import { isModuleEnabled } from '../../../services/guildSettings/modules.ts';
import { findMember, replacedView, sentView } from './screenPayload.ts';
import { avatarScreenView, sharedAvatarView, type AvatarKind, type AvatarPicture } from './views/avatar.ts';

const AVATAR_SIZE = 4096;

async function loadPicture(interaction: RepliableInteraction, user: User, wanted: AvatarKind): Promise<AvatarPicture> {
	const member = await findMember(interaction, user.id);
	const serverAvatar = member?.avatar ? member.displayAvatarURL({ size: AVATAR_SIZE }) : null;
	const useServer = wanted === 'server' && serverAvatar !== null;
	return {
		userId: user.id,
		name: user.displayName,
		kind: useServer ? 'server' : 'user',
		url: useServer ? serverAvatar : user.displayAvatarURL({ size: AVATAR_SIZE }),
		hasServerAvatar: serverAvatar !== null
	};
}

/** defer를 마친 상호작용의 답장에 아바타를 크게 띄워요. */
export async function showAvatar(
	interaction: RepliableInteraction,
	user: User,
	{ kind = 'user', style = 'dark' }: { kind?: AvatarKind; style?: ProfileStyle } = {}
): Promise<void> {
	const [picture, showProfileLink] = await Promise.all([
		loadPicture(interaction, user, kind),
		isModuleEnabled(container.guildService, interaction.guildId, 'community')
	]);
	const note = kind !== picture.kind ? '서버 아바타가 없어서 기본 아바타를 보여줘요.' : undefined;
	await container.screenTurns.edit(interaction, replacedView(avatarScreenView(picture, { style, showProfileLink, note })));
}

export async function sharedAvatar(interaction: RepliableInteraction, user: User, kind: AvatarKind) {
	return sentView(sharedAvatarView(await loadPicture(interaction, user, kind), interaction.user.id));
}
