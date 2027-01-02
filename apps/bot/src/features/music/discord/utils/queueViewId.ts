import { defineCustomId, field } from '../../../../lib/customId.ts';

const owned = () => ({ ownerId: field.snowflake(), page: field.uint({ maxDigits: 7 }) });
const pickedTrack = () => ({ ...owned(), token: field.token() });

export const queueViewId = defineCustomId({
	namespace: 'queue',
	version: 1,
	actions: {
		page: owned(),
		pageOpen: owned(),
		pageForm: owned(),
		pageNumber: {},
		sel: owned(),
		add: owned(),
		shuffle: owned(),
		clear: owned(),
		recommend: owned(),
		jump: pickedTrack(),
		rm: pickedTrack(),
		rmUser: pickedTrack(),
		mine: owned(),
		mv: pickedTrack(),
		addForm: owned(),
		moveForm: pickedTrack(),
		movePosition: {}
	}
});

type QueueViewDecoded = NonNullable<ReturnType<typeof queueViewId.decode>>;
type QueueViewOf<A extends QueueViewDecoded['action']> = Extract<QueueViewDecoded, { action: A }>;

const BUTTON_ACTIONS = ['page', 'pageOpen', 'add', 'shuffle', 'clear', 'recommend', 'jump', 'rm', 'rmUser', 'mine'] as const;
const SELECT_ACTIONS = ['sel', 'mv'] as const;
const FORM_ACTIONS = ['addForm', 'moveForm', 'pageForm'] as const;

export type QueueButtonView = QueueViewOf<(typeof BUTTON_ACTIONS)[number]>;
export type QueueSelectView = QueueViewOf<(typeof SELECT_ACTIONS)[number]>;
export type QueueFormView = QueueViewOf<(typeof FORM_ACTIONS)[number]>;

function decodeAmong<A extends QueueViewDecoded['action']>(customId: string, actions: readonly A[]): QueueViewOf<A> | null {
	const decoded = queueViewId.decode(customId);
	return decoded && (actions as readonly string[]).includes(decoded.action) ? (decoded as QueueViewOf<A>) : null;
}

export const decodeQueueButtonId = (customId: string): QueueButtonView | null => decodeAmong(customId, BUTTON_ACTIONS);
export const decodeQueueSelectId = (customId: string): QueueSelectView | null => decodeAmong(customId, SELECT_ACTIONS);
export const decodeQueueFormId = (customId: string): QueueFormView | null => decodeAmong(customId, FORM_ACTIONS);

export function clampQueuePage(page: number, totalPages: number): number {
	return Math.max(1, Math.min(page, Math.max(1, totalPages)));
}
