import { defineCustomId, field } from '../../../lib/customId.ts';

export const ticketId = defineCustomId({
	namespace: 'ticket',
	version: 1,
	actions: { open: {}, close: {}, claim: {}, members: {}, addMember: {}, removeMember: {} }
});

export const ticketFormId = defineCustomId({
	namespace: 'ticket-form',
	version: 1,
	actions: { text: { formId: field.token({ maxLength: 36 }) } }
});

export const ticketSettingsId = defineCustomId({
	namespace: 'ticket-settings',
	version: 1,
	actions: { channel: {}, post: { channelId: field.snowflake() }, menu: {} }
});
