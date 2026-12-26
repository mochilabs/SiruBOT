import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../../lib/appError.ts';
import { run } from './volume.ts';

const mocks = vi.hoisted(() => ({ setVolume: vi.fn(), getVolume: vi.fn(), getTtsVolume: vi.fn(), getTtsDuck: vi.fn() }));
const actor = vi.hoisted(() => ({ guildId: 'guild', userId: 'user' }));

vi.mock('@sapphire/framework', () => ({ container: { guildService: {}, music: { setVolume: mocks.setVolume } } }));
vi.mock('../../application/actor.ts', () => ({ actorFromMember: () => actor }));
vi.mock('../../../../services/guildSettings/playback.ts', () => ({
	getVolume: mocks.getVolume,
	getTtsVolume: mocks.getTtsVolume,
	getTtsDuck: mocks.getTtsDuck
}));
vi.mock('../views/volume.ts', () => ({
	volumeUpdated: ({ volume }: { volume: number }) => `updated:${volume}`,
	volumeOverview: (levels: Record<string, number>) => `overview:${Object.values(levels).join()}`
}));

function interaction(level: number | null) {
	return { guildId: 'guild', member: {}, deferReply: vi.fn(), editReply: vi.fn(), options: { getInteger: () => level } };
}

beforeEach(() => vi.clearAllMocks());

describe('/볼륨', () => {
	it.each([0, 30, 150])('숫자 %i을 주면 노래 볼륨을 바꿔요', async (level) => {
		mocks.setVolume.mockResolvedValue({ volume: level, playing: true });
		const target = interaction(level);
		await run(target as unknown as Parameters<typeof run>[0]);
		expect(mocks.setVolume).toHaveBeenCalledExactlyOnceWith(actor, level);
		expect(target.editReply).toHaveBeenCalledWith(expect.objectContaining({ components: [`updated:${level}`] }));
	});

	it('비우면 바꾸지 않고 지금 볼륨 세 가지를 보여줘요', async () => {
		mocks.getVolume.mockResolvedValue(50);
		mocks.getTtsVolume.mockResolvedValue(80);
		mocks.getTtsDuck.mockResolvedValue(0.25);
		const target = interaction(null);
		await run(target as unknown as Parameters<typeof run>[0]);
		expect(mocks.setVolume).not.toHaveBeenCalled();
		expect(target.editReply).toHaveBeenCalledWith(expect.objectContaining({ components: ['overview:50,80,0.25'] }));
	});

	it('유스케이스의 거절은 그대로 던져 중앙 오류 처리가 보여주게 해요', async () => {
		const refusal = new AppError('forbidden', 'DJ만 가능해요.');
		mocks.setVolume.mockRejectedValue(refusal);
		const target = interaction(30);
		await expect(run(target as unknown as Parameters<typeof run>[0])).rejects.toBe(refusal);
		expect(target.editReply).not.toHaveBeenCalled();
	});
});
