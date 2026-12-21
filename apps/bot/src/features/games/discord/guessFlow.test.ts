import { describe, expect, it, vi } from 'vitest';
import { playGuess, startGuessGame } from './guessFlow.ts';
import { diceResultView } from './views/dice.ts';
import { gameId } from './customIds.ts';

const user = { id: '123456789012345678', displayName: '시루' };

function fakeRecords(target: number, attempts = 6) {
	const session = { target, attempts };
	let active = true;
	return {
		startGuessSession: vi.fn(),
		getGuessSession: vi.fn(() => (active ? session : null)),
		endGuessSession: vi.fn(() => {
			active = false;
		}),
		getGuessBest: vi.fn(async () => null),
		recordGameResult: vi.fn(async () => undefined)
	} as never;
}

const json = (view: { toJSON(): unknown }) => JSON.stringify(view.toJSON());

describe('guess flow', () => {
	it('시작 화면에 숫자 입력 버튼이 있다', () => {
		expect(json(startGuessGame(fakeRecords(10), '987654321098765432', user))).toContain(gameId.encode('guessOpen'));
	});

	it('세션이 없으면 안내를 위해 no-session을 돌려준다', async () => {
		const records = fakeRecords(10);
		(records as { getGuessSession: () => null }).getGuessSession = () => null;
		expect((await playGuess(records, 'g', user, 5)).kind).toBe('no-session');
	});

	it('힌트에는 입력 버튼, 정답에는 새 게임 버튼이 붙는다', async () => {
		const records = fakeRecords(50);
		const hint = await playGuess(records, 'g', user, 10);
		expect(hint.kind === 'view' && json(hint.view)).toContain(gameId.encode('guessOpen'));
		const win = await playGuess(records, 'g', user, 50);
		expect(win.kind === 'view' && json(win.view)).toContain(gameId.encode('guessStart'));
	});

	it('기회를 다 쓰면 새 게임 버튼과 함께 끝난다', async () => {
		const records = fakeRecords(50, 1);
		const over = await playGuess(records, 'g', user, 10);
		expect(over.kind === 'view' && json(over.view)).toContain(gameId.encode('guessStart'));
	});
});

describe('dice reroll button', () => {
	it('굴림 식과 굴린 사람이 버튼 ID에 담기고 다시 읽힌다', () => {
		const view = diceResultView({ count: 20, sides: 1000, modifier: -100 }, [1], user);
		const id = /"custom_id":"([^"]+)"/.exec(json(view))![1]!;
		expect(id.length).toBeLessThanOrEqual(100);
		expect(gameId.decode(id)).toEqual({ action: 'diceAgain', count: 20, sides: 1000, modifier: 0, userId: user.id });
	});
});
