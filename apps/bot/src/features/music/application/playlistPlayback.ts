import type { LavalinkManager, Player, Track } from 'lavalink-client';
import { emoji } from '@sirubot/utils';
import { AppError, type ErrorKind } from '../../../lib/appError.ts';
import type { Stoppable } from '../../../lib/lifecycle.ts';
import { MUSIC_ACCESS_MESSAGES } from './access.ts';
import type { CustomPlayer } from '../lavalink/player/customPlayer.ts';
import { assertSafeMusicUrlTargets } from './queryGuard.ts';
import { lookupSource } from './source.ts';
import type { AudioService } from './audioService.ts';

type SavedTrack = {
	track: { title: string; url: string; source: string };
	/** 검색어로 저장된 곡을 찾는 방법이에요. 없으면 `url`을 불러와 첫 결과를 써요. */
	resolve?: (node: SearchNode, requester: unknown) => Promise<Track | undefined>;
};
export interface PlaylistRequesterMember {
	voice: { channelId: string | null; deaf: boolean | null };
}
export type PlaylistPlaybackContext = {
	guildId: string;
	channelId: string | null;
	member: PlaylistRequesterMember;
	user: { id: string; username: string };
};

export interface PlaylistPlaybackDeps {
	audioService: AudioService;
	getAudio: () => LavalinkManager<CustomPlayer>;
	logger?: { warn(message: string): void };
}

export interface SavedTracksOutcome {
	message: string;
	queued: number;
	total: number;
}

export type PlaylistPlayback = ReturnType<typeof createPlaylistPlayback>;

const SEARCH_BATCH_SIZE = 5;
/** 웹 재생은 첫 묶음만 기다리고 나머지는 봇이 뒤에서 이어 붙여요. */
const FIRST_BATCH_SIZE = SEARCH_BATCH_SIZE;
const LOAD_TIMEOUT_MS = 10 * 60_000;
const RESTARTING_MESSAGE = '시루를 다시 시작하는 중이에요. 잠시 후 다시 시도해 주세요.';

interface LoadControl {
	stopped: boolean;
	inFlight: Set<Promise<unknown>>;
}

async function track<T>(control: LoadControl, task: Promise<T>): Promise<T> {
	control.inFlight.add(task);
	try {
		return await task;
	} finally {
		control.inFlight.delete(task);
	}
}

export type SearchNode = {
	connected?: boolean;
	search: (
		query: { query: string; source: ReturnType<typeof lookupSource> },
		requester: unknown
	) => Promise<{ loadType?: string; tracks: Track[] }>;
	decode: { singleTrack: (encoded: string, requester: unknown) => Promise<Track | null> };
};

export function createPlaylistPlayback(deps: PlaylistPlaybackDeps) {
	const loading = new Set<string>();
	const control: LoadControl = { stopped: false, inFlight: new Set() };
	return {
		name: '플레이리스트 이어 붙이기',
		playSavedTracks: async (context: PlaylistPlaybackContext, tracks: SavedTrack[]) =>
			(await playSavedTracks(deps, context, tracks, { loading, progressive: false, control })).message,
		playSavedTracksProgressive: (context: PlaylistPlaybackContext, tracks: SavedTrack[]) =>
			playSavedTracks(deps, context, tracks, { loading, progressive: true, control }),
		isLoading: (guildId: string) => loading.has(guildId),
		stop: async () => {
			control.stopped = true;
			loading.clear();
			await Promise.allSettled([...control.inFlight]);
		}
	} satisfies Stoppable & Record<string, unknown>;
}

async function resolveTracks(node: SearchNode, tracks: SavedTrack[], user: unknown): Promise<{ resolved: Track[]; failed: string[] }> {
	const resolved: Track[] = [];
	const failed: string[] = [];
	for (let start = 0; start < tracks.length; start += SEARCH_BATCH_SIZE) {
		const batch = tracks.slice(start, start + SEARCH_BATCH_SIZE);
		const results = await Promise.allSettled(
			batch.map(async ({ track, resolve }) => {
				if (resolve) return resolve(node, user);
				await assertSafeMusicUrlTargets(track.url);
				return (await node.search({ query: track.url, source: lookupSource(track.source) }, user)).tracks[0];
			})
		);
		for (const [index, result] of results.entries()) {
			const track = result.status === 'fulfilled' ? result.value : undefined;
			if (track) resolved.push(track);
			else failed.push(batch[index]!.track.title);
		}
	}
	return { resolved, failed };
}

