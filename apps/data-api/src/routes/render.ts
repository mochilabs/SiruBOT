import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { flightStatusSchema } from '@sirubot/utils';
import { GREETING_RENDER_BODY_BYTES } from '@sirubot/utils/memberGreeting';
import {
	captchaImageSchema,
	greetingBackgroundSchema,
	memberCardSchema,
	nowPlayingCardSchema,
	ohaasaCardSchema,
	ohaasaTopCardSchema,
	playlistCoverSchema,
	profileCardSchema,
	voiceServerCardSchema,
	weatherCardSchema,
	wrappedCardSchema
} from '@sirubot/utils/dataApiContract';
import { deduped } from '@sirubot/app-kit';
import { metrics } from '../utils/metrics.ts';
import { DataApiError } from './serveCached.ts';
import { sendDomainError, sendError } from './common.ts';
import { renderProfileCard } from '../renderers/profile/profileCard.tsx';
import { renderProfileCardTicket } from '../renderers/profile/profileCardTicket.tsx';
import { normalizeGreetingBackground, normalizeGreetingLayerImage } from '../renderers/greeting/memberGreetingCard.ts';
import { renderGreetingCard } from '../renderers/greeting/greetingCard.ts';
import { renderNowPlayingCard } from '../renderers/now-playing/nowPlayingCard.tsx';
import { renderOhaasaCard, renderOhaasaTopCard } from '../renderers/ohaasa/ohaasaCard.tsx';
import { renderCaptcha } from '../renderers/captcha/captcha.tsx';
import { renderFlightCard } from '../renderers/flight/flightCard.tsx';
import { renderPlaylistCover } from '../renderers/playlist-cover/playlistCover.tsx';
import { renderVoiceServerCard } from '../renderers/voice-server/voiceServerCard.tsx';
import { renderWeatherCard } from '../renderers/weather/weatherCard.tsx';
import { renderWrappedCard } from '../renderers/wrapped/wrappedCard.tsx';
import { getDb } from '../services/db.ts';
import { loadWrappedStats, resolveWrappedRange } from '../services/wrapped.ts';

function payloadHash(payload: unknown): string {
	return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

export interface RenderRouteDeps {
	nowPlayingProgressStepMs?: number;
}

export function quantizeNowPlayingPosition(positionMs: number, stepMs: number): number {
	return stepMs > 0 ? Math.floor(positionMs / stepMs) * stepMs : positionMs;
}

export function registerRenderRoutes(fastify: FastifyInstance, deps: RenderRouteDeps = {}): void {
	const progressStepMs = deps.nowPlayingProgressStepMs ?? 30_000;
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

	fastify.post('/v1/image/member-card', { bodyLimit: GREETING_RENDER_BODY_BYTES }, async (request, reply) => {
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

	fastify.post('/v1/image/nowplaying', async (request, reply) => {
		try {
			const body = nowPlayingCardSchema.parse(request.body);
			const quantizedPositionMs = quantizeNowPlayingPosition(body.positionMs, progressStepMs);
			const buffer = await deduped(`img:nowplaying:${body.trackId}:${payloadHash({ ...body, positionMs: quantizedPositionMs })}`, () =>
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

	fastify.post('/v1/image/flight', async (request, reply) => {
		try {
			const body = flightStatusSchema.parse(request.body);
			const buffer = await deduped(`img:flight:${payloadHash(body)}`, () => renderFlightCard(body));
			metrics.request('image-flight');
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

	fastify.post('/v1/image/captcha', async (request, reply) => {
		try {
			const { text } = captchaImageSchema.parse(request.body);
			metrics.request('image-captcha');
			return reply.type('image/png').send(await renderCaptcha(text));
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.post('/v1/image/voice-server', async (request, reply) => {
		try {
			const body = voiceServerCardSchema.parse(request.body);
			const buffer = await deduped(`img:voice-server:${payloadHash(body)}`, () => renderVoiceServerCard(body));
			metrics.request('image-voice-server');
			return reply.type('image/png').send(buffer);
		} catch (error) {
			return sendError(reply, error);
		}
	});

	fastify.post('/v1/image/playlist-cover', async (request, reply) => {
		try {
			const body = playlistCoverSchema.parse(request.body);
			const buffer = await deduped(`img:playlist-cover:${payloadHash(body)}`, () => renderPlaylistCover(body.urls));
			if (!buffer) throw new DataApiError(404, 'artwork_unavailable', '앨범 그림을 불러오지 못했어요.');
			metrics.request('image-playlist-cover');
			return reply.type('image/png').send(buffer);
		} catch (error) {
			return sendError(reply, error);
		}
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
