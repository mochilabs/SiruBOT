import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction } from 'discord.js';
import { openGamePicker } from '../gamePicker.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'game',
	description: 'Pick a game to play (dice, rock-paper-scissors, number guess).',
	fullCategory: ['게임']
})
export class GameCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.game })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '주사위, 가위바위보, 숫자맞히기 중 할 게임을 골라요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await openGamePicker(interaction);
	}
}
