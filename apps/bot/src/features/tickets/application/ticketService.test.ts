import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PrismaClient } from '@sirubot/prisma';
import { createTicketService } from './ticketService.ts';

const makeService = (db: unknown = {}) =>
	createTicketService({
		db: db as PrismaClient,
		logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
		messages: { panel: vi.fn(), welcome: vi.fn(), notice: vi.fn() },
		uploadObject: vi.fn(async () => null)
	});

describe('TicketService 채널 정리 예약', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('유예 5초 뒤에 예약한 삭제를 실행해요', async () => {
		const service = makeService();
		const run = vi.fn(async () => undefined);
		service.scheduleChannelDelete('c1', run);
		await vi.advanceTimersByTimeAsync(4_999);
		expect(run).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(run).toHaveBeenCalledTimes(1);
	});

	it('stop()은 남은 삭제를 기다리지 않고 지금 한 번만 실행하고, 이미 실행 중인 삭제도 기다려요', async () => {
		const service = makeService();
		const first = vi.fn(async () => undefined);
		const second = vi.fn(async () => undefined);
		let releaseInFlight!: () => void;
		const inFlight = vi.fn(() => new Promise<void>((resolve) => (releaseInFlight = resolve)));
		service.scheduleChannelDelete('c0', inFlight);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(inFlight).toHaveBeenCalledTimes(1);

		service.scheduleChannelDelete('c1', first);
		service.scheduleChannelDelete('c1', second);

		let stopped = false;
		const stopPromise = service.stop().then(() => {
			stopped = true;
		});
		expect(first).not.toHaveBeenCalled();
		expect(second).toHaveBeenCalledTimes(1);
		expect(vi.getTimerCount()).toBe(0);
		await Promise.resolve();
		expect(stopped).toBe(false);

		releaseInFlight();
		await stopPromise;
		expect(stopped).toBe(true);

		await vi.advanceTimersByTimeAsync(10_000);
		expect(second).toHaveBeenCalledTimes(1);
	});

	it('stop() 뒤에 마감된 티켓은 타이머 없이 바로 지워요', async () => {
		const service = makeService();
		await service.stop();
		const run = vi.fn(async () => undefined);
		service.scheduleChannelDelete('c3', run);
		expect(run).toHaveBeenCalledTimes(1);
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe('TicketService 참여자 제외 가드', () => {
	function setup() {
		const permissionOverwrites = { delete: vi.fn(), edit: vi.fn() };
		const channel = { permissionOverwrites, send: vi.fn() };
		const guild = {
			id: 'g1',
			client: { user: { id: 'bot-1' } },
			channels: { cache: new Map([['c1', channel]]) }
		};
		const db = {
			ticket: { findUnique: vi.fn(async () => ({ status: 'open', ownerId: 'owner-1' })) },
			ticketConfig: { findUnique: vi.fn(async () => ({ supportRoleIds: [] })) }
		};
		const operator = { id: 'owner-1', permissions: { has: () => false }, roles: { cache: new Map() } };
		return { service: makeService(db), guild, operator, permissionOverwrites };
	}

	it('봇은 제외할 수 없어요', async () => {
		const { service, guild, operator, permissionOverwrites } = setup();
		const result = await service.modifyMemberAccess(guild as never, 'c1', 'bot-1', 'remove', operator as never);
		expect(result).toEqual({ ok: false, reason: '시루는 티켓에서 제외할 수 없어요.' });
		expect(permissionOverwrites.delete).not.toHaveBeenCalled();
	});

	it('신청자는 제외할 수 없어요', async () => {
		const { service, guild, operator, permissionOverwrites } = setup();
		const result = await service.modifyMemberAccess(guild as never, 'c1', 'owner-1', 'remove', operator as never);
		expect(result.ok).toBe(false);
		expect(permissionOverwrites.delete).not.toHaveBeenCalled();
	});

	it('다른 참여자는 제외할 수 있어요', async () => {
		const { service, guild, operator, permissionOverwrites } = setup();
		const result = await service.modifyMemberAccess(guild as never, 'c1', 'user-2', 'remove', operator as never);
		expect(result).toEqual({ ok: true });
		expect(permissionOverwrites.delete).toHaveBeenCalledWith('user-2');
	});
});
