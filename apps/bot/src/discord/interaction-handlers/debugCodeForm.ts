import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ModalSubmitInteraction } from 'discord.js';
import { DEBUG_CODE_DAYS, debugReportMessage, type DebugLookup } from '../../features/debug-report/index.ts';
import { errorView } from '../../lib/errorView.ts';
import { assertBotOwner } from '../../lib/owners.ts';
import { developerId } from '../customIds.ts';

const PROBLEMS: Record<Exclude<DebugLookup['kind'], 'found'>, string> = {
	invalid: '디버그 코드가 아니에요. `DBG-ABCD2345`처럼 생긴 코드를 넣어 주세요.',
	missing: `코드를 찾지 못했어요. ${DEBUG_CODE_DAYS}일이 지나 지워졌거나 잘못 적은 코드예요.`,
	unavailable: '저장소(Redis) 연결이 끊겨서 코드를 열 수 없어요. 잠시 후 다시 시도해 주세요.'
};

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.ModalSubmit })
export class DebugCodeFormHandler extends InteractionHandler {
	public override parse(interaction: ModalSubmitInteraction) {
		return developerId.decode(interaction.customId)?.action === 'debugForm' ? this.some() : this.none();
	}

	public override async run(interaction: ModalSubmitInteraction) {
		assertBotOwner(interaction);
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		const found = await this.container.debugReports.open(interaction.fields.getTextInputValue(developerId.encode('debugCode')));
		if (found.kind !== 'found') {
			await interaction.editReply({
				components: [errorView(`${emoji('error')} ${PROBLEMS[found.kind]}`)],
				flags: [MessageFlags.IsComponentsV2]
			});
			return;
		}
		const { view, file } = debugReportMessage(found.code, found.report);
		await interaction.editReply({ components: [view], files: [file], flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });
	}
}
