import { AllFlowsPrecondition } from '@sapphire/framework';
import { CommandInteraction, ContextMenuCommandInteraction, GuildMember, Message } from 'discord.js';
import { MUSIC_ACCESS_MESSAGES } from '../../application/access.ts';
import { djOnlyProblem } from '../utils/permissionCheck.ts';

export class DJOrAlone extends AllFlowsPrecondition {
	public override chatInputRun(interaction: CommandInteraction) {
		return this.check(interaction.guildId, interaction.inCachedGuild() ? interaction.member : null);
	}

	public override contextMenuRun(interaction: ContextMenuCommandInteraction) {
		return this.check(interaction.guildId, interaction.inCachedGuild() ? interaction.member : null);
	}

	public override messageRun(message: Message) {
		return this.check(message.guildId, message.member);
	}

	private async check(guildId: string | null, member: GuildMember | null) {
		const problem = guildId && member ? await djOnlyProblem(guildId, member) : MUSIC_ACCESS_MESSAGES.djOnly(null);
		return problem ? this.error({ message: problem, context: { ephemeral: true } }) : this.ok();
	}
}
