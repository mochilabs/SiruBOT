import { randomUUID } from 'node:crypto';
import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import {
	MessageFlags,
	type ChannelSelectMenuInteraction,
	type ChatInputCommandInteraction,
	type MessageComponentInteraction,
	type ModalBuilder,
	type ModalSubmitInteraction,
	type RoleSelectMenuInteraction
} from 'discord.js';
import { AppError } from '../../../lib/appError.ts';
import { createComponentSession, type ComponentSession } from '../../../lib/componentSession.ts';
import { expiredScreen } from '../../../lib/expiredScreen.ts';
import { canManageGuild, missingPermissionMessage } from '../../../lib/manageGuild.ts';
import { notice } from '../../../lib/notice.ts';
import {
	missingSetupFields,
	parseSetupDays,
	parseSetupEnd,
	parseSetupPrize,
	parseSetupWinners,
	quickDuration,
	resolveSetupEnd,
	setupConditions,
	type GiveawaySetupEnd,
	type GiveawaySetupState,
	type SetupParse
} from '../application/giveawaySetup.ts';
import { giveawaySetupId } from './customIds.ts';
import { showGiveawayList } from './giveawayPanel.ts';
import { SETUP_FIELDS, giveawayConditionsView, giveawayDaysModal, giveawayDraftModal, giveawayDraftView } from './views/giveawaySetupView.ts';
import { giveawayNoticeView } from './views/giveawayViews.ts';

const SESSION_MS = 10 * 60_000;
const FORM_MS = 10 * 60_000;

type DraftComponent = MessageComponentInteraction<'cached'>;

async function askModal(
	from: ChatInputCommandInteraction<'cached'> | DraftComponent,
	build: (formId: string) => ModalBuilder
): Promise<ModalSubmitInteraction<'cached'> | null> {
	const formId = giveawaySetupId.encode('form', { formId: randomUUID() });
	await from.showModal(build(formId));
	return from.awaitModalSubmit({ time: FORM_MS, filter: (s) => s.user.id === from.user.id && s.customId === formId }).catch(() => null);
}

function parseEnd(submitted: ModalSubmitInteraction): SetupParse<GiveawaySetupEnd> {
	const written = submitted.fields.getTextInputValue(SETUP_FIELDS.end);
	if (written.trim()) return parseSetupEnd(written);
	const quick = quickDuration(submitted.fields.getStringSelectValues(SETUP_FIELDS.quickEnd)[0] ?? '');
	return quick ? { ok: true, value: { kind: 'relative', ms: quick.ms } } : { ok: false, message: '마감을 고르거나 입력해 주세요.' };
}

/** 새 나눔 입력창. 맞게 쓴 칸은 `state`에 남기고, 틀린 칸이 있으면 첫 이유를 함께 돌려줘요. */
export async function askGiveawayDraft(
	from: ChatInputCommandInteraction<'cached'> | DraftComponent,
	state: GiveawaySetupState
): Promise<{ submitted: ModalSubmitInteraction<'cached'>; problem?: string } | null> {
	const submitted = await askModal(from, (formId) => giveawayDraftModal(formId, state));
	if (!submitted) return null;
	const prize = parseSetupPrize(submitted.fields.getTextInputValue(SETUP_FIELDS.prize));
	const winners = parseSetupWinners(submitted.fields.getTextInputValue(SETUP_FIELDS.winners));
	const end = parseEnd(submitted);
	if (prize.ok) state.prize = prize.value;
	if (winners.ok) state.winnerCount = winners.value;
	if (end.ok) state.end = end.value;
	const failed = [prize, winners, end].find((result) => !result.ok);
	return { submitted, ...(failed && !failed.ok ? { problem: failed.message } : {}) };
}

async function askDays(
	component: DraftComponent,
	state: GiveawaySetupState
): Promise<{ submitted: ModalSubmitInteraction<'cached'>; problem?: string } | null> {
	const submitted = await askModal(component, (formId) => giveawayDaysModal(formId, state));
	if (!submitted) return null;
	const join = parseSetupDays(submitted.fields.getTextInputValue(SETUP_FIELDS.joinDays), '가입 일수');
	const account = parseSetupDays(submitted.fields.getTextInputValue(SETUP_FIELDS.accountDays), '계정 일수');
	if (join.ok) state.minJoinDays = join.value;
	if (account.ok) state.minAccountDays = account.value;
	const failed = [join, account].find((result) => !result.ok);
	return { submitted, ...(failed && !failed.ok ? { problem: failed.message } : {}) };
}

