import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../lib/appError.ts';
import type { ScheduledMessageEntry } from '../application/scheduledMessageService.ts';

const mocks = vi.hoisted(() => ({
	confirm: vi.fn(),
	session: vi.fn(),
	scheduledMessages: { list: vi.fn(), create: vi.fn() }
}));
vi.mock('../../../lib/confirmation.ts', () => ({ confirmInFollowUp: mocks.confirm }));
vi.mock('../../../lib/componentSession.ts', () => ({ createComponentSession: mocks.session }));
vi.mock('@sapphire/framework', () => ({ container: { scheduledMessages: mocks.scheduledMessages, logger: {} } }));

import { createAnnouncement, emptyAnnouncement } from './announcePanel.ts';
import { announcementModal, scheduledMessageDetailView, scheduledMessageListView } from './views/scheduledMessageViews.ts';

const CHANNEL = '111111111111111111';
const entry: ScheduledMessageEntry = {
	seriesId: 's1',
	channelId: CHANNEL,
	content: '메리 크리스마스!',
	runAt: new Date('2026-12-25T00:00:00Z'),
	status: 'pending',
	lastError: null,
	createdBy: '1'
};

function form(over: { when?: string; content?: string } = {}) {
	const values: Record<string, string> = { when: over.when ?? '2026-12-25 09:00', content: over.content ?? '안녕' };
	const submitted = {
		guildId: 'guild',
		user: { id: 'user' },
		memberPermissions: { has: () => true },
		reply: vi.fn(),
		deferUpdate: vi.fn(),
		editReply: vi.fn(async (_payload: { components: unknown[] }) => ({})),
		fetchReply: vi.fn(async () => ({ components: [] as unknown[] })),
		fields: {
			getTextInputValue: (id: string) => values[id],
			getRadioGroup: () => 'none',
			getSelectedChannels: () => ({ first: () => ({ id: CHANNEL }) })
		}
	};
	const from = {
		user: { id: 'user' },
		memberPermissions: { has: () => true },
		reply: vi.fn(),
		showModal: vi.fn(),
		awaitModalSubmit: vi.fn(async () => submitted)
	};
	return { submitted, from };
}
const shown = (surface: { editReply: ReturnType<typeof vi.fn> }) => JSON.stringify(surface.editReply.mock.lastCall![0].components[0].toJSON());

describe('새 공지', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.scheduledMessages.create.mockResolvedValue(entry);
		mocks.scheduledMessages.list.mockResolvedValue([entry]);
	});

	it('멘션이 없으면 묻지 않고 예약해요', async () => {
		const { from, submitted } = form();
		await createAnnouncement(from as never, emptyAnnouncement());
		expect(mocks.confirm).not.toHaveBeenCalled();
		expect(mocks.scheduledMessages.create).toHaveBeenCalledWith(
			expect.objectContaining({ channelId: CHANNEL, runAt: entry.runAt, repeat: 'none' })
		);
		expect(shown(submitted)).toContain('한 번 보낼게요');
	});

	it('멘션이 있으면 확인하고, 취소하면 예약하지 않아요', async () => {
		mocks.confirm.mockResolvedValue({ confirmed: false, reason: 'cancelled' });
		await createAnnouncement(form({ content: '<@&222222222222222222> 모여요' }).from as never, emptyAnnouncement());
		expect(mocks.confirm).toHaveBeenCalledOnce();
		expect(mocks.scheduledMessages.create).not.toHaveBeenCalled();
	});

	it.each([
		['시각이 틀리면', { when: '내일 9시' }, undefined, '2026-12-25 09:00'],
		['서비스가 거절하면', {}, new AppError('conflict', '너무 자주 보내요.'), '너무 자주 보내요']
	])('%s 쓴 내용을 채워 다시 열 수 있어요', async (_name, over, refusal, message) => {
		if (refusal) mocks.scheduledMessages.create.mockRejectedValue(refusal);
		const { from, submitted } = form({ ...over, content: '남겨 둘 글' });
		await createAnnouncement(from as never, emptyAnnouncement());
		expect(shown(submitted)).toContain(message);

		const again = form();
		await mocks.session.mock.lastCall![1].onCollect(again.from);
		expect(JSON.stringify(again.from.showModal.mock.calls[0]![0].toJSON())).toContain('남겨 둘 글');
	});

	it('[다시 쓰기] 화면이 그대로면 닫고, 그사이 다른 화면으로 갔으면 건드리지 않아요', async () => {
		const { from, submitted } = form({ when: '내일 9시' });
		await createAnnouncement(from as never, emptyAnnouncement());
		const { onTimeout } = mocks.session.mock.lastCall![1];
		const problem = submitted.editReply.mock.lastCall!;

		submitted.fetchReply.mockResolvedValue({ components: [] });
		await onTimeout();
		expect(submitted.editReply).toHaveBeenCalledOnce();

		submitted.fetchReply.mockResolvedValue(problem[0]);
		await onTimeout();
		expect(shown(submitted)).toContain('reopen:v1:open:announce');
	});
});

describe('예약 공지 화면', () => {
	it('비어 있으면 새 공지 버튼만 보여요', () => {
		const json = JSON.stringify(scheduledMessageListView([]).components[0]!.toJSON());
		expect(json).toContain('예약된 메시지가 없어요');
		expect(json).not.toContain('예약을 골라요');
	});

	it('실패한 예약은 이유를, 긴 글은 잘라서 보여줘요', () => {
		const failed = { ...entry, status: 'failed' as const, lastError: '권한 없음', content: '가'.repeat(2000) };
		const json = JSON.stringify(scheduledMessageDetailView(failed).components[0]!.toJSON());
		expect(json).toContain('권한 없음');
		expect(json.length).toBeLessThan(4000);
		expect(() => scheduledMessageListView(Array.from({ length: 100 }, () => failed)).components[0]!.toJSON()).not.toThrow();
	});

	it('입력창은 디스코드 글자 제한을 지켜요', () => {
		expect(() =>
			announcementModal('f', { channelId: CHANNEL, when: '2026-12-25 09:00', content: '글', repeat: 'weekly' }).toJSON()
		).not.toThrow();
	});
});
