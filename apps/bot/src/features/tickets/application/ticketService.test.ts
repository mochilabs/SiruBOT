import { gunzipSync } from 'node:zlib';
import { ChannelType, OverwriteType } from 'discord.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PrismaClient } from '@sirubot/prisma';
import { STOPPABLES_TIMEOUT_MS } from '../../../lib/lifecycle.ts';
import { createTicketService } from './ticketService.ts';
import { MAX_TRANSCRIPT_MESSAGES, type TranscriptFile, type UploadObject } from './ticketTranscript.ts';

const makeService = (db: unknown = {}) =>
	createTicketService({
		db: db as PrismaClient,
		logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
		messages: { panel: vi.fn(), welcome: vi.fn(), notice: vi.fn() },
		uploadObject: vi.fn(async () => null),
		isArchiveConfigured: () => true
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
		// Only the stop() shutdown timeout timer remains while inFlight finishes.
		expect(vi.getTimerCount()).toBe(1);
		await Promise.resolve();
		expect(stopped).toBe(false);

		releaseInFlight();
		await stopPromise;
		expect(stopped).toBe(true);
		expect(vi.getTimerCount()).toBe(0);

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
			ticket: { findUnique: vi.fn(async () => ({ guildId: 'g1', status: 'open', ownerId: 'owner-1' })) },
			ticketConfig: { findUnique: vi.fn(async () => ({ supportRoleIds: [] })) }
		};
		const operator = { id: 'owner-1', permissions: { has: () => false }, roles: { cache: new Map() } };
		return { service: makeService(db), guild, operator, permissionOverwrites };
	}

	it('봇은 제외할 수 없어요', async () => {
		const { service, guild, operator, permissionOverwrites } = setup();
		const result = await service.modifyMemberAccess(guild as never, 'c1', 'bot-1', 'remove', operator as never);
		expect(result).toEqual({ ok: false, reason: '시루는 티켓에서 뺄 수 없어요.' });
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

describe('TicketService 마감과 대화 기록', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	function setup(options: { messageCount?: number; upload?: 'ok' | 'fail'; archive?: boolean } = {}) {
		const total = options.messageCount ?? 3;
		const message = (n: number) => ({
			id: String(n),
			author: { id: 'u', tag: 'u', bot: false },
			createdAt: new Date(0),
			content: `m${n}`,
			editedAt: null,
			attachments: new Map()
		});
		const fetch = vi.fn(async ({ limit, before }: { limit: number; before?: string }) => {
			const top = before ? Number(before) - 1 : total;
			const page = Array.from({ length: Math.max(0, Math.min(limit, top)) }, (_, i) => message(top - i));
			return { size: page.length, values: () => page, last: () => page.at(-1) };
		});
		const overwrites = new Map([
			['owner-1', { id: 'owner-1', type: OverwriteType.Member }],
			['bot-1', { id: 'bot-1', type: OverwriteType.Member }],
			['staff-role', { id: 'staff-role', type: OverwriteType.Role }]
		]);
		const channel = {
			id: 'c1',
			type: ChannelType.GuildText,
			isTextBased: () => true,
			messages: { fetch },
			send: vi.fn(async () => undefined),
			delete: vi.fn(async () => undefined),
			permissionOverwrites: { cache: overwrites, delete: vi.fn(async () => undefined) }
		};
		const ticket = {
			id: 't1',
			guildId: 'g1',
			channelId: 'c1',
			ticketNumber: 1,
			ownerId: 'owner-1',
			status: 'open',
			closedById: 'owner-1',
			closeReason: null,
			createdAt: new Date(0)
		};
		const db = {
			ticket: {
				findUnique: vi.fn(async () => ticket),
				findMany: vi.fn(async () => [{ ...ticket, status: 'closed' }]),
				findUniqueOrThrow: vi.fn(async () => ({ ...ticket, status: 'closed' })),
				updateMany: vi.fn(async () => ({ count: 1 })),
				update: vi.fn(async () => ticket)
			},
			ticketConfig: { findUnique: vi.fn(async () => ({ supportRoleIds: [] })) }
		};
		const uploadObject = vi.fn<UploadObject>(async (_bucket, key) => (options.upload === 'fail' ? null : { key, url: null }));
		const service = createTicketService({
			db: db as unknown as PrismaClient,
			logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
			messages: { panel: vi.fn(), welcome: vi.fn(), notice: vi.fn() },
			uploadObject,
			isArchiveConfigured: () => options.archive ?? true
		});
		const guild = { id: 'g1', client: { user: { id: 'bot-1' } }, channels: { cache: new Map([['c1', channel]]) } };
		const member = { id: 'owner-1', permissions: { has: () => false }, roles: { cache: new Map() } };
		const close = async () => {
			const result = await service.closeTicket(guild as never, 'c1', member as never);
			await service.stop();
			return result;
		};
		const savedFile = () => JSON.parse(gunzipSync(uploadObject.mock.calls[0]![2]).toString()) as TranscriptFile;
		const resume = async () => {
			await service.resumeInterruptedCloses(new Map([['g1', guild]]) as never);
			await service.stop();
		};
		return { close, resume, service, guild, member, overwrites, channel, db, uploadObject, savedFile };
	}

	it('기록을 저장한 뒤에만 채널을 지워요', async () => {
		const { close, channel, db } = setup();
		expect((await close()).ok).toBe(true);
		expect(db.ticket.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ transcriptKey: 'g1/t1.json.gz' }) }));
		expect(channel.delete).toHaveBeenCalledOnce();
	});

	it('재시작으로 끊긴 마감을 이어서 기록을 저장하고 채널을 지워요', async () => {
		const { resume, channel, db, uploadObject } = setup();
		await resume();
		expect(db.ticket.findMany).toHaveBeenCalledWith({ where: { status: 'closed', closedAt: { gte: expect.any(Date) } } });
		expect(uploadObject).toHaveBeenCalledOnce();
		expect(channel.delete).toHaveBeenCalledOnce();
	});

	it('일부러 남겨 둔 채널(신청자 접근이 이미 닫힘)은 다시 건드리지 않아요', async () => {
		const { resume, overwrites, channel, uploadObject } = setup();
		overwrites.delete('owner-1');
		await resume();
		expect(uploadObject).not.toHaveBeenCalled();
		expect(channel.delete).not.toHaveBeenCalled();
	});

	it('지금 마감하고 있는 채널은 두 번 저장하지 않아요', async () => {
		const { service, guild, member, uploadObject, channel } = setup();
		await service.closeTicket(guild as never, 'c1', member as never);
		await service.resumeInterruptedCloses(new Map([['g1', guild]]) as never);
		await service.stop();
		expect(uploadObject).toHaveBeenCalledOnce();
		expect(channel.delete).toHaveBeenCalledOnce();
	});

	it('저장에 실패하면 채널을 남기고 신청자의 접근만 닫아요', async () => {
		const { close, channel } = setup({ upload: 'fail' });
		expect((await close()).ok).toBe(true);
		expect(channel.delete).not.toHaveBeenCalled();
		expect(channel.permissionOverwrites.delete.mock.calls.map((call: unknown[]) => call[0])).toEqual(['owner-1']);
	});

	it('500개가 넘는 대화도 시간순으로 모두 저장해요', async () => {
		const { close, channel, savedFile } = setup({ messageCount: 1_234 });
		await close();
		const file = savedFile();
		expect(file).toMatchObject({ messageCount: 1_234, truncated: false });
		expect(file.messages.at(0)?.content).toBe('m1');
		expect(file.messages.at(-1)?.content).toBe('m1234');
		expect(channel.delete).toHaveBeenCalledOnce();
	});

	it.each([
		{ messageCount: MAX_TRANSCRIPT_MESSAGES, deleted: 1 },
		{ messageCount: MAX_TRANSCRIPT_MESSAGES + 1, deleted: 0 }
	])('상한을 넘은 대화($messageCount개)는 일부만 저장되므로 채널을 남겨요', async ({ messageCount, deleted }) => {
		const { close, channel, savedFile } = setup({ messageCount });
		await close();
		expect(savedFile().truncated).toBe(deleted === 0);
		expect(channel.delete).toHaveBeenCalledTimes(deleted);
	});

	it('기록 저장소가 없는 배포에서는 바로 지워요', async () => {
		const { close, channel, uploadObject } = setup({ archive: false });
		await close();
		expect(uploadObject).not.toHaveBeenCalled();
		expect(channel.delete).toHaveBeenCalledOnce();
	});

	it('다른 서버의 티켓은 닫을 수 없어요', async () => {
		const { service, guild, member, db } = setup();
		db.ticket.findUnique.mockResolvedValue({
			id: 't-other',
			guildId: 'other-guild',
			channelId: 'c1',
			ticketNumber: 1,
			ownerId: 'owner-1',
			status: 'open',
			closedById: 'owner-1',
			closeReason: null,
			createdAt: new Date(0)
		});
		const result = await service.closeTicket(guild as never, 'c1', member as never);
		expect(result.ok).toBe(false);
		expect(db.ticket.updateMany).not.toHaveBeenCalled();
	});

	it('채널 캐시에 없어도 fetch 폴백으로 마감 아카이브를 진행해요', async () => {
		const { service, guild, member, channel } = setup();
		const fetchingGuild = {
			...guild,
			channels: { cache: new Map(), fetch: vi.fn(async () => channel) }
		};
		await service.closeTicket(fetchingGuild as never, 'c1', member as never);
		await service.stop();
		expect(fetchingGuild.channels.fetch).toHaveBeenCalledWith('c1');
		expect(channel.delete).toHaveBeenCalledOnce();
	});

	it('stop()은 진행 중인 마감이 끝날 때까지 기다려요', async () => {
		const { service, guild, member, db, channel } = setup({ archive: false });
		let release!: () => void;
		db.ticket.updateMany.mockImplementation(() => new Promise<{ count: number }>((resolve) => (release = () => resolve({ count: 1 }))));
		const closing = service.closeTicket(guild as never, 'c1', member as never);
		await vi.advanceTimersByTimeAsync(0);
		let stopped = false;
		const stopping = service.stop().then(() => (stopped = true));
		await vi.advanceTimersByTimeAsync(0);
		expect(stopped).toBe(false);
		release();
		await stopping;
		expect((await closing).ok).toBe(true);
		expect(channel.delete).toHaveBeenCalledOnce();
	});

	it('stop() 뒤에는 티켓을 만들거나 닫거나 패널을 올리지 않아요', async () => {
		const { service, guild, member, db } = setup();
		await service.stop();
		expect((await service.createTicket(guild as never, member as never)).ok).toBe(false);
		expect((await service.closeTicket(guild as never, 'c1', member as never)).ok).toBe(false);
		await expect(service.postPanel(guild as never)).rejects.toThrow('다시 시작');
		expect(db.ticket.updateMany).not.toHaveBeenCalled();
	});

	it('남기는 채널은 신청자의 접근을 마지막에 닫아, 중간에 끊겨도 다시 이어서 닫아요', async () => {
		const { close, channel, overwrites } = setup({ upload: 'fail' });
		overwrites.set('invited', { id: 'invited', type: OverwriteType.Member });
		await close();
		expect(channel.permissionOverwrites.delete.mock.calls.map((call: unknown[]) => call[0])).toEqual(['invited', 'owner-1']);
	});

	it('stop()은 멈추지 않는 작업이 있어도 타임아웃 후 종료해요', async () => {
		const service = makeService();
		service.scheduleChannelDelete('stuck', () => new Promise<void>(() => undefined));
		const stopPromise = service.stop();
		await vi.advanceTimersByTimeAsync(STOPPABLES_TIMEOUT_MS);
		await stopPromise;
	});

	it('줄바꿈이 많은 문의 내용도 > 접두사 포함 2000자 안으로 잘라 전송해요', async () => {
		const send = vi.fn(async () => undefined);
		const channel = { id: 'c1', send };
		const guild = {
			id: 'g1',
			roles: { everyone: { id: 'everyone' }, cache: new Map() },
			client: { user: { id: 'bot-1' } },
			channels: { create: vi.fn(async () => channel) }
		};
		const db = {
			ticketConfig: {
				findUnique: vi.fn(async () => ({
					enabled: true,
					maxOpenPerUser: 5,
					supportRoleIds: [],
					categoryId: null,
					ticketCounter: 0
				})),
				update: vi.fn(async () => ({ ticketCounter: 1 }))
			},
			ticket: {
				count: vi.fn(async () => 0),
				create: vi.fn(async ({ data }: { data: object }) => ({ id: 't1', ...data }))
			}
		};
		const service = makeService(db);
		const member = { id: 'u1', permissions: { has: () => false }, roles: { cache: new Map() } };
		const topic = Array.from({ length: 500 }, () => 'a').join('\n');
		const result = await service.createTicket(guild as never, member as never, topic);
		expect(result.ok).toBe(true);
		const topicCall = send.mock.calls.at(-1) as unknown as [{ content: string }];
		expect(topicCall[0].content.length).toBeLessThanOrEqual(2000);
	});
});
