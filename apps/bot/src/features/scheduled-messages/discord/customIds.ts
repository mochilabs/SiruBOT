import { defineCustomId } from '../../../lib/customId.ts';

export const announceListId = defineCustomId({
	namespace: 'announce-list',
	version: 1,
	actions: { select: {}, delete: {} }
});
