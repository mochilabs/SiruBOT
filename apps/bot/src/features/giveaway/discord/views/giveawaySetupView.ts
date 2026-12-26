import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ChannelType,
	LabelBuilder,
	MessageFlags,
	ModalBuilder,
	RoleSelectMenuBuilder,
	StringSelectMenuBuilder,
	TextInputBuilder,
	TextInputStyle,
	type ContainerBuilder
} from 'discord.js';
import { emoji } from '@sirubot/utils';
import { describeGiveawayCondition, GIVEAWAY_PRIZE_MAX, GIVEAWAY_ROLES_PER_CONDITION_MAX } from '@sirubot/utils/giveaway';
import { notice } from '../../../../lib/notice.ts';
import {
	GIVEAWAY_QUICK_DURATIONS,
	missingSetupFields,
	setupConditions,
	setupEndText,
	type GiveawaySetupState
} from '../../application/giveawaySetup.ts';
import { giveawaySetupId } from '../customIds.ts';

export const SETUP_FIELDS = {
	prize: 'prize',
	winners: 'winners',
	quickEnd: 'quickEnd',
	end: 'end',
	joinDays: 'joinDays',
	accountDays: 'accountDays'
} as const;

const unix = (date: Date) => Math.floor(date.getTime() / 1000);
const isQuick = (state: GiveawaySetupState, ms: number) => state.end?.kind === 'relative' && state.end.ms === ms;
const button = (action: 'start' | 'edit' | 'conditions' | 'cancel' | 'match' | 'days' | 'back', label: string, style = ButtonStyle.Secondary) =>
	new ButtonBuilder().setCustomId(giveawaySetupId.encode(action)).setLabel(label).setStyle(style);
const row = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
const message = (view: ContainerBuilder) => ({
	flags: MessageFlags.IsComponentsV2 as const,
	components: [view],
	allowedMentions: { parse: [] as never[] }
});
const withProblem = (problem: string | undefined, text: string) => (problem ? `${emoji('error')} ${problem}\n\n${text}` : text);

function endText(state: GiveawaySetupState): string {
	if (!state.end) return '_아직 정하지 않았어요_';
	if (state.end.kind === 'absolute') return `<t:${unix(state.end.at)}:f> (<t:${unix(state.end.at)}:R>)`;
	const { ms } = state.end;
	const quick = GIVEAWAY_QUICK_DURATIONS.find((item) => item.ms === ms);
	return `시작하고 ${quick ? quick.label : `${Math.round(ms / 60_000)}분`} 뒤`;
}

/** 채널에 올리기 전에 확인하는 화면 */
export function giveawayDraftView(state: GiveawaySetupState, problem?: string) {
	const conditions = setupConditions(state);
	const ready = missingSetupFields(state).length === 0;
	const view = notice(
		withProblem(
			problem,
			[
				`### ${emoji('party')} ${ready ? '이대로 시작할까요?' : '내용을 마저 채워 주세요'}`,
				`${emoji('party')} 상품: ${state.prize ? `**${state.prize}**` : '_아직 정하지 않았어요_'}`,
				`${emoji('trophy')} 당첨자: ${state.winnerCount}명`,
				`${emoji('hourglass')} 마감: ${endText(state)}`,
				`${emoji('people')} 참여 조건: ${conditions.length === 0 ? '없음' : ''}`,
				...conditions.map((condition) => `- ${describeGiveawayCondition(condition)}`),
				`${emoji('pin')} 카드를 올릴 채널: <#${state.channelId}>`
			].join('\n')
		)
	);
	view.addActionRowComponents(
		new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
			new ChannelSelectMenuBuilder()
				.setCustomId(giveawaySetupId.encode('channel'))
				.setPlaceholder('카드를 올릴 채널을 골라요')
				.setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
		)
	);
	return message(
		view.addActionRowComponents(
			row(
				button('start', '나눔 시작', ready ? ButtonStyle.Primary : ButtonStyle.Secondary).setDisabled(!ready),
				button('edit', '내용 수정', ready ? ButtonStyle.Secondary : ButtonStyle.Primary),
				button('conditions', '참여 조건'),
				button('cancel', '취소')
			)
		)
	);
}

