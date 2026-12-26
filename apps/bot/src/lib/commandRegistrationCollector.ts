import { ApplicationCommandRegistry } from '@sapphire/framework';
import {
	ApplicationCommandType,
	ContextMenuCommandBuilder,
	SlashCommandBuilder,
	type RESTPostAPIApplicationCommandsJSONBody,
	type RESTPostAPIChatInputApplicationCommandsJSONBody,
	type RESTPostAPIContextMenuApplicationCommandsJSONBody
} from 'discord.js';

export const DEV_ONLY_COMMAND_NAMES = new Set(['dev']);

export interface CollectedCommand {
	kind: 'chatInput' | 'contextMenu';
	type: ApplicationCommandType;
	name: string;
	description: string;
	optionsCount: number;
	guildIds?: string[];
	isGuildScoped: boolean;
	raw: RESTPostAPIApplicationCommandsJSONBody;
}

export function splitGuildIds(raw: string | undefined): string[] {
	if (!raw) return [];
	return raw
		.split(/[\s,]+/)
		.map((id) => id.trim())
		.filter(Boolean);
}

/**
 * Sapphire의 Command.registerApplicationCommands()가 등록하는 슬래시·컨텍스트 메뉴 명령을
 * Discord API 호출 없이 JSON 페이로드로 수집해요.
 */
export class CommandRegistrationCollector extends ApplicationCommandRegistry {
	public readonly entries: CollectedCommand[] = [];

	public constructor(private readonly devOnlyNames: ReadonlySet<string> = DEV_ONLY_COMMAND_NAMES) {
		super('command-registration-collector');
	}

	public override registerChatInputCommand(
		command: SlashCommandBuilder | ((builder: SlashCommandBuilder) => SlashCommandBuilder | undefined),
		options?: { guildIds?: string[] }
	): this {
		const resolved =
			typeof command === 'function'
				? (() => {
						const builder = new SlashCommandBuilder();
						return command(builder) ?? builder;
					})()
				: command;
		const json: RESTPostAPIChatInputApplicationCommandsJSONBody = resolved.toJSON();
		const guildIds = options?.guildIds?.flatMap((id) => splitGuildIds(id));
		this.entries.push({
			kind: 'chatInput',
			type: ApplicationCommandType.ChatInput,
			name: json.name,
			description: json.description,
			optionsCount: json.options?.length ?? 0,
			...(guildIds && guildIds.length > 0 ? { guildIds } : {}),
			isGuildScoped: Boolean(guildIds?.length) || this.devOnlyNames.has(json.name),
			raw: json
		});
		return this;
	}

	public override registerContextMenuCommand(
		command: ContextMenuCommandBuilder | ((builder: ContextMenuCommandBuilder) => ContextMenuCommandBuilder | undefined),
		options?: { guildIds?: string[] }
	): this {
		const resolved =
			typeof command === 'function'
				? (() => {
						const builder = new ContextMenuCommandBuilder();
						return command(builder) ?? builder;
					})()
				: command;
		const json: RESTPostAPIContextMenuApplicationCommandsJSONBody = resolved.toJSON();
		const guildIds = options?.guildIds?.flatMap((id) => splitGuildIds(id));
		this.entries.push({
			kind: 'contextMenu',
			type: json.type,
			name: json.name,
			description: '',
			optionsCount: 0,
			...(guildIds && guildIds.length > 0 ? { guildIds } : {}),
			isGuildScoped: Boolean(guildIds?.length) || this.devOnlyNames.has(json.name),
			raw: json
		});
		return this;
	}
}
