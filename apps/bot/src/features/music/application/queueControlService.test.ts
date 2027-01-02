import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../lib/appError.ts';
import type { Actor } from './actor.ts';
import { createQueueControl } from './queueControlService.ts';

function track(id: string, related = false) {
	return { info: { identifier: id, title: id }, requester: { id: related ? '__related__' : 'u1' } } as never;
}

function uidTrack(id: string) {
	return { info: { identifier: id, title: id }, requester: { id: 'u1' }, userData: { uid: `uid-${id}` } } as never;
}

function ids(tracks: { info: { identifier: string } }[]): string[] {
	return tracks.map((queued) => queued.info.identifier);
}

const actor: Actor = {
	guildId: 'g1',
	userId: 'u1',
	voiceChannelId: 'vc1',
	isAdministrator: false,
	canManageGuild: false,
	roleIds: new Set(),
	humansInVoiceChannel: 2
};

function makeHarness(rawTracks: ReturnType<typeof track>[]) {
	const player = {
		guildId: 'g1',
		queue: {
			tracks: rawTracks,
			splice: vi.fn(async (index: number, deleteCount: number, ...items: ReturnType<typeof track>[]) =>
				rawTracks.splice(index, deleteCount, ...items)
			),
			shuffle: vi.fn(async () => undefined)
		}
	};
	const preloadUpcoming = vi.fn().mockResolvedValue(undefined);
	const publishState = vi.fn();
	const removeStaleRelatedTracks = vi.fn().mockResolvedValue(undefined);
	const service = createQueueControl({
		access: { authorize: vi.fn().mockResolvedValue(undefined) } as never,
		getPlayer: () => player as never,
		getUserQueuedTracks: (p) => p.queue.tracks.filter((t) => (t.requester as { id?: string } | undefined)?.id !== '__related__'),
		removeStaleRelatedTracks,
		preloadUpcoming,
		publishState
	});
	return { service, player, rawTracks, preloadUpcoming, publishState, removeStaleRelatedTracks };
}

