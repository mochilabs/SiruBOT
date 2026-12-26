import { MessageFlags } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../../lib/appError.ts';
import { run } from './stop.ts';

const mocks = vi.hoisted(() => ({ stop: vi.fn(), confirm: vi.fn(), queued: [] as unknown[] }));
const actor = vi.hoisted(() => ({ guildId: 'guild', userId: 'user' }));

vi.mock('@sapphire/framework', () => ({ container: { music: { stop: mocks.stop }, audio: { getPlayer: () => ({}) } } }));
vi.mock('../../application/actor.ts', () => ({ actorFromMember: () => actor }));
vi.mock('../views/stop.ts', () => ({ stop: () => 'stop-view', stopConfirmation: (queued: number) => ({ queued }), STOP_CONFIRM_MIN_QUEUED: 5 }));
vi.mock('../../lavalink/autoPlayRelated.ts', () => ({ getUserQueuedTracks: () => mocks.queued }));
vi.mock('../../../../lib/confirmation.ts', () => ({ confirm: mocks.confirm }));

beforeEach(() => {
	vi.clearAllMocks();
	mocks.queued = [];
});

describe('stop subcommand run', () => {
	it('대기열이 5곡 이상이면 나에게만 먼저 묻고, 멈춘 뒤 모두에게 알려요', async () => {
		mocks.queued = Array(5).fill({});
		mocks.confirm.mockResolvedValue({ confirmed: true });
		const interaction = {
			member: {},
			deferReply: vi.fn(),
			editReply: vi.fn(),
			deleteReply: vi.fn().mockResolvedValue(undefined),
			followUp: vi.fn()
		};
		await run(interaction as unknown as Parameters<typeof run>[0]);
		expect(interaction.deferReply).toHaveBeenCalledWith({ flags: [MessageFlags.Ephemeral] });
		expect(mocks.confirm).toHaveBeenCalledWith(interaction, { queued: 5 });
		expect(mocks.stop).toHaveBeenCalledOnce();
		expect(interaction.followUp).toHaveBeenCalledWith(expect.objectContaining({ components: ['stop-view'] }));
	});

	it('계속 듣기를 고르면 멈추지 않아요', async () => {
		mocks.queued = Array(5).fill({});
		mocks.confirm.mockResolvedValue({ confirmed: false, reason: 'cancelled' });
		const interaction = { member: {}, deferReply: vi.fn(), editReply: vi.fn(), followUp: vi.fn() };
		await run(interaction as unknown as Parameters<typeof run>[0]);
		expect(mocks.stop).not.toHaveBeenCalled();
		expect(interaction.followUp).not.toHaveBeenCalled();
	});

	it('응답을 보류한 뒤 유스케이스에 위임하고 정지 화면을 보여줘요', async () => {
		const interaction = { member: {}, deferReply: vi.fn(), editReply: vi.fn() };
		await run(interaction as unknown as Parameters<typeof run>[0]);
		expect(interaction.deferReply).toHaveBeenCalledOnce();
		expect(mocks.stop).toHaveBeenCalledExactlyOnceWith(actor);
		expect(interaction.editReply).toHaveBeenCalledWith(expect.objectContaining({ components: ['stop-view'] }));
	});

	it('유스케이스의 거절은 화면을 갱신하지 않고 그대로 던져요', async () => {
		const refusal = new AppError('not_found', '재생 중인 곡이 없어요.');
		mocks.stop.mockRejectedValueOnce(refusal);
		const interaction = { member: {}, deferReply: vi.fn(), editReply: vi.fn() };
		await expect(run(interaction as unknown as Parameters<typeof run>[0])).rejects.toBe(refusal);
		expect(interaction.editReply).not.toHaveBeenCalled();
	});
});
