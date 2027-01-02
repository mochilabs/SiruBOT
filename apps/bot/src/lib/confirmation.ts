import { emoji } from '@sirubot/utils';
import { randomUUID } from 'node:crypto';
import {
	ComponentType,
	MessageFlags,
	type ContainerBuilder,
	type Message,
	type MessageComponentInteraction,
	type ModalSubmitInteraction
} from 'discord.js';
import { confirmationContainer, confirmTimeoutMs, type ConfirmOptions } from './confirmationView.ts';
import { confirmId } from './confirmationId.ts';
import { ownerOnly } from './ownerOnlyFilter.ts';
import { notice } from './notice.ts';

export type { ConfirmOptions, ConfirmSection } from './confirmationView.ts';

export interface ConfirmationSurface {
	user: { id: string };
	editReply(options: { components: ContainerBuilder[]; flags: MessageFlags.IsComponentsV2[]; allowedMentions?: { parse: [] } }): Promise<Message>;
}

export type ConfirmResult =
	{ confirmed: true; finish(view: ContainerBuilder): Promise<void> } | { confirmed: false; reason: 'cancelled' | 'timeout' };

interface ConfirmTarget {
	user: { id: string };
	show(view: ContainerBuilder): Promise<Message>;
	replace(view: ContainerBuilder): Promise<unknown>;
}

async function runConfirmation(target: ConfirmTarget, options: ConfirmOptions): Promise<ConfirmResult> {
	const sessionId = randomUUID();
	const ids = { yes: confirmId.encode('yes', { sessionId }), no: confirmId.encode('no', { sessionId }) };
	const message = await target.show(confirmationContainer(options, ids));
	let selection;
	try {
		selection = await message.awaitMessageComponent({
			componentType: ComponentType.Button,
			time: confirmTimeoutMs(options),
			filter: ownerOnly(target.user.id, { accept: (button) => confirmId.decode(button.customId)?.sessionId === sessionId })
		});
	} catch {
		await target.replace(notice(`${emoji('info')} 시간이 지나 취소했어요. 변경한 내용은 없어요.`)).catch(() => undefined);
		return { confirmed: false, reason: 'timeout' };
	}
	const confirmed = confirmId.decode(selection.customId)?.action === 'yes';
	await selection.update({
		components: [notice(confirmed ? `${emoji('hourglass')} 처리하고 있어요…` : '취소했어요. 변경한 내용은 없어요.')],
		flags: [MessageFlags.IsComponentsV2]
	});
	if (!confirmed) return { confirmed: false, reason: 'cancelled' };
	return { confirmed: true, finish: async (view) => void (await target.replace(view)) };
}

const V2_REPLY = { flags: [MessageFlags.IsComponentsV2] as MessageFlags.IsComponentsV2[], allowedMentions: { parse: [] as [] } };

/** reply/deferReply를 마친 상호작용(또는 메시지 어댑터)의 응답 자체를 확인창으로 써요. */
export function confirm(surface: ConfirmationSurface, options: ConfirmOptions): Promise<ConfirmResult> {
	return runConfirmation(
		{
			user: surface.user,
			show: (view) => surface.editReply({ components: [view], ...V2_REPLY }),
			replace: (view) => surface.editReply({ components: [view], flags: V2_REPLY.flags })
		},
		options
	);
}

/**
 * deferUpdate/update를 마친 버튼·셀렉트·모달에서, 원래 메시지는 그대로 두고 본인에게만 보이는 후속 메시지로 물어요.
 * 공개 패널을 확인창으로 덮어쓰지 않아요.
 */
export function confirmInFollowUp(
	interaction: MessageComponentInteraction | ModalSubmitInteraction,
	options: ConfirmOptions
): Promise<ConfirmResult> {
	if (!interaction.deferred && !interaction.replied) {
		throw new Error('confirmInFollowUp은 deferUpdate/reply를 마친 상호작용에서만 쓸 수 있어요.');
	}
	let messageId: string | null = null;
	return runConfirmation(
		{
			user: interaction.user,
			show: async (view) => {
				const message = await interaction.followUp({
					components: [view],
					flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
					allowedMentions: V2_REPLY.allowedMentions
				});
				messageId = message.id;
				return message;
			},
			replace: (view) => interaction.editReply({ message: messageId ?? '@original', components: [view], flags: V2_REPLY.flags })
		},
		options
	);
}

/** 제목과 설명만 있는 기본 확인창이에요. 더 풍부한 본문이나 라벨이 필요하면 `confirm`을 써요. */
export async function confirmAction(interaction: ConfirmationSurface, title: string, description: string): Promise<boolean> {
	return (await confirm(interaction, { title, body: description })).confirmed;
}
