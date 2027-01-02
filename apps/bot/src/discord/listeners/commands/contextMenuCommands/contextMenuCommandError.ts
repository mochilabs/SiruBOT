import { ApplyOptions } from '@sapphire/decorators';
import { type ContextMenuCommandErrorPayload, Events, Listener, UserError } from '@sapphire/framework';
import { presentError } from '../../../../lib/errorPresenter.ts';
import { reportError, type ErrorStamp } from '../../../../lib/errorReport.ts';
import { notice } from '../../../../lib/notice.ts';
import { UNEXPECTED_ERROR_DETAIL, unexpectedErrorView } from '../../../../lib/unexpectedErrorView.ts';
import { sendComponent } from '../chatInputCommands/chatInputCommandDenied.ts';

@ApplyOptions<Listener.Options>({ name: 'CoreContextMenuCommandError', event: Events.ContextMenuCommandError })
export class ContextMenuCommandError extends Listener {
	public override async run(error: Error, { interaction, command }: ContextMenuCommandErrorPayload) {
		const presentation = presentError(error, UNEXPECTED_ERROR_DETAIL);

		let stamp: ErrorStamp | undefined;
		if (presentation.report) {
			stamp = reportError(error, (scope) => {
				scope.setUser({ id: interaction.user.id });
				scope.setTag('command', command.name);
				scope.setTag('type', 'contextMenuCommandError');
				if (interaction.guild) {
					scope.setTag('guild_id', interaction.guild.id);
					scope.setContext('guild', { id: interaction.guild.id });
				}
				scope.setContext('interaction', {
					commandName: interaction.commandName,
					channelId: interaction.channelId
				});
			});
			this.container.logger.error(`ContextMenuCommandError [${stamp.code}] in ${command.name}:`, error);
		} else {
			const label = error instanceof UserError ? `UserError: ${error.identifier}` : String(error.name);
			this.container.logger.warn(`ContextMenuCommandError (${label}) in ${command.name}`);
		}

		const view = presentation.showSupport ? await unexpectedErrorView(presentation.message, stamp) : notice(presentation.message);
		await sendComponent(interaction, view, { ephemeral: presentation.ephemeral });
	}
}
