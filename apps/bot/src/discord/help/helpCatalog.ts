import type { AppEmojiFallbackKey } from '@sirubot/utils';
import type { ApplicationCommand } from 'discord.js';
import { commandMention, subcommandMention } from '../../lib/commandMention.ts';
import type { HelpTarget } from '../customIds.ts';

export const HELP_SECTION_IDS = ['music', 'voice', 'profile', 'daily', 'admin'] as const;
export type HelpSectionId = (typeof HELP_SECTION_IDS)[number];
export type HelpPage = 'home' | HelpSectionId;

export interface HelpContext {
	index: ReadonlyMap<string, ApplicationCommand>;
	/** 이 봇에 있고, 서버가 끄지 않았고, 필요한 외부 서비스도 연결된 명령이에요. */
	available: ReadonlySet<string>;
	guildId: string | null;
	canManageGuild: boolean;
	/** 이 채널에서 저를 멘션하면 답하는지예요. */
	answersMentions: boolean;
}

interface HelpButton {
	label: string;
	icon: AppEmojiFallbackKey;
	/** 버튼은 이 명령과 같은 기능 스위치와 채널 제한을 따라요. */
	command: string;
}

export const HELP_BUTTONS: Record<HelpTarget, HelpButton> = {
	'song-search': { label: '노래 찾기', icon: 'mag', command: 'play' },
	player: { label: '플레이어 열기', icon: 'music_note', command: 'nowplaying' },
	playlists: { label: '내 플레이리스트', icon: 'folder', command: 'playlist' },
	voice: { label: '내 목소리 고르기', icon: 'speech', command: 'tts' },
	checkin: { label: '출석하기', icon: 'success', command: 'checkin' },
	profile: { label: '내 프로필', icon: 'id', command: 'profile' },
	fortune: { label: '오늘의 운세', icon: 'crystal_ball', command: 'ohaasa' },
	games: { label: '게임', icon: 'gamepad', command: 'dice' },
	emoji: { label: '이모지 만들기', icon: 'smile', command: 'emojimaker' },
	settings: { label: '서버 설정', icon: 'tools', command: 'settings' },
	giveaway: { label: '나눔', icon: 'party', command: 'giveaway' },
	announce: { label: '공지', icon: 'megaphone', command: 'announce' }
};

interface HelpLine {
	/** 하위 명령이 있는 명령은 `profile view`처럼 끝까지 써야 눌러서 쓸 수 있어요. */
	commands: readonly string[];
	text: string;
}

interface HelpSection {
	icon: AppEmojiFallbackKey;
	/** 뒤의 명령을 쓸 수 있을 때만 제목에 넣어요. */
	topics: readonly (readonly [label: string, command: string])[];
	lines: readonly HelpLine[];
	note?: (ctx: HelpContext) => string;
	buttons: readonly HelpTarget[];
}

