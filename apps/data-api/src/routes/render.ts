import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { greetingConfigSchema, redisIdSchema } from '@sirubot/utils';
import { deduped } from '../utils/dedup.ts';
import { metrics } from '../utils/metrics.ts';
import { DataApiError } from './serveCached.ts';
import { playerUserIdSchema, sendDomainError, sendError } from './common.ts';
import { THEME_PRESET_DEFAULT, THEME_PRESETS } from '@sirubot/utils/guildSettingsContract';
import { renderProfileCard } from '../renderers/profile/profileCard.tsx';
import { renderProfileCardTicket } from '../renderers/profile/profileCardTicket.tsx';
import { normalizeGreetingBackground, normalizeGreetingLayerImage } from '../renderers/greeting/memberGreetingCard.ts';
import { renderGreetingCard } from '../renderers/greeting/greetingCard.ts';
import { renderNowPlayingCard } from '../renderers/now-playing/nowPlayingCard.tsx';
import { renderOhaasaCard, renderOhaasaTopCard } from '../renderers/ohaasa/ohaasaCard.tsx';
import { ohaasaCardSchema, ohaasaTopCardSchema } from './ohaasaCardSchema.ts';
import { renderWeatherCard } from '../renderers/weather/weatherCard.tsx';
import { weatherCardSchema } from './weatherCardSchema.ts';
import { renderWrappedCard } from '../renderers/wrapped/wrappedCard.tsx';
import { getDb } from '../services/db.ts';
import { loadWrappedStats, resolveWrappedRange } from '../services/wrapped.ts';

