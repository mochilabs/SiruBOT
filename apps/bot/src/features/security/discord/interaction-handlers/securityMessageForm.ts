import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { SECURITY_MESSAGES, securityMessageSchema, type SecurityMessageKey } from '@sirubot/utils/security';
import { ComponentType, type ModalSubmitInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { assertCanManageGuild } from '../../../../lib/manageGuild.ts';
import { MESSAGE_FIELDS, securitySettingsId } from '../customIds.ts';
import { showSecurity } from '../settingsScreen.ts';

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.ModalSubmit })
export class SecurityMessageFormHandler extends InteractionHandler {
	public override parse(interaction: ModalSubmitInteraction) {
		const id = securitySettingsId.decode(interaction.customId);
		return id?.action === 'messageForm' && interaction.inCachedGuild() ? this.some(id.key) : this.none();
	}

	public override async run(interaction: ModalSubmitInteraction<'cached'>, key: SecurityMessageKey) {
		assertCanManageGuild(interaction);
		await interaction.deferUpdate();
		const color = interaction.fields.getField(MESSAGE_FIELDS.color, ComponentType.ColorPicker).value;
		const parsed = securityMessageSchema.safeParse({
			text: interaction.fields.getTextInputValue(MESSAGE_FIELDS.text),
			buttonLabel: SECURITY_MESSAGES[key].button ? interaction.fields.getTextInputValue(MESSAGE_FIELDS.button).trim() || null : null,
			accentColor: color === null ? null : `#${color.toString(16).padStart(6, '0')}`
		});
		await showSecurity(interaction, {
			page: 'messages',
			messageKey: key,
			apply: () => {
				if (!parsed.success) throw new AppError('invalid_input', parsed.error.issues[0]!.message);
				return this.container.securityService.update(interaction.guildId, { messages: { [key]: parsed.data } });
			},
			done: `${emoji('success')} ${SECURITY_MESSAGES[key].label}, 저장했어요.`
		});
	}
}
