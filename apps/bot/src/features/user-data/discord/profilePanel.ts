import { emoji } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
	ModalBuilder,
	TextInputBuilder,
	TextInputStyle,
	type ButtonInteraction,
	type ChatInputCommandInteraction
} from 'discord.js';
import { randomUUID } from 'node:crypto';
import type { AppLogger } from '../../../lib/appLogger.ts';
import { createComponentSession } from '../../../lib/componentSession.ts';
import { notice } from '../../../lib/notice.ts';
import { isValidBirthday, isValidIntro } from '../application/userProfileService.ts';
import { profilePanelId } from './customIds.ts';
import { resolveBirthdayZodiacLabel } from './profilePresenter.ts';

const SESSION_TIME_MS = 10 * 60_000;
const SESSION_IDLE_MS = 3 * 60_000;
const MODAL_TIME_MS = 5 * 60_000;

const BIRTHDAY_SET_ID = profilePanelId.encode('birthdaySet');
const BIRTHDAY_CLEAR_ID = profilePanelId.encode('birthdayClear');
const INTRO_SET_ID = profilePanelId.encode('introSet');
const INTRO_CLEAR_ID = profilePanelId.encode('introClear');
const ANNOUNCE_ID = profilePanelId.encode('announce');

export interface ProfilePanelDeps {
	userProfile: {
		getProfile(userId: string): Promise<{ birthMonth: number | null; birthDay: number | null; intro: string | null } | null>;
		setBirthday(userId: string, month: number, day: number): Promise<boolean>;
		clearBirthday(userId: string): Promise<boolean>;
		setIntro(userId: string, intro: string): Promise<boolean>;
		clearIntro(userId: string): Promise<boolean>;
	};
	birthday: {
		isOptedIn(guildId: string, userId: string): Promise<boolean>;
		setOptIn(guildId: string, userId: string, enabled: boolean): Promise<void>;
	};
	logger: AppLogger;
}

interface PanelState {
	birthMonth: number | null;
	birthDay: number | null;
	intro: string | null;
	announce: boolean | null;
}

const V2 = [MessageFlags.IsComponentsV2] as MessageFlags.IsComponentsV2[];

function panelView(state: PanelState, banner?: string) {
	const hasBirthday = state.birthMonth != null && state.birthDay != null;
	const lines = [
		`### ${emoji('user')} 내 프로필 관리`,
		'',
		hasBirthday
			? `${emoji('cake')} 생일: **${state.birthMonth}월 ${state.birthDay}일** (${resolveBirthdayZodiacLabel(state.birthMonth!, state.birthDay!)})`
			: `${emoji('cake')} 생일: 등록하지 않았어요`,
		`${emoji('speech')} 소개: ${state.intro ? `> ${state.intro}` : '등록하지 않았어요'}`,
		state.announce === null
			? '-# 이 서버의 생일 축하 설정은 서버 채널에서 열면 바꿀 수 있어요.'
			: `${emoji('party')} 이 서버에서 생일 축하 받기: **${state.announce ? '켜짐' : '꺼짐'}**`,
		'',
		'-# 생일은 본인에게만 보여요. 프로필 카드는 `/프로필 보기`로 볼 수 있고, 내 데이터 전체는 `/개인정보 보기`에서 관리해요.'
	];
	if (banner) lines.unshift(banner, '');

	const view = notice(lines.join('\n'));
	view.addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(BIRTHDAY_SET_ID)
				.setLabel(hasBirthday ? '생일 바꾸기' : '생일 등록')
				.setStyle(ButtonStyle.Primary),
			new ButtonBuilder().setCustomId(BIRTHDAY_CLEAR_ID).setLabel('생일 지우기').setStyle(ButtonStyle.Secondary).setDisabled(!hasBirthday),
			new ButtonBuilder()
				.setCustomId(INTRO_SET_ID)
				.setLabel(state.intro ? '소개 바꾸기' : '소개 등록')
				.setStyle(ButtonStyle.Primary),
			new ButtonBuilder().setCustomId(INTRO_CLEAR_ID).setLabel('소개 지우기').setStyle(ButtonStyle.Secondary).setDisabled(!state.intro)
		)
	);
	if (state.announce !== null) {
		view.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder()
					.setCustomId(ANNOUNCE_ID)
					.setLabel(state.announce ? '이 서버 생일 축하 끄기' : '이 서버 생일 축하 받기')
					.setStyle(state.announce ? ButtonStyle.Secondary : ButtonStyle.Success)
			)
		);
	}
	return view;
}

function textInput(customId: string, label: string, options: { placeholder?: string; maxLength: number; style?: TextInputStyle; value?: string }) {
	const input = new TextInputBuilder()
		.setCustomId(customId)
		.setLabel(label)
		.setStyle(options.style ?? TextInputStyle.Short)
		.setMaxLength(options.maxLength)
		.setRequired(true);
	if (options.placeholder) input.setPlaceholder(options.placeholder);
	if (options.value) input.setValue(options.value);
	return new ActionRowBuilder<TextInputBuilder>().addComponents(input);
}

