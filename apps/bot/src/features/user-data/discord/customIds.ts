import { defineCustomId, field } from '../../../lib/customId.ts';

export const aiMemoryId = defineCustomId({
	namespace: 'ai-memory',
	version: 1,
	actions: { open: {}, toggle: {}, clear: {}, forget: {} }
});

export const privacyId = defineCustomId({ namespace: 'privacy', version: 1, actions: { settings: {}, account: {} } });

export const profilePanelId = defineCustomId({
	namespace: 'profile',
	version: 1,
	actions: { birthdaySet: {}, birthdayClear: {}, introSet: {}, introClear: {}, announce: {}, form: { formId: field.token({ maxLength: 36 }) } }
});
