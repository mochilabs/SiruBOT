import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction } from 'discord.js';
import { runSubcommandPreconditions } from '../../../../lib/subcommandDispatcher.ts';
import * as skip from '../subcommands/skip.ts';
import { musicMemberPreconditionError } from '../utils/preconditions.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'skip',
	description: skip.descriptionEn,
	fullCategory: ['음악']
})
export class SkipCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.skip })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: skip.description });
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		const error = musicMemberPreconditionError(interaction);
		if (error) throw error;

		const cached = interaction as ChatInputCommandInteraction<'cached'>;
		await runSubcommandPreconditions(this, cached, skip.preconditions);
		await skip.run(cached);
	}
}
