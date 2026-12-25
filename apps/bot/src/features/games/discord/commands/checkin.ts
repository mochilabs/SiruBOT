import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction } from 'discord.js';
import { openCheckin } from '../checkinCard.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'checkin',
	description: 'Daily check-in. Consecutive days build a streak.',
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
				.setDescriptionLocalizations({ ko: '매일 출석 체크를 해요. 연속 출석하면 스트릭이 쌓여요.' });
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await openCheckin(interaction);
	}
}
