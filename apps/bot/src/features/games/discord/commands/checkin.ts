import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction } from 'discord.js';
import { openCheckin } from '../checkinCard.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'checkin',
	description: 'Daily check-in for this server. Consecutive days build a streak.',
	fullCategory: ['게임']
})
export class CheckinCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.checkin })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '이 서버에 매일 출석해요. 이어서 출석하면 배지를 받아요.' });
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await openCheckin(interaction);
	}
}
