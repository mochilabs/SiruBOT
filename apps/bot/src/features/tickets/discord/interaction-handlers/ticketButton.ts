import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import {
	ActionRowBuilder,
	ButtonInteraction,
	MessageFlags,
	ModalBuilder,
	TextInputBuilder,
	TextInputStyle,
	type ModalSubmitInteraction
} from 'discord.js';
import { randomUUID } from 'node:crypto';
import { TOPIC_MAX_CHARS } from '../../application/ticketService.ts';
import { ticketFormId, ticketId } from '../customIds.ts';
import { emoji } from '@sirubot/utils';
import { confirm } from '../../../../lib/confirmation.ts';
import { ticketMessageView, ticketWelcomeView } from '../views/ticket.ts';

const MODAL_TIME_MS = 5 * 60_000;
const REASON_MAX_CHARS = 200;

async function askText(
	interaction: ButtonInteraction<'cached'>,
	options: { title: string; label: string; placeholder: string; maxLength: number }
): Promise<{ submit: ModalSubmitInteraction; text: string } | null> {
	const modalId = ticketFormId.encode('text', { formId: randomUUID() });
	await interaction.showModal(
		new ModalBuilder()
			.setCustomId(modalId)
			.setTitle(options.title)
			.addComponents(
				new ActionRowBuilder<TextInputBuilder>().addComponents(
					new TextInputBuilder()
						.setCustomId('text')
						.setLabel(options.label)
						.setPlaceholder(options.placeholder)
						.setStyle(TextInputStyle.Paragraph)
						.setMaxLength(options.maxLength)
						.setRequired(false)
				)
			)
	);
	const submit = await interaction
		.awaitModalSubmit({ time: MODAL_TIME_MS, filter: (i) => i.customId === modalId && i.user.id === interaction.user.id })
		.catch(() => null);
	return submit ? { submit, text: submit.fields.getTextInputValue('text').trim() } : null;
}

type TicketAction = 'open' | 'close' | 'claim';
const BUTTON_ACTIONS: readonly string[] = ['open', 'close', 'claim'] satisfies TicketAction[];

export default class TicketButtonHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, {
			...options,
			interactionHandlerType: InteractionHandlerTypes.Button
		});
	}

	public override parse(interaction: ButtonInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const decoded = ticketId.decode(interaction.customId);
		return decoded && BUTTON_ACTIONS.includes(decoded.action) ? this.some({ action: decoded.action as TicketAction }) : this.none();
	}

	public async run(interaction: ButtonInteraction<'cached'>, { action }: { action: TicketAction }) {
		const ticketService = this.container.ticketService;
		const guild = interaction.guild;
		const member = interaction.member;

		switch (action) {
			case 'open': {
				const answer = await askText(interaction, {
					title: '티켓 열기',
					label: '문의 내용 (비워도 돼요)',
					placeholder: '어떤 도움이 필요한지 입력해 주세요.',
					maxLength: TOPIC_MAX_CHARS
				});
				if (!answer) return;
				await answer.submit.deferReply({ flags: [MessageFlags.Ephemeral] });
				const result = await ticketService.createTicket(guild, member, answer.text);
				if (!result.ok) {
					await answer.submit.editReply(ticketMessageView(`${emoji('error')} ${result.reason}`));
					return;
				}
				await answer.submit.editReply(ticketMessageView(`${emoji('success')} 티켓 채널을 만들었어요: <#${result.channel.id}>`));
				return;
			}

			case 'close': {
				const answer = await askText(interaction, {
					title: '티켓 닫기',
					label: '닫는 이유 (비워도 돼요)',
					placeholder: '예: 해결됐어요',
					maxLength: REASON_MAX_CHARS
				});
				if (!answer) return;
				await answer.submit.deferReply({ flags: [MessageFlags.Ephemeral] });
				const { archivesOnClose } = ticketService;
				const { confirmed } = await confirm(answer.submit, {
					title: `${emoji('lock')} 티켓을 닫을까요?`,
					body: `${archivesOnClose ? '대화 내용을 저장하고 이 채널을 지워요.' : '이 채널과 대화를 지워요.'} 다시 열 수 없어요.`,
					confirmLabel: '티켓 닫기'
				});
				if (!confirmed) return;
				const result = await ticketService.closeTicket(guild, interaction.channelId, member, answer.text || undefined);
				if (!result.ok) {
					await answer.submit.editReply(ticketMessageView(`${emoji('error')} ${result.reason}`));
					return;
				}
				await answer.submit.editReply(
					ticketMessageView(
						`${emoji('success')} 티켓을 닫았어요. ${archivesOnClose ? '대화를 저장한 뒤 이 채널을 지워요.' : '이 채널은 곧 지워져요.'}`
					)
				);
				return;
			}

			case 'claim': {
				await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
				const result = await ticketService.toggleClaim(guild, interaction.channelId, member);
				if (!result.ok) {
					await interaction.editReply(ticketMessageView(`${emoji('error')} ${result.reason}`));
					return;
				}
				await interaction.message.edit(ticketWelcomeView(result.ticket, { archives: ticketService.archivesOnClose })).catch((error) => {
					this.container.logger.warn(`[ticket] 환영 메시지 갱신 실패 (channel ${interaction.channelId}): ${error}`);
				});
				const isClaimed = Boolean(result.ticket.claimedById);
				await interaction.editReply(
					ticketMessageView(`${emoji('success')} ${isClaimed ? '이 티켓의 담당자가 됐어요.' : '티켓 담당을 취소했어요.'}`)
				);
				return;
			}
		}
	}
}
