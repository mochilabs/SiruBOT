import { emoji } from '@sirubot/utils';
import { MessageFlags, type MessageComponentInteraction } from 'discord.js';
import { errorView } from './errorView.ts';
import { josa } from './josa.ts';

/** `command`는 누른 사람이 같은 화면을 직접 열 수 있는 명령어예요. */
export function openerOnlyMessage(command?: string): string {
	const hint = command ? ` \`${command}\`${josa(command, '으로/로')} 직접 열어 주세요.` : '';
	return `${emoji('error')} 이 화면은 연 사람만 누를 수 있어요.${hint}`;
}

export interface OwnerOnlyOptions {
	accept?: (interaction: MessageComponentInteraction) => boolean;
	command?: string;
}

export function ownerOnly(ownerId: string, { accept, command }: OwnerOnlyOptions = {}) {
	return (interaction: MessageComponentInteraction): boolean => {
		if (accept && !accept(interaction)) return false;
		if (interaction.user.id === ownerId) return true;
		void interaction
			.reply({
				flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
				components: [errorView(openerOnlyMessage(command))]
			})
			.catch(() => undefined);
		return false;
	};
}
