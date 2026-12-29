import type { FastifyInstance } from 'fastify';
import { BoundedMap } from '@sirubot/utils/boundedMap';

const VOICES_TTL_MS = 5 * 60_000;
const CACHE_MAX = 50;

export interface TtsProxyDeps {
	ttsUrl?: string;
}

interface VoiceItem {
	id: string;
	name: string;
	backend: string;
	languages: string[];
	available: boolean;
	credit?: string;
}

function parseVoices(body: { voices?: unknown }): VoiceItem[] {
	const voices: VoiceItem[] = [];
	for (const raw of Array.isArray(body.voices) ? body.voices : []) {
		if (typeof raw !== 'object' || raw === null) continue;
		const { id, name, backend, languages, kind, available, credit } = raw as Record<string, unknown>;
		// The router lists leftover recordings of the removed cloning feature until they are erased.
		if (typeof id !== 'string' || !id || kind === 'clone') continue;
		const item: VoiceItem = {
			id,
			name: typeof name === 'string' && name ? name : id,
			backend: typeof backend === 'string' ? backend : '',
			languages: Array.isArray(languages) ? languages.filter((l): l is string => typeof l === 'string') : [],
			available: typeof available === 'boolean' ? available : true
		};
		if (typeof credit === 'string' && credit) item.credit = credit;
		voices.push(item);
	}
	return voices;
}

export function registerTtsRoutes(fastify: FastifyInstance, deps: TtsProxyDeps): void {
	const base = deps.ttsUrl?.replace(/\/+$/, '');
	const cache = new BoundedMap<string, { at: number; voices: VoiceItem[] }>(CACHE_MAX);

	fastify.get<{ Querystring: { lang?: string; user_id?: string } }>('/v1/tts/voices', async (request, reply) => {
		if (!base) return reply.code(503).send({ error: 'tts_unavailable', message: 'TTS 서버가 설정되지 않았어요.' });
		const lang = (request.query.lang ?? '').trim().toLowerCase().slice(0, 16);
		const params = new URLSearchParams();
		if (lang) params.set('lang', lang);
		const userId = /^\d{17,20}$/.test(request.query.user_id ?? '') ? request.query.user_id : undefined;
		if (userId) params.set('user_id', userId);
		const key = params.toString();

		// A user's list holds private voices they can add or erase at any moment, so it is never cached.
		const hit = userId ? undefined : cache.get(key);
		if (hit && Date.now() - hit.at < VOICES_TTL_MS) return reply.send({ items: hit.voices });

		try {
			const res = await fetch(`${base}/v1/voices${key ? `?${key}` : ''}`, { signal: AbortSignal.timeout(5_000) });
			if (!res.ok) return reply.code(502).send({ error: 'tts_upstream', message: '음성 목록을 불러오지 못했어요.' });
			const voices = parseVoices((await res.json()) as { voices?: unknown });
			if (voices.length > 0 && !userId) cache.set(key, { at: Date.now(), voices });
			return reply.send({ items: voices });
		} catch {
			return reply.code(502).send({ error: 'tts_unreachable', message: 'TTS 서버에 연결하지 못했어요.' });
		}
	});
}
