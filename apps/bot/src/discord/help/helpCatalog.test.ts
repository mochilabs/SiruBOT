import { BOT_MODULES } from '@sirubot/utils/modules';
import type { APIActionRowComponent, APIButtonComponent, APIStringSelectComponent, APITextDisplayComponent } from 'discord.js';
import { ButtonStyle, ComponentType } from 'discord.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { collectPieces } from '../../core/pieceScan.testing.ts';
import { makeTestConfig } from '../../lib/config.testing.ts';
import { setConfigForTesting } from '../../lib/config.ts';
import { HELP_TARGETS, helpId } from '../customIds.ts';
import { helpView } from '../views/help.ts';
import { HELP_BUTTONS, HELP_SECTION_IDS, HELP_SECTIONS, parseHelpPage, type HelpContext, type HelpPage } from './helpCatalog.ts';

const commandPieces = collectPieces().filter((p) => p.key.startsWith('commands:'));
const commandName = (key: string) => key.slice('commands:'.length);
const devCommands = new Set(commandPieces.filter((p) => p.category === '개발').map((p) => commandName(p.key)));
const publicCommands = new Set(commandPieces.filter((p) => p.category !== '개발').map((p) => commandName(p.key)));
const listed = BOT_MODULES.flatMap((m) => m.commands);
const written = new Set(
	HELP_SECTION_IDS.flatMap((id) => HELP_SECTIONS[id].lines.flatMap((line) => line.commands.map((path) => path.split(' ')[0]!)))
);

/** 줄로 쓰지 않는 명령과, 도움말에서 그 기능에 닿는 길이에요. */
const REACHED_ELSEWHERE: Record<string, string> = {
	'Play This': '노래 듣기 안내의 메시지 오른쪽 클릭 메뉴',
	'Read Aloud': '채팅 읽어주기 안내의 메시지 오른쪽 클릭 메뉴',
	'View Profile': '멤버 오른쪽 클릭 메뉴',
	ping: '숫자 하나만 보여주는 명령이라 안내하지 않아요',
	privacy: '메뉴의 내 정보 보기와 지우기',
	debug: '메뉴의 봇 정보와 초대 화면',
	help: '도움말 자신'
};

const GUILD_ID = '200000000000000001';
const ctx = (overrides: Partial<HelpContext> = {}): HelpContext => ({
	index: new Map(),
	available: new Set(listed),
	guildId: GUILD_ID,
	canManageGuild: false,
	answersMentions: true,
	...overrides
});
const without = (...names: string[]) => new Set(listed.filter((name) => !names.includes(name)));
const withoutModule = (id: string) => without(...BOT_MODULES.find((m) => m.id === id)!.commands);

function render(page: HelpPage, context = ctx()) {
	const json = helpView(page, context).toJSON();
	const rows = json.components.filter((c) => c.type === ComponentType.ActionRow) as APIActionRowComponent<
		APIButtonComponent | APIStringSelectComponent
	>[];
	return {
		text: (json.components[0] as APITextDisplayComponent).content,
		select: rows[0]!.components[0] as APIStringSelectComponent,
		buttonRows: rows.slice(1).map((row) => row.components as (APIButtonComponent & { label: string; custom_id?: string; url?: string })[])
	};
}
const labels = (page: HelpPage, context = ctx()) => render(page, context).buttonRows.map((row) => row.map(({ label }) => label));

beforeEach(() => setConfigForTesting(makeTestConfig({ DASHBOARD_URL: 'https://siru.example' })));

describe('도움말 카탈로그', () => {
	it('BOT_MODULES의 명령은 전부 실제 command 피스이고 개발 명령은 없어요', () => {
		expect(listed.filter((name) => !publicCommands.has(name))).toEqual([]);
		expect(listed.filter((name) => devCommands.has(name))).toEqual([]);
	});

	it('공개 명령은 모두 모듈에 있고, 도움말에 쓰이거나 다른 길로 닿아요 (새 명령이 빠지지 않게)', () => {
		expect([...publicCommands].filter((name) => !listed.includes(name)).sort()).toEqual([]);
		expect(listed.filter((name) => !written.has(name) && !REACHED_ELSEWHERE[name])).toEqual([]);
		expect([...written, ...Object.keys(REACHED_ELSEWHERE)].filter((name) => !publicCommands.has(name))).toEqual([]);
	});

	it('버튼은 모두 실제 명령을 따라가고 어느 화면엔가 있어요', () => {
		expect(HELP_TARGETS.filter((target) => !publicCommands.has(HELP_BUTTONS[target].command))).toEqual([]);
		const placed = new Set(HELP_SECTION_IDS.flatMap((id) => HELP_SECTIONS[id].buttons));
		expect(HELP_TARGETS.filter((target) => !placed.has(target))).toEqual([]);
	});

	it('모르는 값과 볼 수 없는 화면은 처음 화면으로 가요', () => {
		expect(parseHelpPage('music', ctx())).toBe('music');
		expect(parseHelpPage('community', ctx())).toBe('home');
		expect(parseHelpPage(undefined, ctx())).toBe('home');
		expect(parseHelpPage('admin', ctx())).toBe('home');
		expect(parseHelpPage('admin', ctx({ canManageGuild: true }))).toBe('admin');
	});
});

