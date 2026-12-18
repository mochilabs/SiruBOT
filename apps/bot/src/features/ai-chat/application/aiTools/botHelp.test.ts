import { ApplicationCommandOptionType, type ApplicationCommand } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { createBotHelpTool } from './botHelp.ts';
import type { AiToolCommandInfo, AiToolDeps } from './deps.ts';
import type { AiToolContext } from './types.ts';

const ctx: AiToolContext = {
	guildId: 'guild',
	channelId: 'channel',
	voiceChannelId: null,
	member: null,
	userId: 'user',
	username: 'user'
};

function command(name: string, id: string, options: unknown[] = []): ApplicationCommand {
	return { id, name, options, defaultMemberPermissions: null } as unknown as ApplicationCommand;
}

function info(name: string): AiToolCommandInfo {
	return { name, description: `${name} 설명`, fullCategory: ['일반'], options: {} };
}

async function run(index: Map<string, ApplicationCommand>) {
	const deps: Pick<AiToolDeps, 'getCommands' | 'fetchCommandIndex'> = {
		getCommands: () => [...index.keys()].map((name) => [name, info(name)] as [string, AiToolCommandInfo]),
		fetchCommandIndex: async () => index
	};
	const result = JSON.parse(await createBotHelpTool(deps).execute({}, ctx)) as {
		commands: { name: string; mention: string; subcommands?: { name: string; mention: string }[] }[];
	};
	return new Map(result.commands.map((entry) => [entry.name, entry]));
}

describe('bot_help mentions', () => {
	it('keeps the plain mention for a command without subcommands', async () => {
		const entries = await run(new Map([['핑', command('핑', '1')]]));
		expect(entries.get('핑')?.mention).toBe('</핑:1>');
		expect(entries.get('핑')?.subcommands).toBeUndefined();
	});

	it('gives clickable subcommand mentions, groups included', async () => {
		const weather = command('날씨', '2', [
			{ type: ApplicationCommandOptionType.Subcommand, name: '오늘', description: 'today' },
			{
				type: ApplicationCommandOptionType.SubcommandGroup,
				name: '알림',
				description: 'alerts',
				options: [{ type: ApplicationCommandOptionType.Subcommand, name: '켜기', description: 'on' }]
			}
		]);
		const entry = (await run(new Map([['날씨', weather]]))).get('날씨');
		expect(entry?.subcommands?.map((sub) => sub.mention)).toEqual(['</날씨 오늘:2>', '</날씨 알림 켜기:2>']);
		expect(entry?.mention).toBe('</날씨 오늘:2>');
	});
});
