import type { PrismaClient } from '@sirubot/prisma';
import { advisoryXactLock } from '@sirubot/utils/advisoryLock';
import { shiftPlaylistPositions } from '@sirubot/utils/playlistPositions';
import { Track } from 'lavalink-client';
import { AppError } from '../../../lib/appError.ts';
import { isrcFields } from './recordingLink.ts';
import { extractTrackData } from './trackData.ts';

export const FAVORITES_PLAYLIST_NAME = '즐겨찾기';

export interface PlaylistServiceDeps {
	db: PrismaClient;
}

export class PlaylistService {
	constructor(private readonly deps: PlaylistServiceDeps) {}

	public async getOrCreateFavoritesPlaylist(userId: string) {
		await this.deps.db.user.upsert({
			where: { id: userId },
			create: { id: userId },
			update: {}
		});

		return await this.deps.db.$transaction(async (tx) => {
			await advisoryXactLock(tx, `favorites:${userId}`);
			const playlist = await tx.playlist.findFirst({
				where: { userId, name: FAVORITES_PLAYLIST_NAME }
			});

			if (playlist) {
				return playlist;
			}

			return await tx.playlist.create({
				data: {
					userId,
					name: FAVORITES_PLAYLIST_NAME,
					description: '즐겨찾기한 음악 목록이에요.'
				}
			});
		});
	}

	public async createPlaylist(userId: string, name: string, description?: string) {
		name = name.trim();
		if (!name || name.length > 80) throw new AppError('invalid_input', '플레이리스트 이름은 1~80자로 입력해 주세요.');
		await this.deps.db.user.upsert({ where: { id: userId }, create: { id: userId }, update: {} });
		if (name === FAVORITES_PLAYLIST_NAME) {
			throw new AppError('invalid_input', '이름으로 "즐겨찾기"는 사용할 수 없어요. 이건 기본 제공되는 플레이리스트예요.');
		}

		// Same advisory-lock key as the dashboard's POST /api/playlists, so both processes serialize.
		try {
			return await this.deps.db.$transaction(async (tx) => {
				await advisoryXactLock(tx, `playlist-create:${userId}:${name}`);
				const existing = await tx.playlist.count({ where: { userId, name } });
				if (existing > 0) {
					throw new AppError('conflict', '이미 같은 이름의 플레이리스트가 있어요.');
				}
				return tx.playlist.create({
					data: {
						userId,
						name,
						description
					}
				});
			});
		} catch (error) {
			// The unique index is the final guard if two processes race past the advisory lock.
			if (typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002') {
				throw new AppError('conflict', '이미 같은 이름의 플레이리스트가 있어요.');
			}
			throw error;
		}
	}

	public async deletePlaylist(userId: string, name: string) {
		if (name === FAVORITES_PLAYLIST_NAME) {
			throw new AppError('forbidden', '기본 플레이리스트인 "즐겨찾기"는 지울 수 없어요.');
		}

		const playlist = await this.getPlaylistByName(userId, name);
		if (!playlist) {
			throw new AppError('not_found', '플레이리스트를 찾을 수 없어요.');
		}

		await this.deps.db.playlist.delete({
			where: { id: playlist.id }
		});
	}

	public async deleteById(userId: string, playlistId: string): Promise<boolean> {
		const playlist = await this.getPlaylistById(userId, playlistId);
		if (!playlist) return false;
		if (playlist.name === FAVORITES_PLAYLIST_NAME) {
			throw new AppError('forbidden', '기본 플레이리스트인 "즐겨찾기"는 지울 수 없어요.');
		}
		await this.deps.db.playlist.delete({ where: { id: playlist.id } });
		return true;
	}

