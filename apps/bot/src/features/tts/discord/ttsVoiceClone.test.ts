import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ confirm: vi.fn(), container: {} as Record<string, unknown> }));
vi.mock('@sapphire/framework', () => ({ container: mocks.container }));
vi.mock('../../../lib/confirmation.ts', () => ({ confirmInFollowUp: mocks.confirm }));

import { cloneFromSubmission } from './ttsVoiceClone.ts';

const attachment = { name: 'me.wav', url: 'http://files.invalid/me.wav', contentType: 'audio/wav', size: 1024 };
const cloneVoice = vi.fn(async () => ({ id: 'c:1', name: '샘플', languages: ['ko'], visibility: 'private' }));
const fetchMock = vi.fn(async () => new Response(new Blob(['audio'])));

function submission(overrides: { file?: object; languages?: string[] } = {}) {
	return {
		user: { id: 'u1' },
		fields: {
			getUploadedFiles: () => ({ first: () => overrides.file ?? attachment }),
			getTextInputValue: (key: string) => (key === 'name' ? ' 샘플 ' : ''),
			getStringSelectValues: () => overrides.languages ?? [],
			getRadioGroup: () => 'private'
		}
	} as never;
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.stubGlobal('fetch', fetchMock);
	mocks.container.ttsService = { cloneVoice };
	mocks.container.logger = { info: vi.fn() };
});

describe('복제 음성 만들기', () => {
	it('취소하면 파일을 받지도 복제하지도 않아요', async () => {
		mocks.confirm.mockResolvedValue({ confirmed: false, reason: 'cancelled' });
		expect(await cloneFromSubmission(submission())).toBeNull();
		expect(fetchMock).not.toHaveBeenCalled();
		expect(cloneVoice).not.toHaveBeenCalled();
	});

	it('동의하면 그때 파일을 받아 복제하고, 언어를 비우면 한국어로 해요', async () => {
		const finish = vi.fn();
		mocks.confirm.mockResolvedValue({ confirmed: true, finish });
		expect(await cloneFromSubmission(submission())).toMatchObject({ id: 'c:1' });
		const consent = JSON.stringify(mocks.confirm.mock.calls[0]![1]);
		expect(consent).toContain('모든 책임');
		expect(consent).toContain('동의하고 복제하기');
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(cloneVoice).toHaveBeenCalledWith(
			expect.objectContaining({ name: '샘플', languages: ['ko'], visibility: 'private', ownerUserId: 'u1' })
		);
		expect(finish).toHaveBeenCalledTimes(1);
	});

	it.each([
		['오디오가 아닌 파일', { ...attachment, name: 'a.png', contentType: 'image/png' }],
		['너무 큰 파일', { ...attachment, size: 21 * 1024 * 1024 }]
	])('%s은 동의를 묻기 전에 거절해요', async (_name, file) => {
		await expect(cloneFromSubmission(submission({ file }))).rejects.toMatchObject({ kind: 'invalid_input' });
		expect(mocks.confirm).not.toHaveBeenCalled();
	});
});
