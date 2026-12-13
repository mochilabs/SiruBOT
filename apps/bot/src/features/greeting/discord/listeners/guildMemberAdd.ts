import { ApplyOptions } from '@sapphire/decorators';
import { Events, Listener } from '@sapphire/framework';
import { GuildMember } from 'discord.js';

import { dispatchMemberGreeting } from '../dispatchMemberGreeting.ts';

@ApplyOptions<Listener.Options>({ event: Events.GuildMemberAdd })
export class GuildMemberAddListener extends Listener {
	public override async run(member: GuildMember) {
		await dispatchMemberGreeting(
			{
				guildService: this.container.guildService,
				memberGreetingService: this.container.memberGreetingService,
				logger: this.container.logger
			},
			member.guild,
			'welcome',
			member
		);
	}
}
