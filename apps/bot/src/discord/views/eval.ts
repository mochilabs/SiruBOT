import { ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { evalId } from '../customIds.ts';

export function evalModal() {
	const codeInput = new TextInputBuilder()
		.setCustomId(evalId.encode('code'))
		.setLabel('코드')
		.setStyle(TextInputStyle.Paragraph)
		.setPlaceholder('this.container.client.guilds.cache.size')
		.setRequired(true);
	return new ModalBuilder()
		.setCustomId(evalId.encode('modal'))
		.setTitle('코드 실행')
		.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(codeInput));
}
