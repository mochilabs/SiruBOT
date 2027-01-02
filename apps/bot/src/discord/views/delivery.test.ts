import type { DeliveryTrackResult } from '@sirubot/utils/delivery';
import { describe, expect, it } from 'vitest';
import { deliveryId } from '../customIds.ts';
import { deliveryResultView, maskTrackingNumber } from './delivery.ts';

const result: DeliveryTrackResult = {
	carrier: { id: 'kr.cjlogistics', name: 'CJ대한통운' },
	stateText: '배송출발',
	fromName: null,
	fromTime: null,
	toName: null,
	toTime: null,
	progresses: [
		{ time: '2026-12-22T19:05:00+09:00', statusText: '집화 처리', location: '부산 사상', description: null },
		{ time: '2026-12-23T00:12:00Z', statusText: '배송 출발', location: '서울 강남', description: null }
	]
};
const number = '641234568820';
const render = (data: DeliveryTrackResult, tracking = number) => {
	const json = deliveryResultView(data, tracking).toJSON();
	const text = json.components.flatMap((c) => ('content' in c ? [c.content] : [])).join('\n');
	const ids = [...JSON.stringify(json).matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);
	return { text, ids };
};

describe('deliveryResultView', () => {
	it('lists the newest progress first in Korean time', () => {
		const { text } = render(result);
		expect(text.indexOf('- 12월 23일 09:12, 배송 출발, 서울 강남')).toBeGreaterThan(0);
		expect(text.indexOf('- 12월 22일 19:05, 집화 처리, 부산 사상')).toBeGreaterThan(text.indexOf('12월 23일'));
	});

	describe('when times alone cannot order the list', () => {
		const step = (statusText: string, time: string | null) => ({ time, statusText, location: null, description: null });
		const order = (progresses: DeliveryTrackResult['progresses']) =>
			[...render({ ...result, progresses }).text.matchAll(/, (단계\d)$/gm)].map((match) => match[1]);
		const tied = [
			step('단계1', '2026-12-22T19:05:00+09:00'),
			step('단계2', '2026-12-23T09:12:00+09:00'),
			step('단계3', '2026-12-23T09:12:00+09:00')
		];
		const untimed = Array.from({ length: 8 }, (_, i) => step(`단계${i + 1}`, i === 3 ? null : `2026-12-2${i}T10:00:00+09:00`));

		it('puts the later of two events at the same minute first', () => {
			expect(order(tied)).toEqual(['단계3', '단계2', '단계1']);
			expect(order(tied.toReversed())).toEqual(['단계3', '단계2', '단계1']);
		});

		it('still shows the latest events when one time is missing', () => {
			const latest = ['단계8', '단계7', '단계6', '단계5', '단계4'];
			expect(order(untimed)).toEqual(latest);
			expect(order(untimed.toReversed())).toEqual(latest);
		});
	});

	it('reads times without an offset as Korean time and keeps unreadable ones as they are', () => {
		const at = (time: string) => render({ ...result, progresses: [{ time, statusText: '인수', location: null, description: null }] }).text;
		expect(at('2026-10-23 10:00')).toContain('10월 23일 10:00, 인수');
		expect(at('어제 저녁')).toContain('어제 저녁, 인수');
	});

	it('never writes the whole tracking number', () => {
		const { text } = render(result);
		expect(text).toContain('`6412…8820`');
		expect(text).not.toContain(number);
		expect(maskTrackingNumber('12345678')).toBe('12…78');
		expect(maskTrackingNumber('1234')).toBe('1…4');
		expect(maskTrackingNumber('12')).toBe('…');
	});

	it('refreshes the same parcel until it is delivered', () => {
		const { ids } = render(result);
		expect(ids).toHaveLength(1);
		expect(deliveryId.decode(ids[0]!)).toEqual({ action: 'refresh', carrier: 'kr.cjlogistics', number });
		expect(render({ ...result, stateText: '배송완료' }).ids).toEqual([]);
		expect(render({ ...result, stateText: '배달 완료' }).ids).toEqual([]);
	});

	it('leaves the button out when the number does not fit an id', () => {
		expect(render(result, '운송장').ids).toEqual([]);
		expect(render(result, '1'.repeat(45)).ids).toEqual([]);
	});
});