async function playSavedTracks(
	deps: PlaylistPlaybackDeps,
	context: PlaylistPlaybackContext,
	tracks: SavedTrack[],
	{ loading, progressive, control }: { loading: Set<string>; progressive: boolean; control: LoadControl }
): Promise<SavedTracksOutcome> {
	const deny = (kind: ErrorKind, message: string): never => {
		throw new AppError(kind, message, { ephemeral: true });
	};
	const checkVoice = () => {
		const voice = context.member.voice;
		if (!voice.channelId) return deny('forbidden', MUSIC_ACCESS_MESSAGES.voiceRequired());
		const existing = deps.getAudio().getPlayer(context.guildId);
		if (existing?.voiceChannelId && existing.voiceChannelId !== voice.channelId)
			return deny('forbidden', MUSIC_ACCESS_MESSAGES.sameVoiceRequired());
		if (voice.deaf) return deny('forbidden', `${emoji('volume_muted')} 헤드셋 소리가 꺼져 있어요. 소리를 켠 뒤 다시 눌러 주세요.`);
		return voice.channelId;
	};
	const voiceChannelId = checkVoice();
	if (loading.has(context.guildId)) return deny('conflict', '다른 플레이리스트를 대기열에 이어 붙이는 중이에요. 끝난 뒤 다시 시도해 주세요.');
	loading.add(context.guildId);
	let handedOff = false;
	try {
		if (!tracks.length) return deny('invalid_input', '목록이 비어 있어요. 먼저 곡을 추가해 주세요.');
		const node = deps.getAudio().nodeManager.leastUsedNodes('players')[0];
		if (!node) return deny('unavailable', '지금 음악 서버에 연결할 수 없어요. 목록은 그대로 유지돼요.');
		const head = progressive ? tracks.slice(0, FIRST_BATCH_SIZE) : tracks;
		const { resolved, failed } = await resolveTracks(node, head, context.user);
		if (!resolved.length)
			return deny(
				'unavailable',
				`${head.length}곡${tracks.length > head.length ? '(첫 묶음)' : ''}을 모두 불러오지 못했어요. 대기열에는 아무 곡도 추가하지 않았어요. 잠시 후 다시 시도해 주세요.`
			);
		if (checkVoice() !== voiceChannelId) return deny('conflict', '음성 채널이 바뀌었어요. 현재 채널에서 다시 실행해 주세요.');
		if (control.stopped) return deny('unavailable', RESTARTING_MESSAGE);
		const player = await track(
			control,
			(async () => {
				const created = await deps.audioService.getOrCreatePlayer(context.guildId, voiceChannelId, context.channelId);
				await deps.audioService.connectPlayer(created);
				if (checkVoice() !== voiceChannelId) return deny('conflict', '음성 채널이 바뀌었어요. 현재 채널에서 다시 실행해 주세요.');
				await deps.audioService.enqueueTrack(created, resolved);
				return created;
			})()
		);
		const summary = `**${head.length}곡 중 ${resolved.length}곡**을 대기열에 추가했어요.${
			tracks.length > head.length ? `\n나머지 ${tracks.length - head.length}곡은 이어서 추가할게요.` : ''
		}${
			failed.length
				? `\n불러오지 못한 곡 ${failed.length}개: ${failed
						.slice(0, 3)
						.map((title) => title.slice(0, 60))
						.join(', ')}${failed.length > 3 ? ' 외' : ''}`
				: ''
		}`;
		const outcome = (message: string, startLoading = true): SavedTracksOutcome => {
			if (startLoading && progressive && tracks.length > head.length) {
				// loadRemaining owns the loading entry from here and releases it in its finally.
				handedOff = true;
				void loadRemaining(
					deps,
					loading,
					control,
					{ guildId: context.guildId, voiceChannelId, player, user: context.user, node },
					tracks.slice(head.length)
				);
			}
			return { message, queued: resolved.length, total: tracks.length - failed.length };
		};
		try {
			await track(control, deps.audioService.ensurePlayback(player));
		} catch {
			return outcome(`${summary}\n재생을 시작하지 못했어요. 곡은 대기열에 있으니 플레이어의 재생 버튼을 눌러 주세요.`, false);
		}
		return outcome(summary);
	} finally {
		if (!handedOff) loading.delete(context.guildId);
	}
}

interface LoadSession {
	guildId: string;
	voiceChannelId: string;
	player: Player;
	user: PlaylistPlaybackContext['user'];
	node: SearchNode;
}

function pickSearchNode(deps: PlaylistPlaybackDeps, preferred: SearchNode): SearchNode | undefined {
	if (preferred.connected !== false) return preferred;
	return deps.getAudio().nodeManager.leastUsedNodes('players')[0];
}

async function loadRemaining(
	deps: PlaylistPlaybackDeps,
	loading: Set<string>,
	control: LoadControl,
	session: LoadSession,
	rest: SavedTrack[]
): Promise<void> {
	const { guildId, voiceChannelId, player, user } = session;
	let currentNode: SearchNode = session.node;
	const deadline = Date.now() + LOAD_TIMEOUT_MS;
	const active = () =>
		!control.stopped &&
		Date.now() < deadline &&
		deps.getAudio().getPlayer(guildId) === player &&
		player.voiceChannelId === voiceChannelId &&
		Boolean(player.queue.current || player.queue.tracks.length);
	loading.add(guildId);
	let skipped = 0;
	try {
		for (let start = 0; start < rest.length; start += SEARCH_BATCH_SIZE) {
			if (!active()) return;
			const nextNode = pickSearchNode(deps, currentNode);
			if (!nextNode) return;
			currentNode = nextNode;
			const { resolved, failed } = await resolveTracks(currentNode, rest.slice(start, start + SEARCH_BATCH_SIZE), user);
			skipped += failed.length;
			if (!active()) return;
			if (resolved.length) await track(control, deps.audioService.enqueueTrack(player, resolved));
		}
	} catch (error) {
		deps.logger?.warn(`플레이리스트 이어 붙이기 중단 (guild ${guildId}): ${error instanceof Error ? error.message : String(error)}`);
	} finally {
		loading.delete(guildId);
		if (skipped) deps.logger?.warn(`플레이리스트에서 불러오지 못한 곡 ${skipped}개 (guild ${guildId})`);
	}
}
