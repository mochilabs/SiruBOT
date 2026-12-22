import { ComponentType } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TtsVoice } from '../application/ttsService.ts';
import { ttsVoiceId } from './customIds.ts';

const confirmInFollowUpMock = vi.hoisted(() => vi.fn());
const sessionCallbacks = vi.hoisted(() => ({ onCollect: null as null | ((component: unknown) => Promise<void>) }));

vi.mock('../../../lib/confirmation.ts', () => ({ confirmInFollowUp: confirmInFollowUpMock }));
vi.mock('../../../lib/componentSession.ts', () => ({
	createComponentSession: (_message: unknown, options: { onCollect: (component: unknown) => Promise<void> }) => {
		sessionCallbacks.onCollect = options.onCollect;
		return { stop: vi.fn() };
	}
}));

import { openTtsVoiceManagePanel, voiceManagePanelView } from './ttsVoiceManagePanel.ts';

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

describe('voiceManagePanelView', () => {
	it('renders an empty notice without select or action buttons when there are no clones', () => {
		const json = JSON.stringify(voiceManagePanelView([], null).toJSON());
		expect(json).toContain('아직 만든 복제 음성이 없어요');
		expect(json).not.toContain(ttsVoiceId.encode('select'));
		expect(json).not.toContain(ttsVoiceId.encode('delete'));
	});

	it('places colon-containing voice IDs in select values and flips the visibility button label', () => {
		const priv = makeVoice({ id: 'clone:u1:1', name: '비공개 음성', visibility: 'private' });
		const pub = makeVoice({ id: 'clone:u1:2', name: '공개 음성', visibility: 'public' });

		const privateJson = JSON.stringify(voiceManagePanelView([priv, pub], priv.id).toJSON());
		expect(privateJson).toContain('clone:u1:1');
		expect(privateJson).toContain('모두에게 공개');

		const publicJson = JSON.stringify(voiceManagePanelView([priv, pub], pub.id).toJSON());
		expect(publicJson).toContain('나만 쓰기로 바꾸기');
	});
});

describe('openTtsVoiceManagePanel', () => {
	function setup(voices: TtsVoice[]) {
		const ttsService = {
			listVoices: vi.fn(async () => voices),
			updateVoice: vi.fn(async () => null),
			deleteVoice: vi.fn(async () => undefined)
		};
		const interaction = {
			user: { id: 'u1' },
			editReply: vi.fn(async () => ({ id: 'msg-1' }))
		};
		const requester = { requesterUserId: 'u1', isAdmin: false };
		const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
		return { ttsService, interaction, requester, logger };
	}

	it('requires confirmation before switching a private clone to public', async () => {
		const voice = makeVoice({ visibility: 'private' });
		const { ttsService, interaction, requester, logger } = setup([voice]);
		await openTtsVoiceManagePanel(interaction as never, requester, { ttsService, logger: logger as never });

		confirmInFollowUpMock.mockResolvedValueOnce({ confirmed: false, reason: 'cancelled' });
		const deferUpdate = vi.fn(async () => undefined);
		await sessionCallbacks.onCollect!({
			componentType: ComponentType.Button,
			customId: ttsVoiceId.encode('visibility'),
			deferUpdate
		});
		expect(deferUpdate).toHaveBeenCalledTimes(1);
		expect(confirmInFollowUpMock).toHaveBeenCalledTimes(1);
		expect(ttsService.updateVoice).not.toHaveBeenCalled();

		const finish = vi.fn(async () => undefined);
		confirmInFollowUpMock.mockResolvedValueOnce({ confirmed: true, finish });
		await sessionCallbacks.onCollect!({
			componentType: ComponentType.Button,
			customId: ttsVoiceId.encode('visibility'),
			deferUpdate
		});
		expect(ttsService.updateVoice).toHaveBeenCalledWith(voice.id, requester, { visibility: 'public' });
		expect(finish).toHaveBeenCalledTimes(1);
	});

	it('switches a public clone back to private without confirmation', async () => {
		const voice = makeVoice({ visibility: 'public' });
		const { ttsService, interaction, requester, logger } = setup([voice]);
		await openTtsVoiceManagePanel(interaction as never, requester, { ttsService, logger: logger as never });

		const deferUpdate = vi.fn(async () => undefined);
		await sessionCallbacks.onCollect!({
			componentType: ComponentType.Button,
			customId: ttsVoiceId.encode('visibility'),
			deferUpdate
		});
		expect(confirmInFollowUpMock).not.toHaveBeenCalled();
		expect(ttsService.updateVoice).toHaveBeenCalledWith(voice.id, requester, { visibility: 'private' });
	});

	it('confirms before deleting the selected clone voice', async () => {
		const voice = makeVoice({ id: 'clone:u1:del', name: '지울 음성' });
		const { ttsService, interaction, requester, logger } = setup([voice]);
		await openTtsVoiceManagePanel(interaction as never, requester, { ttsService, logger: logger as never });

		const finish = vi.fn(async () => undefined);
		confirmInFollowUpMock.mockResolvedValueOnce({ confirmed: true, finish });
		const deferUpdate = vi.fn(async () => undefined);
		await sessionCallbacks.onCollect!({
			componentType: ComponentType.Button,
			customId: ttsVoiceId.encode('delete'),
			deferUpdate
		});
		expect(confirmInFollowUpMock).toHaveBeenCalledTimes(1);
		expect(ttsService.deleteVoice).toHaveBeenCalledWith('clone:u1:del', requester);
		expect(finish).toHaveBeenCalledTimes(1);
	});
});
