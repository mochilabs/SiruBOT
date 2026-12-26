import { ComponentType } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TtsVoice } from '../application/ttsService.ts';
import { ttsVoiceId } from './customIds.ts';

const confirmInFollowUpMock = vi.hoisted(() => vi.fn());
const sessionCallbacks = vi.hoisted(() => ({ onCollect: null as null | ((component: unknown, session: unknown) => Promise<void>) }));
const containerMock = vi.hoisted(() => ({}) as Record<string, unknown>);
const openTtsPanelMock = vi.hoisted(() => vi.fn());

vi.mock('@sapphire/framework', () => ({ container: containerMock }));
vi.mock('./ttsPanel.ts', () => ({ openTtsPanel: openTtsPanelMock }));
vi.mock('../../../lib/owners.ts', () => ({ isOwner: () => false }));
vi.mock('../../../lib/componentErrors.ts', () => ({ replyComponentError: vi.fn() }));

vi.mock('../../../lib/confirmation.ts', () => ({ confirmInFollowUp: confirmInFollowUpMock }));
vi.mock('../../../lib/componentSession.ts', () => ({
	createComponentSession: (_message: unknown, options: { onCollect: (component: unknown, session: unknown) => Promise<void> }) => {
		sessionCallbacks.onCollect = options.onCollect;
		return { stop: vi.fn() };
	}
}));

import { openTtsVoiceManagePanel, voiceDetailView, voiceListView } from './ttsVoiceManagePanel.ts';

function makeVoice(overrides: Partial<TtsVoice> = {}): TtsVoice {
	return {
		id: 'clone:u1:alpha',
		name: '내 목소리',
		backend: 'qwen',
		languages: ['ko'],
		kind: 'clone',
		available: true,
		credit: null,
		previewUrl: null,
		ttftP50Ms: null,
		visibility: 'private',
		ownerUserId: 'u1',
		...overrides
	};
}

beforeEach(() => {
	vi.clearAllMocks();
	sessionCallbacks.onCollect = null;
});

describe('복제 음성 화면', () => {
	it('음성이 없으면 고르는 메뉴 없이 만들기만 보여줘요', () => {
		const json = JSON.stringify(voiceListView([]).toJSON());
		expect(json).toContain('아직 만든 복제 음성이 없어요');
		expect(json).not.toContain(ttsVoiceId.encode('select'));
		expect(json).toContain(ttsVoiceId.encode('create'));
	});

	it('콜론이 든 음성 ID는 메뉴 값에만 넣고, 공개 상태에 따라 버튼 이름이 바뀌어요', () => {
		expect(JSON.stringify(voiceListView([makeVoice()]).toJSON())).toContain('"value":"clone:u1:alpha"');
		expect(JSON.stringify(voiceDetailView(makeVoice()).toJSON())).toContain('모두에게 공개');
		expect(JSON.stringify(voiceDetailView(makeVoice({ visibility: 'public' })).toJSON())).toContain('나만 쓰기로 바꾸기');
	});
});

describe('openTtsVoiceManagePanel', () => {
	const requester = { requesterUserId: 'u1', isAdmin: false };
	const settle = vi.fn(() => true);

	async function open(voice: TtsVoice) {
		const ttsService = {
			isEnabled: () => true,
			listVoices: vi.fn(async () => [voice, makeVoice({ id: 'other', ownerUserId: 'u2' })]),
			updateVoice: vi.fn(async () => null),
			deleteVoice: vi.fn(async () => undefined)
		};
		Object.assign(containerMock, { ttsService, logger: { error: vi.fn() } });
		const interaction = { user: { id: 'u1' }, editReply: vi.fn(async (_payload: unknown) => ({ id: 'msg-1' })) };
		await openTtsVoiceManagePanel(interaction as never);
		const press = (component: object) =>
			sessionCallbacks.onCollect!({ user: { id: 'u1' }, deferUpdate: vi.fn(async () => undefined), ...component }, { settle, settled: false });
		await press({ componentType: ComponentType.StringSelect, values: [voice.id], customId: ttsVoiceId.encode('select') });
		return {
			ttsService,
			interaction,
			click: (action: 'visibility' | 'delete' | 'home') => press({ componentType: ComponentType.Button, customId: ttsVoiceId.encode(action) })
		};
	}

	it('내 음성만 보여줘요', async () => {
		const { interaction } = await open(makeVoice());
		expect(JSON.stringify(interaction.editReply.mock.calls[0])).toContain('내 복제 음성 (1)');
	});

	it('공개할 때는 먼저 물어봐요', async () => {
		const voice = makeVoice();
		const { ttsService, click } = await open(voice);
		confirmInFollowUpMock.mockResolvedValueOnce({ confirmed: false, reason: 'cancelled' });
		await click('visibility');
		expect(ttsService.updateVoice).not.toHaveBeenCalled();

		const finish = vi.fn(async () => undefined);
		confirmInFollowUpMock.mockResolvedValueOnce({ confirmed: true, finish });
		await click('visibility');
		expect(ttsService.updateVoice).toHaveBeenCalledWith(voice.id, requester, { visibility: 'public' });
		expect(finish).toHaveBeenCalledTimes(1);
	});

	it('나만 쓰기로 바꿀 때는 묻지 않아요', async () => {
		const voice = makeVoice({ visibility: 'public' });
		const { ttsService, click } = await open(voice);
		await click('visibility');
		expect(confirmInFollowUpMock).not.toHaveBeenCalled();
		expect(ttsService.updateVoice).toHaveBeenCalledWith(voice.id, requester, { visibility: 'private' });
	});

	it('지우기는 물어본 뒤에 해요', async () => {
		const { ttsService, click } = await open(makeVoice());
		confirmInFollowUpMock.mockResolvedValueOnce({ confirmed: false, reason: 'cancelled' });
		await click('delete');
		expect(ttsService.deleteVoice).not.toHaveBeenCalled();
		confirmInFollowUpMock.mockResolvedValueOnce({ confirmed: true, finish: vi.fn(async () => undefined) });
		await click('delete');
		expect(ttsService.deleteVoice).toHaveBeenCalledWith('clone:u1:alpha', requester);
	});

	it('내 목소리로 돌아가면 이 화면의 시간 제한을 끝내요', async () => {
		const { click } = await open(makeVoice());
		await click('home');
		expect(settle).toHaveBeenCalledTimes(1);
		expect(openTtsPanelMock).toHaveBeenCalledTimes(1);
	});
});
