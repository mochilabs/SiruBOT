import { beforeEach, describe, expect, it, vi } from 'vitest';

const confirmMock = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/confirmation.ts', () => ({ confirm: confirmMock }));

vi.mock('../../../lib/owners.ts', () => ({ isOwner: () => false }));

import { handleTtsVoice } from './ttsVoiceCloneHandlers.ts';

const attachment = { name: 'me.wav', url: 'http://files.invalid/me.wav', contentType: 'audio/wav', size: 1024 };

function setup(options: { visibility?: string } = {}) {
	const tts = {
		isEnabled: () => true,
		cloneVoice: vi.fn(async () => ({ id: 'c:1', name: '샘플', backend: '', languages: [], visibility: 'private' })),
		deleteVoice: vi.fn(async () => undefined),
		updateVoice: vi.fn(async () => null),
		listVoices: vi.fn(async () => [{ id: 'c:1', name: '샘플', kind: 'clone', ownerUserId: 'u1', visibility: 'private', languages: [] }])
	};
	const services = { ttsService: tts, logger: { info: vi.fn() } };
	const strings: Record<string, string | null> = {
		name: '샘플',
		languages: null,
		visibility: options.visibility ?? null,
		voice: 'c:1',
		reference_text: null
	};
	const interaction = {
		user: { id: 'u1' },
		editReply: vi.fn(),
		options: {
			getString: (key: string) => strings[key] ?? null,
			getAttachment: () => attachment
		}
	};
	return { tts, services, interaction };
}

const fetchMock = vi.fn(async () => new Response(new Blob(['audio'])));

beforeEach(() => {
	vi.clearAllMocks();
	vi.stubGlobal('fetch', fetchMock);
});

describe('/tts 음성 복제 동의', () => {
	it('아니요를 누르면 파일을 받지도 복제하지도 않아요', async () => {
		confirmMock.mockResolvedValue({ confirmed: false, reason: 'cancelled' });
		const { tts, services, interaction } = setup();
		await handleTtsVoice(services as never, interaction as never, 'clone');
		expect(fetchMock).not.toHaveBeenCalled();
		expect(tts.cloneVoice).not.toHaveBeenCalled();
	});

	it('동의하면 그때 파일을 받아 복제하고 같은 응답에 결과를 보여줘요', async () => {
		const finish = vi.fn();
		confirmMock.mockResolvedValue({ confirmed: true, finish });
		const { tts, services, interaction } = setup();
		await handleTtsVoice(services as never, interaction as never, 'clone');
		const text = JSON.stringify(confirmMock.mock.calls[0]![1]);
		expect(text).toContain('모든 책임');
		expect(text).toContain('예, 동의하고 복제할게요');
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(tts.cloneVoice).toHaveBeenCalledTimes(1);
		expect(finish).toHaveBeenCalledTimes(1);
	});

	it('오디오가 아닌 파일은 확인 전에 거절해요', async () => {
		const { services, interaction } = setup();
		interaction.options.getAttachment = () => ({ ...attachment, name: 'a.png', contentType: 'image/png' });
		await expect(handleTtsVoice(services as never, interaction as never, 'clone')).rejects.toBeDefined();
		expect(confirmMock).not.toHaveBeenCalled();
	});
});

describe('/tts 음성 삭제·수정 확인', () => {
	it('삭제는 확인을 거치고 아니요면 지우지 않아요', async () => {
		confirmMock.mockResolvedValue({ confirmed: false, reason: 'cancelled' });
		const { tts, services, interaction } = setup();
		await handleTtsVoice(services as never, interaction as never, 'delete');
		expect(tts.deleteVoice).not.toHaveBeenCalled();
	});

	it('공개로 바꾸는 수정은 확인을 받고, 이미 공개인 음성은 묻지 않아요', async () => {
		confirmMock.mockResolvedValue({ confirmed: false, reason: 'cancelled' });
		const { tts, services, interaction } = setup({ visibility: 'public' });
		await handleTtsVoice(services as never, interaction as never, 'edit');
		expect(confirmMock).toHaveBeenCalledTimes(1);
		expect(tts.updateVoice).not.toHaveBeenCalled();
	});
});
