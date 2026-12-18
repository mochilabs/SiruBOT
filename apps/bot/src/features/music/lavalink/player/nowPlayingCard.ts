import { AttachmentBuilder } from 'discord.js';
import { BOT_NAME, isDev, versionInfo } from '@sirubot/utils';
import { FILTER_TOGGLES, isFlatEq, type PlayerFilterState } from '@sirubot/utils/audioFilters';
import { getUserQueuedTracks, remainingUntilQueueEnd } from '../autoPlayRelated.ts';
import { RELATED_TRACK_REQUESTER_ID, requesterIdOf } from '../requester.ts';
import { currentChapterIndex, currentChapter } from './chapters.ts';
import { nowPlayingTrack } from './nowPlaying.ts';
import type { CustomPlayer } from './customPlayer.ts';
import { DEFAULT_LAVALINK_CONFIG, lavalinkConfig, type LavalinkDeps } from '../deps.ts';
import type { Track } from 'lavalink-client';

export interface NowPlayingCardAttachment {
	url: string;
	filename: string;
	file: AttachmentBuilder;
	fresh: boolean;
	trackKey: string;
}

type CachedCard = { trackKey: string; buffer: Buffer; filename: string };
type PendingCard = { player: CustomPlayer; trackKey: string; promise: Promise<CachedCard | null> };

export interface NowPlayingCardStore {
	cache: Map<string, CachedCard>;
	pending: Map<string, PendingCard>;
	retryAfter: Map<string, { player: CustomPlayer; trackKey: string; until: number }>;
}

function getStore(deps: LavalinkDeps): NowPlayingCardStore {
	return deps.nowPlayingCards;
}

const NEXT_TRACK_COUNT = 3;

/** The card's progress bar is a snapshot, so the key moves to a new bucket every `cardProgressStepMs` (0 = never). */
function progressBucket(player: CustomPlayer, current: Track, step: number): string {
	if (current.info.isStream || step <= 0) return 'x';
	return String(Math.floor(Math.min(player.position ?? 0, current.info.duration || 0) / step));
}

function queueSignature(player: CustomPlayer): string {
	const queued = getUserQueuedTracks(player);
	const next = queued.slice(0, NEXT_TRACK_COUNT).map((track) => track.info.identifier || track.info.title);
	return `${queued.length}:${next.join(',')}`;
}

export function filterLabels(state: PlayerFilterState | undefined): string[] {
	if (!state) return [];
	const labels: string[] = state.toggles.map((name) => FILTER_TOGGLES.find((toggle) => toggle.name === name)?.label ?? name);
	if (state.eqPreset) labels.push(`EQ ${state.eqPreset.name}${state.eqPreset.modified ? '(수정됨)' : ''}`);
	else if (!isFlatEq(state.eq)) labels.push('EQ 사용자 지정');
	return labels;
}

export function getNowPlayingCardKey(
	player: CustomPlayer,
	cardProgressStepMs: number = DEFAULT_LAVALINK_CONFIG.notifier.cardProgressStepMs
): string | null {
	const current = nowPlayingTrack(player);
	if (!current) return null;
	const identity = current.info.identifier || `${current.info.title}::${current.info.author}`;
	const chapterIndex = currentChapterIndex(player);
	return [
		identity,
		`v${player.volume ?? 0}`,
		`c${chapterIndex ?? 'none'}`,
		`r${player.repeatMode ?? 'off'}${player.paused ? ':paused' : ''}`,
		`p${progressBucket(player, current, cardProgressStepMs)}`,
		`q${queueSignature(player)}`,
		`f${filterLabels(player.filterState).join(',')}`
	].join('::');
}

export function sameNowPlayingTrackIdentity(a: string, b: string): boolean {
	return a.split('::v')[0] === b.split('::v')[0];
}

function requesterInfo(deps: LavalinkDeps, player: CustomPlayer): { name: string; truncatedName: string; avatarUrl: string | null } | null {
	const id = requesterIdOf(nowPlayingTrack(player) ?? undefined);
	if (!id) return null;
	const member = deps.client.guilds.cache.get(player.guildId)?.members.cache.get(id);
	if (!member) return null;
	const name = member.displayName;
	const truncatedName = name.length > 12 ? `${name.slice(0, 12)}…` : name;
	return { name, truncatedName, avatarUrl: member.displayAvatarURL({ size: 128, extension: 'png' }) };
}

function safeFilename(trackKey: string): string {
	// Keep filename stable per track so Discord replaces the attachment in-place across state updates.
	let h = 2166136261;
	const identity = trackKey.split('::v')[0];
	for (let i = 0; i < identity.length; i++) h = Math.imul(h ^ identity.charCodeAt(i), 16777619);
	return `nowplaying-${(h >>> 0).toString(36)}.png`;
}

const MAX_CARD_DURATION_MS = 24 * 3600_000;

function clip(value: string, max: number): string {
	return value.trim().slice(0, max);
}

function clampDurationMs(value: number | undefined | null): number {
	if (!Number.isFinite(value)) return 0;
	return Math.min(MAX_CARD_DURATION_MS, Math.max(0, Math.round(value!)));
}

function brandLine(): string {
	return `${BOT_NAME} ${isDev ? `${versionInfo.getGitBranch()}/${versionInfo.getGitHash()}` : `${versionInfo.getVersion()} (${versionInfo.getGitHash()})`}`.slice(
		0,
		120
	);
}

