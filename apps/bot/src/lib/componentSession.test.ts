import { EventEmitter } from 'node:events';
import { container } from '@sapphire/framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError } from './appError.ts';
import { createComponentSession } from './componentSession.ts';
import { SessionMessages } from './sessionMessages.ts';

class FakeCollector extends EventEmitter {
	ended = false;
	stop = vi.fn((reason?: string) => {
		if (this.ended) return;
		this.ended = true;
		this.emit('end', new Map(), reason ?? 'user');
	});
	constructor(readonly options: { filter: (i: never) => boolean; time: number; idle?: number; componentType?: number }) {
		super();
	}
	press(interaction: object) {
		if (this.ended || !this.options.filter(interaction as never)) return undefined;
		return this.listeners('collect')[0]!(interaction);
	}
}

function setup(options: Record<string, unknown>, messageId?: string) {
	let created!: FakeCollector;
	const source = {
		id: messageId,
		createMessageComponentCollector: vi.fn((o: FakeCollector['options']) => (created = new FakeCollector(o)))
	};
	const onCollect = vi.fn();
	const onTimeout = vi.fn();
	const session = createComponentSession(source as never, { time: 30_000, onCollect, onTimeout, filter: () => true, ...options } as never);
	return { session, collector: created, source, onCollect, onTimeout };
}

const press = (id: string, userId = 'owner') => ({ customId: id, user: { id: userId }, reply: vi.fn().mockResolvedValue(undefined) });

