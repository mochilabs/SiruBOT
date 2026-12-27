import { MessageFlags, MessageFlagsBitField } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { profileId } from '../../../lib/screenIds.ts';
import { ScreenTurns } from '../../../lib/screenTurns.ts';

const mocks = vi.hoisted(() => ({
	container: {
		guildService: { getGuild: vi.fn() },
		attendance: { hasCheckedIn: vi.fn(), checkIn: vi.fn(), monthOf: vi.fn(), ranking: vi.fn() },
		screenTurns: null as unknown
	}
}));
vi.mock('@sapphire/framework', () => ({
	container: mocks.container,
	UserError: class extends Error {},
	InteractionHandler: class {
		some = (value?: unknown) => ({ isSome: () => true, unwrap: () => value });
		none = () => ({ isSome: () => false });
	},
	InteractionHandlerTypes: { Button: 'button' }
}));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));

import { openCheckin } from './checkinCard.ts';
import { checkinId, fortuneId } from './customIds.ts';
import { CheckinScreensHandler } from './interaction-handlers/checkinScreens.ts';

const ME = '111111111111111111';
const EPHEMERAL = { flags: [MessageFlags.Ephemeral] };
const { attendance, guildService } = mocks.container;
const handler = new CheckinScreensHandler({} as never, {} as never);

const surface = (flags = 0) => ({
	user: { id: ME },
	guildId: 'guild',
	guild: { members: { cache: new Map(), fetch: vi.fn(async () => new Map([[ME, { displayName: '*민지*' }]])) } },
	message: { id: 'message', flags: new MessageFlagsBitField(flags) },
	deferReply: vi.fn(),
	deferUpdate: vi.fn(),
	editReply: vi.fn(),
	followUp: vi.fn()
});
const shown = (send: ReturnType<typeof vi.fn>) => JSON.stringify(send.mock.lastCall![0].components[0].toJSON());

/** 화면에 그린 버튼의 ID가 핸들러까지 이어지는지도 함께 봐요. */
async function press(customId: string, flags = 0) {
	const interaction = surface(flags);
	const parsed = handler.parse({ customId } as never) as unknown as { unwrap(): never };
	await handler.run(interaction as never, parsed.unwrap());
	return interaction;
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.container.screenTurns = new ScreenTurns();
	guildService.getGuild.mockResolvedValue({ disabledModules: [] });
	attendance.hasCheckedIn.mockResolvedValue(false);
	attendance.checkIn.mockResolvedValue({ alreadyCheckedIn: false, streak: 12, previousBest: 11 });
	attendance.monthOf.mockResolvedValue({ year: 2026, month: 11, days: [1], hasEarlier: false, isCurrent: true, lastDay: 27, streak: 1, best: 9 });
	attendance.ranking.mockResolvedValue({ top: [], me: null });
});

describe('/출석', () => {
	it('결과를 채널에 올리고 멘션 알림은 보내지 않아요', async () => {
		const interaction = surface();
		await openCheckin(interaction as never);
		expect(interaction.deferReply).toHaveBeenCalledWith({});
		expect(shown(interaction.editReply)).toContain('12일 연속 출석!');
		expect(shown(interaction.editReply)).toContain('30일 배지까지 18일 남았어요');
		expect(interaction.editReply.mock.lastCall![0].allowedMentions).toEqual({ parse: [] });
	});

	it('이미 출석했으면 나만 보게 알려요', async () => {
		attendance.hasCheckedIn.mockResolvedValue(true);
		attendance.checkIn.mockResolvedValue({ alreadyCheckedIn: true, streak: 12, previousBest: 12 });
		const interaction = surface();
		await openCheckin(interaction as never);
		expect(interaction.deferReply).toHaveBeenCalledWith(EPHEMERAL);
		expect(shown(interaction.editReply)).toContain('오늘은 이미 출석했어요');
	});

	it.each([
		[{ streak: 1, previousBest: 0 }, '첫날 출석했어요!'],
		[{ streak: 1, previousBest: 23 }, '오늘부터 다시 1일째예요'],
		[{ streak: 7, previousBest: 6 }, '일주일 연속 출석!'],
		[{ streak: 365, previousBest: 364 }, '1년 연속 출석!'],
		[{ streak: 400, previousBest: 399 }, '400일 연속 출석!']
	])('%j이면 "%s"라고 해요', async (result, title) => {
		attendance.checkIn.mockResolvedValue({ alreadyCheckedIn: false, ...result });
		const interaction = surface();
		await openCheckin(interaction as never);
		expect(shown(interaction.editReply)).toContain(title);
	});
});

