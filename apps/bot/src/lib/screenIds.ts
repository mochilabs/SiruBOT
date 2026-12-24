import { defineCustomId, field } from './customId.ts';

export const retryId = defineCustomId({ namespace: 'retry', version: 1, actions: { retry: {} } });

export const REOPENABLE_SCREENS = ['tts', 'tts-dictionary', 'tts-voices', 'giveaway'] as const;
export type ReopenableScreen = (typeof REOPENABLE_SCREENS)[number];

export const reopenId = defineCustomId({
	namespace: 'reopen',
	version: 1,
	actions: { open: { screen: field.oneOf(REOPENABLE_SCREENS) } }
});
