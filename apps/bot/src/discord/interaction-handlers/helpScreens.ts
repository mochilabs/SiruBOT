import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { openPrivacyPanel } from '../../features/user-data/index.ts';
import { AppError } from '../../lib/appError.ts';
import { assertCommandUsable } from '../../lib/commandChannelAccess.ts';
import { helpId, type HelpTarget } from '../customIds.ts';
import { openBotInfo, openServerInfo } from '../help/botInfoScreen.ts';
import { changedCommandsView } from '../help/commandMigrationGuide.ts';
import { showHelp } from '../help/helpScreen.ts';
import { openHelpTarget } from '../help/helpTargets.ts';
import { HELP_MENU_INFO, HELP_MENU_PRIVACY } from '../views/help.ts';

type HelpInteraction = ButtonInteraction | StringSelectMenuInteraction;
type ParsedId = NonNullable<ReturnType<typeof helpId.decode>>;

/** 화면 상태를 메시지에만 두어서 봇을 다시 켠 뒤에도 그대로 눌러져요. */
@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.MessageComponent })
export class HelpScreensHandler extends InteractionHandler {
	public override parse(interaction: HelpInteraction) {
		const id = helpId.decode(interaction.customId);
		return id ? this.some(id) : this.none();
	}

	public override async run(interaction: HelpInteraction, id: ParsedId) {
		switch (id.action) {
			case 'category':
				return this.chooseMenu(interaction as StringSelectMenuInteraction);
			case 'home':
				return this.redraw(interaction, () => showHelp(interaction));
			case 'changed':
				return this.redraw(interaction, () =>
					this.container.screenTurns.edit(interaction, {
						components: [changedCommandsView()],
						flags: [MessageFlags.IsComponentsV2],
						allowedMentions: { parse: [] }
					})
				);
			case 'info':
				return this.showInfo(interaction, () => openBotInfo(interaction));
			case 'server':
				return this.showInfo(interaction, () => openServerInfo(interaction));
			case 'open':
				return this.openTarget(interaction as ButtonInteraction, id.target);
		}
	}

	private async chooseMenu(interaction: StringSelectMenuInteraction): Promise<void> {
		const [picked] = interaction.values;
		if (picked === HELP_MENU_INFO) return this.showInfo(interaction, () => openBotInfo(interaction));
		if (picked !== HELP_MENU_PRIVACY) return this.redraw(interaction, () => showHelp(interaction, picked));
		// 보던 화면을 다시 그려야 메뉴가 풀려서 같은 항목을 또 고를 수 있어요.
		await this.redraw(interaction, () => showHelp(interaction, currentPage(interaction)));
		await openPrivacyPanel(interaction);
	}

	private async openTarget(interaction: ButtonInteraction, target: HelpTarget): Promise<void> {
		if (!interaction.inCachedGuild()) throw new AppError('forbidden', `${emoji('error')} 서버 안에서만 사용할 수 있어요.`, { ephemeral: true });
		await openHelpTarget(interaction, target);
	}

	private async showInfo(interaction: HelpInteraction, open: () => Promise<void>): Promise<void> {
		await assertCommandUsable(interaction, 'ping');
		if (isPublicMessage(interaction)) {
			await open();
			return;
		}
		await this.container.screenTurns.run(interaction, open);
	}

	private redraw(interaction: HelpInteraction, draw: () => Promise<void>): Promise<void> {
		if (isPublicMessage(interaction)) {
			return (async () => {
				await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
				await draw();
			})();
		}
		return this.container.screenTurns.run(interaction, async () => {
			await interaction.deferUpdate();
			await draw();
		});
	}
}

const currentPage = ({ component }: StringSelectMenuInteraction) => component.options.find((option) => option.default)?.value;

const isPublicMessage = (interaction: HelpInteraction): boolean =>
	Boolean(interaction.message.flags && !interaction.message.flags.has(MessageFlags.Ephemeral));
