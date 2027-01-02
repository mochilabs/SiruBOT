import type { Prisma, PrismaClient } from '@sirubot/prisma';
import { emoji } from '@sirubot/utils';
import { advisoryXactLock } from '@sirubot/utils/advisoryLock';
import {
	MAX_PLAYLISTS_PER_USER,
	MAX_TRACKS_PER_PLAYLIST,
	parsePlaylistLink,
	PLAYLIST_LINK_MESSAGES,
	type PlaylistImportResult,
	type PlaylistLink,
	type PlaylistLinkSource
} from '@sirubot/utils/playlistImport';
import { AppError } from '../../../lib/appError.ts';
import type { Stoppable } from '../../../lib/lifecycle.ts';
import { thrownCode } from '../../../lib/thrownError.ts';
import { FAVORITES_PLAYLIST_NAME } from './playlistService.ts';
import { isrcFields } from './recordingLink.ts';
import { extractTrackData, type TrackInfoSource } from './trackData.ts';

export interface LoadedPlaylist {
	name: string;
	tracks: TrackInfoSource[];
	/** Tracks the source lists, which can be more than were loaded. */
	total: number;
}

export interface PlaylistImportDeps {
	db: PrismaClient;
	loadPlaylist: (link: PlaylistLink) => Promise<LoadedPlaylist | null>;
}

export interface PlaylistImportInput {
	userId: string;
	link: string;
	/** Absent: a new playlist named after the source. */
	playlistId?: string;
}

export type PlaylistImportService = ReturnType<typeof createPlaylistImport>;

const SOURCE_NAMES: Record<PlaylistLinkSource, string> = { youtube: 'YouTube', spotify: 'Spotify' };

export const PLAYLIST_IMPORT_MESSAGES = {
	unsupported: (source: PlaylistLinkSource) =>
		`${emoji('error')} 지금 연결된 음악 서버에서는 ${SOURCE_NAMES[source]} 목록을 불러올 수 없어요. ${
			source === 'spotify' ? 'YouTube 플레이리스트 주소로 가져와 주세요.' : '나중에 다시 시도해 주세요.'
		}`,
	loadFailed: () => `${emoji('error')} 플레이리스트를 제때 불러오지 못했어요. 잠시 후 다시 시도해 주세요.`,
	empty: (source: PlaylistLinkSource) =>
		`${emoji('error')} 가져올 곡을 찾지 못했어요. 목록이 공개인지, 곡이 들어 있는지 확인해 주세요.${
			source === 'spotify' ? ' Spotify가 직접 만든 추천 목록은 불러오지 못할 수 있어요.' : ''
		}`,
	restarting: () => `${emoji('info')} 시루를 다시 시작하는 중이에요. 잠시 후 다시 가져와 주세요.`,
	busy: () => `${emoji('info')} 다른 플레이리스트를 가져오는 중이에요. 끝난 뒤 다시 시도해 주세요.`,
	targetMissing: () => `${emoji('error')} 플레이리스트를 찾을 수 없어요. 목록을 다시 열어 주세요.`,
	full: () =>
		`${emoji('error')} 플레이리스트에는 ${MAX_TRACKS_PER_PLAYLIST.toLocaleString('ko-KR')}곡까지 담을 수 있어요. 곡을 뺀 뒤 다시 시도해 주세요.`,
	tooManyPlaylists: () =>
		`${emoji('error')} 플레이리스트는 ${MAX_PLAYLISTS_PER_USER}개까지 만들 수 있어요. 안 쓰는 목록을 지우거나 이미 있는 목록으로 가져와 주세요.`
} as const;

/** The dashboard's edit form allows no longer name. */
const NAME_MAX_LENGTH = 50;
const DEFAULT_NAME = '가져온 플레이리스트';
const WRITE_BATCH_SIZE = 500;
const WRITE_ATTEMPTS = 3;
const TRANSACTION_OPTIONS = { maxWait: 5_000, timeout: 15_000 };
const INT4_MAX = 2_147_483_647;

type TrackRow = ReturnType<typeof extractTrackData>;

/** Playlist playback looks a track up again by its URL, so one without an https URL (a Spotify local file) could never play. */
function toTrackRow(track: TrackInfoSource): TrackRow | null {
	if (!track.info.identifier || !track.info.uri?.startsWith('https://')) return null;
	const data = extractTrackData(track);
	return { ...data, duration: data.duration > 0 && data.duration <= INT4_MAX ? Math.round(data.duration) : 0 };
}

const VISIBLE_CHARACTER = /[^\s\p{Cc}\p{Cf}\u115F\u1160\u2800\u3164\uFFA0]/u;

/** Counts UTF-16 units like the dashboard's input, and never leaves half an emoji. */
const cut = (text: string, length: number) =>
	text
		.slice(0, length)
		.replace(/[\uD800-\uDBFF]$/, '')
		.trim();

export function uniquePlaylistName(sourceName: string, taken: ReadonlySet<string>): string {
	const shortened = cut(sourceName.replace(/\s+/g, ' ').trim(), NAME_MAX_LENGTH);
	const base = VISIBLE_CHARACTER.test(shortened) ? shortened : DEFAULT_NAME;
	const free = (name: string) => name !== FAVORITES_PLAYLIST_NAME && !taken.has(name);
	if (free(base)) return base;
	for (let number = 2; ; number++) {
		const suffix = ` ${number}`;
		const name = `${cut(base, NAME_MAX_LENGTH - suffix.length)}${suffix}`;
		if (free(name)) return name;
	}
}

function* batches<T>(items: readonly T[]): Generator<T[]> {
	for (let start = 0; start < items.length; start += WRITE_BATCH_SIZE) yield items.slice(start, start + WRITE_BATCH_SIZE);
}