export const HELP_SECTIONS: Record<HelpSectionId, HelpSection> = {
	music: {
		icon: 'music_note',
		topics: [['노래 듣기', 'play']],
		lines: [
			{ commands: ['play'], text: '제목이나 링크로 바로 틀어요. 내 플레이리스트 이름도 돼요.' },
			{ commands: ['nowplaying'], text: '플레이어를 다시 불러요. 가사, 필터, 시간 이동도 여기 있어요.' },
			{ commands: ['skip'], text: '지금 곡을 넘겨요.' },
			{ commands: ['stop'], text: '멈추고 나가요.' },
			{ commands: ['queue'], text: '다음에 나올 곡을 보고 바꿔요.' },
			{ commands: ['playlist'], text: '모아 둔 곡과 즐겨찾기를 열어요.' }
		],
		buttons: ['song-search', 'player', 'playlists']
	},
	voice: {
		icon: 'speech',
		topics: [['채팅 읽어주기', 'tts']],
		lines: [
			{ commands: ['say'], text: '쓴 글을 바로 읽어요.' },
			{ commands: ['tts'], text: '내 목소리와 위치를 골라요.' }
		],
		note: (ctx) => `채널에 쓴 글을 모두 읽게 하려면 서버 관리자가 ${mention('tts', ctx)} → 서버 낭독 설정에서 켜야 해요.`,
		buttons: ['voice']
	},
	profile: {
		icon: 'id',
		topics: [
			['프로필', 'profile'],
			['출석', 'checkin'],
			['운세', 'ohaasa'],
			['게임', 'dice']
		],
		lines: [
			{ commands: ['checkin'], text: '매일 한 번 눌러 연속 기록을 쌓아요.' },
			{ commands: ['profile view'], text: '내 카드를 보고 생일과 소개를 꾸며요.' },
			{ commands: ['ohaasa'], text: '오늘의 별자리 운세를 봐요.' },
			{ commands: ['dice', 'rps', 'guess'], text: '가볍게 게임을 해요.' }
		],
		buttons: ['checkin', 'profile', 'fortune', 'games']
	},
	daily: {
		icon: 'sun_cloud',
		topics: [
			['날씨', 'weather'],
			['택배', 'delivery'],
			['이모지', 'emojimaker']
		],
		lines: [
			{ commands: ['weather now'], text: '위치를 쓰면 바로 보여줘요.' },
			{ commands: ['delivery'], text: '배송을 찾아줘요. 나만 볼 수 있어요.' },
			{ commands: ['emojimaker'], text: '설명이나 그림으로 서버 이모지를 그려요.' }
		],
		buttons: ['emoji']
	},
	admin: {
		icon: 'tools',
		topics: [['서버 관리', 'settings']],
		lines: [
			{ commands: ['settings'], text: '음악, 낭독, AI, 역할 패널, 티켓을 한곳에서 바꿔요.' },
			{ commands: ['giveaway manage'], text: '나눔을 열고 마감하고 다시 뽑아요.' },
			{ commands: ['announce list'], text: '정한 시각에 나갈 공지를 예약해요.' },
			{ commands: ['purge'], text: '조건에 맞는 메시지를 한꺼번에 지워요.' }
		],
		buttons: ['settings', 'giveaway', 'announce']
	}
};

const rootCommand = (path: string) => path.split(' ')[0]!;

export function mention(path: string, ctx: Pick<HelpContext, 'index'>): string {
	const [name, ...rest] = path.split(' ');
	return rest.length > 0 ? subcommandMention(name!, rest.join(' '), ctx.index) : commandMention(name!, ctx.index);
}

export function helpSectionTitle(id: HelpSectionId, ctx: HelpContext): string {
	return HELP_SECTIONS[id].topics
		.filter(([, command]) => ctx.available.has(command))
		.map(([label]) => label)
		.join(', ');
}

export function visibleHelpSections(ctx: HelpContext): HelpSectionId[] {
	return HELP_SECTION_IDS.filter((id) => (id !== 'admin' || ctx.canManageGuild) && helpSectionTitle(id, ctx) !== '');
}

/** 버튼이 여는 화면은 모두 서버 안에서만 온전히 움직여서, DM에서는 넣지 않아요. */
export function visibleHelpButtons(targets: readonly HelpTarget[], ctx: HelpContext): HelpTarget[] {
	return ctx.guildId ? targets.filter((target) => ctx.available.has(HELP_BUTTONS[target].command)) : [];
}

export function helpSectionLines(id: HelpSectionId, ctx: HelpContext): string[] {
	const { lines, note } = HELP_SECTIONS[id];
	const shown = lines.flatMap(({ commands, text }) => {
		const usable = commands.filter((path) => ctx.available.has(rootCommand(path)));
		return usable.length > 0 ? [`${usable.map((path) => mention(path, ctx)).join(' ')} ${text}`] : [];
	});
	return note ? [...shown, note(ctx)] : shown;
}

/** 배포 전에 열어 둔 도움말의 옛 값은 처음 화면으로 보내요. */
export function parseHelpPage(value: string | undefined, ctx: HelpContext): HelpPage {
	return visibleHelpSections(ctx).find((id) => id === value) ?? 'home';
}
