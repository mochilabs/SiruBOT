import { container } from '@sapphire/framework';
import { commandLabel } from '../../../lib/commandMention.ts';
import { singleFlightPerGuild } from '../../../lib/singleFlight.ts';
import {
	playerWebControlRequestSchema,
	playerWebFilterPresetDeleteRequestSchema,
	playerWebFilterPresetListRequestSchema,
	playerWebFilterPresetSaveRequestSchema,
	playerWebPlayChartRequestSchema,
	playerWebPlayPlaylistRequestSchema,
	playerWebPlayRequestSchema,
	playerWebRpc,
	PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS,
	PLAYER_WEB_MAX_SEARCH_TRACKS,
	playerWebSearchRequestSchema,
	playerWebVoiceContextRequestSchema
} from '@sirubot/utils';
import type {
	PlayerWebControlRequest,
	PlayerWebFilterPresetDeleteRequest,
	PlayerWebFilterPresetListRequest,
	PlayerWebFilterPresetSaveRequest,
	PlayerWebPlayChartRequest,
	PlayerWebPlayPlaylistRequest,
	PlayerWebPlayRequest,
	PlayerWebSearchRequest,
	PlayerWebTrack,
	PlayerWebVoiceContextRequest
} from '@sirubot/utils';
import { MUSIC_CHARTS } from '@sirubot/utils/charts';
import { MessageFlags, type Channel, type ContainerBuilder, type Guild, type GuildMember } from 'discord.js';
import type { Track, UnresolvedTrack } from 'lavalink-client';
import { trackPlayFeedback } from '../discord/utils/playFeedback.ts';
import { playChart } from '../discord/utils/playChart.ts';
import { actorFromMember, type Actor } from '../application/actor.ts';
import { canAddTracks, canControlMusic, MUSIC_ACCESS_MESSAGES } from '../application/access.ts';
import type { PlaylistPlaybackContext } from '../application/playlistPlayback.ts';
import type { MusicRequester } from '../application/play.ts';
import { getUserQueuedTracks } from '../lavalink/autoPlayRelated.ts';
import { AppError, stripCustomEmoji } from '../../../lib/appError.ts';
import { MixerRequestError } from '../lavalink/mixerProtocol.ts';
import { getConfig } from '../../../lib/config.ts';
import { ownedChannelId } from '../../../lib/guildChannelChecks.ts';
import type { RedisLogger } from '../../../lib/redisPublisher.ts';
import { createRedisResponder, DEFAULT_RESPONDER_ERROR_MESSAGE, type RedisBinding, type RedisRpcPayload } from '../../../lib/redisResponder.ts';
import * as guildChannels from '../../../services/guildSettings/channels.ts';
import * as guildPlayback from '../../../services/guildSettings/playback.ts';

type Payload = RedisRpcPayload<typeof playerWebRpc>;

const PLAY_COOLDOWN_MS = 2_500;

function toTrackSummaries(tracks: readonly (Track | UnresolvedTrack)[]): PlayerWebTrack[] {
	return tracks.slice(0, PLAYER_WEB_MAX_SEARCH_TRACKS).map((track) => ({
		title: track.info.title?.slice(0, 200) ?? '알 수 없는 곡',
		author: track.info.author?.slice(0, 120) ?? '알 수 없는 아티스트',
		durationMs: track.info.duration ?? 0,
		artworkUrl:
			track.info.artworkUrl && /^https:\/\//i.test(track.info.artworkUrl) && track.info.artworkUrl.length <= 500 ? track.info.artworkUrl : null,
		uri: track.info.uri ?? '',
		sourceName: typeof track.info.sourceName === 'string' ? track.info.sourceName : null,
		isStream: track.info.isStream ?? false
	}));
}

const PREVIOUS_PLAY_IN_FLIGHT_MESSAGE = '이전 재생 요청을 처리 중이에요. 잠시 후 다시 시도해 주세요.';
const PLAY_TOO_FAST_MESSAGE = '방금 재생을 요청했어요. 잠시 후 다시 시도해 주세요.';
const INVALID_PAYLOAD_MESSAGE = '요청을 처리하지 못했어요. 새로고침한 뒤 다시 시도해 주세요.';
const MEMBER_NOT_FOUND_MESSAGE = '서버에서 멤버를 찾을 수 없어요.';

