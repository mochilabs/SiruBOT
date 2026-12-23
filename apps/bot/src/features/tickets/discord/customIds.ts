import { defineCustomId, field } from '../../../lib/customId.ts';

export const ticketId = defineCustomId({
	namespace: 'ticket',
	version: 1,
	actions: { open: {}, close: {}, claim: {} }
});

export const ticketFormId = defineCustomId({
	namespace: 'ticket-form',
	version: 1,
	actions: { text: { formId: field.token({ maxLength: 36 }) } }
});
