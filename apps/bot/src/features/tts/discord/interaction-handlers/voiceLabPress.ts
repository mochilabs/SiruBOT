import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ButtonInteraction, MenuActionItemInteraction, StringSelectMenuInteraction } from 'discord.js';
import { voiceLabId } from '../customIds.ts';
import {
	askLabName,
	askLabRemoval,
	askLabRename,
	askNewVoice,
	playLabVoice,
	removeLabVoice,
	resumeLabDesign,
	showLabList,
	showLabVoice,
	stopLabDesign,
	useLabVoice,
	type LabPress
} from '../voiceLabScreens.ts';

type ParsedId = NonNullable<ReturnType<typeof voiceLabId.decode>>;
type FormAction = 'form' | 'nameForm' | 'renameForm';
type PressId = Exclude<ParsedId, { action: FormAction }>;

const isPress = (id: ParsedId): id is PressId => id.action !== 'form' && id.action !== 'nameForm' && id.action !== 'renameForm';

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.MessageComponent })
export class VoiceLabPressHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction | MenuActionItemInteraction | StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const id = voiceLabId.decode(interaction.customId);
		return id && isPress(id) ? this.some(id) : this.none();
	}

	public override async run(interaction: LabPress, id: PressId) {
		await this.container.screenTurns.run(interaction, () => this.open(interaction, id));
	}

	private async open(interaction: LabPress, id: PressId): Promise<void> {
		// 입력창과 새 답장은 deferUpdate를 하면 띄울 수 없어요.
		switch (id.action) {
			case 'create':
				return askNewVoice(interaction);
			case 'choose':
				return askLabName(interaction, id.designId, id.candidate);
			case 'rename':
				return askLabRename(interaction, id.voiceKey);
			case 'listen':
				return playLabVoice(interaction, id.voiceKey);
		}
		await interaction.deferUpdate();
		switch (id.action) {
			case 'list':
				return showLabList(interaction);
			case 'pick':
				return interaction.isStringSelectMenu() ? showLabVoice(interaction, interaction.values[0]!) : undefined;
			case 'resume':
				return resumeLabDesign(interaction);
			case 'stop':
				return stopLabDesign(interaction, id.designId);
			case 'view':
				return showLabVoice(interaction, id.voiceKey);
			case 'use':
			case 'unuse':
				return useLabVoice(interaction, id.voiceKey, id.action === 'use');
			case 'remove':
				return askLabRemoval(interaction, id.voiceKey);
			case 'confirmRemove':
				return removeLabVoice(interaction, id.voiceKey);
		}
	}
}
