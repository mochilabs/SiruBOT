import type { CustomPlayer } from './player/customPlayer.ts';
import type { LavalinkDeps } from './deps.ts';
import type { LavalinkManager, LavalinkTrack, Track } from 'lavalink-client';

export const RELATED_TRACK_REQUESTER_ID = 'related_track';

export const TTS_CLIP_REQUESTER_ID = 'chat_tts_clip';

export function isTtsClip(track: Track | { requester?: unknown } | undefined | null): boolean {
	const requester = track?.requester;
	const id = requester && typeof requester === 'object' ? (requester as Record<string, unknown>).id : undefined;
	return id === TTS_CLIP_REQUESTER_ID;
}

export function requesterIdOf(track: Track | undefined | null): string | null {
	const requester = track?.requester;
	const id = requester && typeof requester === 'object' ? (requester as Record<string, unknown>).id : undefined;
	if (typeof id !== 'string' || !id || id === RELATED_TRACK_REQUESTER_ID || id === TTS_CLIP_REQUESTER_ID) return null;
	return id;
}

export function requesterUsernameOf(track: Track | undefined | null): string | null {
	const username = (track?.requester as Record<string, unknown> | undefined)?.username;
	return typeof username === 'string' && username ? username : null;
}

export function resolveRequesterName(
	deps: LavalinkDeps,
	player: CustomPlayer,
	requesterId: string | null,
	fallbackName?: string | null
): string | null {
	if (!requesterId) return null;
	const member = deps.client.guilds.cache.get(player.guildId)?.members.cache.get(requesterId);
	return member?.displayName ?? fallbackName ?? null;
}

export function resolveRequesterAvatarUrl(deps: LavalinkDeps, player: CustomPlayer, requesterId: string | null): string | null {
	if (!requesterId) return null;
	const member = deps.client.guilds.cache.get(player.guildId)?.members.cache.get(requesterId);
	return member?.displayAvatarURL({ size: 64, extension: 'png' }) ?? null;
}

/** 재생 서버가 준 정보로 곡을 만들어요. 라이브러리는 신청자를 모르면 봇을 넣어서, 기억해 둔 신청자로 바꾸고 없으면 비워요. */
export function buildServerTrack(manager: LavalinkManager<CustomPlayer>, player: CustomPlayer, payload: LavalinkTrack): Track {
	const track = manager.utils.buildTrack(payload, undefined);
	const requesterId = (track.requester as { id?: unknown } | undefined)?.id;
	if (requesterId === undefined || requesterId === manager.options?.client?.id) track.requester = player.requesters?.find(track);
	return track;
}
