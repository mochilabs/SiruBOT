import { LabelBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { VERIFY_ANSWER_FIELD, verifyId } from '../customIds.ts';

export const answerModal = () =>
	new ModalBuilder()
		.setCustomId(verifyId.encode('form'))
		.setTitle('그림 속 글자')
		.addLabelComponents(
			new LabelBuilder()
				.setLabel('글자 5개')
				.setDescription('대문자와 소문자는 구분하지 않아요')
				.setTextInputComponent(
					new TextInputBuilder().setCustomId(VERIFY_ANSWER_FIELD).setStyle(TextInputStyle.Short).setMinLength(5).setMaxLength(5)
				)
		);