async function loadState(deps: ProfilePanelDeps, interaction: ChatInputCommandInteraction): Promise<PanelState> {
	const profile = await deps.userProfile.getProfile(interaction.user.id);
	const announce = interaction.guildId ? await deps.birthday.isOptedIn(interaction.guildId, interaction.user.id) : null;
	return { birthMonth: profile?.birthMonth ?? null, birthDay: profile?.birthDay ?? null, intro: profile?.intro ?? null, announce };
}

async function askModal(
	button: ButtonInteraction,
	modal: ModalBuilder
): Promise<{ values: (id: string) => string; reject(message: string): Promise<void>; accept(): Promise<void> } | null> {
	await button.showModal(modal);
	try {
		const submit = await button.awaitModalSubmit({
			time: MODAL_TIME_MS,
			filter: (i) => i.customId === modal.data.custom_id && i.user.id === button.user.id
		});
		return {
			values: (id) => submit.fields.getTextInputValue(id).trim(),
			reject: async (message) => void (await submit.reply({ content: `${emoji('error')} ${message}`, flags: [MessageFlags.Ephemeral] })),
			accept: async () => void (await submit.deferUpdate())
		};
	} catch {
		return null;
	}
}

export async function openProfilePanel(interaction: ChatInputCommandInteraction, deps: ProfilePanelDeps): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	let state = await loadState(deps, interaction);
	const message = await interaction.editReply({ components: [panelView(state)], flags: V2, allowedMentions: { parse: [] } });

	const refresh = async (banner?: string) => {
		state = await loadState(deps, interaction);
		await interaction.editReply({ components: [panelView(state, banner)], flags: V2, allowedMentions: { parse: [] } });
	};
	const userId = interaction.user.id;

	createComponentSession<ButtonInteraction>(message, {
		owner: { userId },
		time: SESSION_TIME_MS,
		idle: SESSION_IDLE_MS,
		onCollect: async (button) => {
			switch (button.customId) {
				case BIRTHDAY_SET_ID: {
					const modalId = profilePanelId.encode('form', { formId: randomUUID() });
					const modal = new ModalBuilder()
						.setCustomId(modalId)
						.setTitle('생일 등록')
						.addComponents(
							textInput('month', '월 (1~12)', {
								maxLength: 2,
								placeholder: '3',
								...(state.birthMonth ? { value: String(state.birthMonth) } : {})
							}),
							textInput('day', '일 (1~31)', {
								maxLength: 2,
								placeholder: '14',
								...(state.birthDay ? { value: String(state.birthDay) } : {})
							})
						);
					const answer = await askModal(button, modal);
					if (!answer) return;
					const month = Number(answer.values('month'));
					const day = Number(answer.values('day'));
					if (!Number.isInteger(month) || !Number.isInteger(day) || !isValidBirthday(month, day)) {
						await answer.reject('존재하지 않는 날짜예요. 달에 맞는 날짜를 입력해 주세요.');
						return;
					}
					await answer.accept();
					await deps.userProfile.setBirthday(userId, month, day);
					await refresh(`${emoji('success')} 생일을 저장했어요.`);
					return;
				}
				case INTRO_SET_ID: {
					const modal = new ModalBuilder()
						.setCustomId(profilePanelId.encode('form', { formId: randomUUID() }))
						.setTitle('한 줄 소개')
						.addComponents(
							textInput('intro', '프로필 카드에 보여줄 소개 (120자 이내)', {
								maxLength: 120,
								...(state.intro ? { value: state.intro } : {})
							})
						);
					const answer = await askModal(button, modal);
					if (!answer) return;
					const intro = answer.values('intro');
					if (!isValidIntro(intro)) {
						await answer.reject('소개는 1~120자로 입력해 주세요.');
						return;
					}
					await answer.accept();
					await deps.userProfile.setIntro(userId, intro);
					await refresh(`${emoji('success')} 소개를 저장했어요.`);
					return;
				}
				case BIRTHDAY_CLEAR_ID:
					await button.deferUpdate();
					await deps.userProfile.clearBirthday(userId);
					await refresh(`${emoji('trash')} 생일을 지웠어요.`);
					return;
				case INTRO_CLEAR_ID:
					await button.deferUpdate();
					await deps.userProfile.clearIntro(userId);
					await refresh(`${emoji('trash')} 소개를 지웠어요.`);
					return;
				case ANNOUNCE_ID: {
					await button.deferUpdate();
					if (!interaction.guildId) return;
					const next = !state.announce;
					await deps.birthday.setOptIn(interaction.guildId, userId, next);
					await refresh(
						next ? `${emoji('success')} 이 서버에서 생일 축하를 받아요.` : `${emoji('success')} 이 서버에서 생일 축하를 받지 않아요.`
					);
					return;
				}
			}
		},
		onTimeout: async () => {
			await interaction
				.editReply({ components: [notice('이 화면은 시간이 지나 닫았어요. 다시 열려면 `/프로필 관리`를 써 주세요.')], flags: V2 })
				.catch(() => undefined);
		},
		logger: deps.logger
	});
}