export function giveawayConditionsView(state: GiveawaySetupState, problem?: string) {
	const roles = (ids: readonly string[]) => (ids.length > 0 ? ids.map((id) => `<@&${id}>`).join(', ') : '없음');
	const several = state.requiredRoleIds.length > 1;
	const days = [
		state.minJoinDays ? `서버에 들어온 지 ${state.minJoinDays}일 이상` : null,
		state.minAccountDays ? `계정을 만든 지 ${state.minAccountDays}일 이상` : null
	].filter(Boolean);
	const view = notice(
		withProblem(
			problem,
			[
				`### ${emoji('people')} 참여 조건`,
				`꼭 있어야 하는 역할: ${roles(state.requiredRoleIds)}${several ? (state.requiredMatch === 'all' ? ' (모두)' : ' (하나라도)') : ''}`,
				`참여할 수 없는 역할: ${roles(state.blockedRoleIds)}`,
				`가입과 계정 일수: ${days.length > 0 ? days.join(', ') : '조건 없음'}`
			].join('\n')
		)
	);
	const roleSelect = (action: 'required' | 'blocked', placeholder: string, ids: readonly string[]) => {
		const select = new RoleSelectMenuBuilder()
			.setCustomId(giveawaySetupId.encode(action))
			.setPlaceholder(placeholder)
			.setMinValues(0)
			.setMaxValues(GIVEAWAY_ROLES_PER_CONDITION_MAX);
		if (ids.length > 0) select.setDefaultRoles(...ids);
		return new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(select);
	};
	const buttons = [button('days', '가입과 계정 일수'), button('back', '나눔으로')];
	if (several) buttons.unshift(button('match', state.requiredMatch === 'all' ? '하나라도 있으면 참여' : '모두 있어야 참여'));
	return message(
		view
			.addActionRowComponents(roleSelect('required', '꼭 있어야 하는 역할을 골라요 (여러 개)', state.requiredRoleIds))
			.addActionRowComponents(roleSelect('blocked', '참여할 수 없는 역할을 골라요 (여러 개)', state.blockedRoleIds))
			.addActionRowComponents(row(...buttons))
	);
}

function textLabel(id: string, label: string, options: { value?: string | null; placeholder?: string; required?: boolean; maxLength: number }) {
	const input = new TextInputBuilder()
		.setCustomId(id)
		.setStyle(TextInputStyle.Short)
		.setRequired(options.required ?? false)
		.setMaxLength(options.maxLength);
	if (options.value) input.setValue(options.value);
	if (options.placeholder) input.setPlaceholder(options.placeholder);
	return new LabelBuilder().setLabel(label).setTextInputComponent(input);
}

export function giveawayDraftModal(formId: string, state: GiveawaySetupState): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(formId)
		.setTitle(state.prize ? '나눔 내용 수정' : '새 나눔')
		.addLabelComponents(
			textLabel(SETUP_FIELDS.prize, '상품', {
				value: state.prize,
				placeholder: '예: 문화상품권 1만원',
				required: true,
				maxLength: GIVEAWAY_PRIZE_MAX
			}),
			textLabel(SETUP_FIELDS.winners, '당첨자 수 (비우면 1명)', { value: String(state.winnerCount), maxLength: 2 }),
			new LabelBuilder().setLabel('마감').setStringSelectMenuComponent(
				new StringSelectMenuBuilder()
					.setCustomId(SETUP_FIELDS.quickEnd)
					.setPlaceholder('마감까지 남은 시간을 골라요')
					.setMinValues(0)
					.setRequired(false)
					.addOptions(
						GIVEAWAY_QUICK_DURATIONS.map(({ value, label, ms }) => ({ label: `${label} 뒤`, value, default: isQuick(state, ms) }))
					)
			),
			textLabel(SETUP_FIELDS.end, '마감 직접 쓰기 (쓰면 이걸로 정해요)', {
				value: setupEndText(state.end),
				placeholder: '30분, 2h, 1d12h 또는 2026-12-25 21:00',
				maxLength: 16
			})
		);
}

export function giveawayDaysModal(formId: string, state: GiveawaySetupState): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(formId)
		.setTitle('가입과 계정 일수 조건')
		.addLabelComponents(
			textLabel(SETUP_FIELDS.joinDays, '서버에 들어온 지 N일 이상 (비우면 조건 없음)', { value: state.minJoinDays?.toString(), maxLength: 4 }),
			textLabel(SETUP_FIELDS.accountDays, '계정을 만든 지 N일 이상 (비우면 조건 없음)', {
				value: state.minAccountDays?.toString(),
				maxLength: 4
			})
		);
}
