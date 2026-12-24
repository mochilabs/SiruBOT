import { describe, expect, it, vi } from 'vitest';
import { createDiceTables, type DiceTable } from './diceTables.ts';

const roll = { count: 1, sides: 6, modifier: 0 };
const empty = (): DiceTable => ({ roll, lines: [] });
const add = (line: string) => (table: DiceTable) => ({ ...table, lines: [...table.lines, line] });

function gate() {
	let open!: () => void;
	const opened = new Promise<void>((resolve) => (open = resolve));
	return { open, opened };
}

describe('주사위 카드 상태', () => {
	it('수정 중에 여럿이 눌러도 한 번에 하나씩 고치고 모두 남아요', async () => {
		const tables = createDiceTables();
		const slow = gate();
		const shown: string[][] = [];
		let editing = 0;
		const show = async (table: DiceTable) => {
			expect(++editing).toBe(1);
			if (shown.length === 0) await slow.opened;
			shown.push([...table.lines]);
			editing--;
		};
		const first = tables.change('m', empty, add('a'), show);
		await vi.waitFor(() => expect(editing).toBe(1));
		const rest = ['b', 'c', 'd'].map((line) => tables.change('m', empty, add(line), show));
		slow.open();
		await Promise.all([first, ...rest]);
		expect(shown).toEqual([['a'], ['a', 'b', 'c', 'd']]);
	});

	it('처음 보는 카드만 메시지에서 읽어요', async () => {
		const tables = createDiceTables();
		const read = vi.fn(() => ({ roll, lines: ['before'] }));
		const show = vi.fn(async () => undefined);
		await tables.change('m', read, add('a'), show);
		await tables.change('m', read, add('b'), show);
		expect(read).toHaveBeenCalledOnce();
		expect(show).toHaveBeenLastCalledWith({ roll, lines: ['before', 'a', 'b'] });
	});

	it('수정에 실패한 결과는 다음에 누를 때 같이 보여요', async () => {
		const tables = createDiceTables();
		const show = vi.fn().mockRejectedValueOnce(new Error('discord')).mockResolvedValue(undefined);
		await expect(tables.change('m', empty, add('a'), show)).rejects.toThrow('discord');
		await tables.change('m', empty, add('b'), show);
		expect(show).toHaveBeenLastCalledWith({ roll, lines: ['a', 'b'] });
	});
});
