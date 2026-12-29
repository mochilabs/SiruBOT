import { emoji, createContainer } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	LabelBuilder,
	ModalBuilder,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	TextInputBuilder,
	TextInputStyle,
	type ContainerBuilder
} from 'discord.js';
import { notice } from '../../../../lib/notice.ts';
import { PROFILE_STYLES, profileId, type ProfileStyle } from '../../../../lib/screenIds.ts';
import { avatarId } from '../customIds.ts';
import { onOff } from '../../../../lib/onOff.ts';

export const PROFILE_STYLE_LABELS: Record<ProfileStyle, { en: string; ko: string }> = {
	dark: { en: 'Dark (default)', ko: '다크 (기본)' },
	ticket: { en: 'Member pass ticket', ko: '멤버 패스 티켓' },
	dashboard: { en: 'Dashboard (dark)', ko: '대시보드 (다크)' },
	light: { en: 'Dashboard (light)', ko: '대시보드 (라이트)' },
	aura: { en: 'Aura (banner colors)', ko: '오라 (배너 색 번짐)' }
};

export const BIRTHDAY_FIELDS = { month: 'month', day: 'day' } as const;
export const INTRO_FIELD = 'intro';

const button = (customId: string, label: string, style = ButtonStyle.Secondary) =>
	new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
const row = (buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);

export function profileCardView(filename: string, name: string) {
	return createContainer().addMediaGalleryComponents((gallery) =>
		gallery.addItems((item) => item.setURL(`attachment://${filename}`).setDescription(`${name} 님의 프로필 카드`))
	);
}

export function profileTextView(lines: string[], avatarUrl: string) {
	return createContainer().addSectionComponents((s) =>
		s.addTextDisplayComponents((t) => t.setContent(lines.join('\n'))).setThumbnailAccessory((t) => t.setURL(avatarUrl))
	);
}

export function addProfileControls(
	view: ContainerBuilder,
	{ userId, style, own, showAvatarLink }: { userId: string; style: ProfileStyle; own: boolean; showAvatarLink: boolean }
) {
	if (own) {
		view.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(profileId.encode('style'))
					.setPlaceholder('카드 모양을 골라요')
					.addOptions(PROFILE_STYLES.map((value) => ({ label: PROFILE_STYLE_LABELS[value].ko, value, default: value === style })))
			)
		);
	}
	const buttons: ButtonBuilder[] = [];
	if (own) buttons.push(button(profileId.encode('manage'), '내 프로필 꾸미기', ButtonStyle.Primary));
	if (showAvatarLink) buttons.push(button(avatarId.encode('show', { userId, kind: 'user', style }), '아바타 크게 보기'));
	buttons.push(button(profileId.encode('share', { userId, style }), '채널에 보여주기'));
	return view.addActionRowComponents(row(buttons));
}

export function addSharedProfileControls(view: ContainerBuilder, sharerId: string) {
	return view
		.addTextDisplayComponents((text) => text.setContent(`<@${sharerId}> 님이 보여줬어요.`))
		.addActionRowComponents(row([button(profileId.encode('open'), '내 카드도 볼래요').setEmoji(emoji('id'))]));
}

export interface ProfileManageState {
	userId: string;
	birthday: { month: number; day: number; zodiac: string } | null;
	intro: string | null;
	/** 서버 밖에서는 null이에요. */
	announce: boolean | null;
}

export function profileManageView({ userId, birthday, intro, announce }: ProfileManageState, feedback?: string) {
	const lines = [
		...(feedback ? [feedback, ''] : []),
		`### ${emoji('user')} 내 프로필 관리`,
		`${emoji('cake')} 생일: ${birthday ? `**${birthday.month}월 ${birthday.day}일** (${birthday.zodiac})` : '등록하지 않았어요'}`,
		`${emoji('speech')} 소개: ${intro || '등록하지 않았어요'}`,
		...(announce === null ? [] : [`${emoji('party')} 이 서버에서 생일 축하: **${onOff(announce)}**`])
	];
	const buttons = [
		button(profileId.encode('birthday', { from: 'manage' }), birthday ? '생일 바꾸기' : '생일 등록').setEmoji(emoji('cake')),
		button(profileId.encode('intro'), intro ? '소개 바꾸기' : '소개 등록').setEmoji(emoji('speech')),
		...(announce === null
			? []
			: [button(profileId.encode('announce', { next: announce ? 'off' : 'on' }), announce ? '생일 축하 끄기' : '생일 축하 켜기')]),
		button(profileId.encode('privacy'), '내 정보').setEmoji(emoji('lock')),
		button(profileId.encode('card', { userId, style: 'dark' }), '프로필로')
	];
	return notice(lines.join('\n')).addActionRowComponents(row(buttons));
}

export function announceMessage(enabled: boolean, hasBirthday: boolean): string {
	if (!enabled) return `${emoji('success')} 이 서버에서 생일 축하를 껐어요.`;
	if (!hasBirthday) return `${emoji('success')} 이 서버에서 생일 축하를 켰어요. 생일을 등록하면 축하받을 수 있어요.`;
	return [
		`${emoji('success')} 이 서버에서 생일 축하를 켰어요.`,
		'-# 서버가 생일 축하를 켜 둔 경우에만 보내요. 새로 켠 서버는 다음 날부터 축하해요.'
	].join('\n');
}

function optionalInput(customId: string, maxLength: number, options: { placeholder?: string; value?: string | number | null }) {
	const input = new TextInputBuilder().setCustomId(customId).setStyle(TextInputStyle.Short).setMaxLength(maxLength).setRequired(false);
	if (options.placeholder) input.setPlaceholder(options.placeholder);
	if (options.value) input.setValue(String(options.value));
	return input;
}

export function birthdayModal(from: 'manage' | 'fortune', current: { month?: number | null; day?: number | null }): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(profileId.encode('birthdayForm', { from }))
		.setTitle('생일 등록')
		.addTextDisplayComponents(new TextDisplayBuilder().setContent('생일은 나만 볼 수 있어요. 다른 사람에게는 별자리만 보여요.'))
		.addLabelComponents(
			new LabelBuilder()
				.setLabel('월 (1~12, 비우면 생일을 지워요)')
				.setTextInputComponent(optionalInput(BIRTHDAY_FIELDS.month, 2, { placeholder: '3', value: current.month })),
			new LabelBuilder()
				.setLabel('일 (1~31, 비우면 생일을 지워요)')
				.setTextInputComponent(optionalInput(BIRTHDAY_FIELDS.day, 2, { placeholder: '14', value: current.day }))
		);
}

export function introModal(current: string | null | undefined): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(profileId.encode('introForm'))
		.setTitle('한 줄 소개')
		.addLabelComponents(
			new LabelBuilder()
				.setLabel('프로필 카드에 보여줄 소개 (120자, 비우면 지워요)')
				.setTextInputComponent(optionalInput(INTRO_FIELD, 120, { value: current }))
		);
}
