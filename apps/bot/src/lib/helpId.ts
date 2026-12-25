import { defineCustomId, field } from './customId.ts';

/** 도움말과 봇 정보 화면의 버튼이에요. 음악 패널처럼 다른 기능에서도 같은 화면을 열 수 있게 여기에 둬요. */
export const HELP_TARGETS = [
	'song-search',
	'player',
	'playlists',
	'voice',
	'checkin',
	'profile',
	'fortune',
	'games',
	'emoji',
	'settings',
	'giveaway',
	'announce'
] as const;
export type HelpTarget = (typeof HELP_TARGETS)[number];

export const helpId = defineCustomId({
	namespace: 'help',
	version: 1,
	actions: { category: {}, home: {}, changed: {}, info: {}, server: {}, open: { target: field.oneOf(HELP_TARGETS) } }
});