describe('나도 출석', () => {
	it('누른 사람에게만 답하고, 배지를 받는 날만 채널에도 올려요', async () => {
		const usual = await press(checkinId.encode('join'));
		expect(usual.deferReply).toHaveBeenCalledWith(EPHEMERAL);
		expect(shown(usual.editReply)).toContain('나도 12일 연속 출석!');
		expect(usual.followUp).not.toHaveBeenCalled();

		attendance.checkIn.mockResolvedValue({ alreadyCheckedIn: false, streak: 7, previousBest: 6 });
		expect(shown((await press(checkinId.encode('join'))).followUp)).toContain('일주일 연속 출석!');

		attendance.checkIn.mockResolvedValue({ alreadyCheckedIn: true, streak: 7, previousBest: 7 });
		expect((await press(checkinId.encode('join'))).followUp).not.toHaveBeenCalled();
	});
});

describe('내 달력과 서버 순위', () => {
	it('채널 카드에서는 새 답장으로, 나만 보는 화면에서는 그 자리에서 열어요', async () => {
		const fromChannel = await press(checkinId.encode('calendar'));
		expect(fromChannel.deferReply).toHaveBeenCalledWith(EPHEMERAL);
		const inPlace = await press(checkinId.encode('ranking'), MessageFlags.Ephemeral);
		expect(inPlace.deferUpdate).toHaveBeenCalled();
		expect(shown(inPlace.editReply)).toContain('아직 순위가 없어요');
	});

	it('달력에 운세와 프로필이 있고, 놀이 기능을 끄면 운세를 숨겨요', async () => {
		const { editReply } = await press(checkinId.encode('calendar'));
		expect(shown(editReply)).toContain('12월에 1일 출석했어요');
		expect(shown(editReply)).toContain(fortuneId.encode('open'));
		expect(shown(editReply)).toContain(profileId.encode('open'));
		guildService.getGuild.mockResolvedValue({ disabledModules: ['fun'] });
		expect(shown((await press(checkinId.encode('calendar'))).editReply)).not.toContain(fortuneId.encode('open'));
	});

	it('고른 달을 열고, 없는 달과 앞으로 올 달은 이번 달로 바꿔요', async () => {
		vi.useFakeTimers({ now: new Date('2026-12-27T03:00:00Z') });
		for (const [asked, year, month] of [
			[202611, 2026, 10],
			[202613, 2026, 11],
			[209901, 2026, 11]
		] as const) {
			await press(checkinId.encode('month', { month: asked }));
			expect(attendance.monthOf).toHaveBeenLastCalledWith('guild', ME, year, month);
		}
		vi.useRealTimers();
	});

	it('순위에는 서버에서 쓰는 이름을 꾸밈 없이 보여줘요', async () => {
		attendance.ranking.mockImplementation(async (_guild, _user, stillHere: (ids: string[]) => Promise<Set<string>>) => {
			expect(await stillHere([ME, 'gone'])).toEqual(new Set([ME]));
			return { top: [{ userId: ME, streak: 3 }], me: { rank: 1, streak: 3 } };
		});
		const { editReply } = await press(checkinId.encode('ranking'));
		expect(shown(editReply)).toContain('\\\\*민지\\\\*');
		expect(shown(editReply)).toContain('나는 1위, 3일이에요');
	});
});
