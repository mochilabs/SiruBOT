import type { FastifyInstance } from 'fastify';
import { BoundedMap } from '@sirubot/utils/boundedMap';

const VOICES_TTL_MS = 5 * 60_000;
const CACHE_MAX = 50;
const USER_ID_PATTERN = /^\d{1,20}$/;

export interface TtsProxyDeps {
	ttsUrl?: string;
}

interface VoiceItem {
	id: string;
	name: string;
	backend: string;
	languages: string[];
	kind: 'preset' | 'clone';
	available: boolean;
	credit?: string;
}

interface CachedVoice {
	item: VoiceItem;
	visibility?: string;
	ownerUserId?: string;
}

function parseVoices(body: { voices?: unknown }): CachedVoice[] {
	const voices: CachedVoice[] = [];
	for (const raw of Array.isArray(body.voices) ? body.voices : []) {
		if (typeof raw !== 'object' || raw === null) continue;
		const { id, name, backend, languages, kind, available, credit, owner_user_id, visibility } = raw as Record<string, unknown>;
		if (typeof id !== 'string' || !id) continue;
		const item: VoiceItem = {
			id,
			name: typeof name === 'string' && name ? name : id,
			backend: typeof backend === 'string' ? backend : '',
			languages: Array.isArray(languages) ? languages.filter((l): l is string => typeof l === 'string') : [],
			kind: kind === 'clone' ? 'clone' : 'preset',
			available: typeof available === 'boolean' ? available : true
		};
		if (typeof credit === 'string' && credit) item.credit = credit;
		voices.push({
			item,
			visibility: typeof visibility === 'string' ? visibility : undefined,
			ownerUserId: typeof owner_user_id === 'string' ? owner_user_id : undefined
		});
	}
	return voices;
}

export function registerTtsRoutes(fastify: FastifyInstance, deps: TtsProxyDeps): void {
	const base = deps.ttsUrl?.replace(/\/+$/, '');
	const cache = new BoundedMap<string, { at: number; voices: CachedVoice[] }>(CACHE_MAX);

	fastify.get<{ Querystring: { lang?: string; user_id?: string } }>('/v1/tts/voices', async (request, reply) => {
		if (!base) return reply.code(503).send({ error: 'tts_unavailable', message: 'TTS 서버가 설정되지 않았어요.' });
		const lang = (request.query.lang ?? '').trim().toLowerCase().slice(0, 16);
		const userId = (request.query.user_id ?? '').trim();
		if (userId && !USER_ID_PATTERN.test(userId)) {
			return reply.code(400).send({ error: 'invalid_params', message: 'user_id가 올바르지 않아요.' });
		}
		const params = new URLSearchParams();
		if (lang) params.set('lang', lang);
		const key = params.toString();

		const visibleTo = (voices: CachedVoice[]) =>
			voices.filter((v) => v.visibility !== 'private' || (userId !== '' && v.ownerUserId === userId)).map((v) => v.item);

		const hit = cache.get(key);
		if (hit && Date.now() - hit.at < VOICES_TTL_MS) return reply.send({ items: visibleTo(hit.voices) });

		try {
			const res = await fetch(`${base}/v1/voices${key ? `?${key}` : ''}`, { signal: AbortSignal.timeout(5_000) });
			if (!res.ok) return reply.code(502).send({ error: 'tts_upstream', message: '음성 목록을 불러오지 못했어요.' });
			const voices = parseVoices((await res.json()) as { voices?: unknown });
			if (voices.length > 0) cache.set(key, { at: Date.now(), voices });
			return reply.send({ items: visibleTo(voices) });
		} catch {
			return reply.code(502).send({ error: 'tts_unreachable', message: 'TTS 서버에 연결하지 못했어요.' });
		}
	});
}
