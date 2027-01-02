import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Guild } from '@sirubot/prisma';

const { upsert, update } = vi.hoisted(() => ({ upsert: vi.fn(), update: vi.fn() }));

const db = { guild: { upsert, update, findUnique: async () => null } } as never;
vi.mock('@sirubot/utils', async () => {
	const { MemoryCache } = await import('../../../../../packages/utils/src/memoryCache.ts');
	const { normalizeCustomCommandPrefix } = await import('../../../../../packages/utils/src/customCommand.ts');
	const { normalizeEmbedFixSites } = await import('../../../../../packages/utils/src/chatTools.ts');
	return { MemoryCache, normalizeCustomCommandPrefix, normalizeEmbedFixSites };
});

import { getMixerSettings, setCrossfade, setSilenceSkip, setNormalization, setTransitionMode } from './mixer.ts';
import { GuildSettingsStore } from './store.ts';

function guild(id = 'guild', overrides: Partial<Guild> = {}): Guild {
	return {
		id,
		silenceSkip: false,
		crossfadeEnabled: false,
		crossfadeMs: 1000,
		normalizationEnabled: false,
		automixEnabled: false,
		...overrides
	} as Guild;
}

describe('mixer 도메인 CRUD', () => {
	beforeEach(() => {
		upsert.mockReset();
		update.mockReset();
	});

	it.each(['off', 'crossfade', 'automix'] as const)('전환 방식 %s는 두 플래그만 원자적으로 저장해요', async (mode) => {
		const store = new GuildSettingsStore({ db });
		upsert.mockResolvedValueOnce(guild('guild'));
		update.mockResolvedValueOnce(guild('guild'));
		await setTransitionMode(store, 'guild', mode);
		expect(update.mock.calls[0][0].data).toEqual({ crossfadeEnabled: mode !== 'off', automixEnabled: mode === 'automix' });
	});

	it('무음 스킵·크로스페이드 설정을 한 번에 읽어요', async () => {
		upsert.mockResolvedValueOnce(guild('guild', { silenceSkip: true, crossfadeEnabled: true, crossfadeMs: 2500, normalizationEnabled: true }));
		const store = new GuildSettingsStore({ db });
		await expect(getMixerSettings(store, 'guild')).resolves.toEqual({
			silenceSkip: true,
			crossfadeEnabled: true,
			crossfadeMs: 2500,
			normalizationEnabled: true,
			automixEnabled: false
		});
	});

	it('setSilenceSkip은 단일 필드로 저장해요', async () => {
		upsert.mockResolvedValueOnce(guild('guild', { silenceSkip: true }));
		const store = new GuildSettingsStore({ db });
		await expect(setSilenceSkip(store, 'guild', true)).resolves.toBe(true);
		expect(upsert.mock.calls[0][0].update).toEqual({ silenceSkip: true });
	});

	it('setCrossfade는 상한 15초·하한 500ms로 클램프해요', async () => {
		const store = new GuildSettingsStore({ db });
		upsert.mockResolvedValueOnce(guild('guild'));
		update.mockResolvedValueOnce(guild('guild', { crossfadeEnabled: true, crossfadeMs: 15000 }));
		await expect(setCrossfade(store, 'guild', true, 30_000)).resolves.toEqual({ crossfadeEnabled: true, crossfadeMs: 15000 });
		expect(update.mock.calls[0][0].data).toEqual({ crossfadeEnabled: true, crossfadeMs: 15000 });

		const other = new GuildSettingsStore({ db });
		upsert.mockResolvedValueOnce(guild('guild'));
		update.mockResolvedValueOnce(guild('guild', { crossfadeEnabled: true, crossfadeMs: 500 }));
		await expect(setCrossfade(other, 'guild', true, 100)).resolves.toEqual({ crossfadeEnabled: true, crossfadeMs: 500 });
		expect(update.mock.calls[1][0].data).toEqual({ crossfadeEnabled: true, crossfadeMs: 500 });
	});

	it('setCrossfade는 기간을 넘기지 않으면 crossfadeMs를 건드리지 않고 캐시를 갱신해요', async () => {
		const store = new GuildSettingsStore({ db });
		upsert.mockResolvedValueOnce(guild('guild'));
		update.mockResolvedValueOnce(guild('guild', { crossfadeEnabled: false, crossfadeMs: 2500 }));
		await expect(setCrossfade(store, 'guild', false)).resolves.toEqual({ crossfadeEnabled: false, crossfadeMs: 2500 });
		expect(update.mock.calls[0][0].data).toEqual({ crossfadeEnabled: false, automixEnabled: false });

		await expect(getMixerSettings(store, 'guild')).resolves.toEqual({
			silenceSkip: false,
			crossfadeEnabled: false,
			crossfadeMs: 2500,
			normalizationEnabled: false,
			automixEnabled: false
		});
		expect(upsert).toHaveBeenCalledTimes(1);
	});

	it('setNormalization는 단일 필드로 저장해요', async () => {
		upsert.mockResolvedValueOnce(guild('guild', { normalizationEnabled: true }));
		const store = new GuildSettingsStore({ db });
		await expect(setNormalization(store, 'guild', true)).resolves.toBe(true);
		expect(upsert.mock.calls[0][0].update).toEqual({ normalizationEnabled: true });
	});
});
