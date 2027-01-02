import { defineCustomId, field } from '../lib/customId.ts';

export const evalId = defineCustomId({
	namespace: 'eval',
	version: 1,
	actions: { modal: {}, code: {} }
});

export const WRAPPED_PERIODS = ['month', 'year', 'all'] as const;
export type WrappedPeriod = (typeof WRAPPED_PERIODS)[number];
export const WRAPPED_SCOPES = ['all', 'guild'] as const;
export type WrappedScope = (typeof WRAPPED_SCOPES)[number];

const wrappedPeriod = field.oneOf(WRAPPED_PERIODS);
const wrappedScope = field.oneOf(WRAPPED_SCOPES);
const page = field.uint({ maxDigits: 4 });

export const developerId = defineCustomId({
	namespace: 'developer',
	version: 1,
	actions: {
		menu: {},
		reload: {},
		eval: {},
		emojis: {},
		emojiList: { page },
		emojiSync: {},
		emojiReupload: {},
		emojiReuploadConfirm: {},
		wrapped: { period: wrappedPeriod, scope: wrappedScope },
		wrappedPeriod: { scope: wrappedScope },
		wrappedScope: { period: wrappedPeriod },
		wrappedCreate: { period: wrappedPeriod, scope: wrappedScope },
		debug: {},
		debugForm: {},
		debugCode: {}
	}
});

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

export const onboardingId = defineCustomId({
	namespace: 'onboarding',
	version: 1,
	actions: {
		settings: {},
		tour: {},
		// 지금은 목적을 버튼으로 골라요. 배포 전에 보낸 환영 메시지의 메뉴를 위해 남겨요.
		intent: { guildId: field.snowflake() },
		'intent-toggle': { guildId: field.snowflake(), picked: field.uint({ maxDigits: 2 }) },
		'intent-start': { guildId: field.snowflake(), picked: field.uint({ maxDigits: 2 }) },
		setup: { guildId: field.snowflake() },
		'music-panel': {},
		'welcome-channel': {},
		'welcome-disable': {},
		'ai-toggle': { enabled: field.oneOf(['on', 'off']) }
	}
});

// 버튼만으로 다시 조회할 수 있게 연 사람과 위치를 담아요. 위치는 utf-8을 base64url로 바꾼 값이에요.
export const weatherPlaceField = field.token({ maxLength: 55 });
export const weatherId = defineCustomId({
	namespace: 'weather',
	version: 2,
	actions: {
		day: { scope: field.oneOf(['now', 'today', 'tomorrow', 'week']), userId: field.snowflake(), place: weatherPlaceField }
	}
});

export const deliveryCarrierField = field.token({ maxLength: 40 });
export const deliveryNumberField = field.token({ maxLength: 39 });
export const deliveryId = defineCustomId({
	namespace: 'delivery',
	version: 2,
	actions: { refresh: { carrier: deliveryCarrierField, number: deliveryNumberField } }
});
