import { defineCustomId, field } from '../../../lib/customId.ts';

const lang = field.token({ maxLength: 8 });
export const TTS_SERVER_ORIGINS = ['voice', 'settings'] as const;
/** 서버 낭독 설정을 연 화면이에요. 돌아가기 버튼이 그 화면으로 가요. */
export type TtsServerOrigin = (typeof TTS_SERVER_ORIGINS)[number];
const from = field.oneOf(TTS_SERVER_ORIGINS);

export const ttsId = defineCustomId({
	namespace: 'tts',
	version: 1,
	actions: {
		toggle: { lang },
		reset: { lang },
		lang: { lang },
		voice: { lang },
		channel: { lang, side: field.oneOf(['left', 'both', 'right'] as const) },
		dictionary: {},
		home: {},
		server: {},
		serverChannel: { from },
		serverAlerts: { from }
	}
});

export const ttsDictionaryId = defineCustomId({
	namespace: 'tts-dictionary',
	version: 1,
	actions: { remove: {}, add: {}, prev: {}, next: {}, home: {}, form: { formId: field.token({ maxLength: 36 }) } }
});

const designId = field.token({ maxLength: 26 });
/** `lab:`을 뺀 ULID예요. */
const voiceKey = field.token({ maxLength: 26 });
const candidate = field.uint({ maxDigits: 1 });

export const voiceLabId = defineCustomId({
	namespace: 'voice-lab',
	version: 1,
	actions: {
		list: {},
		pick: {},
		create: {},
		resume: {},
		stop: { designId },
		choose: { designId, candidate },
		view: { voiceKey },
		use: { voiceKey },
		unuse: { voiceKey },
		listen: { voiceKey },
		rename: { voiceKey },
		remove: { voiceKey },
		confirmRemove: { voiceKey },
		form: {},
		nameForm: { designId, candidate },
		renameForm: { voiceKey }
	}
});
