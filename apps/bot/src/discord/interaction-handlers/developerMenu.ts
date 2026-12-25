import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, type ButtonInteraction, type ContainerBuilder, type StringSelectMenuInteraction } from 'discord.js';
import { assertBotOwner } from '../../lib/owners.ts';
import { developerId, type WrappedPeriod, type WrappedScope } from '../customIds.ts';
import {
	createWrappedCard,
	deleteCloneVoice,
	openAppEmojiList,
	openAppEmojis,
	openCloneVoices,
	openDeveloperMenu,
	openEmojiReuploadConfirm,
	openWrappedPicker,
	reloadPieces,
	uploadEmojis
} from '../developer/developerMenu.ts';
import { emojiUploadingView, reloadingView, wrappedCreatingView } from '../views/developer.ts';
import { evalModal } from '../views/eval.ts';

type ParsedId = NonNullable<ReturnType<typeof developerId.decode>>;

/** 버튼이 없는 화면으로 첫 응답을 해서, 오래 걸리는 작업을 두 번 누를 틈을 없애요. */
const PROGRESS_VIEWS: Partial<Record<ParsedId['action'], () => ContainerBuilder>> = {
	reload: reloadingView,
	emojiSync: emojiUploadingView,
	emojiReuploadConfirm: emojiUploadingView,
	wrappedCreate: wrappedCreatingView
};

const pickedValue = (interaction: ButtonInteraction | StringSelectMenuInteraction) => (interaction as StringSelectMenuInteraction).values[0]!;

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.MessageComponent })
export class DeveloperMenuHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction | StringSelectMenuInteraction) {
		const id = developerId.decode(interaction.customId);
		return id ? this.some(id) : this.none();
	}

	public override async run(interaction: ButtonInteraction | StringSelectMenuInteraction, id: ParsedId) {
		assertBotOwner(interaction);
		if (id.action === 'eval') return void (await interaction.showModal(evalModal()));

		const progress = PROGRESS_VIEWS[id.action];
		if (progress) await interaction.update({ components: [progress()], flags: [MessageFlags.IsComponentsV2] });
		else await interaction.deferUpdate();

		switch (id.action) {
			case 'menu':
				return openDeveloperMenu(interaction);
			case 'reload':
				return reloadPieces(interaction);
			case 'emojis':
				return openAppEmojis(interaction);
			case 'emojiList':
				return openAppEmojiList(interaction, id.page);
			case 'emojiSync':
				return uploadEmojis(interaction, 'sync');
			case 'emojiReupload':
				return openEmojiReuploadConfirm(interaction);
			case 'emojiReuploadConfirm':
				return uploadEmojis(interaction, 'reupload');
			case 'wrapped':
				return openWrappedPicker(interaction, id.period, id.scope);
			case 'wrappedPeriod':
				return openWrappedPicker(interaction, pickedValue(interaction) as WrappedPeriod, id.scope);
			case 'wrappedScope':
				return openWrappedPicker(interaction, id.period, pickedValue(interaction) as WrappedScope);
			case 'wrappedCreate':
				return createWrappedCard(interaction as ButtonInteraction, id.period, id.scope);
			case 'voices':
				return openCloneVoices(interaction, id.page);
			case 'voiceDelete':
				return deleteCloneVoice(interaction as StringSelectMenuInteraction, pickedValue(interaction), id.page);
		}
	}
}
