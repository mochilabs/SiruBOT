import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../lib/appError.ts';
import { PlaylistService } from './playlistService.ts';

function makeDb() {
	const tx = {
		$executeRaw: vi.fn().mockResolvedValue(1),
		playlist: {
			findFirst: vi.fn(),
			count: vi.fn(),
			create: vi.fn()
		},
		playlistTrack: {
			findFirst: vi.fn(),
			delete: vi.fn(),
			updateMany: vi.fn(),
			count: vi.fn(),
			aggregate: vi.fn(),
			create: vi.fn()
		}
	};
	const db = {
		user: { upsert: vi.fn().mockResolvedValue({}) },
		playlist: {
			findFirst: vi.fn(),
			delete: vi.fn(),
			findMany: vi.fn()
		},
		playlistTrack: {
			findUnique: vi.fn(),
			delete: vi.fn(),
			updateMany: vi.fn()
		},
		track: { upsert: vi.fn() },
		$transaction: vi.fn(async (arg: unknown) => {
			if (typeof arg === 'function') return arg(tx);
			return Promise.all(arg as Promise<unknown>[]);
		})
	};
	return { db, tx };
}

describe('PlaylistService', () => {
	it('비정상 입력·없는 목록·즐겨찾기 삭제 거부는 AppError를 던져요', async () => {
		const { db } = makeDb();
		const service = new PlaylistService({ db: db as never });

		await expect(service.createPlaylist('u1', '  ')).rejects.toMatchObject({ kind: 'invalid_input' });
		await expect(service.createPlaylist('u1', '즐겨찾기')).rejects.toMatchObject({ kind: 'invalid_input' });
		await expect(service.deletePlaylist('u1', '즐겨찾기')).rejects.toMatchObject({ kind: 'forbidden' });

		db.playlist.findFirst.mockResolvedValue(null);
		await expect(service.getPlaylistTracks('u1', 'missing')).rejects.toBeInstanceOf(AppError);
		await expect(service.deletePlaylist('u1', 'missing')).rejects.toMatchObject({ kind: 'not_found' });
	});

	it('deleteById는 소유한 일반 목록만 삭제하고 즐겨찾기는 거부해요', async () => {
		const { db } = makeDb();
		const service = new PlaylistService({ db: db as never });

		db.playlist.findFirst.mockResolvedValueOnce(null);
		expect(await service.deleteById('u1', 'p1')).toBe(false);

		db.playlist.findFirst.mockResolvedValueOnce({ id: 'p-fav', userId: 'u1', name: '즐겨찾기' });
		await expect(service.deleteById('u1', 'p-fav')).rejects.toMatchObject({ kind: 'forbidden' });

		db.playlist.findFirst.mockResolvedValueOnce({ id: 'p2', userId: 'u1', name: '출근길' });
		expect(await service.deleteById('u1', 'p2')).toBe(true);
		expect(db.playlist.delete).toHaveBeenCalledWith({ where: { id: 'p2' } });
	});

	it('removeEntryById는 항목을 삭제하고 뒤쪽 position을 dense하게 당겨요', async () => {
		const { db, tx } = makeDb();
		const service = new PlaylistService({ db: db as never });

		tx.playlist.findFirst.mockResolvedValue({ id: 'p1', userId: 'u1', name: '출근길' });
		tx.playlistTrack.findFirst.mockResolvedValue({ id: 'e2', playlistId: 'p1', position: 1 });

		expect(await service.removeEntryById('u1', 'p1', 'e2')).toBe(true);
		expect(tx.playlistTrack.delete).toHaveBeenCalledWith({ where: { id: 'e2' } });
		expect(tx.playlistTrack.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { playlistId: 'p1', position: { gte: 2 } } }));
	});

	it('removeTrack은 잠금 안에서 곡을 찾아 지워요', async () => {
		const { db, tx } = makeDb();
		const service = new PlaylistService({ db: db as never });
		db.playlist.findFirst.mockResolvedValue({ id: 'p1', userId: 'u1', name: '출근길' });

		tx.playlistTrack.findFirst.mockResolvedValueOnce(null);
		await expect(service.removeTrack('u1', '출근길', 3)).rejects.toMatchObject({ kind: 'not_found' });
		expect(tx.playlistTrack.delete).not.toHaveBeenCalled();

		tx.playlistTrack.findFirst.mockResolvedValueOnce({ id: 'e4', playlistId: 'p1', position: 3 });
		await service.removeTrack('u1', '출근길', 3);
		expect(tx.playlistTrack.delete).toHaveBeenCalledWith({ where: { id: 'e4' } });
		expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.playlistTrack.findFirst.mock.invocationCallOrder[0]!);
	});
});
