import { describe, expect, it } from 'vitest';
import {
	emptyGiveawaySetup,
	missingSetupFields,
	parseSetupDays,
	parseSetupEnd,
	parseSetupPrize,
	parseSetupWinners,
	resolveSetupEnd,
	setupConditions,
	setupEndText
} from './giveawaySetup.ts';

const CHANNEL = '111111111111111111';

describe('giveaway setup state', () => {
	it('needs a prize and an end before starting', () => {
		const state = emptyGiveawaySetup(CHANNEL);
		expect(missingSetupFields(state)).toEqual(['상품', '마감']);
		state.prize = '기프티콘';
		state.end = { kind: 'relative', ms: 3_600_000 };
		expect(missingSetupFields(state)).toEqual([]);
	});

	it('resolves relative ends from the moment of starting', () => {
		const now = new Date('2026-01-01T00:00:00Z');
		expect(resolveSetupEnd({ kind: 'relative', ms: 3_600_000 }, now)).toEqual(new Date('2026-01-01T01:00:00Z'));
		const at = new Date('2026-02-01T00:00:00Z');
		expect(resolveSetupEnd({ kind: 'absolute', at }, now)).toBe(at);
		expect(resolveSetupEnd(null, now)).toBeNull();
	});

	it('accepts a duration or a KST time for the end', () => {
		expect(parseSetupEnd('1d12h')).toEqual({ ok: true, value: { kind: 'relative', ms: 36 * 3_600_000 } });
		const absolute = parseSetupEnd('2026-12-25 21:00');
		expect(absolute.ok && absolute.value.kind === 'absolute' && absolute.value.at.toISOString()).toBe('2026-12-25T12:00:00.000Z');
		expect(parseSetupEnd('내일').ok).toBe(false);
		expect(parseSetupEnd('2026-13-45 99:99').ok).toBe(false);
	});

	it('validates prize, winners and day inputs', () => {
		expect(parseSetupPrize('  선물  ')).toEqual({ ok: true, value: '선물' });
		expect(parseSetupPrize('   ').ok).toBe(false);
		expect(parseSetupWinners('3')).toEqual({ ok: true, value: 3 });
		expect(parseSetupWinners('')).toEqual({ ok: true, value: 1 });
		expect(parseSetupWinners('0').ok).toBe(false);
		expect(parseSetupWinners('abc').ok).toBe(false);
		expect(parseSetupDays('', '가입 일수')).toEqual({ ok: true, value: null });
		expect(parseSetupDays('30', '가입 일수')).toEqual({ ok: true, value: 30 });
		expect(parseSetupDays('-1', '가입 일수').ok).toBe(false);
	});

	it('builds conditions from the picked roles and days', () => {
		const state = {
			...emptyGiveawaySetup(CHANNEL),
			requiredRoleIds: ['222222222222222222'],
			blockedRoleIds: ['333333333333333333'],
			minJoinDays: 7
		};
		expect(setupConditions(state).map((c) => c.type)).toEqual(['requiredRoles', 'blockedRoles', 'minJoinDays']);
	});
});

describe('setupEndText', () => {
	it('메뉴로 못 고르는 마감만 입력창에 다시 채워요', () => {
		expect(setupEndText(null)).toBeNull();
		expect(setupEndText({ kind: 'relative', ms: 3_600_000 })).toBeNull();
		for (const text of ['90분', '2026-12-25 21:00']) {
			const end = parseSetupEnd(text);
			expect(end.ok && setupEndText(end.value)).toBe(text);
		}
	});
});
