import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ulidTime, VoiceLabClient } from './voiceLabClient.ts';

const fetchMock = vi.hoisted(() => vi.fn());
vi.stubGlobal('fetch', fetchMock);
beforeEach(() => fetchMock.mockReset());

const client = new VoiceLabClient({ getTtsConfig: () => ({ url: 'http://tts.invalid' }) });
const reply = (body: unknown, status = 200) => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
const VOICE = { id: 'lab:01ARZ3NDEKTSV4RRFFQ69G5FAV', name: '새벽 라디오', kind: 'lab', backend: 'voxcpm2', owner_user_id: 'u1', available: true };

describe('ulidTime', () => {
	it('ULID에서 만든 시각을 읽고, 아니면 null이에요', () => {
		expect(ulidTime('01ARZ3NDEKTSV4RRFFQ69G5FAV')?.getTime()).toBe(1469922850259);
		expect(ulidTime('01')).toBeNull();
		expect(ulidTime('!!!!!!!!!!!!')).toBeNull();
	});
});

describe('VoiceLabClient', () => {
	it('후보 만들기 요청과 응답을 명세대로 옮겨요', async () => {
		reply({ id: 'D1', status: 'queued', queue_position: 2, expires_at: 100, candidates: [{ id: '1', status: 'pending' }] }, 202);
		const design = await client.createDesign({ userId: 'u1', prompt: 'A calm woman.', language: 'ja', idempotencyKey: 'k' });
		expect(design).toEqual({ id: 'D1', status: 'queued', queuePosition: 2, expiresAt: 100, candidates: [{ id: 1, status: 'pending' }] });
		const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
		expect(url).toBe('http://tts.invalid/v1/lab/designs');
		expect(JSON.parse(String(init.body))).toEqual({ user_id: 'u1', prompt: 'A calm woman.', language: 'ja', idempotency_key: 'k' });
	});

	it('내 Lab 목소리만 최근 것부터 돌려줘요', async () => {
		reply({
			voices: [
				VOICE,
				{ ...VOICE, id: 'lab:01BRZ3NDEKTSV4RRFFQ69G5FAV', name: '나중' },
				{ ...VOICE, id: 'lab:01CRZ3NDEKTSV4RRFFQ69G5FAV', owner_user_id: 'u2' },
				{ id: 'supertonic:F1', kind: 'preset' },
				{ id: 'c:1', kind: 'clone', owner_user_id: 'u1' },
				null
			]
		});
		const voices = await client.listVoices('u1');
		expect(voices.map(({ name }) => name)).toEqual(['나중', '새벽 라디오']);
		expect(fetchMock.mock.calls[0]![0]).toBe('http://tts.invalid/v1/voices?user_id=u1');
	});

	it('라우터의 오류 코드를 그대로 전하고, 끊기면 unreachable이에요', async () => {
		reply({ error: { code: 'design_in_progress', message: '' } }, 409);
		await expect(client.getDesign('u1', 'D1')).rejects.toMatchObject({ code: 'design_in_progress', status: 409 });
		fetchMock.mockRejectedValueOnce(new Error('down'));
		await expect(client.listVoices('u1')).rejects.toMatchObject({ code: 'unreachable' });
	});

	it('목소리 저장, 이름 바꾸기, 지우기 경로를 지켜요', async () => {
		reply(VOICE, 201);
		await client.saveVoice({ userId: 'u1', designId: 'D1', candidate: 3, name: '새벽 라디오' });
		reply(VOICE);
		await client.renameVoice('u1', VOICE.id, '새 이름');
		fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
		await client.deleteVoice('u1', VOICE.id);
		const calls = fetchMock.mock.calls.map(([url, init]) => [(init as RequestInit).method, String(url).replace('http://tts.invalid', '')]);
		const path = `/v1/lab/voices/${encodeURIComponent(VOICE.id)}`;
		expect(calls).toEqual([
			['POST', '/v1/lab/voices'],
			['PATCH', path],
			['DELETE', `${path}?user_id=u1`]
		]);
		expect(JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body))).toMatchObject({ design_id: 'D1', candidate_id: '3' });
	});
});
