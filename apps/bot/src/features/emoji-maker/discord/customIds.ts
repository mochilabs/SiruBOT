import { defineCustomId, field } from '../../../lib/customId.ts';

export const mojiId = defineCustomId({
	namespace: 'moji',
	version: 2,
	actions: {
		form: {},
		pick: { index: field.uint({ maxDigits: 1 }) },
		reroll: {},
		nameForm: { formId: field.token({ maxLength: 36 }) },
		nameValue: {}
	}
});
