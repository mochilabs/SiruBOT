import { ApplicationCommandOptionType, ApplicationCommandType, type ApplicationCommand } from 'discord.js';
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

/** Sapphire의 명령 저장소처럼 이름이 소문자예요. */
function info(name: string): AiToolCommandInfo {
	return { name, description: `${name} 설명`, fullCategory: ['일반'], options: {} };
}

async function run(index: Map<string, ApplicationCommand>, args: Record<string, unknown> = {}) {
	const deps: Pick<AiToolDeps, 'getCommands' | 'fetchCommandIndex'> = {
		getCommands: () => [...index.keys()].map((name) => [name.toLowerCase(), info(name.toLowerCase())] as [string, AiToolCommandInfo]),
		fetchCommandIndex: async () => index
	};
	const result = JSON.parse(await createBotHelpTool(deps).execute(args, ctx)) as {
		commands: { name: string; mention: string; description: string; subcommands?: { name: string; mention: string }[] }[];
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

describe('bot_help 한국어 이름', () => {
	const index = new Map([
		['purge', command('purge', '1')],
		['weather', command('weather', '2')],
		['Play This', { ...command('Play This', '3'), type: ApplicationCommandType.Message } as ApplicationCommand],
		['View Profile', { ...command('View Profile', '4'), type: ApplicationCommandType.User } as ApplicationCommand]
	]);

	it('한국어 명령 이름으로 찾아요', async () => {
		expect([...(await run(index, { query: '청소' })).keys()]).toEqual(['purge']);
	});

	it('오른쪽 클릭 메뉴도 한국어 이름으로 찾아요', async () => {
		expect([...(await run(index, { query: '이 노래 재생' })).keys()]).toEqual(['play this']);
		expect([...(await run(index, { query: '프로필 보기' })).keys()]).toEqual(['view profile']);
	});

	it('오른쪽 클릭 메뉴는 누를 수 없는 멘션 대신 한국어 메뉴 이름으로 알려요', async () => {
		const entries = await run(index);
		expect(entries.get('play this')).toMatchObject({
			mention: '메시지 메뉴 "이 노래 재생"',
			description: '메시지에 있는 링크나 곡 제목을 재생해요.'
		});
		expect(entries.get('view profile')).toMatchObject({ mention: '멤버 메뉴 "프로필 보기"', description: '그 멤버의 프로필 카드를 보여줘요.' });
	});
});
