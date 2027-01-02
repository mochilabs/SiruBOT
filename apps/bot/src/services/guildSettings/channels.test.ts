import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Guild } from '@sirubot/prisma';

const { upsert } = vi.hoisted(() => ({ upsert: vi.fn() }));

const db = { guild: { upsert, findUnique: async () => null } } as never;
vi.mock('@sirubot/utils', async () => {
	const { MemoryCache } = await import('../../../../../packages/utils/src/memoryCache.ts');
	const { normalizeCustomCommandPrefix } = await import('../../../../../packages/utils/src/customCommand.ts');
	const { normalizeEmbedFixSites } = await import('../../../../../packages/utils/src/chatTools.ts');
	return { MemoryCache, normalizeCustomCommandPrefix, normalizeEmbedFixSites };
});

import { getPanelChannel, getPanelInputMode, setDefaultVoiceChannel, setPanelChannel, setPanelInputMode } from './channels.ts';
import { GuildSettingsStore } from './store.ts';

function guild(id = 'guild', overrides: Partial<Guild> = {}): Guild {
	return {
		id,
		panelChannelId: null,
		voiceChannelId: null,
		panelInputMode: 'play',
		...overrides
	} as Guild;
}

describe('channels 도메인 CRUD', () => {
	beforeEach(() => {
		upsert.mockReset();
	});

	it('기본 음성 채널과 패널 채널을 저장하고 읽어요', async () => {
		upsert.mockResolvedValueOnce(guild('guild', { voiceChannelId: 'voice-1' }));
		const store = new GuildSettingsStore({ db });
		await expect(setDefaultVoiceChannel(store, 'guild', 'voice-1')).resolves.toBe('voice-1');
		expect(upsert.mock.calls[0][0].update).toEqual({ voiceChannelId: 'voice-1' });

		await expect(getPanelChannel(store, 'guild')).resolves.toBeNull();
		expect(upsert).toHaveBeenCalledTimes(1);

		upsert.mockResolvedValueOnce(guild('guild', { panelChannelId: 'panel-1' }));
		await expect(setPanelChannel(store, 'guild', 'panel-1')).resolves.toBe('panel-1');
		expect(upsert.mock.calls[1][0].update).toEqual({ panelChannelId: 'panel-1' });
		await expect(getPanelChannel(store, 'guild')).resolves.toBe('panel-1');
	});

	it('고정 채널 입력 동작은 select만 select로 읽고 그 외는 play로 폴백해요', async () => {
		upsert.mockResolvedValueOnce(guild('guild', { panelInputMode: 'select' }));
		const store = new GuildSettingsStore({ db });
		await expect(getPanelInputMode(store, 'guild')).resolves.toBe('select');

		upsert.mockResolvedValueOnce(guild('guild', { panelInputMode: 'bogus' as never }));
		const broken = new GuildSettingsStore({ db });
		await expect(getPanelInputMode(broken, 'guild')).resolves.toBe('play');
	});

	it('채팅 입력 재생 모드를 저장해요', async () => {
		upsert.mockResolvedValueOnce(guild('guild', { panelInputMode: 'select' }));
		const store = new GuildSettingsStore({ db });
		await expect(setPanelInputMode(store, 'guild', 'select')).resolves.toBe('select');
		expect(upsert.mock.calls[0][0].update).toEqual({ panelInputMode: 'select' });
	});
});