describe('createComponentSession', () => {
	it('시간·idle·componentType을 그대로 넘기고, 없는 옵션은 넘기지 않아요', () => {
		const a = setup({ time: 10, idle: 5, componentType: 2 });
		expect(a.collector.options).toMatchObject({ time: 10, idle: 5, componentType: 2 });
		const b = setup({});
		expect(Object.keys(b.collector.options).sort()).toEqual(['filter', 'time']);
	});

	it('filter를 통과한 입력만 onCollect로 가요', () => {
		const { collector, onCollect } = setup({ filter: (i: { customId: string }) => i.customId === 'ok' });
		collector.press(press('no'));
		collector.press(press('ok'));
		expect(onCollect).toHaveBeenCalledTimes(1);
		expect(onCollect.mock.calls[0]![0].customId).toBe('ok');
	});

	it('owner 옵션은 다른 사람을 걸러내고 ephemeral 안내를 보내요', () => {
		const { collector, onCollect } = setup({
			filter: undefined,
			owner: { userId: 'owner', accept: (i: { customId: string }) => i.customId === 'ok' }
		});
		const stranger = press('ok', 'stranger');
		expect(collector.press(stranger)).toBeUndefined();
		expect(stranger.reply).toHaveBeenCalledTimes(1);
		const outsideScope = press('other', 'owner');
		collector.press(outsideScope);
		expect(outsideScope.reply).not.toHaveBeenCalled();
		collector.press(press('ok', 'owner'));
		expect(onCollect).toHaveBeenCalledTimes(1);
	});

	it('여럿이 보는 화면이면 직접 열 수 있는 명령어도 알려요', () => {
		const { collector } = setup({ filter: undefined, owner: { userId: 'owner', command: '/날씨' } });
		const stranger = press('ok', 'stranger');
		collector.press(stranger);
		expect(JSON.stringify(stranger.reply.mock.calls[0]![0].components)).toContain(
			'이 화면은 연 사람만 누를 수 있어요. `/날씨`로 직접 열어 주세요.'
		);
	});

	it('핸들러가 예상한 이유로 거절하면 누른 사람에게 그 이유를 보여주고 오류로 남기지 않아요', async () => {
		const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
		const { collector } = setup({ logger, onCollect: () => Promise.reject(new AppError('conflict', '이미 지나간 곡이에요.')) });
		const component = press('a');
		collector.press(component);
		await vi.waitFor(() => expect(component.reply).toHaveBeenCalledOnce());
		expect(JSON.stringify(component.reply.mock.calls[0]![0].components)).toContain('이미 지나간 곡이에요.');
		expect(logger.error).not.toHaveBeenCalled();
	});

	it('settle은 한 번만 성공하고 사유와 함께 컬렉터를 멈추며 onTimeout은 부르지 않아요', () => {
		const { session, collector, onTimeout } = setup({});
		expect(session.settled).toBe(false);
		expect(session.settle('select')).toBe(true);
		expect(session.settle('cancel')).toBe(false);
		expect(collector.stop).toHaveBeenCalledTimes(1);
		expect(collector.stop).toHaveBeenCalledWith('select');
		expect(session.settled).toBe(true);
		expect(onTimeout).not.toHaveBeenCalled();
	});

	it('settle되지 않은 채 끝나면 onTimeout이 한 번만, 끝나는 순간 동기로 불려요', () => {
		const { session, collector, onTimeout } = setup({});
		collector.emit('end', new Map(), 'time');
		expect(onTimeout).toHaveBeenCalledTimes(1);
		expect(onTimeout).toHaveBeenCalledWith(session);
		expect(session.settled).toBe(true);
		expect(session.settle()).toBe(false);
	});

	it('onTimeout이 없어도 끝나면 settled가 돼요', () => {
		const { session, collector } = setup({ onTimeout: undefined });
		collector.emit('end', new Map(), 'time');
		expect(session.settled).toBe(true);
	});

	it('핸들러가 settle하지 않으면 여러 번 눌러도 계속 받아요 (여러 번 누르는 패널)', () => {
		const { collector, onCollect, onTimeout } = setup({});
		collector.press(press('a'));
		collector.press(press('b'));
		expect(onCollect).toHaveBeenCalledTimes(2);
		expect(onTimeout).not.toHaveBeenCalled();
	});

	it('핸들러가 거부하면 로거로 남기고 세션 상태는 그대로 둬요 (unhandled rejection 없음)', async () => {
		const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
		const boom = new Error('boom');
		const { session, collector, onTimeout } = setup({
			logger,
			onCollect: () => Promise.reject(boom)
		});
		collector.press(press('a'));
		await new Promise((resolve) => setImmediate(resolve));
		expect(logger.error).toHaveBeenCalledTimes(1);
		expect(logger.error.mock.calls[0]![1]).toBe(boom);
		expect(session.settled).toBe(false);
		collector.emit('end', new Map(), 'time');
		expect(onTimeout).toHaveBeenCalledTimes(1);
	});

	it('onTimeout이 거부해도 로거로 남겨요', async () => {
		const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
		const { collector } = setup({ logger, onTimeout: () => Promise.reject(new Error('late')) });
		collector.emit('end', new Map(), 'time');
		await new Promise((resolve) => setImmediate(resolve));
		expect(logger.error).toHaveBeenCalledTimes(1);
		expect(String(logger.error.mock.calls[0]![0])).toContain('onTimeout');
	});

	it('onCollect에서 settle하면 이후 시간 초과 처리는 건너뛰어요', () => {
		const { collector, onTimeout } = setup({
			onCollect: (_i: unknown, s: { settle: (r: string) => boolean }) => void s.settle('done')
		});
		collector.press(press('a'));
		expect(collector.ended).toBe(true);
		expect(onTimeout).not.toHaveBeenCalled();
	});
});

describe('버튼을 받는 메시지 기억', () => {
	const sessions = () => (container.sessionMessages = new SessionMessages());
	afterEach(() => Reflect.deleteProperty(container, 'sessionMessages'));

	it('시간이 지나 끝나면 잊어서, 그 뒤에 남은 버튼을 닫힌 화면으로 바꿀 수 있어요', () => {
		const messages = sessions();
		const { collector } = setup({}, 'm1');
		expect(messages.has('m1')).toBe(true);
		collector.emit('end', new Map(), 'time');
		expect(messages.has('m1')).toBe(false);
	});

	it('같은 메시지를 새 세션이 맡았으면 옛 세션이 끝나도 남겨 둬요', () => {
		const messages = sessions();
		const old = setup({}, 'm1');
		setup({}, 'm1');
		old.collector.emit('end', new Map(), 'time');
		expect(messages.has('m1')).toBe(true);
	});

	it('settle로 끝나면 다음 화면을 그리는 중이라 남겨 둬요', () => {
		const messages = sessions();
		setup({}, 'm1').session.settle('done');
		expect(messages.has('m1')).toBe(true);
	});
});