export function createPlaylistImport(deps: PlaylistImportDeps) {
	const importing = new Set<string>();
	const writing = new Set<Promise<unknown>>();
	let stopped = false;
	const refuseWhenStopped = () => {
		if (stopped) throw new AppError('unavailable', PLAYLIST_IMPORT_MESSAGES.restarting());
	};

	const requireOwned = async (client: Pick<Prisma.TransactionClient, 'playlist'>, userId: string, playlistId: string) => {
		const playlist = await client.playlist.findFirst({ where: { id: playlistId, userId }, select: { id: true, name: true } });
		if (!playlist) throw new AppError('not_found', PLAYLIST_IMPORT_MESSAGES.targetMissing());
		return playlist;
	};

	const createTarget = async (tx: Prisma.TransactionClient, userId: string, sourceName: string) => {
		await advisoryXactLock(tx, `playlist-import:${userId}`);
		const owned = await tx.playlist.findMany({ where: { userId }, select: { name: true } });
		if (owned.length >= MAX_PLAYLISTS_PER_USER) throw new AppError('conflict', PLAYLIST_IMPORT_MESSAGES.tooManyPlaylists());
		const name = uniquePlaylistName(sourceName, new Set(owned.map((playlist) => playlist.name)));
		return tx.playlist.create({ data: { userId, name }, select: { id: true, name: true } });
	};

	const write = (userId: string, playlistId: string | undefined, loaded: LoadedPlaylist, rows: TrackRow[]): Promise<PlaylistImportResult> =>
		deps.db.$transaction(async (tx) => {
			if (playlistId) await advisoryXactLock(tx, `playlist:${playlistId}`);
			const playlist = playlistId ? await requireOwned(tx, userId, playlistId) : await createTarget(tx, userId, loaded.name);
			const existing = playlistId ? await tx.playlistTrack.findMany({ where: { playlistId }, select: { trackId: true, position: true } }) : [];

			const seen = new Set(existing.map((entry) => entry.trackId));
			const fresh = rows.filter((row) => !seen.has(row.id) && seen.add(row.id));
			const added = fresh.slice(0, Math.max(0, MAX_TRACKS_PER_PLAYLIST - existing.length));
			if (fresh.length && !added.length) throw new AppError('conflict', PLAYLIST_IMPORT_MESSAGES.full());

			const now = new Date();
			// Sorted so that two imports sharing songs insert them in the same order and cannot deadlock.
			const byId = [...added].sort((a, b) => (a.id < b.id ? -1 : 1));
			for (const batch of batches(byId)) {
				await tx.track.createMany({ data: batch.map((row) => ({ ...row, ...isrcFields(row.isrc, 'lavalink', now) })), skipDuplicates: true });
			}
			const firstPosition = existing.reduce((max, entry) => Math.max(max, entry.position), -1) + 1;
			const entries = added.map((row, index) => ({ playlistId: playlist.id, trackId: row.id, position: firstPosition + index }));
			for (const batch of batches(entries)) await tx.playlistTrack.createMany({ data: batch });

			return {
				playlistId: playlist.id,
				playlistName: playlist.name,
				created: !playlistId,
				added: added.length,
				duplicates: rows.length - fresh.length,
				missing: Math.max(loaded.total, loaded.tracks.length) - rows.length,
				overLimit: fresh.length - added.length
			};
		}, TRANSACTION_OPTIONS);

	const run = async ({ userId, playlistId }: PlaylistImportInput, link: PlaylistLink): Promise<PlaylistImportResult> => {
		if (playlistId) await requireOwned(deps.db, userId, playlistId);
		const loaded = await deps.loadPlaylist(link);
		const rows = (loaded?.tracks ?? []).map(toTrackRow).filter((row) => row !== null);
		if (!loaded || !rows.length) throw new AppError('not_found', PLAYLIST_IMPORT_MESSAGES.empty(link.source), { code: 'playlist_empty' });

		// A long load can end after shutdown began, and by then the database may be closed.
		refuseWhenStopped();
		const saving = save(userId, playlistId, loaded, rows);
		writing.add(saving);
		try {
			return await saving;
		} finally {
			writing.delete(saving);
		}
	};

	const save = async (userId: string, playlistId: string | undefined, loaded: LoadedPlaylist, rows: TrackRow[]) => {
		await deps.db.user.upsert({ where: { id: userId }, create: { id: userId }, update: {} });
		for (let attempt = 1; ; attempt++) {
			try {
				return await write(userId, playlistId, loaded, rows);
			} catch (error) {
				// Someone made a playlist with the name we picked. The next attempt sees it and picks another.
				if (thrownCode(error) !== 'P2002' || attempt >= WRITE_ATTEMPTS) throw error;
			}
		}
	};

	return {
		name: '플레이리스트 가져오기',
		async stop(): Promise<void> {
			stopped = true;
			await Promise.allSettled([...writing]);
		},
		async importLink(input: PlaylistImportInput): Promise<PlaylistImportResult> {
			const parsed = parsePlaylistLink(input.link);
			if (!parsed.ok) {
				throw new AppError('invalid_input', `${emoji('error')} ${PLAYLIST_LINK_MESSAGES[parsed.reason]}`, { code: `link_${parsed.reason}` });
			}
			if (importing.has(input.userId)) throw new AppError('conflict', PLAYLIST_IMPORT_MESSAGES.busy(), { code: 'import_busy' });
			refuseWhenStopped();
			importing.add(input.userId);
			try {
				return await run(input, parsed.link);
			} finally {
				importing.delete(input.userId);
			}
		}
	} satisfies Stoppable & Record<string, unknown>;
}