describe('queueControlService', () => {
	it('move는 추천곡이 끼어 있어도 userTracks 인덱스를 원본 슬롯에 매핑해 정확히 이동해요 (앞→뒤)', async () => {
		const { service, rawTracks, publishState } = makeHarness([track('rel-1', true), track('A'), track('B'), track('rel-2', true), track('C')]);

		await service.move(actor, 0, 2, { source: 'playerWeb' });

		expect(rawTracks.map((t: { info: { identifier: string } }) => t.info.identifier)).toEqual(['rel-1', 'B', 'rel-2', 'C', 'A']);
		expect(publishState).toHaveBeenCalledWith(expect.anything(), 'playerWeb');
	});

	it('move는 뒤→앞 이동도 userTracks 인덱스로 정확히 처리해요', async () => {
		const { service, rawTracks } = makeHarness([track('rel-1', true), track('A'), track('B'), track('C')]);

		await service.move(actor, 2, 0);

		expect(rawTracks.map((t: { info: { identifier: string } }) => t.info.identifier)).toEqual(['rel-1', 'C', 'A', 'B']);
	});

	it('remove는 userTracks 인덱스에 해당하는 원본 슬롯만 제거해요', async () => {
		const { service, rawTracks } = makeHarness([track('rel-1', true), track('A'), track('B')]);

		const res = await service.remove(actor, 0);

		expect((res.track as { info: { identifier: string } }).info.identifier).toBe('A');
		expect(res.position).toBe(1);
		expect(rawTracks.map((t: { info: { identifier: string } }) => t.info.identifier)).toEqual(['rel-1', 'B']);
	});

	it('clear는 추천곡은 남기고 유저 곡만 제거해요', async () => {
		const { service, rawTracks } = makeHarness([track('rel-1', true), track('A'), track('rel-2', true), track('B')]);

		const res = await service.clear(actor);

		expect(res.count).toBe(2);
		expect(rawTracks.map((t: { info: { identifier: string } }) => t.info.identifier)).toEqual(['rel-1', 'rel-2']);
	});

	it('shuffle은 추천곡을 정리하고 대기열을 섞어요', async () => {
		const { service, player, removeStaleRelatedTracks } = makeHarness([track('A'), track('B')]);

		const res = await service.shuffle(actor);

		expect(res.count).toBe(2);
		expect(service.canUndoShuffle(actor.guildId)).toBe(true);
		expect(removeStaleRelatedTracks).toHaveBeenCalledOnce();
		expect(player.queue.shuffle).toHaveBeenCalledOnce();
	});

	it('undoShuffle은 직전 셔플 전 순서로 되돌리고 기록을 비워요', async () => {
		const tracks = [track('A'), track('B'), track('C')];
		const { service, player, rawTracks } = makeHarness(tracks);
		player.queue.shuffle.mockImplementationOnce(async () => {
			rawTracks.reverse();
		});

		await service.shuffle(actor);
		expect(rawTracks.map((t: { info: { identifier: string } }) => t.info.identifier)).toEqual(['C', 'B', 'A']);

		const undone = await service.undoShuffle(actor);
		expect(undone.count).toBe(3);
		expect(rawTracks.map((t: { info: { identifier: string } }) => t.info.identifier)).toEqual(['A', 'B', 'C']);
		expect(service.canUndoShuffle(actor.guildId)).toBe(false);
		await expect(service.undoShuffle(actor)).rejects.toBeInstanceOf(AppError);
	});

	it('uid를 주면 그 사이 순서가 바뀌어도 같은 곡을 지워요', async () => {
		const { service, rawTracks } = makeHarness([uidTrack('B'), uidTrack('C'), uidTrack('D')]);

		const res = await service.remove(actor, 1, { uid: 'uid-B' });

		expect(res.position).toBe(1);
		expect(ids(rawTracks)).toEqual(['C', 'D']);
	});

	it('uid의 곡이 대기열에 없으면 아무것도 지우지 않아요', async () => {
		const { service, rawTracks } = makeHarness([uidTrack('B'), uidTrack('C')]);

		await expect(service.remove(actor, 0, { uid: 'uid-A' })).rejects.toMatchObject({ kind: 'conflict' });
		expect(ids(rawTracks)).toEqual(['B', 'C']);
	});

	it('uid로 옮기면 목표 곡의 지금 위치를 기준으로 옮겨요', async () => {
		const { service, rawTracks } = makeHarness([uidTrack('B'), uidTrack('C'), uidTrack('D')]);

		await service.move(actor, 3, 2, { uid: 'uid-D', toUid: 'uid-C' });

		expect(ids(rawTracks)).toEqual(['B', 'D', 'C']);
	});

	it('목표 곡이 이미 재생되어 사라졌으면 옮기지 않아요', async () => {
		const { service, rawTracks } = makeHarness([uidTrack('B'), uidTrack('C')]);

		await expect(service.move(actor, 1, 0, { uid: 'uid-B', toUid: 'uid-A' })).rejects.toMatchObject({ kind: 'conflict' });
		expect(ids(rawTracks)).toEqual(['B', 'C']);
	});

	it('범위 밖이거나 같은 위치면 AppError를 던져요', async () => {
		const { service } = makeHarness([track('A'), track('B')]);
		await expect(service.move(actor, 0, 0)).rejects.toBeInstanceOf(AppError);
		await expect(service.move(actor, 0, 5)).rejects.toBeInstanceOf(AppError);
		await expect(service.remove(actor, 5)).rejects.toBeInstanceOf(AppError);
	});

	describe('자기가 넣은 곡 빼기와 바꾸기', () => {
		it('대기 중인 내 곡을 빼거나 같은 자리에서 바꿔요', async () => {
			const { service, rawTracks } = makeHarness([uidTrack('A'), uidTrack('B'), uidTrack('C')]);
			await expect(service.replaceOwn(actor, 'uid-B', uidTrack('X'))).resolves.toBe('changed');
			expect(ids(rawTracks)).toEqual(['A', 'X', 'C']);
			await expect(service.withdrawOwn(actor, 'uid-A')).resolves.toBe('changed');
			expect(ids(rawTracks)).toEqual(['X', 'C']);
		});

		it('남이 넣은 곡과 이미 지나간 곡은 건드리지 않아요', async () => {
			const { service, rawTracks } = makeHarness([uidTrack('A')]);
			await expect(service.withdrawOwn({ ...actor, userId: 'other' }, 'uid-A')).resolves.toBe('gone');
			await expect(service.withdrawOwn(actor, 'uid-Z')).resolves.toBe('gone');
			expect(ids(rawTracks)).toEqual(['A']);
		});

		it('이미 재생 중이면 빼지 않고, 바꿀 곡은 바로 다음에 넣어요', async () => {
			const { service, player, rawTracks } = makeHarness([uidTrack('B')]);
			Object.assign(player.queue, { current: uidTrack('A') });
			await expect(service.withdrawOwn(actor, 'uid-A')).resolves.toBe('playing');
			expect(ids(rawTracks)).toEqual(['B']);
			await expect(service.replaceOwn(actor, 'uid-A', uidTrack('X'))).resolves.toBe('playing');
			expect(ids(rawTracks)).toEqual(['X', 'B']);
		});
	});
});

