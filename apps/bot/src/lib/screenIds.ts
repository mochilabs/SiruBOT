import { defineCustomId, field } from './customId.ts';

export const retryId = defineCustomId({ namespace: 'retry', version: 1, actions: { retry: {} } });

export const REOPENABLE_SCREENS = [
	'tts',
	'tts-dictionary',
	'tts-voices',
	'giveaway',
	'announce',
	'library',
	'recommend',
	'privacy',
	'ai-memory'
] as const;
export type ReopenableScreen = (typeof REOPENABLE_SCREENS)[number];

export const reopenId = defineCustomId({
	namespace: 'reopen',
	version: 1,
	actions: { open: { screen: field.oneOf(REOPENABLE_SCREENS) } }
});

export const PROFILE_STYLES = ['dark', 'ticket', 'dashboard', 'light', 'aura'] as const;
export type ProfileStyle = (typeof PROFILE_STYLES)[number];

const birthdayFrom = field.oneOf(['manage', 'fortune']);

/** 출석과 운세 카드에서도 여는 화면이라 user-data 밖에 둬요. */
export const profileId = defineCustomId({
	namespace: 'profile',
	version: 2,
	actions: {
		open: {},
		card: { userId: field.snowflake(), style: field.oneOf(PROFILE_STYLES) },
		style: {},
		share: { userId: field.snowflake(), style: field.oneOf(PROFILE_STYLES) },
		manage: {},
		birthday: { from: birthdayFrom },
		intro: {},
		announce: { next: field.oneOf(['on', 'off']) },
		privacy: {},
		birthdayForm: { from: birthdayFrom },
		introForm: {}
	}
});
