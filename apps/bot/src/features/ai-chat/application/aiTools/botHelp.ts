import { COMMAND_NAMES, CONTEXT_MENU_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationCommandOptionType, ApplicationCommandType, type ApplicationCommand } from 'discord.js';
import { commandMention, subcommandMention } from '../../../../lib/commandMention.ts';
import type { AiToolDeps } from './deps.ts';
import type { AiTool } from './types.ts';

interface CommandEntry {
	name: string;
	mention: string;
	category: string;
	description: string;
	options: string[];
	subcommands?: { name: string; mention: string; description: string }[];
	permissions?: string[];
}

const KOREAN_NAMES: Readonly<Record<string, string>> = { ...COMMAND_NAMES, ...CONTEXT_MENU_NAMES };

function describeOptions(command: ApplicationCommand): string[] {
	const lines: string[] = [];
	for (const option of command.options ?? []) {
		if (option.type === ApplicationCommandOptionType.Subcommand) {
			lines.push(`${option.name}: ${option.descriptionLocalizations?.ko ?? option.description}`);
		} else if (option.type === ApplicationCommandOptionType.SubcommandGroup) {
			for (const sub of option.options ?? []) {
				lines.push(`${option.name} ${sub.name}: ${sub.descriptionLocalizations?.ko ?? sub.description}`);
			}
		} else {
			const required = option.required ? ' (필수)' : '';
			lines.push(`${option.name}: ${option.descriptionLocalizations?.ko ?? option.description}${required}`);
		}
	}
	return lines;
}

function subcommandPaths(command: ApplicationCommand): { path: string; description: string }[] {
	const paths: { path: string; description: string }[] = [];
	for (const option of command.options ?? []) {
		if (option.type === ApplicationCommandOptionType.Subcommand) {
			paths.push({ path: option.name, description: option.descriptionLocalizations?.ko ?? option.description });
		} else if (option.type === ApplicationCommandOptionType.SubcommandGroup) {
			for (const sub of option.options ?? []) {
				paths.push({ path: `${option.name} ${sub.name}`, description: sub.descriptionLocalizations?.ko ?? sub.description });
			}
		}
	}
	return paths;
}

/** 봇 도움말 도구를 만들어요 — 의존성은 deps로 받아요 */
export function createBotHelpTool(deps: Pick<AiToolDeps, 'getCommands' | 'fetchCommandIndex'>): AiTool {
	return {
		name: 'bot_help',
		effect: 'read',
		description:
			'시루가 사용자에게 보여줄 수 있는 슬래시 명령어 목록과 각 명령어의 속성(설명, 인자, 서브명령, 권한)을 조회해요. ' +
			'사용자가 "뭐 할 수 있어", "무엇이 가능해", "명령어 알려줘", "사용법" 등을 물으면 호출하세요. ' +
			'result.commands[].mention은 클릭해서 바로 실행되는 명령어 링크이니 사용자 답변에 그대로 넣으세요. ' +
			'subcommands가 있는 명령어는 상위 mention이 클릭되지 않으니 subcommands[].mention 중 맞는 것을 넣으세요.',
		properties: {
			query: {
				type: 'string',
				description: '결과를 필터할 키워드: 명령어 이름, 설명, 카테고리 일부 (예: "음악", "청소"). 생략하면 전체 목록이에요.'
			}
		},
		required: [],
		statusIcon: 'clipboard',
		status: '명령어를 찾고 있어요…',
		execute: async (args, ctx) => {
			const query = String(args.query ?? '')
				.trim()
				.toLowerCase();
			const index = await deps.fetchCommandIndex(ctx.guildId);
			const commands = deps.getCommands();

			const entries: CommandEntry[] = [];
			for (const [, cmd] of commands) {
				const preconditions = cmd.options.preconditions;
				if (Array.isArray(preconditions) && preconditions.includes('OwnerOnly')) continue;

				const category = cmd.fullCategory.join(' / ');
				const registered = index.get(cmd.name);
				const koName = KOREAN_NAMES[cmd.name] ?? cmd.name;
				const description = registered?.descriptionLocalizations?.ko ?? cmd.description;
				if (query && !`${cmd.name} ${koName} ${description} ${category}`.toLowerCase().includes(query)) continue;

				const isContextMenu =
					registered?.type === ApplicationCommandType.Message || registered?.type === ApplicationCommandType.User || cmd.name.includes(' ');
				const mention = isContextMenu
					? `${registered?.type === ApplicationCommandType.User ? '멤버' : '메시지'} 메뉴 "${koName}"`
					: commandMention(cmd.name, index);
				const entry: CommandEntry = {
					name: cmd.name,
					mention,
					category,
					description,
					options: []
				};

				if (registered) {
					entry.options = describeOptions(registered);
					const subcommands = subcommandPaths(registered);
					if (subcommands.length > 0) {
						entry.subcommands = subcommands.map(({ path, description: subDescription }) => ({
							name: path,
							mention: subcommandMention(cmd.name, path, index),
							description: subDescription
						}));
						entry.mention = entry.subcommands[0]!.mention;
					}
					const permissions = registered.defaultMemberPermissions;
					if (permissions && permissions.bitfield !== 0n) {
						entry.permissions = permissions.toArray();
					}
				}

				entries.push(entry);
			}

			return JSON.stringify({ count: entries.length, commands: entries });
		}
	};
}
