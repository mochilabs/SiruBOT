import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setConfigForTesting } from '../../../lib/config.ts';
import { makeTestConfig } from '../../../lib/config.testing.ts';
import { resolveTtsVoiceId, TtsError, ttsErrorMessage, TtsService } from './ttsService.ts';
import { getTtsConfig } from '../ttsConfig.ts';

const mocks = vi.hoisted(() => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const fetchMock = vi.hoisted(() => vi.fn());
vi.stubGlobal('fetch', fetchMock);

const STREAM_URL = 'http://router:8000/tts/stream/0123456789abcdef0123456789abcdef';

/** Avoids the duplicated undici-types Response (TS2741). */
function respondJson(status: number, body: unknown, headers?: Record<string, string>) {
	return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

function errorEnvelope(status: number, code: string, headers?: Record<string, string>) {
	return respondJson(status, { error: { code, message: code } }, headers);
}

const PREPARED = {
	stream_url: STREAM_URL,
	stream_id: '01JSTREAM',
	expires_at: 1_797_755_230,
	voice_id: 'supertonic:F1',
	backend: 'supertonic'
};

function routeFetch(handlers: { readyz?: () => any; prepare?: () => any; voices?: () => any }): void {
	fetchMock.mockImplementation(async (input: string | URL | Request) => {
		const url = String(input instanceof Request ? input.url : input);
		if (url.includes('/readyz')) return handlers.readyz ? handlers.readyz() : new Response('', { status: 200 });
		if (url.includes('/tts/prepare')) return handlers.prepare ? handlers.prepare() : respondJson(200, PREPARED);
		if (url.includes('/v1/voices')) return handlers.voices ? handlers.voices() : respondJson(200, { voices: [] });
		throw new Error(`unexpected fetch: ${url}`);
	});
}

function envOn(): void {
	setConfigForTesting(makeTestConfig({ SIRU_TTS_URL: 'http://tts.invalid' }));
}

function envOff(): void {
	setConfigForTesting(makeTestConfig());
}

function service() {
	return new TtsService({ logger: mocks.logger as never, getTtsConfig });
}

function callsTo(path: string) {
	return fetchMock.mock.calls.filter(([input]) => String(input).includes(path));
}

function bodyOf(path: string): Record<string, unknown> {
	const call = callsTo(path)[0];
	return JSON.parse(String((call[1] as RequestInit).body)) as Record<string, unknown>;
}

beforeEach(() => {
	vi.clearAllMocks();
	envOn();
	routeFetch({});
});
afterEach(() => {
	setConfigForTesting(null);
	vi.unstubAllGlobals();
	vi.stubGlobal('fetch', fetchMock);
});

describe('getTtsConfig', () => {
	it('is null without a url and trims trailing slashes', () => {
		expect(getTtsConfig()).toEqual({ url: 'http://tts.invalid' });
		setConfigForTesting(makeTestConfig({ SIRU_TTS_URL: 'http://tts.invalid///' }));
		expect(getTtsConfig()?.url).toBe('http://tts.invalid');
		envOff();
		expect(getTtsConfig()).toBeNull();
	});
});

describe('resolveTtsVoiceId', () => {
	it('prefers utterance override, then user, then guild, then the router default', () => {
		expect(resolveTtsVoiceId({ override: 'voicevox:3', user: 'supertonic:F1', guild: 'supertonic:M1' })).toBe('voicevox:3');
		expect(resolveTtsVoiceId({ user: 'supertonic:F1', guild: 'supertonic:M1' })).toBe('supertonic:F1');
		expect(resolveTtsVoiceId({ user: null, guild: 'supertonic:M1' })).toBe('supertonic:M1');
		expect(resolveTtsVoiceId({ override: null, user: null })).toBeUndefined();
	});
});

describe('TtsService.prepare', () => {
	it('refuses when not configured', async () => {
		envOff();
		const tts = service();
		expect(tts.isEnabled()).toBe(false);
		expect(mocks.logger.warn).toHaveBeenCalledTimes(1);
		await expect(tts.prepare('hi')).rejects.toMatchObject({ code: 'not_configured' });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('sends the v3 body and maps the stream response', async () => {
		const stream = await service().prepare('안녕하세요', {
			voiceId: 'supertonic:F1',
			guildId: 'g1',
			userId: 'u1',
			idempotencyKey: 'msg-1',
			prefetch: true
		});
		expect(bodyOf('/tts/prepare')).toEqual({
			text: '안녕하세요',
			voice_id: 'supertonic:F1',
			guild_id: 'g1',
			user_id: 'u1',
			idempotency_key: 'msg-1',
			language_fallback: true,
			prefetch: true
		});
		expect(stream).toEqual({
			streamUrl: STREAM_URL,
			streamId: '01JSTREAM',
			expiresAt: 1_797_755_230_000,
			voiceId: 'supertonic:F1',
			backend: 'supertonic',
			fallbackFrom: null
		});
	});

	it('omits optional fields and never sends v2 fields', async () => {
		await service().prepare('hi');
		const body = bodyOf('/tts/prepare');
		expect(body).toEqual({ text: 'hi', language_fallback: true });
		for (const key of ['return_url', 'voice_fallback', 'emotion', 'voice']) expect(body).not.toHaveProperty(key);
	});

	it('exposes fallback_from', async () => {
		routeFetch({ prepare: () => respondJson(200, { ...PREPARED, fallback_from: 'voicevox:3' }) });
		await expect(service().prepare('hello', { voiceId: 'voicevox:3' })).resolves.toMatchObject({ fallbackFrom: 'voicevox:3' });
	});

	it('checks readyz once before the first prepare', async () => {
		routeFetch({ readyz: () => errorEnvelope(503, 'not_ready') });
		const tts = service();
		await expect(tts.prepare('a')).rejects.toMatchObject({ code: 'not_ready' });
		expect(callsTo('/tts/prepare')).toHaveLength(0);

		routeFetch({});
		await tts.prepare('b');
		await tts.prepare('c');
		expect(callsTo('/readyz')).toHaveLength(2);
	});

	it('re-checks readiness after a 503 not_ready from prepare', async () => {
		const tts = service();
		await tts.prepare('a');
		routeFetch({ prepare: () => errorEnvelope(503, 'not_ready', { 'Retry-After': '30' }) });
		await expect(tts.prepare('b')).rejects.toMatchObject({ code: 'not_ready', status: 503 });
		routeFetch({});
		await tts.prepare('c');
		expect(callsTo('/readyz')).toHaveLength(2);
	});

	it('retries once on 503 no_backend honoring Retry-After', async () => {
		let calls = 0;
		routeFetch({ prepare: () => (++calls === 1 ? errorEnvelope(503, 'no_backend', { 'Retry-After': '0' }) : respondJson(200, PREPARED)) });
		await expect(service().prepare('hi')).resolves.toMatchObject({ streamUrl: STREAM_URL });
		expect(calls).toBe(2);
	});

	it('retries 502 synthesis_failed once, then gives up', async () => {
		routeFetch({ prepare: () => errorEnvelope(502, 'synthesis_failed', { 'Retry-After': '0' }) });
		await expect(service().prepare('hi')).rejects.toMatchObject({ code: 'synthesis_failed', status: 502 });
		expect(callsTo('/tts/prepare')).toHaveLength(2);
	});

	it('does not retry 4xx errors', async () => {
		routeFetch({ prepare: () => errorEnvelope(404, 'voice_not_found') });
		await expect(service().prepare('hi', { voiceId: 'nope:1' })).rejects.toMatchObject({ code: 'voice_not_found', status: 404 });
		expect(callsTo('/tts/prepare')).toHaveLength(1);
	});

	it('falls back to an http_<status> code when the body is not an envelope', async () => {
		routeFetch({ prepare: () => new Response('boom', { status: 400 }) });
		await expect(service().prepare('hi')).rejects.toMatchObject({ code: 'http_400' });
	});

	it('rejects a success body without stream_url', async () => {
		routeFetch({ prepare: () => respondJson(200, { stream_id: 'x' }) });
		await expect(service().prepare('hi')).rejects.toMatchObject({ code: 'bad_response' });
	});

	it('never puts the stream url in an error message', async () => {
		routeFetch({ prepare: () => errorEnvelope(400, 'empty_text') });
		const error = await service()
			.prepare('')
			.catch((e: unknown) => e);
		expect(String((error as Error).message)).not.toContain('/tts/stream/');
	});
});

describe('TtsService.listVoices', () => {
	const catalog = {
		voices: [
			{
				id: 'supertonic:F1',
				name: 'Supertonic F1',
				backend: 'supertonic',
				languages: ['ko', 'en'],
				kind: 'preset',
				preview_url: '/v1/voices/supertonic:F1/preview',
				available: true,
				ttft_p50_ms: 87
			},
			{
				id: 'voicevox:3',
				name: 'ずんだもん',
				backend: 'voicevox',
				languages: ['ja'],
				kind: 'preset',
				credit: 'VOICEVOX:ずんだもん',
				available: false
			},
			{ id: 'voxcpm2:clone:A', name: 'Mine', backend: 'voxcpm2', languages: ['ko'], kind: 'clone', owner_user_id: 'u1', visibility: 'private' },
			{
				id: 'voxcpm2:clone:C',
				name: 'Shared',
				backend: 'voxcpm2',
				languages: ['ko'],
				kind: 'clone',
				owner_user_id: 'u2',
				visibility: 'public'
			},
			{ name: 'no id' }
		]
	};

	it('maps v3 fields', async () => {
		routeFetch({ voices: () => respondJson(200, catalog) });
		const voices = await service().listVoices();
		expect(voices[0]).toEqual({
			id: 'supertonic:F1',
			name: 'Supertonic F1',
			backend: 'supertonic',
			languages: ['ko', 'en'],
			available: true,
			credit: null,
			previewUrl: '/v1/voices/supertonic:F1/preview',
			ttftP50Ms: 87
		});
		expect(voices.find((voice) => voice.id === 'voicevox:3')).toMatchObject({ available: false, credit: 'VOICEVOX:ずんだもん' });
	});

	it('drops retired clones, even public or owned ones', async () => {
		routeFetch({ voices: () => respondJson(200, catalog) });
		expect((await service().listVoices()).map((voice) => voice.id)).toEqual(['supertonic:F1', 'voicevox:3']);
	});

	it('passes lang and backend filters and caches per filter', async () => {
		routeFetch({ voices: () => respondJson(200, catalog) });
		const tts = service();
		await tts.listVoices({ lang: 'JA', backend: 'voicevox' });
		await tts.listVoices({ lang: 'ja', backend: 'voicevox' });
		expect(callsTo('/v1/voices')).toHaveLength(1);
		const url = new URL(String(callsTo('/v1/voices')[0][0]));
		expect(url.searchParams.get('lang')).toBe('ja');
		expect(url.searchParams.get('backend')).toBe('voicevox');
		expect(url.searchParams.has('page_size')).toBe(false);
	});

	it('returns [] when disabled, on error, or on a bad body, and does not cache empty lists', async () => {
		const tts = service();
		routeFetch({ voices: () => respondJson(200, { voices: [] }) });
		await tts.listVoices();
		await tts.listVoices();
		expect(callsTo('/v1/voices')).toHaveLength(2);
		routeFetch({ voices: () => respondJson(200, { items: [] }) });
		await expect(tts.listVoices({ lang: 'x' })).resolves.toEqual([]);
		routeFetch({ voices: () => errorEnvelope(503, 'not_ready') });
		await expect(tts.listVoices({ lang: 'y' })).resolves.toEqual([]);
		envOff();
		await expect(tts.listVoices()).resolves.toEqual([]);
	});
});

describe('TtsService leftover recordings', () => {
	const voices = [
		{ id: 'c:1', name: 'a', kind: 'clone', owner_user_id: 'u1' },
		{ id: 'c:2', name: 'b', kind: 'clone', owner_user_id: 'u1' },
		{ id: 'c:3', name: 'c', kind: 'clone', owner_user_id: 'u2' },
		{ id: 'p:1', name: 'preset', kind: 'preset' }
	];

	it('내 녹음만 골라서 모두 지우고, 이미 없는 것은 지운 것으로 세요', async () => {
		fetchMock.mockImplementationOnce(async () => respondJson(200, { voices }));
		fetchMock.mockImplementationOnce(async () => new Response(null, { status: 204 }));
		fetchMock.mockImplementationOnce(async () => errorEnvelope(404, 'clone_not_found'));
		const result = await service().deleteOwnedRecordings('u1');
		expect(result).toEqual({ deleted: 2, failed: 0 });
		expect(fetchMock.mock.calls.filter(([, init]) => (init as RequestInit)?.method === 'DELETE')).toHaveLength(2);
	});

	it('일부가 실패해도 나머지는 계속 지우고 실패 수를 알려줘요', async () => {
		fetchMock.mockImplementationOnce(async () => respondJson(200, { voices }));
		fetchMock.mockImplementationOnce(async () => errorEnvelope(500, 'boom'));
		fetchMock.mockImplementationOnce(async () => new Response(null, { status: 204 }));
		expect(await service().deleteOwnedRecordings('u1')).toEqual({ deleted: 1, failed: 1 });
	});

	it('목록 조회가 실패하면 0개로 착각하지 않고 오류를 던져요', async () => {
		fetchMock.mockImplementationOnce(async () => errorEnvelope(503, 'warming_up'));
		await expect(service().deleteOwnedRecordings('u1')).rejects.toBeInstanceOf(TtsError);
	});
});

describe('ttsErrorMessage', () => {
	it('has a generic fallback for unknown codes and non-TTS errors', () => {
		expect(ttsErrorMessage(new TtsError('weird', 'x'))).toContain('문제가 생겼어요');
		expect(ttsErrorMessage(new Error('x'))).toContain('문제가 생겼어요');
		expect(ttsErrorMessage(new TtsError('no_backend', 'x'))).toContain('음성을 만들 수 없어요');
	});
});
