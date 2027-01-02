import { describe, expect, it, vi } from 'vitest';
import { ScreenTurns } from './screenTurns.ts';

const press = (messageId: string | null, customId = 'button') =>
	({ customId, message: messageId ? { id: messageId } : null, editReply: vi.fn() }) as never as Parameters<ScreenTurns['shareOnce']>[0] & {
		editReply: ReturnType<typeof vi.fn>;
	};

function slowTurn(turns: ScreenTurns, interaction: ReturnType<typeof press>) {
	const gate = Promise.withResolvers<void>();
	const done = turns.run(interaction, async () => {
		await gate.promise;
		await turns.edit(interaction, 'late');
	});
	return () => (gate.resolve(), done);
}

describe('ScreenTurns', () => {
	it('먼저 누른 버튼은 나중에 누른 화면이 이미 끝났어도 덮지 않아요', async () => {
		const turns = new ScreenTurns();
		const [older, newer] = [press('m'), press('m')];
		const finishOlder = slowTurn(turns, older);
		await slowTurn(turns, newer)();
		await finishOlder();
		expect(newer.editReply).toHaveBeenCalledOnce();
		expect(older.editReply).not.toHaveBeenCalled();
	});

	it('다른 메시지, 메시지가 없는 입력창, 새 답장은 막지 않아요', async () => {
		const turns = new ScreenTurns();
		const waiting = press('a');
		const finish = slowTurn(turns, waiting);
		const others = [press('b'), press(null)];
		for (const other of others) await slowTurn(turns, other)();
		const reply = press('a');
		await turns.edit(reply, 'new reply');
		await finish();
		for (const { editReply } of [waiting, ...others, reply]) expect(editReply).toHaveBeenCalledOnce();
	});

	it('같은 공유는 하나씩만 올리고, 실패하면 다시 올릴 수 있어요', async () => {
		const turns = new ScreenTurns();
		const gate = Promise.withResolvers<void>();
		const share = vi.fn(() => gate.promise);
		const first = turns.shareOnce(press('m', 'dark'), share);
		await turns.shareOnce(press('m', 'dark'), share);
		expect(share).toHaveBeenCalledTimes(1);

		const other = vi.fn(async () => undefined);
		await turns.shareOnce(press('m', 'aura'), other);
		expect(other).toHaveBeenCalledOnce();

		gate.reject(new Error('down'));
		await expect(first).rejects.toThrow('down');
		await turns.shareOnce(press('m', 'dark'), other);
		expect(other).toHaveBeenCalledTimes(2);
	});
});
