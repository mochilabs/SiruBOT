import { enqueueOperation, MemoryCache } from '@sirubot/utils';
import type { DiceRoll } from './dice.ts';

export interface DiceTable {
	roll: DiceRoll;
	lines: readonly string[];
}

interface Entry {
	table: DiceTable;
	shown: DiceTable | null;
}

const TABLE_TTL_MS = 10 * 60_000;
const TABLE_MAX = 1_000;

/**
 * 카드 메시지에 적힌 결과가 원본이고, 여기에는 최근에 누른 카드만 잠시 둬요.
 * 동시에 눌러도 결과는 바로 쌓고 메시지 수정은 카드마다 한 번에 하나씩 해서 서로 덮어쓰지 않아요.
 */
export function createDiceTables() {
	const entries = new MemoryCache<string, Entry>({ ttl: TABLE_TTL_MS, maxSize: TABLE_MAX });
	const edits = new Map<string, Promise<void>>();

	function change(
		messageId: string,
		readMessage: () => DiceTable,
		apply: (table: DiceTable) => DiceTable,
		show: (table: DiceTable) => Promise<unknown>
	): Promise<void> {
		const entry = entries.get(messageId) ?? { table: readMessage(), shown: null };
		entry.table = apply(entry.table);
		entries.set(messageId, entry);

		return enqueueOperation(edits, messageId, async () => {
			const latest = entry.table;
			if (entry.shown === latest) return;
			await show(latest);
			entry.shown = latest;
		});
	}

	return { change };
}

export type DiceTables = ReturnType<typeof createDiceTables>;
