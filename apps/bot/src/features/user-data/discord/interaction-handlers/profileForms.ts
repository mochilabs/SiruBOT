import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import type { ModalSubmitInteraction } from 'discord.js';
import { profileId } from '../../../../lib/screenIds.ts';
import { showFortune } from '../../../games/index.ts';
import { parseBirthdayInput } from '../../application/birthdayInput.ts';
import { showProfileManage } from '../profilePanel.ts';
import { BIRTHDAY_FIELDS, INTRO_FIELD } from '../views/profile.ts';

type ParsedForm = Extract<NonNullable<ReturnType<typeof profileId.decode>>, { action: 'birthdayForm' | 'introForm' }>;

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.ModalSubmit })
export class ProfileFormsHandler extends InteractionHandler {
	public override parse(interaction: ModalSubmitInteraction) {
		const id = profileId.decode(interaction.customId);
		return id?.action === 'birthdayForm' || id?.action === 'introForm' ? this.some(id) : this.none();
	}

	public override async run(interaction: ModalSubmitInteraction, form: ParsedForm) {
		if (form.action === 'introForm') return this.saveIntro(interaction);

		const { fields } = interaction;
		const birthday = parseBirthdayInput(fields.getTextInputValue(BIRTHDAY_FIELDS.month), fields.getTextInputValue(BIRTHDAY_FIELDS.day));
		await interaction.deferUpdate();
		const { userProfile } = this.container;
		const userId = interaction.user.id;
		if (birthday) await userProfile.setBirthday(userId, birthday.month, birthday.day);
		else await userProfile.clearBirthday(userId);

		if (form.from === 'fortune') return showFortune(interaction);
		await showProfileManage(interaction, birthday ? `${emoji('success')} 생일을 저장했어요.` : `${emoji('trash')} 생일을 지웠어요.`);
	}

	private async saveIntro(interaction: ModalSubmitInteraction): Promise<void> {
		const intro = interaction.fields.getTextInputValue(INTRO_FIELD).trim();
		await interaction.deferUpdate();
		const { userProfile } = this.container;
		if (intro) await userProfile.setIntro(interaction.user.id, intro);
		else await userProfile.clearIntro(interaction.user.id);
		await showProfileManage(interaction, intro ? `${emoji('success')} 소개를 저장했어요.` : `${emoji('trash')} 소개를 지웠어요.`);
	}
}
