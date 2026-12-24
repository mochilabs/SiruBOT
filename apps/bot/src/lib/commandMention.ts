import { COMMAND_NAMES, type CommandName } from '@sirubot/utils/commandNames';
import type { ApplicationCommand } from 'discord.js';
import { josa, type JosaPair } from './josa.ts';

/** 누를 수 있는 멘션을 넣을 수 없는 문구에 써요. 조사를 함께 넘기면 이름이 바뀌어도 맞는 조사가 붙어요. */
export function commandLabel(name: CommandName, particle?: JosaPair): string {
	const label = `/${COMMAND_NAMES[name]}`;
	return particle ? `${label}${josa(label, particle)}` : label;
}

export function commandCode(name: CommandName, particle?: JosaPair): string {
	const label = commandLabel(name);
	return `\`${label}\`${particle ? josa(label, particle) : ''}`;
}

export function commandMention(name: string, index: ReadonlyMap<string, ApplicationCommand>): string {
	const command = index.get(name);
	return command ? `</${name}:${command.id}>` : `\`/${name}\``;
}

/** Discord only renders a clickable mention for a leaf command, so a command with subcommands needs `</name sub:id>`. */
export function subcommandMention(commandName: string, subcommandPath: string, index: ReadonlyMap<string, ApplicationCommand>): string {
	const command = index.get(commandName);
	return command ? `</${commandName} ${subcommandPath}:${command.id}>` : `\`/${commandName} ${subcommandPath}\``;
}
