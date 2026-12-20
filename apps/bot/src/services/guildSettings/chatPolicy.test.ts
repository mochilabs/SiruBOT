import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Guild } from '@sirubot/prisma';

const { upsert } = vi.hoisted(() => ({ upsert: vi.fn() }));

const db = { guild: { upsert, findUnique: async () => null } } as never;
vi.mock('@sirubot/utils', async () => {
	const { MemoryCache } = await import('../../../../../packages/utils/src/memoryCache.ts');
	const { normalizeCustomCommandPrefix } = await import('../../../../../packages/utils/src/customCommand.ts');
	// vitest vi.mock 팩토리는 호이스팅되므로 동적 import가 필요해요
	const { normalizeEmbedFixSites, normalizeEmbedFixTranslateLang } = await import('../../../../../packages/utils/src/chatTools.ts');
	return { MemoryCache, normalizeCustomCommandPrefix, normalizeEmbedFixSites, normalizeEmbedFixTranslateLang };
});

import { resolveChannelToggle } from '@sirubot/utils/guildSettingsContract';
import {
	getAiSettings,
	getCustomCommandPrefix,
	removeChannelFromAllFeatures,
	setChannelFeatureEnabled,
	setFeatureDefaultEnabled
} from './chatPolicy.ts';
import { GuildSettingsStore } from './store.ts';

const EMPTY_TOGGLES = {
	aiEnabled: true,
	aiEnabledChannelIds: [],
	aiDisabledChannelIds: [],
	ttsEnabled: false,
	ttsEnabledChannelIds: [],
	ttsDisabledChannelIds: [],
	emojiEnlargeEnabled: false,
	emojiEnlargeEnabledChannelIds: [],
	emojiEnlargeDisabledChannelIds: [],
	quoteEnabled: false,
	quoteEnabledChannelIds: [],
	quoteDisabledChannelIds: [],
	embedFixEnabled: false,
	embedFixEnabledChannelIds: [],
	embedFixDisabledChannelIds: [],
	flightEnabled: false,
	flightEnabledChannelIds: [],
	flightDisabledChannelIds: []
} satisfies Partial<Guild>;

function guild(id = 'guild', overrides: Partial<Guild> = {}): Guild {
	return { id, customCommandPrefix: null, ...EMPTY_TOGGLES, ...overrides } as Guild;
}

/** The store returns whatever was last written, like a real upsert. */
function echoUpserts(initial: Guild) {
	let row = initial;
	upsert.mockImplementation(async (args: { update: Partial<Guild> }) => {
		row = { ...row, ...args.update };
		return row;
	});
}

describe('chatPolicy 도메인 CRUD', () => {
	beforeEach(() => {
		upsert.mockReset();
	});

	it('getAiSettings는 기본값과 채널 값을 읽어요', async () => {
		upsert.mockResolvedValueOnce(guild('guild', { aiEnabled: false, aiEnabledChannelIds: ['c1', 'c1'] }));
		const store = new GuildSettingsStore({ db });
		await expect(getAiSettings(store, 'guild')).resolves.toEqual({ enabled: false, enabledChannelIds: ['c1'], disabledChannelIds: [] });
	});

	it('getCustomCommandPrefix는 안전한 접두사만 쓰고 나머지는 기본값으로 되돌려요', async () => {
		upsert.mockResolvedValueOnce(guild('guild', { customCommandPrefix: '!!' }));
		const store = new GuildSettingsStore({ db });
		await expect(getCustomCommandPrefix(store, 'guild')).resolves.toBe('!!');

		upsert.mockResolvedValueOnce(guild('guild', { customCommandPrefix: '  ' }));
		const broken = new GuildSettingsStore({ db });
		await expect(getCustomCommandPrefix(broken, 'guild')).resolves.toBe('!');
	});
});

