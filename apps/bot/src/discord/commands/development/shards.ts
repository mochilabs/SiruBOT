import { ApplyOptions } from '@sapphire/decorators';
import { Command, RegisterBehavior } from '@sapphire/framework';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { openDeveloperMenu } from '../../developer/developerMenu.ts';
import { getConfig } from '../../../lib/config.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'shards',
	fullCategory: ['개발'],
	preconditions: ['OwnerOnly']
})
export class ShardsCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand(
			(builder) => {
				builder
					.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
					.setName(this.name)
					.setNameLocalizations({ ko: '샤드' })
					.setDescription('Show shard status (bot owner only).')
					.setDescriptionLocalizations({ ko: '샤드 상태를 보여줘요. (봇 소유자 전용)' });
			},
			{ guildIds: [...getConfig().discord.devGuildIds], behaviorWhenNotIdentical: RegisterBehavior.Overwrite }
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await openDeveloperMenu(interaction);
	}
}
