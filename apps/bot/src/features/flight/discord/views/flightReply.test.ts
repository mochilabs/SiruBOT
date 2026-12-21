import { describe, expect, it } from 'vitest';
import type { FlightStatus } from '@sirubot/utils';
import { MessageFlags } from 'discord.js';
import { flightReplyPayload } from './flightReply.ts';

const flight = { ident: 'OZ8707' } as FlightStatus;

describe('flightReplyPayload', () => {
	it('renders the flight card in a V2 container with the last update timestamp', () => {
		const payload = flightReplyPayload({ kind: 'ok', flight, card: Buffer.from('png'), updatedAt: new Date('2026-12-14T05:41:00Z') }, 'OZ8707');
		expect(payload.flags).toEqual([MessageFlags.IsComponentsV2]);
		expect(payload.files).toEqual([{ attachment: Buffer.from('png'), name: 'OZ8707.png' }]);
		const json = JSON.stringify(payload.components[0]!.toJSON());
		expect(json).toContain('attachment://OZ8707.png');
		expect(json).toContain('-# 마지막 업데이트 <t:1797226860:R>');
	});

	it('falls back to a V2 text container without files', () => {
		const notFound = flightReplyPayload({ kind: 'not_found' }, 'OZ8707');
		expect(notFound.files).toEqual([]);
		expect(JSON.stringify(notFound.components[0]!.toJSON())).toContain('OZ8707 편 정보를 찾지 못했어요.');

		const noCard = flightReplyPayload({ kind: 'ok', flight, card: null, updatedAt: new Date() }, 'OZ8707');
		expect(noCard.files).toEqual([]);
		expect(JSON.stringify(noCard.components[0]!.toJSON())).toContain('OZ8707 카드를 그리지 못했어요.');
	});
});
