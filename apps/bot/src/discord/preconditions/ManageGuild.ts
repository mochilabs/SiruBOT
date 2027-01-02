import { AllFlowsPrecondition } from '@sapphire/framework';
import { CommandInteraction, ContextMenuCommandInteraction, Message, PermissionsBitField } from 'discord.js';
import { missingPermissionMessage } from '../../lib/manageGuild.ts';

export class ManageGuildPrecondition extends AllFlowsPrecondition {
	public override chatInputRun(interaction: CommandInteraction) {
		return this.check(interaction.memberPermissions);
	}

	public override contextMenuRun(interaction: ContextMenuCommandInteraction) {
		return this.check(interaction.memberPermissions);
	}

	public override messageRun(message: Message) {
		return this.check(message.member?.permissions);
	}

	private check(permissions: Readonly<PermissionsBitField> | string | null | undefined) {
		if (!permissions || typeof permissions === 'string') {
			return this.deny();
		}

		return permissions.has(PermissionsBitField.Flags.ManageGuild) ? this.ok() : this.deny();
	}

	private deny() {
		return this.error({ message: missingPermissionMessage(), context: { silent: true } });
	}
}