const UNICODE_MUSIC_EMOJI = /[🎵🎧🔗🔇🔊🔍❌ℹ⚠]\uFE0F?\s*/gu;
const DISCORD_BOLD_MARKDOWN = /\*\*([^*]+)\*\*/g;
const DISCORD_INLINE_CODE = /`([^`]+)`/g;
const DISCORD_CHANNEL_MENTION = /<#\d+>/g;

const WEB_PLAYER_TEXT_OVERRIDES: readonly [RegExp, string][] = [
	[/^시루와 같은 음성 채널에 들어와 주세요\. 지금은 <#\d+>에 있어요\.$/, '시루와 같은 음성 채널에 들어와 주세요.'],
	[/^(?:<@&\d+>|DJ) 역할이 있거나 음성 채널에 혼자 있을 때만 할 수 있어요\.[\s\S]*$/, 'DJ 역할이 있거나 음성 채널에 혼자 있을 때만 할 수 있어요.'],
	[new RegExp(`^현재 곡이 없어요\\. 먼저 ${commandLabel('play', '으로/로')} 곡을 추가해 주세요\\.$`), '현재 곡이 없어요. 먼저 곡을 추가해 주세요.'],
	[
		new RegExp(`^이어 재생할 곡이 없어요\\. ${commandLabel('play', '으로/로')} 곡을 추가해 주세요\\.$`),
		'이어 재생할 곡이 없어요. 먼저 곡을 추가해 주세요.'
	],
	[/^올바른 시간 형식이 아니에요\.\s*\(예:[^)]+\)$/, '올바른 시간 형식이 아니에요.'],
	[
		/^다른 플레이리스트를 대기열에 이어 붙이는 중이에요\. 끝난 뒤 다시 시도해 주세요\.$/,
		'다른 플레이리스트를 대기열에 추가하는 중이에요. 끝나면 다시 시도해 주세요.'
	],
	[/^지금 음악 서버에 연결할 수 없어요\. 목록은 그대로 유지돼요\.$/, '지금 음악 서버에 연결할 수 없어요. 목록은 그대로 유지돼요.'],
	[/^음성 채널이 바뀌었어요\. 현재 채널에서 다시 실행해 주세요\.$/, '음성 채널이 바뀌었어요. 현재 채널에서 다시 시도해 주세요.'],
	[
		/^(\d+곡(?:\(첫 묶음\))?)을 모두 불러오지 못했어요\. 대기열에는 아무 곡도 추가하지 않았어요\. 잠시 후 다시 시도해 주세요\.$/,
		'$1을 모두 불러오지 못했어요. 대기열에 곡을 추가하지 않았어요. 잠시 후 다시 시도해 주세요.'
	]
];

function sanitizeWebPlayerText(raw: string): string {
	const plain = stripCustomEmoji(raw).replace(UNICODE_MUSIC_EMOJI, '').trim();
	for (const [pattern, replacement] of WEB_PLAYER_TEXT_OVERRIDES) {
		if (pattern.test(plain)) return plain.replace(pattern, replacement);
	}
	return plain.replace(DISCORD_BOLD_MARKDOWN, '$1').replace(DISCORD_INLINE_CODE, '$1').replace(DISCORD_CHANNEL_MENTION, '그 채널').trim();
}

export function toWebPlayerError(error: AppError): string {
	return sanitizeWebPlayerText(error.userMessage);
}

export function createPlayerWebResponder(): RedisBinding {
	const inFlight = singleFlightPerGuild();
	const cooldowns = new Map<string, number>();

	const pruneCooldowns = (): void => {
		if (cooldowns.size < 1000) return;
		for (const [key, timestamp] of cooldowns) {
			if (Date.now() - timestamp > 10_000) cooldowns.delete(key);
		}
	};

	const handleFilterPresetList = async (guild: Guild, request: PlayerWebFilterPresetListRequest): Promise<Payload> => {
		const member = await fetchMember(guild, request.userId);
		if (!member) return { error: MEMBER_NOT_FOUND_MESSAGE };
		return { filterPresets: await container.filters.listUserEqPresets(request.userId) };
	};

	const handleFilterPresetSave = async (guild: Guild, request: PlayerWebFilterPresetSaveRequest): Promise<Payload> => {
		const member = await fetchMember(guild, request.userId);
		if (!member) return { error: MEMBER_NOT_FOUND_MESSAGE };
		return {
			filterPreset: await container.filters.saveUserEqPreset(actorFromMember(member), {
				id: request.presetId,
				name: request.name,
				bands: request.bands
			})
		};
	};

	const handleFilterPresetDelete = async (guild: Guild, request: PlayerWebFilterPresetDeleteRequest): Promise<Payload> => {
		const member = await fetchMember(guild, request.userId);
		if (!member) return { error: MEMBER_NOT_FOUND_MESSAGE };
		await container.filters.deleteUserEqPreset(actorFromMember(member), request.presetId);
		return {};
	};

	const handleVoiceContext = async (guild: Guild, request: PlayerWebVoiceContextRequest): Promise<Payload> => {
		const member = await fetchMember(guild, request.userId);
		if (!member) return { error: MEMBER_NOT_FOUND_MESSAGE };
		const voiceChannelId = member.voice?.channelId ?? null;
		const voiceChannel = voiceChannelId ? guild.channels.cache.get(voiceChannelId) : null;
		const botChannelId = botVoiceChannelId(guild);
		return {
			voice: {
				inVoice: Boolean(voiceChannelId),
				voiceChannelName: voiceChannel?.name ?? null,
				botVoiceChannelName: (botChannelId ? guild.channels.cache.get(botChannelId)?.name : null) ?? null,
				sharesBotVoice: voiceChannelId !== null && voiceChannelId === botChannelId,
				...(await musicCapabilities(guild, member))
			}
		};
	};

	const handleSearch = async (guild: Guild, request: PlayerWebSearchRequest): Promise<Payload> => {
		const playback = await resolvePlaybackMember(guild, request.userId);
		if ('error' in playback) return { error: playback.error };
		const outcome = await container.musicPlay.preview(playback.actor, {
			query: request.query,
			platform: 'ytsearch',
			requester: playback.requester
		});
		return { tracks: toTrackSummaries(outcome.tracks) };
	};

	const handlePlay = async (guild: Guild, request: PlayerWebPlayRequest, logger: RedisLogger): Promise<Payload> => {
		const { guildId } = request;
		if (inFlight.has(guildId)) {
			return { error: PREVIOUS_PLAY_IN_FLIGHT_MESSAGE };
		}

		const cooldownKey = `${guildId}:${request.userId}`;
		const last = cooldowns.get(cooldownKey) ?? 0;
		if (Date.now() - last < PLAY_COOLDOWN_MS) {
			return { error: PLAY_TOO_FAST_MESSAGE };
		}

		return inFlight.run(
			guildId,
			() => ({ error: PREVIOUS_PLAY_IN_FLIGHT_MESSAGE }),
			async () => {
				const playback = await resolvePlaybackMember(guild, request.userId);
				if ('error' in playback) return { error: playback.error };

				cooldowns.set(cooldownKey, Date.now());
				pruneCooldowns();
				const result = await container.musicPlay.play(
					playback.actor,
					{
						query: request.uri,
						platform: 'ytsearch',
						requester: playback.requester,
						textChannelId: playback.textChannelId,
						pinTextChannel: playback.pinTextChannel
					},
					{ kind: 'all' }
				);

				const track = result.playlist?.selectedTrack ?? result.queued[0];
				if (!track) throw new Error(`web play: 검색 결과 트랙이 없어요 (guild ${guildId}, uri ${request.uri})`);
				const panelChannelId = await guildChannels.getPanelChannel(container.guildService, guildId);
				if (!panelChannelId || panelChannelId !== result.player.textChannelId) {
					await sendFeedbackMessage(
						logger,
						guildId,
						result.player.textChannelId,
						await trackPlayFeedback(result.player, track, request.userId, result.wasIdle, {
							fromDashboard: { url: dashboardServerUrl(guildId) }
						})
					);
				}
				// Adding during a recommendation's crossfade replaces it, so the song plays now even though the player was busy.
				const started = result.wasIdle || result.player.queue.current === track;
				const queueIndex = getUserQueuedTracks(result.player).indexOf(track as Track);
				return {
					play: {
						status: started ? 'started' : 'queued',
						title: track.info.title.slice(0, 500),
						count: Math.max(1, result.queued.length),
						...(!started && queueIndex >= 0 ? { position: queueIndex + 1 } : {})
					}
				};
			}
		);
	};

	/** 여러 곡을 넣는 요청이에요. 서버마다 한 번에 하나만 받고, 곡을 넣을 수 있는 사람인지 확인해요. */
	const queueMany = async (
		guild: Guild,
		{ guildId, userId }: PlayerWebPlayPlaylistRequest | PlayerWebPlayChartRequest,
		run: (context: PlaylistPlaybackContext) => Promise<{ error: string } | { title: string; count: number }>
	): Promise<Payload> => {
		if (inFlight.has(guildId) || container.playlistPlayback.isLoading(guildId)) return { error: PREVIOUS_PLAY_IN_FLIGHT_MESSAGE };
		const cooldownKey = `${guildId}:${userId}`;
		if (Date.now() - (cooldowns.get(cooldownKey) ?? 0) < PLAY_COOLDOWN_MS) return { error: PLAY_TOO_FAST_MESSAGE };
		cooldowns.set(cooldownKey, Date.now());
		pruneCooldowns();
		return inFlight.run(
			guildId,
			() => ({ error: PREVIOUS_PLAY_IN_FLIGHT_MESSAGE }),
			async () => {
				const member = await fetchMember(guild, userId);
				if (!member) return { error: MEMBER_NOT_FOUND_MESSAGE };
				const { canPlay } = await musicCapabilities(guild, member);
				if (!canPlay) {
					return {
						error: sanitizeWebPlayerText(
							member.voice.channelId ? MUSIC_ACCESS_MESSAGES.sameVoiceRequired() : MUSIC_ACCESS_MESSAGES.voiceRequired()
						)
					};
				}
				const playback = await resolvePlaybackMember(guild, userId);
				if ('error' in playback) return { error: playback.error };
				const wasPlaying = Boolean(container.audio.getPlayer(guildId)?.queue.current);
				const outcome = await run({
					guildId,
					channelId: playback.textChannelId,
					member,
					user: { id: userId, username: playback.requester.username }
				});
				if ('error' in outcome) return outcome;
				return {
					play: { status: wasPlaying ? 'queued' : 'started', title: outcome.title.slice(0, 500), count: Math.max(1, outcome.count) }
				};
			}
		);
	};

	const handlePlayPlaylist = (guild: Guild, request: PlayerWebPlayPlaylistRequest): Promise<Payload> =>
		queueMany(guild, request, async (context) => {
			const playlist = await container.db.playlist.findFirst({ where: { id: request.playlistId, userId: request.userId } });
			if (!playlist) return { error: '플레이리스트를 찾을 수 없어요.' };
			const picked = request.trackIds ? new Set(request.trackIds) : null;
			const entries = await container.db.playlistTrack.findMany({
				where: { playlistId: playlist.id, ...(picked ? { trackId: { in: [...picked] } } : {}) },
				include: { track: true },
				orderBy: { position: 'asc' },
				take: PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS
			});
			const tracks = entries.filter((entry) => entry.track);
			if (!tracks.length) return { error: '재생할 곡이 없어요.' };
			const outcome = await container.playlistPlayback.playSavedTracksProgressive(context, tracks);
			return { title: playlist.name, count: outcome.total };
		});

	const handlePlayChart = (guild: Guild, request: PlayerWebPlayChartRequest): Promise<Payload> =>
		queueMany(guild, request, async (context) => {
			const chart = await container.crawler.fetchChart(request.chartId);
			return { title: MUSIC_CHARTS[request.chartId].label, count: await playChart(context, chart.entries.slice(0, request.count)) };
		});

	const handleControl = async (guild: Guild, request: PlayerWebControlRequest): Promise<Payload> => {
		const member = await fetchMember(guild, request.userId);
		if (!member) return { error: MEMBER_NOT_FOUND_MESSAGE };
		await applyMusicControl(request, member);
		return {};
	};

	return createRedisResponder(
		playerWebRpc,
		async ({ guild, request, logger }) => {
			const { guildId, kind } = request;
			const rejectPayload = (): Payload => {
				logger.debug(`웹 플레이어 ${kind} 요청 본문 검증 실패 (guild ${guildId})`);
				return { error: INVALID_PAYLOAD_MESSAGE };
			};
			try {
				switch (kind) {
					case 'filter-preset-list': {
						const parsed = playerWebFilterPresetListRequestSchema.safeParse(request);
						return parsed.success ? await handleFilterPresetList(guild, parsed.data) : rejectPayload();
					}
					case 'filter-preset-save': {
						const parsed = playerWebFilterPresetSaveRequestSchema.safeParse(request);
						return parsed.success ? await handleFilterPresetSave(guild, parsed.data) : rejectPayload();
					}
					case 'filter-preset-delete': {
						const parsed = playerWebFilterPresetDeleteRequestSchema.safeParse(request);
						return parsed.success ? await handleFilterPresetDelete(guild, parsed.data) : rejectPayload();
					}
					case 'voice-context': {
						const parsed = playerWebVoiceContextRequestSchema.safeParse(request);
						return parsed.success ? await handleVoiceContext(guild, parsed.data) : rejectPayload();
					}
					case 'search': {
						const parsed = playerWebSearchRequestSchema.safeParse(request);
						return parsed.success ? await handleSearch(guild, parsed.data) : rejectPayload();
					}
					case 'play': {
						const parsed = playerWebPlayRequestSchema.safeParse(request);
						return parsed.success ? await handlePlay(guild, parsed.data, logger) : rejectPayload();
					}
					case 'play-playlist': {
						const parsed = playerWebPlayPlaylistRequestSchema.safeParse(request);
						return parsed.success ? await handlePlayPlaylist(guild, parsed.data) : rejectPayload();
					}
					case 'play-chart': {
						const parsed = playerWebPlayChartRequestSchema.safeParse(request);
						return parsed.success ? await handlePlayChart(guild, parsed.data) : rejectPayload();
					}
					case 'control': {
						const parsed = playerWebControlRequestSchema.safeParse(request);
						return parsed.success ? await handleControl(guild, parsed.data) : rejectPayload();
					}
				}
			} catch (error) {
				if (error instanceof AppError) {
					throw new AppError(error.kind, toWebPlayerError(error), { code: error.code, cause: error });
				}
				throw error;
			}
		},
		{
			errorMessage: (request) =>
				request.kind === 'control' ? '재생을 제어하지 못했어요. 잠시 후 다시 시도해 주세요.' : DEFAULT_RESPONDER_ERROR_MESSAGE
		}
	);
}

async function applyMusicControl(request: PlayerWebControlRequest, member: GuildMember): Promise<void> {
	const actor = actorFromMember(member);
	switch (request.action) {
		case 'volume':
			if (typeof request.value !== 'number') throw new Error(`control volume: value 누락 (guild ${request.guildId})`);
			await container.music.setVolume(actor, request.value);
			return;
		case 'pause':
			await container.music.pause(actor);
			return;
		case 'resume':
			await container.music.resume(actor);
			return;
		case 'stop':
			await container.music.stop(actor);
			return;
		case 'repeat': {
			const current =
				container.audio.getPlayer(request.guildId)?.repeatMode ?? (await guildPlayback.getRepeat(container.guildService, request.guildId));
			await container.music.setRepeat(actor, current === 'off' ? 'track' : current === 'track' ? 'queue' : 'off');
			return;
		}
		case 'skip':
			await container.music.skipNow(actor);
			return;
		case 'previous':
			await container.music.previous(actor);
			return;
		case 'seek':
			if (typeof request.positionMs !== 'number') throw new Error(`control seek: positionMs 누락 (guild ${request.guildId})`);
			await container.music.seek(actor, request.positionMs);
			return;
		case 'queue-jump':
			if (typeof request.index !== 'number') throw new Error(`control queue-jump: index 누락 (guild ${request.guildId})`);
			await container.music.skipNow(actor, { to: request.index + 1, ...(request.uid ? { uid: request.uid } : {}) });
			return;
		case 'queue-shuffle':
			await container.queueControl.shuffle(actor, { source: 'playerWeb' });
			return;
		case 'queue-clear':
			await container.queueControl.clear(actor, { source: 'playerWeb' });
			return;
		case 'queue-remove-mine':
			await container.queueControl.removeByRequester(actor, actor.userId, { source: 'playerWeb' });
			return;
		case 'queue-remove':
			if (typeof request.index !== 'number') throw new Error(`control queue-remove: index 누락 (guild ${request.guildId})`);
			await container.queueControl.remove(actor, request.index, { source: 'playerWeb', ...(request.uid ? { uid: request.uid } : {}) });
			return;
		case 'queue-move':
			if (typeof request.from !== 'number' || typeof request.to !== 'number')
				throw new Error(`control queue-move: from/to 누락 (guild ${request.guildId})`);
			await container.queueControl.move(actor, request.from, request.to, {
				source: 'playerWeb',
				...(request.uid ? { uid: request.uid } : {}),
				...(request.toUid ? { toUid: request.toUid } : {})
			});
			return;
		case 'filter-toggles':
			if (!request.toggles) throw new Error(`control filter-toggles: toggles 누락 (guild ${request.guildId})`);
			await container.filters.setToggles(actor, request.toggles);
			return;
		case 'filter-eq':
			if (!request.bands) throw new Error(`control filter-eq: bands 누락 (guild ${request.guildId})`);
			await container.filters.setEq(actor, request.bands);
			return;
		case 'filter-preset-builtin':
			if (!request.presetId) throw new Error(`control filter-preset-builtin: presetId 누락 (guild ${request.guildId})`);
			await container.filters.applyBuiltinEqPreset(actor, request.presetId);
			return;
		case 'filter-preset-user':
			if (!request.presetId) throw new Error(`control filter-preset-user: presetId 누락 (guild ${request.guildId})`);
			await container.filters.applyUserEqPreset(actor, request.presetId);
			return;
		case 'filter-spatial':
			await container.filters.setSpatial(actor, request.spatial).catch((error: unknown) => {
				if (!(error instanceof MixerRequestError)) throw error;
				container.logger.warn(`[mixer] 공간 음향 요청 실패 (guild ${request.guildId}): ${error.message}`);
				throw new AppError(
					'unavailable',
					error.status === 501
						? '지금은 공간 음향을 쓸 수 없어요. 연결된 음악 서버가 아직 지원하지 않아요.'
						: '공간 음향을 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.',
					{ cause: error }
				);
			});
			return;
		case 'filter-reset':
			await container.filters.reset(actor);
			return;
	}
}

async function resolvePlaybackMember(
	guild: Guild,
	userId: string
): Promise<{ error: string } | { actor: Actor; requester: MusicRequester; textChannelId: string | null; pinTextChannel: boolean }> {
	const member = await fetchMember(guild, userId);
	if (!member) return { error: MEMBER_NOT_FOUND_MESSAGE };
	const defaultChannel = ownedChannelId(guild, await guildChannels.getPanelChannel(container.guildService, guild.id));
	// 이미 컨트롤러가 떠 있는 플레이어의 채널은 덮어쓰지 않아요 — 덮어쓰면 컨트롤러 메시지와 채널이 어긋나 갱신이 멈춰요.
	const existingChannel = container.audio.getPlayer(guild.id)?.textChannelId ?? null;
	return {
		actor: actorFromMember(member),
		requester: { id: userId, username: member.displayName },
		textChannelId: defaultChannel ?? existingChannel ?? guild.systemChannelId ?? null,
		pinTextChannel: defaultChannel !== null
	};
}

async function fetchMember(guild: Guild | null, userId: string): Promise<GuildMember | null> {
	if (!guild) return null;
	const cached = guild.members.cache.get(userId);
	if (cached) return cached;
	return guild.members.fetch(userId).catch(() => null);
}

function dashboardServerUrl(guildId: string): string | null {
	const base = getConfig().links.dashboardUrl;
	return base ? `${base}/servers/${guildId}` : null;
}

function botVoiceChannelId(guild: Guild): string | null {
	return guild.members.me?.voice.channelId ?? container.audio.getPlayer(guild.id)?.voiceChannelId ?? null;
}

async function musicCapabilities(guild: Guild, member: GuildMember): Promise<{ canPlay: boolean; canControl: boolean }> {
	const actor = actorFromMember(member);
	const botChannelId = botVoiceChannelId(guild);
	const djRoleId = await guildPlayback.getDJRole(container.guildService, guild.id);
	return {
		canPlay: canAddTracks(actor, botChannelId, djRoleId),
		canControl: canControlMusic(actor, botChannelId, djRoleId)
	};
}

async function sendFeedbackMessage(
	logger: RedisLogger,
	guildId: string,
	textChannelId: string | null | undefined,
	components: ContainerBuilder[]
): Promise<void> {
	if (!textChannelId) return;
	const guild = container.client.guilds.cache.get(guildId);
	const channel: Channel | undefined = guild?.channels.cache.get(textChannelId);
	if (!channel?.isTextBased()) return;
	await channel
		.send({
			flags: MessageFlags.IsComponentsV2,
			components,
			allowedMentions: { users: [], roles: [] }
		})
		.catch((error) => logger.warn(`웹 플레이어 피드백 전송 실패 (guild ${guildId}): ${error}`));
}