describe('queueControlService, 사람별 곡 빼기와 맨 앞으로 옮기기', () => {
	const by = (id: string, requesterId: string) => ({ info: { identifier: id, title: id }, requester: { id: requesterId } }) as never;

	function setup(options: { consumed?: number; dj?: boolean } = {}) {
		const rawTracks = [by('A', 'u1'), by('B', 'u2'), by('C', 'u1'), by('D', 'u2')];
		const authorize = vi.fn(async (_actor: Actor, required: { dj?: boolean } = {}) => {
			if (options.dj === false && required.dj !== false) throw new AppError('forbidden', 'DJ만');
		});
		const service = createQueueControl({
			access: { authorize },
			getPlayer: () =>
				({
					queue: {
						tracks: rawTracks,
						splice: async (index: number, count: number, ...items: never[]) => rawTracks.splice(index, count, ...items)
					}
				}) as never,
			getUserQueuedTracks: (p) => [...p.queue.tracks],
			removeStaleRelatedTracks: vi.fn(),
			preloadUpcoming: vi.fn().mockResolvedValue(undefined),
			publishState: vi.fn(),
			consumedHeadCount: () => options.consumed ?? 0
		});
		return { service, rawTracks, authorize };
	}

	it('내 곡은 DJ가 아니어도 모두 빼요', async () => {
		const { service, rawTracks } = setup({ dj: false });
		await expect(service.removeByRequester(actor, 'u1')).resolves.toEqual({ count: 2 });
		expect(ids(rawTracks)).toEqual(['B', 'D']);
	});

	it('DJ가 아니면 남의 곡을 뺄 수 없어요', async () => {
		const { service, rawTracks } = setup({ dj: false });
		await expect(service.removeByRequester(actor, 'u2')).rejects.toThrow('DJ만');
		expect(ids(rawTracks)).toEqual(['A', 'B', 'C', 'D']);
	});

	it('뺄 곡이 없으면 알려줘요', async () => {
		await expect(setup().service.removeByRequester(actor, 'u9')).rejects.toBeInstanceOf(AppError);
	});

	it('맨 앞으로 옮길 때는 바로 다음 권한을 확인해요', async () => {
		const { service, rawTracks, authorize } = setup();
		await service.move(actor, 2, 0);
		expect(ids(rawTracks)).toEqual(['C', 'A', 'B', 'D']);
		expect(authorize).toHaveBeenCalledWith(actor, { playNext: true });
	});

	it('음악 서버가 가져간 곡 앞으로는 옮기지 않아요', async () => {
		const { service, rawTracks } = setup({ consumed: 1 });
		await expect(service.move(actor, 2, 0)).resolves.toMatchObject({ to: 2 });
		expect(ids(rawTracks)).toEqual(['A', 'C', 'B', 'D']);
		await expect(service.move(actor, 1, 0)).resolves.toMatchObject({ from: 2, to: 2 });
		expect(ids(rawTracks)).toEqual(['A', 'C', 'B', 'D']);
	});
});
