import { container } from '@sapphire/framework';
import { MessageFlags, type RepliableInteraction, type User } from 'discord.js';
import type { ProfileStyle } from '../../../lib/screenIds.ts';
import { isModuleEnabled } from '../../../services/guildSettings/modules.ts';
import { renderProfileCard, resolveBirthdayZodiacLabel, type ProfileCardOptions } from './profilePresenter.ts';
import { replacedView, sentView } from './screenPayload.ts';
import { addProfileControls, addSharedProfileControls, profileManageView, type ProfileManageState } from './views/profile.ts';

function renderCard(interaction: RepliableInteraction, options: ProfileCardOptions) {
	const { userProfile, dataApi, audio } = container;
	return renderProfileCard({ userProfile, dataApi, audio }, interaction, options);
}

/** defer를 마친, 나만 보는 답장에 프로필 카드를 띄워요. */
export async function showProfileCard(
	interaction: RepliableInteraction,
	target: User = interaction.user,
	style: ProfileStyle = 'dark'
): Promise<void> {
	const own = target.id === interaction.user.id;
	const [{ view, files }, showAvatarLink] = await Promise.all([
		renderCard(interaction, { target, style, showPrivate: own }),
		isModuleEnabled(container.guildService, interaction.guildId, 'utility')
	]);
	await container.screenTurns.edit(interaction, replacedView(addProfileControls(view, { userId: target.id, style, own, showAvatarLink }), files));
}

/** 새 답장으로 내 프로필 카드를 열어요. 누른 사람만 봐요. */
export async function openProfileCard(interaction: RepliableInteraction): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	await showProfileCard(interaction);
}

/** 채널에 올릴 카드예요. 생일은 빼요. */
export async function sharedProfileCard(interaction: RepliableInteraction, target: User, style: ProfileStyle) {
	const { view, files } = await renderCard(interaction, { target, style, showPrivate: false });
	return sentView(addSharedProfileControls(view, interaction.user.id), files);
}

async function loadManageState({ user, guildId }: RepliableInteraction): Promise<ProfileManageState> {
	const [profile, announce] = await Promise.all([
		container.userProfile.getProfile(user.id),
		guildId ? container.birthday.isOptedIn(guildId, user.id) : null
	]);
	const { birthMonth: month, birthDay: day, intro } = profile ?? { birthMonth: null, birthDay: null, intro: null };
	return {
		userId: user.id,
		birthday: month != null && day != null ? { month, day, zodiac: resolveBirthdayZodiacLabel(month, day) } : null,
		intro,
		announce
	};
}

/** defer를 마친, 나만 보는 답장에 내 프로필 관리를 띄워요. */
export async function showProfileManage(
	interaction: RepliableInteraction,
	feedback?: string | ((state: ProfileManageState) => string)
): Promise<ProfileManageState> {
	const state = await loadManageState(interaction);
	await container.screenTurns.edit(
		interaction,
		replacedView(profileManageView(state, typeof feedback === 'function' ? feedback(state) : feedback))
	);
	return state;
}
