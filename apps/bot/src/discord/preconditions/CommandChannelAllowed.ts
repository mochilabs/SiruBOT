import { AllFlowsPrecondition } from '@sapphire/framework';
import { readChannelToggle } from '@sirubot/utils/guildSettingsContract';
import type { CommandInteraction, ContextMenuCommandInteraction, Message } from 'discord.js';
import { checkCommandChannel, commandChannelScope } from '../../lib/commandChannelGate.ts';
import { settingsChannelId } from '../../lib/settingsChannel.ts';

export class CommandChannelAllowedPrecondition extends AllFlowsPrecondition {
	public constructor(context: AllFlowsPrecondition.LoaderContext, options: AllFlowsPrecondition.Options) {
		// 21: ModuleEnabled(20) 다음, 명령별 precondition보다 먼저 실행돼요.
		super(context, { ...options, position: 21 });
	}

	public override chatInputRun(interaction: CommandInteraction) {
		return this.check(interaction);
	}

	public override contextMenuRun(interaction: ContextMenuCommandInteraction) {
		return this.check(interaction);
	}

	public override messageRun(_message: Message) {
		return this.ok();
	}

	private async check(interaction: CommandInteraction) {
		const scope = commandChannelScope(interaction.commandName);
		if (!scope || !interaction.guildId || !interaction.channelId) return this.ok();
		const channelId = settingsChannelId(interaction.channel, interaction.channelId);
		const guild = await this.container.guildService.getGuild(interaction.guildId);
		const result = checkCommandChannel({ scope, toggle: readChannelToggle(guild, scope), channelId, panelChannelId: guild.panelChannelId });
		return result.allowed ? this.ok() : this.error({ identifier: 'CommandChannelBlocked', message: result.message });
	}
}
