import { ApplyOptions } from '@sapphire/decorators';
import { Command, RegisterBehavior } from '@sapphire/framework';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { reloadPieces } from '../../developer/developerMenu.ts';
import { getConfig } from '../../../lib/config.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'reload',
	fullCategory: ['개발'],
	preconditions: ['OwnerOnly']
})
export class ReloadCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand(
			(builder) => {
				builder
					.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
					.setName(this.name)
					.setNameLocalizations({ ko: '리로드' })
					.setDescription('Reload commands.')
					.setDescriptionLocalizations({ ko: '명령어를 리로드해요.' });
			},
			{ guildIds: [...getConfig().discord.devGuildIds], behaviorWhenNotIdentical: RegisterBehavior.Overwrite }
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await reloadPieces(interaction);
	}
}
