import { UserError } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { ButtonBuilder, ButtonStyle } from 'discord.js';
import { notice } from './notice.ts';

export const errorView = (message: string) => notice(message);

export function supportButton(url: string, label = '지원 서버'): ButtonBuilder {
	return new ButtonBuilder().setURL(url).setLabel(label).setEmoji(emoji('speech')).setStyle(ButtonStyle.Link);
}

export function resolveErrorEphemeral(error: Error): boolean {
	if (!(error instanceof UserError)) return true;
	const context = error.context;
	return typeof context === 'object' && context !== null && 'ephemeral' in context ? Boolean(context.ephemeral) : false;
}