async function renderCard(deps: LavalinkDeps, player: CustomPlayer, current: Track, trackKey: string): Promise<CachedCard | null> {
	const queuedTracks = getUserQueuedTracks(player);
	const requesterId = requesterIdOf(current ?? undefined);
	const durationMs = clampDurationMs(current.info.duration);
	const positionMs = Math.min(clampDurationMs(player.position), durationMs);
	const buffer = await deps.dataApi
		.renderNowPlayingCard({
			trackId: clip(current.info.identifier || current.info.title || 'unknown', 200) || 'unknown',
			title: clip(current.info.title || '제목 없음', 200) || '제목 없음',
			artist: clip(current.info.author ?? '', 200),
			artworkUrl: current.info.artworkUrl ?? null,
			positionMs,
			durationMs,
			isStream: current.info.isStream ?? false,
			isPaused: player.paused ?? false,
			repeatMode: player.repeatMode ?? 'off',
			isRecommended: requesterId === RELATED_TRACK_REQUESTER_ID,
			nextTracks: queuedTracks.slice(0, NEXT_TRACK_COUNT).map((track) => ({
				title: clip(track.info.title || '제목 없음', 200) || '제목 없음',
				artist: track.info.author ? clip(track.info.author, 200) : null
			})),
			queueCount: Math.min(10_000, queuedTracks.length),
			queueRemainingMs: clampDurationMs(remainingUntilQueueEnd(player, queuedTracks)),
			volume: player.volume ?? null,
			nodeId: player.node?.id ? clip(player.node.id, 100) : null,
			brandLine: brandLine(),
			chapter: (() => {
				const chapter = currentChapter(player);
				const name = chapter ? clip(chapter.name, 120) : '';
				return chapter && name ? { name, startMs: clampDurationMs(chapter.start), endMs: clampDurationMs(chapter.end) } : null;
			})(),
			requester: (() => {
				const info = requesterInfo(deps, player);
				return info ? { name: clip(info.truncatedName, 64), avatarUrl: info.avatarUrl } : null;
			})(),
			trackUrl: current.info.uri ?? null,
			filters: filterLabels(player.filterState)
				.slice(0, 8)
				.map((label) => clip(label, 60)),
			sourceName: current.info.sourceName ? clip(current.info.sourceName, 40) || null : null
		})
		.catch(() => null);
	if (!buffer) return null;

	return { trackKey, buffer, filename: safeFilename(trackKey) };
}

function attachment(card: CachedCard, fresh: boolean): NowPlayingCardAttachment {
	return {
		url: `attachment://${card.filename}`,
		filename: card.filename,
		file: new AttachmentBuilder(card.buffer, { name: card.filename }),
		fresh,
		trackKey: card.trackKey
	};
}

export async function resolveNowPlayingCard(deps: LavalinkDeps, player: CustomPlayer): Promise<NowPlayingCardAttachment | null> {
	const current = nowPlayingTrack(player);
	const stepMs = lavalinkConfig(deps).notifier.cardProgressStepMs;
	const trackKey = getNowPlayingCardKey(player, stepMs);
	if (!current || !trackKey) return null;
	const { cache: cardCache, pending: pendingCards, retryAfter } = getStore(deps);

	const cached = cardCache.get(player.guildId);
	if (cached && cached.trackKey === trackKey) return attachment(cached, false);
	const failed = retryAfter.get(player.guildId);
	if (failed?.player === player && failed.trackKey === trackKey && failed.until > Date.now()) return null;

	let pending = pendingCards.get(player.guildId);
	if (!pending || pending.player !== player || pending.trackKey !== trackKey) {
		const request: PendingCard = {
			player,
			trackKey,
			promise: renderCard(deps, player, current, trackKey)
				.then((card) => {
					if (pendingCards.get(player.guildId) !== request || getNowPlayingCardKey(player, stepMs) !== trackKey) return null;
					if (!card) {
						retryAfter.set(player.guildId, { player, trackKey, until: Date.now() + 5000 });
						return null;
					}
					retryAfter.delete(player.guildId);
					cardCache.set(player.guildId, card);
					return card;
				})
				.finally(() => {
					if (pendingCards.get(player.guildId) === request) pendingCards.delete(player.guildId);
				})
		};
		pendingCards.set(player.guildId, request);
		pending = request;
	}

	const card = await pending.promise;
	if (!card || getNowPlayingCardKey(player, stepMs) !== trackKey || cardCache.get(player.guildId) !== card) return null;
	return attachment(card, true);
}

export function getCachedNowPlayingCard(deps: LavalinkDeps, player: CustomPlayer): NowPlayingCardAttachment | null {
	const card = getStore(deps).cache.get(player.guildId);
	return card && card.trackKey === getNowPlayingCardKey(player, lavalinkConfig(deps).notifier.cardProgressStepMs) ? attachment(card, false) : null;
}

export function getDisplayNowPlayingCard(deps: LavalinkDeps, player: CustomPlayer): NowPlayingCardAttachment | null {
	const currentKey = getNowPlayingCardKey(player, lavalinkConfig(deps).notifier.cardProgressStepMs);
	const card = getStore(deps).cache.get(player.guildId);
	if (!card || !currentKey) return null;
	if (card.trackKey === currentKey) return attachment(card, false);
	return sameNowPlayingTrackIdentity(card.trackKey, currentKey) ? attachment(card, false) : null;
}

export function clearNowPlayingCard(deps: LavalinkDeps, guildId: string): void {
	const store = getStore(deps);
	store.cache.delete(guildId);
	store.pending.delete(guildId);
	store.retryAfter.delete(guildId);
}
