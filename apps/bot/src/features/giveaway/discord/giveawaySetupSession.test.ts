import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ session: vi.fn(), showList: vi.fn(), start: vi.fn() }));
vi.mock('../../../lib/componentSession.ts', () => ({ createComponentSession: mocks.session }));
vi.mock('./giveawayPanel.ts', () => ({ showGiveawayList: mocks.showList }));
vi.mock('@sapphire/framework', () => ({ container: { logger: {}, giveaways: { start: mocks.start } } }));

import { emptyGiveawaySetup } from '../application/giveawaySetup.ts';
import { giveawaySetupId } from './customIds.ts';
import { openGiveawayDraft } from './giveawaySetupSession.ts';

const CHANNEL = '111111111111111111';

function form(values: Record<string, string>) {
	return {
		guildId: 'guild',
		user: { id: 'user' },
		memberPermissions: { has: () => true },
		reply: vi.fn(),
		deferUpdate: vi.fn(),
		editReply: vi.fn(async (_payload: { components: unknown[] }) => ({ id: 'message' })),
		fields: { getTextInputValue: (id: string) => values[id] ?? '', getStringSelectValues: () => [] }
	};
}

type Form = ReturnType<typeof form>;
const shown = (surface: Form) => JSON.stringify(surface.editReply.mock.lastCall![0].components);

/** 초안을 열고 입력창 버튼을 누른 뒤, `submit`을 부를 때까지 제출을 미뤄요. */
async function openAndPress(action: 'edit' | 'days', submitted: Form) {
	const surface = form({});
	await openGiveawayDraft(surface as never, { ...emptyGiveawaySetup(CHANNEL), prize: '커피', end: { kind: 'relative', ms: 3_600_000 } });
	const options = mocks.session.mock.lastCall![1];
	let submit!: () => void;
	const component = {
		customId: giveawaySetupId.encode(action),
		user: { id: 'user' },
		memberPermissions: { has: () => true },
		reply: vi.fn(),
		showModal: vi.fn(),
		awaitModalSubmit: () => new Promise((resolve) => (submit = () => resolve(submitted)))
	};
	const session = { settled: false, settle: vi.fn() };
	const done = options.onCollect(component, session) as Promise<void>;
	await vi.waitFor(() => expect(submit).toBeTypeOf('function'));
	const finish = async () => {
		submit();
		await done;
	};
	return { surface, session, options, finish };
}

const edited = () => form({ prize: '새 상품', winners: '2', end: '30분' });

describe('나눔 초안의 입력창', () => {
	beforeEach(() => vi.clearAllMocks());

	it('화면이 열려 있으면 같은 세션에서 고친 내용을 보여줘요', async () => {
		const submitted = edited();
		const { finish } = await openAndPress('edit', submitted);
		await finish();
		expect(shown(submitted)).toContain('새 상품');
		expect(mocks.session).toHaveBeenCalledOnce();
	});

	it.each([
		['edit', edited, '새 상품'],
		['days', () => form({ joinDays: '7' }), '7일']
	] as const)('%s 입력창을 쓰는 사이 화면이 닫혔으면 쓴 내용으로 새 세션을 열어요', async (action, build, text) => {
		const submitted = build();
		const { surface, session, options, finish } = await openAndPress(action, submitted);
		session.settled = true;
		await options.onTimeout();
		expect(shown(surface)).toContain('reopen:v1:open:giveaway');

		await finish();
		expect(shown(submitted)).toContain(text);
		expect(shown(submitted)).toContain(giveawaySetupId.encode('start'));
		expect(mocks.session).toHaveBeenCalledTimes(2);
	});

	it('이미 시작했거나 취소한 나눔은 늦게 낸 입력창이 되살리지 않아요', async () => {
		const submitted = edited();
		const { session, finish } = await openAndPress('edit', submitted);
		session.settled = true;
		await finish();
		expect(submitted.deferUpdate).toHaveBeenCalledOnce();
		expect(submitted.editReply).not.toHaveBeenCalled();
		expect(mocks.session).toHaveBeenCalledOnce();
	});
});

describe('나눔 시작', () => {
	it('저장하는 동안 [시작]을 또 눌러도 나눔은 하나만 열려요', async () => {
		vi.clearAllMocks();
		let save!: () => void;
		mocks.start.mockImplementation(() => new Promise<void>((resolve) => (save = resolve)));
		await openGiveawayDraft(form({}) as never, { ...emptyGiveawaySetup(CHANNEL), prize: '커피', end: { kind: 'relative', ms: 3_600_000 } });
		const { onCollect } = mocks.session.mock.lastCall![1];
		const press = () => ({ ...form({}), customId: giveawaySetupId.encode('start') });
		const session = { settled: false, settle: vi.fn() };
		const first = onCollect(press(), session);
		await vi.waitFor(() => expect(mocks.start).toHaveBeenCalledOnce());
		await onCollect(press(), session);
		save();
		await first;
		expect(mocks.start).toHaveBeenCalledOnce();
		expect(session.settle).toHaveBeenCalledExactlyOnceWith('started');
	});
});
