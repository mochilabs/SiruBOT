import type { LavalinkManager, Player, Track } from 'lavalink-client';
import { AppError, type ErrorKind } from '../../../lib/appError.ts';
import type { CustomPlayer } from '../lavalink/player/customPlayer.ts';
import { lookupSource } from '../discord/utils/source.ts';
import * as guildChannels from '../../../services/guildSettings/channels.ts';
import type { AudioService } from './audioService.ts';
import type { GuildService } from '../../../services/guildService.ts';

type SavedTrack = { track: { title: string; url: string; source: string } };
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
	guildService: GuildService;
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

type SearchNode = {
	search: (query: { query: string; source: ReturnType<typeof lookupSource> }, requester: unknown) => Promise<{ tracks: Track[] }>;
};

export function createPlaylistPlayback(deps: PlaylistPlaybackDeps) {
	const loading = new Set<string>();
	return {
		playSavedTracks: async (context: PlaylistPlaybackContext, tracks: SavedTrack[]) =>
			(await playSavedTracks(deps, context, tracks, { loading, progressive: false })).message,
		playSavedTracksProgressive: (context: PlaylistPlaybackContext, tracks: SavedTrack[]) =>
			playSavedTracks(deps, context, tracks, { loading, progressive: true }),
		isLoading: (guildId: string) => loading.has(guildId)
	};
}

async function resolveTracks(node: SearchNode, tracks: SavedTrack[], user: unknown): Promise<{ resolved: Track[]; failed: string[] }> {
	const resolved: Track[] = [];
	const failed: string[] = [];
	for (let start = 0; start < tracks.length; start += SEARCH_BATCH_SIZE) {
		const batch = tracks.slice(start, start + SEARCH_BATCH_SIZE);
		const results = await Promise.allSettled(
			batch.map(({ track }) => node.search({ query: track.url, source: lookupSource(track.source) }, user))
		);
		for (const [index, result] of results.entries()) {
			const track = result.status === 'fulfilled' ? result.value.tracks[0] : undefined;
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
	{ loading, progressive }: { loading: Set<string>; progressive: boolean }
): Promise<SavedTracksOutcome> {
	const deny = (kind: ErrorKind, message: string): never => {
		throw new AppError(kind, message, { ephemeral: true });
	};
	const checkVoice = () => {
		const voice = context.member.voice;
		if (!voice.channelId) return deny('forbidden', '먼저 음성 채널에 들어가 주세요. 목록 관리는 음성 입장 없이도 할 수 있어요.');
		const existing = deps.getAudio().getPlayer(context.guildId);
		if (existing?.voiceChannelId && existing.voiceChannelId !== voice.channelId)
			return deny('forbidden', '봇과 같은 음성 채널에서 재생해 주세요.');
		if (voice.deaf) return deny('forbidden', '헤드셋 음소거를 해제한 뒤 재생해 주세요.');
		return voice.channelId;
	};
	const voiceChannelId = checkVoice();
	if (loading.has(context.guildId)) return deny('conflict', '다른 플레이리스트를 대기열에 이어 붙이는 중이에요. 끝난 뒤 다시 시도해 주세요.');
	loading.add(context.guildId);
	let handedOff = false;
	try {
		const textChannel = await guildChannels.getDefaultTextChannel(deps.guildService, context.guildId);
		if (textChannel && textChannel !== context.channelId) return deny('forbidden', `재생은 <#${textChannel}>에서 실행해 주세요.`);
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
		const player = await deps.audioService.getOrCreatePlayer(context.guildId, voiceChannelId, context.channelId);
		await deps.audioService.connectPlayer(player);
		if (checkVoice() !== voiceChannelId) return deny('conflict', '음성 채널이 바뀌었어요. 현재 채널에서 다시 실행해 주세요.');
		await deps.audioService.enqueueTrack(player, resolved);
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
					{ guildId: context.guildId, voiceChannelId, player, user: context.user, node },
					tracks.slice(head.length)
				);
			}
			return { message, queued: resolved.length, total: tracks.length - failed.length };
		};
		if (player.paused) return outcome(`${summary}\n현재 일시정지 상태를 유지했어요. /음악 재개로 이어서 들을 수 있어요.`);
		try {
			await deps.audioService.ensurePlayback(player);
		} catch {
			return outcome(
				`${summary}\n재생 시작에 실패했어요. 곡은 이미 추가됐으니 전체 목록을 다시 추가하지 말고 /음악 재개를 실행해 주세요.`,
				false
			);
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

async function loadRemaining(deps: PlaylistPlaybackDeps, loading: Set<string>, session: LoadSession, rest: SavedTrack[]): Promise<void> {
	const { guildId, voiceChannelId, player, user, node } = session;
	const deadline = Date.now() + LOAD_TIMEOUT_MS;
	const active = () =>
		Date.now() < deadline &&
		deps.getAudio().getPlayer(guildId) === player &&
		player.voiceChannelId === voiceChannelId &&
		Boolean(player.queue.current || player.queue.tracks.length);
	loading.add(guildId);
	let skipped = 0;
	try {
		for (let start = 0; start < rest.length; start += SEARCH_BATCH_SIZE) {
			if (!active()) return;
			const { resolved, failed } = await resolveTracks(node, rest.slice(start, start + SEARCH_BATCH_SIZE), user);
			skipped += failed.length;
			if (!active()) return;
			if (resolved.length) await deps.audioService.enqueueTrack(player, resolved);
		}
	} catch (error) {
		deps.logger?.warn(`플레이리스트 이어 붙이기 중단 (guild ${guildId}): ${error instanceof Error ? error.message : String(error)}`);
	} finally {
		loading.delete(guildId);
		if (skipped) deps.logger?.warn(`플레이리스트에서 불러오지 못한 곡 ${skipped}개 (guild ${guildId})`);
	}
}
