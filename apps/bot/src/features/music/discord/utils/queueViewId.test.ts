import { describe, expect, it } from 'vitest';
import { clampQueuePage, decodeQueueButtonId, decodeQueueFormId, decodeQueueSelectId, queueViewId } from './queueViewId.ts';

const OWNER = '1234567890123456789';
const TOKEN = '123.0123456789abcdef';

describe('queueViewId', () => {
	it('round-trips every action', () => {
		expect(queueViewId.decode(queueViewId.encode('page', { ownerId: OWNER, page: 3 }))).toEqual({ action: 'page', ownerId: OWNER, page: 3 });
		expect(queueViewId.decode(queueViewId.encode('sel', { ownerId: OWNER, page: 1 }))).toEqual({ action: 'sel', ownerId: OWNER, page: 1 });
		expect(queueViewId.decode(queueViewId.encode('jump', { ownerId: OWNER, page: 2, token: TOKEN }))).toEqual({
			action: 'jump',
			ownerId: OWNER,
			page: 2,
			token: TOKEN
		});
		expect(queueViewId.decode(queueViewId.encode('rm', { ownerId: OWNER, page: 2, token: TOKEN }))).toEqual({
			action: 'rm',
			ownerId: OWNER,
			page: 2,
			token: TOKEN
		});
	});

	it('stays within the 100 character custom id limit for the worst case', () => {
		const worst = { ownerId: '9'.repeat(20), page: 9_999_999, token: `99999.${'f'.repeat(16)}` };
		for (const action of ['page', 'sel', 'jump', 'rm', 'mv', 'addForm', 'moveForm'] as const) {
			expect(queueViewId.encode(action, worst as never).length).toBeLessThanOrEqual(100);
		}
	});

	it.each([
		'',
		'queue:page:1234567890:2',
		'queue:page:indicator',
		'controller:v1:queue:remove:3.0123456789abcdef',
		'queue:v1:',
		'queue:v1:bogus:1:1',
		'queue:v1:page:abc:1',
		'queue:v1:page:1:abc',
		'queue:v2:page:1234567890123456789:1',
		`queue:v1:page:${OWNER}:-1`,
		`queue:v1:page:${OWNER}`,
		`queue:v1:page:${OWNER}:2:3`,
		`queue:v1:jump:${OWNER}:1`,
		`queue:v1:jump:${OWNER}:1:ZZ:`,
		`queue:v1:rm:${OWNER}:1:1.2:extra`
	])('rejects malformed or legacy id %j', (customId) => {
		expect(queueViewId.decode(customId)).toBeNull();
	});

	it('routes each id to exactly one of the button, select and form decoders', () => {
		const picked = { ownerId: OWNER, page: 1, token: TOKEN };
		const decoders = { button: decodeQueueButtonId, select: decodeQueueSelectId, form: decodeQueueFormId };
		for (const [action, kind] of [
			['page', 'button'],
			['rm', 'button'],
			['sel', 'select'],
			['mv', 'select'],
			['addForm', 'form'],
			['moveForm', 'form']
		] as const) {
			const id = queueViewId.encode(action, picked);
			const claimed = Object.entries(decoders).filter(([, decode]) => decode(id) !== null);
			expect(claimed.map(([name]) => name)).toEqual([kind]);
		}
	});

	it('clamps pages into range', () => {
		expect(clampQueuePage(0, 5)).toBe(1);
		expect(clampQueuePage(9, 3)).toBe(3);
		expect(clampQueuePage(2, 0)).toBe(1);
		expect(clampQueuePage(2, 5)).toBe(2);
	});
});
