import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { getConfig } from '../../lib/config.ts';
import { averageGatewayPing } from '../pingSummary.ts';
import { pingView } from '../views/botInfo.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'ping',
	description: 'Show the bot latency.',
	fullCategory: ['일반']
})
export class PingCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setDescription(this.description)
				.setNameLocalizations({ ko: COMMAND_NAMES.ping })
				.setDescriptionLocalizations({ ko: '시루의 핑을 보여줘요.' });
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		const ping = interaction.guild?.shard?.ping ?? averageGatewayPing(interaction.client.ws.shards.values());
		await interaction.reply({ components: [pingView(ping, getConfig().links.dashboardUrl)], flags: [MessageFlags.IsComponentsV2] });
	}
}
