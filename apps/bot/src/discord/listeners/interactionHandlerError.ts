import { ApplyOptions } from '@sapphire/decorators';
import { Events, InteractionHandlerError as InteractionHandlerErrorPayload, Listener, UserError } from '@sapphire/framework';
import { MessageFlags, InteractionReplyOptions } from 'discord.js';
import { errorView } from '../../lib/errorView.ts';
import { UNEXPECTED_ERROR_DETAIL, unexpectedErrorView } from '../../lib/unexpectedErrorView.ts';
import { presentError } from '../../lib/errorPresenter.ts';
import { reportError, type ErrorStamp } from '../../lib/errorReport.ts';

// Sapphire 기본 CoreInteractionHandlerError를 같은 이름으로 대체해 같은 오류가 두 번(기본 error + 여기) 남지 않게 해요.
@ApplyOptions<Listener.Options>({ name: 'CoreInteractionHandlerError', event: Events.InteractionHandlerError })
export class InteractionHandlerError extends Listener {
	public override async run(error: Error, { handler, interaction }: InteractionHandlerErrorPayload) {
		const presentation = presentError(error, UNEXPECTED_ERROR_DETAIL);

		let stamp: ErrorStamp | undefined;
		if (presentation.report) {
			stamp = reportError(error, (scope) => {
				scope.setTag('handler', handler.name);
				scope.setTag('type', 'interactionHandlerError');
				if (interaction.isRepliable() && interaction.guild) {
					scope.setTag('guild_id', interaction.guild.id);
					scope.setUser({ id: interaction.user.id, username: interaction.user.username });
				}
			});

			this.container.logger.error(`InteractionHandlerError [${stamp.code}] in ${handler.name}:`, error);
		} else {
			const label = error instanceof UserError ? `UserError: ${error.identifier}` : String(error.name);
			this.container.logger.warn(`InteractionHandlerError (${label}) in ${handler.name}`);
		}

		if (interaction.isRepliable()) {
			try {
				const { ephemeral, message } = presentation;
				const view = presentation.showSupport ? await unexpectedErrorView(message, stamp) : errorView(message);

				const payload = {
					flags: ephemeral ? [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2] : [MessageFlags.IsComponentsV2],
					components: [view],
					allowedMentions: { parse: [] }
				} satisfies InteractionReplyOptions;

				if (interaction.deferred && !interaction.replied) {
					await interaction.editReply({
						flags: [MessageFlags.IsComponentsV2],
						components: [view],
						allowedMentions: { parse: [] }
					});
				} else if (interaction.replied) {
					await interaction.followUp(payload);
				} else {
					await interaction.reply(payload);
				}
			} catch (replyError) {
				this.container.logger.debug(`Failed to send error response to interaction: ${replyError}`);
			}
		}
	}
}
