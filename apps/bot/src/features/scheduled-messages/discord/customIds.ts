import { defineCustomId, field } from '../../../lib/customId.ts';

const id = field.token({ maxLength: 36 });

export const announceListId = defineCustomId({
	namespace: 'announce-list',
	version: 2,
	actions: { list: {}, select: {}, create: {}, delete: { id } }
});

/** 입력창과, 쓴 내용을 기억하는 [다시 쓰기]. 화면을 연 세션이 직접 받아요. */
export const announceDraftId = defineCustomId({
	namespace: 'announce-draft',
	version: 1,
	actions: { form: { formId: id }, again: { formId: id } }
});