describe('도움말 화면', () => {
	it('처음 화면은 노래 찾기와 플레이어, 할 일 메뉴를 보여줘요', () => {
		const { text, select } = render('home');
		expect(text).toContain('안녕하세요, 시루예요!');
		expect(text).toContain('**노래 찾기**');
		expect(text).toContain('저를 멘션해서');
		expect(helpId.decode(select.custom_id)).toEqual({ action: 'category' });
		expect(select.options.map(({ label }) => label)).toEqual([
			'노래 듣기',
			'채팅 읽어주기',
			'프로필, 출석, 운세, 게임',
			'날씨, 택배, 이모지',
			'내 정보 보기와 지우기',
			'봇 정보와 초대'
		]);
		expect(labels('home')).toEqual([['노래 찾기', '플레이어 열기', '바뀐 명령 보기']]);
	});

	it.each([
		['music', ['노래 찾기', '플레이어 열기', '내 플레이리스트']],
		['voice', ['내 목소리 고르기']],
		['profile', ['출석하기', '내 프로필', '오늘의 운세', '게임']],
		['daily', ['이모지 만들기']],
		['admin', ['서버 설정', '나눔', '공지', '대시보드 열기']]
	] as const)('%s 화면의 버튼은 한 줄이고 파란 버튼은 하나예요', (page, expected) => {
		const context = ctx({ canManageGuild: true });
		const { text, select, buttonRows } = render(page, context);
		expect(buttonRows.map((row) => row.map(({ label }) => label))).toEqual([expected]);
		expect(buttonRows[0]!.filter(({ style }) => style === ButtonStyle.Primary)).toHaveLength(1);
		expect(select.options[0]).toMatchObject({ label: '처음 화면' });
		expect(select.options.find((option) => option.default)?.value).toBe(page);
		expect(text).not.toContain('·');
	});

	it('버튼은 여는 화면을 ID에 담고, 대시보드는 이 서버로 가요', () => {
		const [row] = render('admin', ctx({ canManageGuild: true })).buttonRows;
		expect(helpId.decode(row![1]!.custom_id!)).toEqual({ action: 'open', target: 'giveaway' });
		expect(row!.at(-1)!.url).toBe(`https://siru.example/servers/${GUILD_ID}?tab=home`);
	});

	it('서버에서 끈 기능은 메뉴, 줄, 버튼에서 모두 빠져요', () => {
		const noMusic = ctx({ available: withoutModule('music') });
		expect(render('home', noMusic).text).toContain('아래에서 하고 싶은 일을');
		expect(render('home', noMusic).select.options.map(({ value }) => value)).not.toContain('music');
		expect(labels('home', noMusic)).toEqual([['바뀐 명령 보기']]);

		const noFun = ctx({ available: withoutModule('fun') });
		expect(render('profile', noFun).text).toContain('프로필, 출석\n');
		expect(render('profile', noFun).text).not.toContain('운세');
		expect(labels('profile', noFun)).toEqual([['출석하기', '내 프로필']]);

		const noCommunity = ctx({ available: withoutModule('community'), canManageGuild: true });
		expect(render('admin', noCommunity).text).not.toContain('giveaway');
		expect(labels('admin', noCommunity)).toEqual([['서버 설정', '대시보드 열기']]);
	});

	it('봇에 이모지 서버가 없으면 이모지 만들기가 없어요', () => {
		const context = ctx({ available: without('emojimaker') });
		expect(render('daily', context).text).toContain('날씨, 택배\n');
		expect(labels('daily', context)).toEqual([]);
	});

	it('DM에서는 서버에서만 열리는 버튼을 빼고 명령으로 안내해요', () => {
		const dm = ctx({ guildId: null, answersMentions: false });
		expect(labels('home', dm)).toEqual([['바뀐 명령 보기']]);
		expect(render('home', dm).text).toContain('`/play`');
		expect(render('home', dm).text).not.toContain('멘션');
	});
});
