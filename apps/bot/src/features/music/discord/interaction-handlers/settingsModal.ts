import { ApplyOptions } from '@sapphire/decorators';
import { emoji } from '@sirubot/utils';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { settingsId } from '../customIds.ts';
import { renderSettings } from '../settings/render.ts';
import { applyMixerToPlayer } from '../settings/mixerApply.ts';
import type { SettingsApplyResult, SettingsScreen } from '../settings/types.ts';
import { checkManageGuild } from '../utils/permissionCheck.ts';
import { errorView } from '../../../../lib/errorView.ts';
import { missingPermissionMessage } from '../../../../lib/manageGuild.ts';
import * as guildJtc from '../../../../services/guildSettings/jtc.ts';
import * as guildMixer from '../../../../services/guildSettings/mixer.ts';

const MODAL_ACTIONS = ['jtcTemplateModal', 'crossfadeModal'] as const;
type ModalAction = (typeof MODAL_ACTIONS)[number];

function parseOptionalNumber(raw: string): number | null {
	const text = raw.trim().replace(',', '.');
	return text === '' ? null : Number(text);
}

@ApplyOptions<InteractionHandler.Options>({
	interactionHandlerType: InteractionHandlerTypes.ModalSubmit
})
export class SettingsModalHandler extends InteractionHandler {
	public override parse(interaction: ModalSubmitInteraction) {
		const action = settingsId.decode(interaction.customId)?.action;
		if (!action || !(MODAL_ACTIONS as readonly string[]).includes(action)) return this.none();
		return this.some({ action: action as ModalAction });
	}

	public override async run(interaction: ModalSubmitInteraction, { action }: { action: ModalAction }) {
		if (!interaction.inCachedGuild()) return;

		if (!checkManageGuild(interaction.member)) {
			await this.replyNotice(interaction, missingPermissionMessage());
			return;
		}

		await interaction.deferUpdate();

		let screen: SettingsScreen;
		let result: SettingsApplyResult = undefined;
		if (action === 'jtcTemplateModal') {
			const template = interaction.fields.getTextInputValue(settingsId.encode('jtcTemplateInput')).trim();
			if (!template) return this.replyError(interaction, '방 이름 템플릿을 입력해 주세요.');
			await guildJtc.setJtcTemplate(this.container.guildService, interaction.guildId, template.slice(0, 100));
			screen = 'jtc';
		} else {
			const seconds = parseOptionalNumber(interaction.fields.getTextInputValue(settingsId.encode('crossfadeInput')));
			if (seconds === null || !Number.isFinite(seconds)) return this.replyError(interaction, '겹침 시간은 숫자(0.5~15초)로 입력해 주세요.');
			try {
				const saved = await guildMixer.setCrossfadeDuration(this.container.guildService, interaction.guildId, seconds);
				result = await applyMixerToPlayer(this.container, interaction.guildId, (player) =>
					this.container.mixerService.setAutomix(player, saved)
				);
			} catch (error) {
				if (error instanceof RangeError) return this.replyError(interaction, error.message);
				throw error;
			}
			screen = 'audio';
		}

		await renderSettings(interaction, screen, result ?? undefined);
	}

	private replyError(interaction: ModalSubmitInteraction, message: string): Promise<void> {
		return this.replyNotice(interaction, `${emoji('error')} ${message}`);
	}

	private async replyNotice(interaction: ModalSubmitInteraction, message: string): Promise<void> {
		const payload = {
			flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2] as const,
			components: [errorView(message)]
		};
		if (interaction.deferred || interaction.replied) await interaction.followUp(payload);
		else await interaction.reply(payload);
	}
}