	public async addTrack(userId: string, playlistName: string, track: Track) {
		let playlist = await this.getPlaylistByName(userId, playlistName);
		if (!playlist) {
			if (playlistName === FAVORITES_PLAYLIST_NAME) {
				playlist = await this.getOrCreateFavoritesPlaylist(userId);
			} else {
				throw new AppError('not_found', '플레이리스트를 찾을 수 없어요.');
			}
		}

		const data = extractTrackData(track);
		const playlistId = playlist.id;
		const isFavorites = playlist.name === FAVORITES_PLAYLIST_NAME;

		await this.deps.db.track.upsert({
			where: { id: data.id },
			create: { ...data, ...isrcFields(data.isrc, 'lavalink', new Date()) },
			update: {}
		});

		// One advisory lock serializes duplicate checks and max(position)+1 for this playlist.
		await this.deps.db.$transaction(async (tx) => {
			await advisoryXactLock(tx, `playlist:${playlistId}`);

			if (isFavorites) {
				const existingTrack = await tx.playlistTrack.count({ where: { playlistId, trackId: data.id } });
				if (existingTrack > 0) throw new AppError('conflict', '이미 즐겨찾기에 추가된 곡이에요.');
			}

			const maxPositionResult = await tx.playlistTrack.aggregate({
				where: { playlistId },
				_max: { position: true }
			});

			const nextPosition = (maxPositionResult._max.position ?? -1) + 1;

			return await tx.playlistTrack.create({
				data: {
					playlistId,
					trackId: data.id,
					position: nextPosition
				}
			});
		});

		return { playlist, track: data };
	}

	public async removeTrack(userId: string, playlistName: string, position: number) {
		const playlist = await this.getPlaylistByName(userId, playlistName);
		if (!playlist) {
			throw new AppError('not_found', '플레이리스트를 찾을 수 없어요.');
		}

		await this.deps.db.$transaction(async (tx) => {
			await advisoryXactLock(tx, `playlist:${playlist.id}`);
			const track = await tx.playlistTrack.findFirst({ where: { playlistId: playlist.id, position } });
			if (!track) {
				throw new AppError('not_found', '해당 위치에 곡이 없어요.');
			}
			await tx.playlistTrack.delete({ where: { id: track.id } });
			// Keep positions dense: the dashboard reorder endpoint addresses rows by position index.
			await shiftPlaylistPositions(tx, playlist.id, { from: position + 1 }, -1);
		});
	}

	public async removeEntryById(userId: string, playlistId: string, entryId: string): Promise<boolean> {
		return await this.deps.db.$transaction(async (tx) => {
			await advisoryXactLock(tx, `playlist:${playlistId}`);
			const playlist = await tx.playlist.findFirst({ where: { id: playlistId, userId } });
			if (!playlist) return false;
			const entry = await tx.playlistTrack.findFirst({ where: { id: entryId, playlistId } });
			if (!entry) return false;
			await tx.playlistTrack.delete({ where: { id: entry.id } });
			await shiftPlaylistPositions(tx, playlistId, { from: entry.position + 1 }, -1);
			return true;
		});
	}

	public async getUserPlaylists(userId: string) {
		return await this.deps.db.playlist.findMany({
			where: { userId },
			include: {
				_count: {
					select: { tracks: true }
				}
			},
			orderBy: { createdAt: 'desc' }
		});
	}

	/** 보관함 한 쪽에 보여줄 곡 정보예요. 담은 순서대로 줘요. */
	public async getPlaylistPreviews(playlistIds: string[]) {
		return await this.deps.db.playlistTrack.findMany({
			where: { playlistId: { in: playlistIds } },
			select: { playlistId: true, track: { select: { title: true, artist: true, source: true, duration: true, thumbnail: true } } },
			orderBy: { position: 'asc' }
		});
	}

	public async getPlaylistById(userId: string, playlistId: string) {
		return await this.deps.db.playlist.findFirst({
			where: { id: playlistId, userId }
		});
	}

	public async getPlaylistTracks(userId: string, name: string) {
		const playlist = await this.getPlaylistByName(userId, name);
		if (!playlist) {
			throw new AppError('not_found', '플레이리스트를 찾을 수 없어요.');
		}

		const tracks = await this.deps.db.playlistTrack.findMany({
			where: { playlistId: playlist.id },
			include: { track: true },
			orderBy: { position: 'asc' }
		});

		return { playlist, tracks: tracks.filter((entry) => entry.track) };
	}

	private async getPlaylistByName(userId: string, name: string) {
		return await this.deps.db.playlist.findFirst({
			where: { userId, name }
		});
	}
}