async function start(component: DraftComponent, state: GiveawaySetupState, session: ComponentSession): Promise<void> {
	const endsAt = resolveSetupEnd(state.end, new Date());
	if (missingSetupFields(state).length > 0 || !endsAt || !state.prize) return;
	await component.deferUpdate();
	try {
		await container.giveaways.start({
			guildId: component.guildId,
			channelId: state.channelId,
			userId: component.user.id,
			prize: state.prize,
			winnerCount: state.winnerCount,
			endsAt,
			conditions: setupConditions(state)
		});
	} catch (error) {
		if (!(error instanceof AppError)) throw error;
		await component.editReply(giveawayDraftView(state, error.userMessage));
		return;
	}
	session.settle('started');
	await component.editReply(giveawayNoticeView(`${emoji('success')} 나눔을 열었어요. <#${state.channelId}>에서 확인하세요.`));
}

/** defer를 마친 상호작용의 답장에 확인 화면을 띄우고, 시작하거나 취소할 때까지 버튼을 받아요. */
export async function openGiveawayDraft(surface: ModalSubmitInteraction<'cached'>, state: GiveawaySetupState, problem?: string): Promise<void> {
	const message = await surface.editReply(giveawayDraftView(state, problem));
	// @everyone은 모두에게 있는 역할이라 조건으로 두면 의미가 없거나(필요) 전원이 막혀요(제외).
	const pickedRoles = (component: DraftComponent) =>
		(component as unknown as RoleSelectMenuInteraction<'cached'>).values.filter((id) => id !== surface.guildId);

	let expired = false;
	let starting = false;
	const redraw = async (
		answer: { submitted: ModalSubmitInteraction<'cached'>; problem?: string } | null,
		session: ComponentSession,
		view: typeof giveawayDraftView | typeof giveawayConditionsView
	) => {
		if (!answer) return;
		if (!canManageGuild(answer.submitted)) {
			await answer.submitted.reply({
				components: [notice(missingPermissionMessage())],
				flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
			});
			return;
		}
		await answer.submitted.deferUpdate();
		// 입력창을 쓰는 사이 화면이 닫혔으면 쓴 내용을 살려 새 세션으로 열어요.
		if (expired) return openGiveawayDraft(answer.submitted, state, answer.problem);
		if (!session.settled) await answer.submitted.editReply(view(state, answer.problem));
	};

	createComponentSession<DraftComponent>(message, {
		owner: { userId: surface.user.id, accept: (component) => giveawaySetupId.decode(component.customId) !== null },
		time: SESSION_MS,
		logger: container.logger,
		onCollect: async (component, session) => {
			if (!canManageGuild(component)) {
				await component.reply({
					components: [notice(missingPermissionMessage())],
					flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
				});
				return;
			}
			switch (giveawaySetupId.decode(component.customId)?.action) {
				case 'channel':
					state.channelId = (component as unknown as ChannelSelectMenuInteraction<'cached'>).values[0] ?? state.channelId;
					await component.update(giveawayDraftView(state));
					return;
				case 'edit':
					await redraw(await askGiveawayDraft(component, state), session, giveawayDraftView);
					return;
				case 'conditions':
					await component.update(giveawayConditionsView(state));
					return;
				case 'back':
					await component.update(giveawayDraftView(state));
					return;
				case 'required':
					state.requiredRoleIds = pickedRoles(component);
					await component.update(giveawayConditionsView(state));
					return;
				case 'blocked':
					state.blockedRoleIds = pickedRoles(component);
					await component.update(giveawayConditionsView(state));
					return;
				case 'match':
					state.requiredMatch = state.requiredMatch === 'all' ? 'any' : 'all';
					await component.update(giveawayConditionsView(state));
					return;
				case 'days':
					await redraw(await askDays(component, state), session, giveawayConditionsView);
					return;
				case 'cancel':
					session.settle('cancelled');
					await component.deferUpdate();
					await showGiveawayList(component);
					return;
				case 'start':
					if (starting) {
						await component.deferUpdate();
						return;
					}
					starting = true;
					try {
						await start(component, state, session);
					} finally {
						starting = false;
					}
					return;
				default:
					return;
			}
		},
		onTimeout: async () => {
			expired = true;
			await surface.editReply({ flags: MessageFlags.IsComponentsV2, components: [expiredScreen('giveaway')] }).catch(() => undefined);
		}
	});
}