describe('setChannelFeatureEnabled', () => {
	beforeEach(() => {
		upsert.mockReset();
	});

	it('기본 켜짐에서 한 채널을 꺼도 기본값과 다른 채널 값은 바뀌지 않아요', async () => {
		echoUpserts(guild('guild', { quoteEnabled: true, quoteEnabledChannelIds: ['b'], quoteDisabledChannelIds: ['c'] }));
		const store = new GuildSettingsStore({ db });
		const result = await setChannelFeatureEnabled(store, 'guild', 'quote', 'a', false);

		expect(upsert.mock.calls.at(-1)![0].update).toEqual({
			quoteEnabled: true,
			quoteEnabledChannelIds: ['b'],
			quoteDisabledChannelIds: ['c', 'a']
		});
		expect(result.enabled).toBe(true);
		expect(resolveChannelToggle(result, 'a')).toBe(false);
		expect(resolveChannelToggle(result, 'b')).toBe(true);
		expect(resolveChannelToggle(result, 'c')).toBe(false);
		expect(resolveChannelToggle(result, 'new-channel')).toBe(true);
	});

	it('기본 꺼짐에서 한 채널을 켜면 그 채널만 켜짐으로 기록해요', async () => {
		echoUpserts(guild('guild', { ttsEnabled: false }));
		const store = new GuildSettingsStore({ db });
		const result = await setChannelFeatureEnabled(store, 'guild', 'tts', 'a', true);
		expect(result).toEqual({ enabled: false, enabledChannelIds: ['a'], disabledChannelIds: [] });
		expect(Object.keys(upsert.mock.calls.at(-1)![0].update).sort()).toEqual(['ttsDisabledChannelIds', 'ttsEnabled', 'ttsEnabledChannelIds']);
	});
});

describe('setFeatureDefaultEnabled', () => {
	beforeEach(() => {
		upsert.mockReset();
	});

	it('기본값을 바꾸면 새 기본값과 같아진 채널 값만 정리해요', async () => {
		echoUpserts(guild('guild', { aiEnabled: false, aiEnabledChannelIds: ['a'], aiDisabledChannelIds: ['b'] }));
		const store = new GuildSettingsStore({ db });
		await expect(setFeatureDefaultEnabled(store, 'guild', 'ai', true)).resolves.toEqual({
			enabled: true,
			enabledChannelIds: [],
			disabledChannelIds: ['b']
		});
	});
});

describe('removeChannelFromAllFeatures', () => {
	beforeEach(() => {
		upsert.mockReset();
	});

	it('값이 있는 모든 기능에서 지운 채널을 정리하고 다른 채널은 남겨요', async () => {
		echoUpserts(
			guild('guild', {
				aiDisabledChannelIds: ['gone', 'keep'],
				ttsEnabledChannelIds: ['gone'],
				emojiEnlargeEnabledChannelIds: ['keep'],
				quoteEnabledChannelIds: ['gone'],
				embedFixDisabledChannelIds: ['gone'],
				flightEnabledChannelIds: ['gone']
			})
		);
		const store = new GuildSettingsStore({ db });
		await removeChannelFromAllFeatures(store, 'guild', 'gone');

		expect(upsert).toHaveBeenCalledTimes(2);
		expect(upsert.mock.calls[1][0].update).toEqual({
			aiEnabled: true,
			aiEnabledChannelIds: [],
			aiDisabledChannelIds: ['keep'],
			ttsEnabled: false,
			ttsEnabledChannelIds: [],
			ttsDisabledChannelIds: [],
			quoteEnabled: false,
			quoteEnabledChannelIds: [],
			quoteDisabledChannelIds: [],
			embedFixEnabled: false,
			embedFixEnabledChannelIds: [],
			embedFixDisabledChannelIds: [],
			flightEnabled: false,
			flightEnabledChannelIds: [],
			flightDisabledChannelIds: []
		});
	});

	it('어느 기능에도 값이 없으면 아무것도 쓰지 않아요', async () => {
		echoUpserts(guild('guild', { aiDisabledChannelIds: ['keep'] }));
		const store = new GuildSettingsStore({ db });
		await removeChannelFromAllFeatures(store, 'guild', 'missing');
		expect(upsert).toHaveBeenCalledTimes(1);
	});
});
