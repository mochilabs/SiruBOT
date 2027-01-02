import type { ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS, playerWebControlRequestSchema, playerWebPlayUriSchema, redisIdSchema } from '@sirubot/utils';
import { MUSIC_CHART_SIZE, musicChartIdSchema } from '@sirubot/utils/charts';
import { fetchMusicChart } from '../providers/crawlerClient.ts';
import { getLogger } from '../utils/logger.ts';
import { metrics } from '../utils/metrics.ts';
import { sendError, guildIdParams, playerUserIdSchema, replyBotRelayFailure, type ReplySink } from './common.ts';
import { searchLavalinkYoutube } from '../providers/lavalinkSearch.ts';
import { guildPlaybackErrors, recordPlaybackEvent, type PlaybackEventType } from '../services/playbackStore.ts';
import { activeGuildIds, getPlayerState, playerHubStatus, subscribeSse } from '../services/playerHub.ts';
import { requestPlayerWeb, type PlayerWebResult } from '../services/playerWebHub.ts';

const logger = getLogger('player-routes');

const MAX_BACKPRESSURE_DROPS = 3;

export function registerPlayerRoutes(fastify: FastifyInstance, deps: { lavalinkRestUrl?: string; lavalinkPassword?: string }): void {
	// Hijacked responses are invisible to fastify.close(), which would wait on them forever.
	const openStreams = new Set<ServerResponse>();
	fastify.addHook('preClose', async () => {
		for (const stream of [...openStreams]) stream.end();
	});

	fastify.get('/v1/youtube/search', async (request, reply) => {
		const parsed = z
			.object({ query: z.string().trim().min(1).max(200), limit: z.coerce.number().int().min(1).max(30).optional() })
			.safeParse(request.query);
		if (!parsed.success) return reply.code(400).send({ error: 'invalid_query', message: '검색어는 1~200자까지 입력해 주세요.' });
		if (!deps.lavalinkRestUrl || !deps.lavalinkPassword) {
			return reply.code(503).send({ error: 'lavalink_not_configured', message: '유튜브 검색이 아직 설정되지 않았어요.' });
		}

		try {
			const tracks = await searchLavalinkYoutube(deps.lavalinkRestUrl, deps.lavalinkPassword, parsed.data.query, parsed.data.limit);
			return { tracks };
		} catch {
			return reply.code(502).send({
				error: 'lavalink_search_failed',
				message: 'YouTube 검색 실패. 잠시 후 다시 시도해 주세요.'
			});
		}
	});

	const playbackEventSchema = z.object({
		type: z.enum(['track_start', 'track_end', 'track_stuck', 'track_error', 'queue_end', 'playback_abort', 'node_disconnect', 'node_error']),
		guildId: redisIdSchema.nullable().default(null),
		nodeId: z.string().max(100).nullable().default(null),
		shardId: z.number().int().min(0).nullable().default(null),
		trackTitle: z.string().max(500).nullable().default(null),
		trackAuthor: z.string().max(500).nullable().default(null),
		trackId: z.string().max(200).nullable().default(null),
		reason: z.string().max(200).nullable().default(null),
		consecutiveErrors: z.number().int().min(0).max(100).default(0)
	});
	fastify.post('/v1/playback/events', async (request, reply) => {
		try {
			const body = playbackEventSchema.parse(request.body);
			recordPlaybackEvent({ ...body, type: body.type as PlaybackEventType, at: Date.now() });
			return reply.send({ ok: true });
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/playback/errors/:guildId', async (request, reply) => {
		try {
			const { guildId } = guildIdParams.parse(request.params);
			return reply.send({ errors: guildPlaybackErrors(guildId) });
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/player/:guildId', async (request, reply) => {
		try {
			const { guildId } = guildIdParams.parse(request.params);
			return reply.send({
				player: getPlayerState(guildId),
				hub: playerHubStatus()
			});
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/player/:guildId/stream', async (request, reply) => {
		// Validate before hijack() so ZodError returns 400 instead of an unhandled 500.
		let guildId: string;
		try {
			({ guildId } = guildIdParams.parse(request.params));
		} catch (error) {
			sendError(reply, error);
			return;
		}
		reply.hijack();
		const raw = reply.raw;
		let closed = false;
		let draining = false;
		let backpressureDrops = 0;
		let pendingState: string | null = null;
		let keepalive: ReturnType<typeof setInterval> | null = null;
		let unsubscribe: (() => void) | null = null;

		const onDrain = () => {
			draining = false;
			backpressureDrops = 0;
			if (pendingState === null || closed) return;
			const payload = pendingState;
			pendingState = null;
			writeSse(`event: state\ndata: ${payload}\n\n`);
		};

		const dropForBackpressure = (): void => {
			backpressureDrops++;
			if (backpressureDrops >= MAX_BACKPRESSURE_DROPS) {
				cleanup();
				raw.destroy();
			}
		};

		const cleanup = () => {
			if (closed) return;
			closed = true;
			openStreams.delete(raw);
			raw.off?.('drain', onDrain);
			if (keepalive) {
				clearInterval(keepalive);
				keepalive = null;
			}
			unsubscribe?.();
			unsubscribe = null;
		};

		raw.once('error', cleanup);
		raw.once('close', cleanup);

		const writeSse = (chunk: string): void => {
			if (closed || raw.writableEnded || raw.destroyed) {
				cleanup();
				return;
			}
			if (draining) {
				dropForBackpressure();
				return;
			}
			try {
				const ok = raw.write(chunk);
				if (!ok && !closed) {
					draining = true;
					backpressureDrops = 0;
					raw.once('drain', onDrain);
				}
			} catch {
				cleanup();
				raw.destroy();
			}
		};

		raw.writeHead(200, {
			'content-type': 'text/event-stream',
			'cache-control': 'no-cache, no-transform',
			connection: 'keep-alive',
			'x-accel-buffering': 'no'
		});
		writeSse('retry: 3000\n\n');
		if (closed) return;

		const send = (payload: string): void => {
			if (closed) return;
			// 느린 클라이언트는 흘린 상태들 대신 마지막 상태를 drain 뒤에 한 번 받아요.
			if (draining) {
				pendingState = payload;
				dropForBackpressure();
				return;
			}
			writeSse(`event: state\ndata: ${payload}\n\n`);
		};

		openStreams.add(raw);
		unsubscribe = subscribeSse(guildId, send);
		send(JSON.stringify({ player: getPlayerState(guildId), hub: playerHubStatus() }));
		if (closed) return;

		keepalive = setInterval(() => {
			writeSse(': keepalive\n\n');
		}, 15_000);
		keepalive.unref?.();
	});

	const playerWebSearchSchema = z.object({
		guildId: redisIdSchema,
		userId: playerUserIdSchema,
		query: z.string().trim().min(1).max(200)
	});
	const playerWebPlaySchema = z.object({
		guildId: redisIdSchema,
		userId: playerUserIdSchema,
		// Enforce http/https only to prevent Lavalink SSRF.
		uri: playerWebPlayUriSchema
	});
	const playerWebPlayPlaylistSchema = z.object({
		guildId: redisIdSchema,
		userId: playerUserIdSchema,
		playlistId: z.string().uuid(),
		trackIds: z.array(z.string().min(1).max(64)).min(1).max(PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS).optional()
	});
	const playerWebPlayChartSchema = z.object({
		guildId: redisIdSchema,
		userId: playerUserIdSchema,
		chartId: musicChartIdSchema,
		count: z.number().int().min(1).max(MUSIC_CHART_SIZE)
	});
	const playerWebControlSchema = playerWebControlRequestSchema.and(z.object({ userId: playerUserIdSchema }));
	const playerVoiceContextQuery = z.object({ userId: playerUserIdSchema });

	const playerActiveSchema = z.object({ guildIds: z.array(redisIdSchema).max(200) });

	function replyPlayerWebResult(reply: ReplySink, result: PlayerWebResult): unknown {
		if (result.ok) {
			return reply.send({
				ok: true,
				tracks: result.tracks ?? null,
				voice: result.voice ?? null,
				play: result.play ?? null,
				filterPresets: result.filterPresets ?? null,
				filterPreset: result.filterPreset ?? null
			});
		}
		return replyBotRelayFailure(reply, result.reason, {
			code: result.code ?? 'web_player_rejected',
			message: result.message,
			fallback: '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.'
		});
	}

	fastify.post('/v1/internal/player/active', async (request, reply) => {
		try {
			const { guildIds } = playerActiveSchema.parse(request.body);
			return reply.send({ ok: true, guildIds: activeGuildIds(guildIds) });
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.post('/v1/internal/player/search', async (request, reply) => {
		try {
			const { guildId, userId, query } = playerWebSearchSchema.parse(request.body);
			const result = await requestPlayerWeb({
				requestId: crypto.randomUUID(),
				guildId,
				userId,
				kind: 'search',
				query
			});
			metrics.request('player-web-search');
			return replyPlayerWebResult(reply, result);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.post('/v1/internal/player/play', async (request, reply) => {
		try {
			const { guildId, userId, uri } = playerWebPlaySchema.parse(request.body);
			const result = await requestPlayerWeb({
				requestId: crypto.randomUUID(),
				guildId,
				userId,
				kind: 'play',
				uri
			});
			metrics.request('player-web-play');
			return replyPlayerWebResult(reply, result);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.post('/v1/internal/player/play-playlist', async (request, reply) => {
		try {
			const { guildId, userId, playlistId, trackIds } = playerWebPlayPlaylistSchema.parse(request.body);
			const result = await requestPlayerWeb({
				requestId: crypto.randomUUID(),
				guildId,
				userId,
				kind: 'play-playlist',
				playlistId,
				...(trackIds !== undefined ? { trackIds } : {})
			});
			metrics.request('player-web-play-playlist');
			return replyPlayerWebResult(reply, result);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.post('/v1/internal/player/play-chart', async (request, reply) => {
		try {
			const { guildId, userId, chartId, count } = playerWebPlayChartSchema.parse(request.body);
			const result = await requestPlayerWeb({ requestId: crypto.randomUUID(), guildId, userId, kind: 'play-chart', chartId, count });
			metrics.request('player-web-play-chart');
			return replyPlayerWebResult(reply, result);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/charts/:id', async (request, reply) => {
		try {
			const { id } = z.object({ id: musicChartIdSchema }).parse(request.params);
			const chart = await fetchMusicChart(id).catch((error: unknown) => {
				logger.warn(`chart ${id} unavailable: ${String(error)}`);
				return null;
			});
			if (!chart)
				return reply.code(502).send({ error: 'chart_unavailable', message: '지금은 차트를 불러올 수 없어요. 잠시 후 다시 시도해 주세요.' });
			return reply.send(chart);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.post('/v1/internal/player/control', async (request, reply) => {
		try {
			const raw = typeof request.body === 'object' && request.body !== null ? (request.body as Record<string, unknown>) : {};
			const payload = playerWebControlSchema.parse({ ...raw, requestId: crypto.randomUUID(), kind: 'control' });
			const result = await requestPlayerWeb(payload);
			metrics.request('player-web-control');
			return replyPlayerWebResult(reply, result);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.get('/v1/player/:guildId/voice-context', async (request, reply) => {
		try {
			const { guildId } = guildIdParams.parse(request.params);
			const { userId } = playerVoiceContextQuery.parse(request.query);
			const result = await requestPlayerWeb({
				requestId: crypto.randomUUID(),
				guildId,
				userId,
				kind: 'voice-context'
			});
			metrics.request('player-web-voice-context');
			return replyPlayerWebResult(reply, result);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	const filterPresetSaveSchema = z.object({
		guildId: redisIdSchema,
		userId: playerUserIdSchema,
		presetId: z.string().uuid().optional(),
		name: z.string().trim().min(1).max(32),
		bands: z.array(z.number().finite()).length(10)
	});
	const filterPresetDeleteSchema = z.object({
		guildId: redisIdSchema,
		userId: playerUserIdSchema,
		presetId: z.string().uuid()
	});

	fastify.get('/v1/internal/player/:guildId/filter-presets', async (request, reply) => {
		try {
			const { guildId } = guildIdParams.parse(request.params);
			const { userId } = playerVoiceContextQuery.parse(request.query);
			return replyPlayerWebResult(
				reply,
				await requestPlayerWeb({ requestId: crypto.randomUUID(), guildId, userId, kind: 'filter-preset-list' })
			);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.post('/v1/internal/player/filter-presets', async (request, reply) => {
		try {
			const parsed = filterPresetSaveSchema.parse(request.body);
			const result = await requestPlayerWeb({ requestId: crypto.randomUUID(), ...parsed, kind: 'filter-preset-save' });
			return replyPlayerWebResult(reply, result);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.delete('/v1/internal/player/filter-presets', async (request, reply) => {
		try {
			const parsed = filterPresetDeleteSchema.parse(request.body);
			const result = await requestPlayerWeb({ requestId: crypto.randomUUID(), ...parsed, kind: 'filter-preset-delete' });
			return replyPlayerWebResult(reply, result);
		} catch (error) {
			return sendError(reply, error);
		}
	});
}
