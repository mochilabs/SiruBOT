import { LabelBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { developerId } from '../customIds.ts';

export function debugCodeModal(): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(developerId.encode('debugForm'))
		.setTitle('디버그 코드 열기')
		.addLabelComponents(
			new LabelBuilder()
				.setLabel('이용자에게 받은 코드')
				.setTextInputComponent(
					new TextInputBuilder()
						.setCustomId(developerId.encode('debugCode'))
						.setStyle(TextInputStyle.Short)
						.setPlaceholder('DBG-ABCD2345')
						.setMaxLength(100)
						.setRequired(true)
				)
		);
}
