import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../../lib/appError.ts';
import { run } from './pause.ts';

const mocks = vi.hoisted(() => ({ pause: vi.fn(), resume: vi.fn(), player: { paused: false } }));
const actor = vi.hoisted(() => ({ guildId: 'guild', userId: 'user' }));

vi.mock('@sapphire/framework', () => ({
	container: { music: { pause: mocks.pause, resume: mocks.resume }, audio: { getPlayer: () => mocks.player } }
}));
vi.mock('../../application/actor.ts', () => ({ actorFromMember: () => actor }));
vi.mock('../views/pause.ts', () => ({ paused: () => 'paused-view', resumed: () => 'resumed-view' }));

function interaction() {
	return { guildId: 'guild', member: {}, deferReply: vi.fn(), editReply: vi.fn() };
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.player.paused = false;
});

describe('/일시정지', () => {
	it('재생 중이면 멈춰요', async () => {
		const target = interaction();
		await run(target as unknown as Parameters<typeof run>[0]);
		expect(target.deferReply).toHaveBeenCalledOnce();
		expect(mocks.pause).toHaveBeenCalledExactlyOnceWith(actor);
		expect(mocks.resume).not.toHaveBeenCalled();
		expect(target.editReply).toHaveBeenCalledWith(expect.objectContaining({ components: ['paused-view'] }));
	});

	it('멈춰 있으면 이어서 틀어요', async () => {
		mocks.player.paused = true;
		const target = interaction();
		await run(target as unknown as Parameters<typeof run>[0]);
		expect(mocks.resume).toHaveBeenCalledExactlyOnceWith(actor);
		expect(mocks.pause).not.toHaveBeenCalled();
		expect(target.editReply).toHaveBeenCalledWith(expect.objectContaining({ components: ['resumed-view'] }));
	});

	it('유스케이스의 거절은 화면을 갱신하지 않고 그대로 던져요', async () => {
		const refusal = new AppError('forbidden', 'DJ만 가능해요.');
		mocks.pause.mockRejectedValueOnce(refusal);
		const target = interaction();
		await expect(run(target as unknown as Parameters<typeof run>[0])).rejects.toBe(refusal);
		expect(target.editReply).not.toHaveBeenCalled();
	});
});
