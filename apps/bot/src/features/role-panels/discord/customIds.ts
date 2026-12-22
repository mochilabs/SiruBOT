import { defineCustomId, field } from '../../../lib/customId.ts';

export const rolePanelId = defineCustomId({
	namespace: 'role-panel',
	version: 1,
	actions: { grant: { buttonId: field.token({ maxLength: 36 }), roleId: field.snowflake() } }
});

export const rolePanelManageId = defineCustomId({
	namespace: 'role-panel-manage',
	version: 1,
	actions: { select: {}, post: {}, delete: {} }
});
