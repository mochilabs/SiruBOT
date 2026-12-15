import { describe, expect, it } from 'vitest';
import type { FlightStatus } from '@sirubot/utils';
import { flightReplyPayload } from './flightReply.ts';

const flight = { ident: 'OZ8707' } as FlightStatus;

describe('flightReplyPayload', () => {
	it('puts the last update time above the card', () => {
		const payload = flightReplyPayload({ kind: 'ok', flight, card: Buffer.from('png'), updatedAt: new Date('2026-12-14T05:41:00Z') }, 'OZ8707');
		expect(payload.content).toBe('-# 마지막 업데이트 <t:1797226860:R>');
		expect(payload.files).toEqual([{ attachment: Buffer.from('png'), name: 'OZ8707.png' }]);
	});

	it('falls back to text without files', () => {
		expect(flightReplyPayload({ kind: 'not_found' }, 'OZ8707')).toEqual({ content: 'OZ8707 편 정보를 찾지 못했어요.', files: [] });
		expect(flightReplyPayload({ kind: 'ok', flight, card: null, updatedAt: new Date() }, 'OZ8707').content).toBe(
			'OZ8707 카드를 그리지 못했어요.'
		);
	});
});
