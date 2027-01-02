import { emoji } from '@sirubot/utils';
import { LabelBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { AppError } from './appError.ts';

interface PageModalProps {
	formId: string;
	fieldId: string;
	page: number;
	pages: number;
}

/** 쪽 번호 버튼을 누르면 여는 입력창이에요. */
export function pageModal({ formId, fieldId, page, pages }: PageModalProps): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(formId)
		.setTitle('쪽 이동')
		.addLabelComponents(
			new LabelBuilder()
				.setLabel(`몇 쪽을 볼까요? (1~${pages})`)
				.setTextInputComponent(
					new TextInputBuilder().setCustomId(fieldId).setPlaceholder(`지금 ${page}쪽`).setStyle(TextInputStyle.Short).setMaxLength(5)
				)
		);
}

/** "3"과 "3쪽"을 모두 받아요. */
export function parsePage(typed: string, pages: number): number {
	const text = typed.trim().replace(/쪽$/, '');
	const page = Number(text);
	if (!/^\d+$/.test(text) || page < 1 || page > pages) {
		throw new AppError('invalid_input', `${emoji('error')} 쪽 번호는 **1**부터 **${pages}**까지 숫자로 입력해 주세요.`, { ephemeral: true });
	}
	return page;
}
