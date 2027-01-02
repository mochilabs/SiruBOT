import { ApplyOptions } from '@sapphire/decorators';
import { type ContextMenuCommandDeniedPayload, Events, Listener, UserError } from '@sapphire/framework';
import { notice } from '../../../../lib/notice.ts';
import { sendComponent } from '../chatInputCommands/chatInputCommandDenied.ts';

@ApplyOptions<Listener.Options>({ event: Events.ContextMenuCommandDenied })
export class ContextMenuCommandDenied extends Listener {
	public override async run({ message: content }: UserError, { interaction }: ContextMenuCommandDeniedPayload) {
		await sendComponent(interaction, notice(content), { ephemeral: true });
	}
}
