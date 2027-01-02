import { describe, expect, it } from 'vitest';
import { emptyGiveawaySetup, type GiveawaySetupState } from '../../application/giveawaySetup.ts';
import type { GiveawayDetail } from '../../application/giveawayService.ts';
import { giveawayManageId, giveawaySetupId } from '../customIds.ts';
import { giveawayCloseConfirmation, giveawayDetailView, giveawayListView, giveawayRerollModal } from './giveawayManageView.ts';
import { giveawayConditionsView, giveawayDaysModal, giveawayDraftModal, giveawayDraftView } from './giveawaySetupView.ts';

const CHANNEL = '111111111111111111';
const at = new Date('2026-12-25T12:00:00Z');
const detail: GiveawayDetail = {
	id: 'g1',
	guildId: '1',
	channelId: CHANNEL,
	prize: '문화상품권',
	winnerCount: 1,
	endsAt: at,
	endedAt: null,
	conditions: [],
	status: 'running',
	entryCount: 37,
	winnerIds: [],
	createdBy: '2'
};
const summary = (id: string, status: 'running' | 'ended') => ({ id, prize: `상품 ${id}`, status, endsAt: at });

type Json = { custom_id?: string; label?: string; disabled?: boolean; components?: Json[] };
const rows = (view: { components: { toJSON(): unknown }[] }) =>
	((view.components[0]!.toJSON() as Json).components ?? []).filter((item) => item.components).map((item) => item.components!);
const text = (view: { components: { toJSON(): unknown }[] }) => JSON.stringify(view.components[0]!.toJSON());
const labels = (view: { components: { toJSON(): unknown }[] }) =>
	rows(view)
		.flat()
		.flatMap((item) => item.label ?? []);

describe('나눔 관리 화면', () => {
	it('목록은 진행 중과 최근 끝난 나눔을 함께 고르게 해요', () => {
		const view = giveawayListView([summary('a', 'running')], [summary('b', 'ended')]);
		expect(text(view)).toContain('진행 중 1개, 최근 끝난 나눔 1개');
		expect(text(view)).toContain('2026-12-25 21:00 마감');
		expect(labels(view)).toEqual(['새 나눔']);
	});

	it('나눔이 없으면 고르는 메뉴 없이 새 나눔만 보여요', () => {
		expect(rows(giveawayListView([], []))).toHaveLength(1);
	});

	it('상태에 맞는 버튼만 한 줄로 보여줘요', () => {
		expect(labels(giveawayDetailView(detail))).toEqual(['지금 마감', '목록으로']);
		expect(text(giveawayDetailView(detail))).toContain('나눔 취소');
		const ended = giveawayDetailView({ ...detail, status: 'ended', endedAt: at, winnerIds: ['222222222222222222'] });
		expect(labels(ended)).toEqual(['당첨자 다시 뽑기', '목록으로']);
		expect(text(ended)).toContain('<@222222222222222222>');
		expect(giveawayManageId.decode(rows(ended)[0]![0]!.custom_id!)).toEqual({ action: 'reroll', id: 'g1' });
	});

	it('마감 확인에 참여자와 뽑는 수를 보여줘요', () => {
		expect(giveawayCloseConfirmation(detail, 'end').body).toContain('참여자 37명 중 1명');
	});
});

describe('새 나눔 화면', () => {
	const ready = (over: Partial<GiveawaySetupState> = {}): GiveawaySetupState => ({
		...emptyGiveawaySetup(CHANNEL),
		prize: '선물',
		end: { kind: 'relative', ms: 3_600_000 },
		...over
	});

	it('상품과 마감이 있어야 시작할 수 있어요', () => {
		const start = (state: GiveawaySetupState) =>
			rows(giveawayDraftView(state))
				.flat()
				.find((item) => giveawaySetupId.decode(item.custom_id!)?.action === 'start')!;
		expect(start(emptyGiveawaySetup(CHANNEL)).disabled).toBe(true);
		expect(start(ready()).disabled).toBeFalsy();
	});

	it('역할을 둘 이상 골랐을 때만 모두 있어야 하는지 물어요', () => {
		expect(labels(giveawayConditionsView(ready()))).toEqual(['가입과 계정 일수', '나눔으로']);
		const several = ready({ requiredRoleIds: ['222222222222222222', '333333333333333333'] });
		expect(labels(giveawayConditionsView(several))[0]).toBe('모두 있어야 참여');
	});

	it('입력창은 디스코드 글자 제한을 지키고, 쓴 내용을 다시 채워요', () => {
		const formId = giveawaySetupId.encode('form', { formId: 'x' });
		const modal = JSON.stringify(giveawayDraftModal(formId, ready({ winnerCount: 3 })).toJSON());
		expect(modal).toContain('"value":"선물"');
		expect(modal).toContain('"value":"3"');
		expect(() => giveawayDaysModal(formId, ready()).toJSON()).not.toThrow();
		expect(() => giveawayRerollModal(formId, '가'.repeat(200)).toJSON()).not.toThrow();
	});
});
