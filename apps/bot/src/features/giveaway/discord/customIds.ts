import { defineCustomId, field } from '../../../lib/customId.ts';

export const giveawayId = defineCustomId({
	namespace: 'giveaway',
	version: 1,
	actions: {
		enter: { id: field.token({ maxLength: 36 }) },
		leave: { id: field.token({ maxLength: 36 }) }
	}
});

export const giveawaySetupId = defineCustomId({
	namespace: 'giveaway-setup',
	version: 2,
	actions: {
		channel: {},
		start: {},
		edit: {},
		conditions: {},
		cancel: {},
		required: {},
		blocked: {},
		match: {},
		days: {},
		back: {},
		form: { formId: field.token({ maxLength: 36 }) }
	}
});

const id = field.token({ maxLength: 36 });

export const giveawayManageId = defineCustomId({
	namespace: 'giveaway-manage',
	version: 2,
	actions: { list: {}, select: {}, create: {}, end: { id }, cancel: { id }, reroll: { id }, form: { formId: id } }
});
