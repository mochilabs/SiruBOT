import { defineCustomId, field } from '../../../lib/customId.ts';

export const ttsId = defineCustomId({
	namespace: 'tts',
	version: 1,
	actions: {
		toggle: { lang: field.token({ maxLength: 8 }) },
		reset: { lang: field.token({ maxLength: 8 }) },
		lang: { lang: field.token({ maxLength: 8 }) },
		voice: { lang: field.token({ maxLength: 8 }) },
		channel: { lang: field.token({ maxLength: 8 }) }
	}
});

export const ttsDictionaryId = defineCustomId({
	namespace: 'tts-dictionary',
	version: 1,
	actions: { remove: {}, add: {}, form: { formId: field.token({ maxLength: 36 }) } }
});

export const ttsVoiceId = defineCustomId({
	namespace: 'tts-voice',
	version: 1,
	actions: { select: {}, edit: {}, visibility: {}, delete: {}, form: { formId: field.token({ maxLength: 36 }) } }
});
