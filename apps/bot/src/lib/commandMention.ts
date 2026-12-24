import type { ApplicationCommand } from 'discord.js';

/** 사용자에게 보이는 슬래시 명령어 표시 이름표 — 이름이 바뀔 때 여기 한 곳만 고쳐요. */
export const COMMAND_NAMES = {
	play: '재생',
	music: '음악',
	nowplaying: '현재곡',
	skip: '건너뛰기',
	stop: '정지',
	queue: '대기열',
	playlist: '플레이리스트',
	favoritesList: '즐겨찾기 목록',
	musicResume: '음악 재개',
	musicSearch: '음악 검색',
	musicLyrics: '음악 가사',
	say: '말하기',
	tts: 'tts',
	profile: '프로필',
	checkin: '출석',
	horoscope: '운세',
	game: '게임',
	weather: '날씨',
	delivery: '택배',
	emojimaker: '이모지만들기',
	help: '도움말',
	ping: '핑',
	privacy: '개인정보',
	privacyView: '개인정보 보기',
	settings: '설정',
	giveaway: '나눔',
	announce: '공지',
	announceCreate: '공지 만들기',
	purge: '청소',
	ticketPanel: '티켓 패널',
	dev: '개발'
} as const;

export type CommandNameKey = keyof typeof COMMAND_NAMES;

export function commandLabel(key: CommandNameKey): string {
	return `/${COMMAND_NAMES[key]}`;
}

export function commandCode(key: CommandNameKey): string {
	return `\`/${COMMAND_NAMES[key]}\``;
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
