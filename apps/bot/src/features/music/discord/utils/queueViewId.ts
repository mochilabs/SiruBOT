import { emoji } from '@sirubot/utils';
import { defineCustomId, field } from '../../../../lib/customId.ts';

const owned = () => ({ ownerId: field.snowflake(), page: field.uint({ maxDigits: 7 }) });
const pickedTrack = () => ({ ...owned(), token: field.token() });

export const queueViewId = defineCustomId({
	namespace: 'queue',
	version: 1,
	actions: {
		page: owned(),
		sel: owned(),
		add: owned(),
		shuffle: owned(),
		clear: owned(),
		recommend: owned(),
		jump: pickedTrack(),
		rm: pickedTrack(),
		mv: pickedTrack(),
		addForm: owned(),
		moveForm: pickedTrack(),
		movePosition: {}
	}
});

type QueueViewDecoded = NonNullable<ReturnType<typeof queueViewId.decode>>;
type QueueViewOf<A extends QueueViewDecoded['action']> = Extract<QueueViewDecoded, { action: A }>;

const BUTTON_ACTIONS = ['page', 'add', 'shuffle', 'clear', 'recommend', 'jump', 'rm'] as const;
const SELECT_ACTIONS = ['sel', 'mv'] as const;
const FORM_ACTIONS = ['addForm', 'moveForm'] as const;

export type QueueButtonView = QueueViewOf<(typeof BUTTON_ACTIONS)[number]>;
export type QueueSelectView = QueueViewOf<(typeof SELECT_ACTIONS)[number]>;
export type QueueFormView = QueueViewOf<(typeof FORM_ACTIONS)[number]>;

export const QUEUE_NOT_OWNER_MESSAGE = `${emoji('error')} 이 화면은 연 사람만 누를 수 있어요. \`/대기열\`로 직접 열어 주세요.`;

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
