import { FileUploadBuilder, LabelBuilder, ModalBuilder, TextDisplayBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { MAX_DESCRIPTION_LENGTH } from '../../application/emojiMaker.ts';
import { mojiId } from '../customIds.ts';

export const EMOJI_FORM_FIELDS = { description: 'description', image: 'image' } as const;

export function emojiMakerModal(canReadImages: boolean): ModalBuilder {
	const modal = new ModalBuilder().setCustomId(mojiId.encode('form')).setTitle('이모지 만들기');
	const description = new LabelBuilder()
		.setLabel('무엇을 그릴까요?')
		.setTextInputComponent(
			new TextInputBuilder()
				.setCustomId(EMOJI_FORM_FIELDS.description)
				.setStyle(TextInputStyle.Short)
				.setPlaceholder('예: 선글라스 낀 고양이')
				.setMaxLength(MAX_DESCRIPTION_LENGTH)
				.setRequired(!canReadImages)
		);
	if (!canReadImages) return modal.addLabelComponents(description);
	return modal
		.addTextDisplayComponents(
			new TextDisplayBuilder().setContent('둘 중 하나만 채워도 돼요. 그림은 외부 AI로 분석하고, 그림으로 만들면 결과가 나만 보여요.')
		)
		.addLabelComponents(
			description,
			new LabelBuilder()
				.setLabel('참고할 그림 (PNG, JPG, WEBP, 10MB까지)')
				.setFileUploadComponent(
					new FileUploadBuilder().setCustomId(EMOJI_FORM_FIELDS.image).setMinValues(0).setMaxValues(1).setRequired(false)
				)
		);
}