function payloadHash(payload: unknown): string {
	return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

export function registerRenderRoutes(fastify: FastifyInstance): void {
	const topTracksSchema = z
		.array(
			z.object({
				title: z.string().trim().max(120),
				artist: z.string().trim().max(120),
				thumbnailUrl: z.string().url().nullable().default(null)
			})
		)
		.max(3)
		.default([]);
	const nowPlayingSchema = z
		.object({
			title: z.string().trim().min(1).max(200),
			artist: z.string().trim().max(120).default(''),
			thumbnailUrl: z.string().url().nullable().default(null)
		})
		.nullable()
		.default(null);
	const profileCardSchema = z.object({
		preset: z.enum(['dark', 'ticket', 'dashboard', 'light', 'aura']).default('dark'),
		themePreset: z.enum(THEME_PRESETS).default(THEME_PRESET_DEFAULT),
		bannerUrl: z.string().url().nullable().default(null),
		listenText: z.string().trim().max(40).default(''),
		checkinStreak: z.number().int().min(0).max(100_000).nullable().default(null),
		userId: redisIdSchema,
		displayName: z.string().trim().min(1).max(64),
		username: z.string().trim().min(1).max(64),
		avatarUrl: z.string().url().nullable().default(null),
		status: z.enum(['online', 'idle', 'dnd', 'invisible']).default('online'),
		statusLabel: z.string().trim().max(24).default(''),
		intro: z.string().trim().max(120).default(''),
		accountCreated: z.string().trim().max(40).nullable().default(null),
		guildJoinedAt: z.string().trim().max(40).nullable().default(null),
		roleChips: z.array(z.string().trim().min(1).max(100)).max(4).default([]),
		guildTag: z
			.string()
			.trim()
			.min(1)
			.max(8)
			.regex(/^[A-Za-z0-9]+$/, '영문/숫자 4자리 태그만 지원해요')
			.nullable()
			.default(null),
		guildTagBadgeUrl: z.string().url().nullable().default(null),
		playlistCount: z.number().int().min(0).max(1000).default(0),
		requestedCount: z.number().int().min(0).max(10_000_000).default(0),
		topTracks: topTracksSchema,
		nowPlaying: nowPlayingSchema
	});
	fastify.post('/v1/image/profile', async (request, reply) => {
		try {
			const body = profileCardSchema.parse(request.body);
			const dateFmt = (iso: string | null): string => {
				if (!iso) return '';
				const d = new Date(iso);
				if (Number.isNaN(d.getTime())) return '';
				return `${d.getFullYear()}. ${String(d.getMonth() + 1).padStart(2, '0')}. ${String(d.getDate()).padStart(2, '0')}`;
			};
			const statusLabelMap: Record<string, string> = { online: '온라인', idle: '자리 비움', dnd: '방해 금지', invisible: '오프라인' };
			const buffer = await deduped(`img:card:${body.userId}:${payloadHash(body)}`, () => {
				const card = {
					displayName: body.displayName,
					username: body.username,
					avatarUrl: body.avatarUrl,
					guildTag: body.guildTag,
					status: body.status,
					statusLabel: body.statusLabel || statusLabelMap[body.status] || '온라인',
					intro: body.intro,
					createdText: dateFmt(body.accountCreated),
					joinedText: dateFmt(body.guildJoinedAt),
					roleChips: body.roleChips,
					playlistCount: body.playlistCount,
					requestedCount: body.requestedCount,
					listenText: body.listenText,
					checkinStreak: body.checkinStreak,
					topTracks: body.topTracks,
					nowPlaying: body.nowPlaying
				};
				if (body.preset === 'ticket') return renderProfileCardTicket(card);
				return renderProfileCard({
					...card,
					variant: body.preset === 'dark' ? 'dashboard' : body.preset,
					bannerUrl: body.bannerUrl,
					themePreset: body.themePreset
				});
			});
			metrics.request(`image-profile-${body.preset}`);
			return reply.type('image/png').send(buffer);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	const greetingContextSchema = z.object({
		userId: redisIdSchema,
		username: z.string().trim().min(1).max(64),
		displayName: z.string().trim().min(1).max(64),
		guildName: z.string().trim().max(64).nullable().default(null),
		avatarUrl: z.string().url().nullable().default(null),
		memberCount: z.number().int().min(0).max(100_000_000)
	});
	const memberCardSchema = z.object({
		guildId: redisIdSchema,
		kind: z.enum(['welcome', 'goodbye', 'birthday']),
		config: greetingConfigSchema,
		context: greetingContextSchema
	});
	fastify.post('/v1/image/member-card', { bodyLimit: 4 * 1024 * 1024 }, async (request, reply) => {
		try {
			const body = memberCardSchema.parse(request.body);
			const image = body.config.image;
			if (!image) {
				throw new DataApiError(400, 'greeting_image_missing', '이미지 설정이 비어 있어요. useImage를 켜고 배경을 지정해 주세요.');
			}
			const context = {
				userId: body.context.userId,
				displayName: body.context.displayName,
				guildName: body.context.guildName ?? '',
				memberCount: body.context.memberCount,
				avatarUrl: body.context.avatarUrl
			};
			const card = await deduped(`img:greeting:${body.guildId}:${body.kind}:${body.context.userId}:${payloadHash(body)}`, () =>
				renderGreetingCard(image, context)
			);
			metrics.request(`image-member-card-${body.kind}`);
			return reply.type(card.contentType).send(card.buffer);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	const greetingBackgroundSchema = z.object({
		dataUri: z
			.string()
			.regex(/^data:image\/(png|jpeg|webp|gif);base64,/, 'PNG, JPEG, WEBP, GIF 형식만 지원해요.')
			.max(12_000_000)
	});
	const registerGreetingImageNormalizeRoute = (path: string, metric: string, normalize: (dataUri: string) => Promise<string>) => {
		fastify.post(path, { bodyLimit: 8 * 1024 * 1024 }, async (request, reply) => {
			try {
				const body = greetingBackgroundSchema.parse(request.body);
				const dataUri = await normalize(body.dataUri);
				metrics.request(metric);
				return reply.send({ dataUri });
			} catch (error) {
				if (error instanceof Error && error.name === 'GreetingBackgroundError') return sendDomainError(reply, error, 'greeting_error');
				return sendError(reply, error);
			}
		});
	};
	registerGreetingImageNormalizeRoute('/v1/image/member-card/background', 'image-member-card-background', normalizeGreetingBackground);
	registerGreetingImageNormalizeRoute('/v1/image/member-card/layer-image', 'image-member-card-layer-image', normalizeGreetingLayerImage);

	const nowPlayingCardSchema = z.object({
		trackId: z.string().trim().min(1).max(200),
		title: z.string().trim().min(1).max(200),
		artist: z.string().trim().max(200).default(''),
		artworkUrl: z.string().url().nullable().default(null),
		positionMs: z
			.number()
			.int()
			.min(0)
			.max(24 * 3600_000)
			.default(0),
		durationMs: z
			.number()
			.int()
			.min(0)
			.max(24 * 3600_000)
			.default(0),
		isStream: z.boolean().default(false),
		isPaused: z.boolean().default(false),
		repeatMode: z.enum(['off', 'track', 'queue']).default('off'),
		isRecommended: z.boolean().default(false),
		nextTracks: z
			.array(
				z.object({
					title: z.string().trim().min(1).max(200),
					artist: z.string().trim().max(200).nullable().default(null)
				})
			)
			.max(3)
			.default([]),
		queueCount: z.number().int().min(0).max(10_000).default(0),
		queueRemainingMs: z
			.number()
			.int()
			.min(0)
			.max(24 * 3600_000)
			.default(0),
		volume: z.number().int().min(0).max(1000).nullable().default(null),
		nodeId: z.string().trim().min(1).max(100).nullable().default(null),
		brandLine: z.string().trim().min(1).max(120).nullable().default(null),
		chapter: z
			.object({
				name: z.string().trim().min(1).max(120),
				startMs: z
					.number()
					.int()
					.min(0)
					.max(24 * 3600_000),
				endMs: z
					.number()
					.int()
					.min(0)
					.max(24 * 3600_000)
			})
			.nullable()
			.default(null),
		requester: z
			.object({
				name: z.string().trim().min(1).max(64),
				avatarUrl: z.string().url().nullable().default(null)
			})
			.nullable()
			.default(null),
		trackUrl: z.string().url().nullable().default(null)
	});
	fastify.post('/v1/image/nowplaying', async (request, reply) => {
		try {
			const body = nowPlayingCardSchema.parse(request.body);
			const buffer = await deduped(`img:nowplaying:${body.trackId}:${payloadHash({ ...body, positionMs: 0 })}`, () =>
				renderNowPlayingCard(body)
			);
			metrics.request('image-nowplaying');
			return reply.type('image/png').send(buffer);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.post('/v1/image/ohaasa', async (request, reply) => {
		try {
			const body = ohaasaCardSchema.parse(request.body);
			const buffer = await deduped(`img:ohaasa:${body.date || 'nodate'}:${body.zodiacCode}`, () => renderOhaasaCard(body));
			metrics.request('image-ohaasa');
			return reply.type('image/png').send(buffer);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.post('/v1/image/ohaasa/top', async (request, reply) => {
		try {
			const body = ohaasaTopCardSchema.parse(request.body);
			const key = body.items.map((item) => `${item.rank}-${item.zodiacCode}`).join(',');
			const buffer = await deduped(`img:ohaasa-top:${body.date || 'nodate'}:${key}`, () => renderOhaasaTopCard(body));
			metrics.request('image-ohaasa-top');
			return reply.type('image/png').send(buffer);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.post('/v1/image/weather', async (request, reply) => {
		try {
			const body = weatherCardSchema.parse(request.body);
			const buffer = await deduped(`img:weather:${body.scope}:${payloadHash(body)}`, () => renderWeatherCard(body));
			metrics.request('image-weather');
			return reply.type('image/png').send(buffer);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	const wrappedCardSchema = z.object({
		userId: playerUserIdSchema,
		guildId: redisIdSchema.nullable().default(null),
		displayName: z.string().trim().min(1).max(64),
		avatarUrl: z.string().url().nullable().default(null),
		period: z.enum(['month', 'year', 'all']).default('month')
	});
	fastify.post('/v1/image/wrapped', async (request, reply) => {
		try {
			const body = wrappedCardSchema.parse(request.body);
			const db = getDb();
			if (!db) throw new DataApiError(503, 'db_unavailable', 'DB가 연결되지 않아 Wrapped를 만들 수 없어요.');
			const range = resolveWrappedRange(body.period);
			const stats = await loadWrappedStats(db, { userId: body.userId, guildId: body.guildId, from: range.from, to: range.to });
			const buffer = await renderWrappedCard({
				displayName: body.displayName,
				avatarUrl: body.avatarUrl,
				periodLabel: range.label,
				scopeLabel: body.guildId ? '이 서버' : '모든 서버',
				stats
			});
			metrics.request('image-wrapped');
			return reply.type('image/png').send(buffer);
		} catch (error) {
			return sendError(reply, error);
		}
	});
}
