import type { ApplicationCommand } from 'discord.js';

export function commandMention(name: string, index: ReadonlyMap<string, ApplicationCommand>): string {
	const command = index.get(name);
	return command ? `</${name}:${command.id}>` : `\`/${name}\``;
}

/** Discord only renders a clickable mention for a leaf command, so a command with subcommands needs `</name sub:id>`. */
export function subcommandMention(commandName: string, subcommandPath: string, index: ReadonlyMap<string, ApplicationCommand>): string {
	const command = index.get(commandName);
	return command ? `</${commandName} ${subcommandPath}:${command.id}>` : `\`/${commandName} ${subcommandPath}\``;
}
