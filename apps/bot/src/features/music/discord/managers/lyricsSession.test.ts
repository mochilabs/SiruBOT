import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LYRICS_BUTTON_IDS } from '../views/lyrics.ts';
import { openLyrics, type LyricsInteraction } from './lyricsSession.ts';

const mocks = vi.hoisted(() => ({ container: {} as Record<string, unknown>, showsLyricsIn: vi.fn(), search: vi.fn() }));

vi.mock('@sapphire/framework', () => ({ container: mocks.container, UserError: class extends Error {} }));
vi.mock('../../../../lib/componentSession.ts', () => ({ createComponentSession: vi.fn() }));
vi.mock('../../../../services/dataApiClient.ts', () => ({
	searchLyricsForTrack: mocks.search,
	searchLyrics: mocks.search,
	isLyricsNotFound: () => false
}));

const found = {
	trackName: '곡',
	artistName: '가수',
	plainLyrics: 'a\nb',
	syncedLyrics: '[00:01.00]a\n[00:02.00]b',
	timing: 'exact'
};

async function buttonsIn(channelId: string): Promise<string> {
	const editReply = vi.fn().mockResolvedValue({});
	await openLyrics({ guildId: 'guild', channelId, user: { id: 'user' }, editReply } as unknown as LyricsInteraction);
	return JSON.stringify(editReply.mock.calls[0]![0].components[0].toJSON());
}

describe('가사 화면의 실시간 버튼', () => {
	beforeEach(() => {
		const current = { info: { identifier: 'a', uri: null, title: '곡', author: '가수', duration: 1_000 } };
		Object.assign(mocks.container, {
			audio: { getPlayer: () => ({ queue: { current } }) },
			playerNotifier: { showsLyricsIn: mocks.showsLyricsIn },
			logger: { error: vi.fn() }
		});
		mocks.search.mockResolvedValue([found]);
		mocks.showsLyricsIn.mockImplementation(async (_guildId: string, channelId: string) => channelId === 'panel');
	});

	it('고정 패널이 가사를 보여주는 채널에서만 숨겨요', async () => {
		expect(await buttonsIn('panel')).not.toContain(LYRICS_BUTTON_IDS.live);
		expect(await buttonsIn('chat')).toContain(LYRICS_BUTTON_IDS.live);
	});

	it('길이가 어긋난 가사에서는 숨겨요', async () => {
		mocks.search.mockResolvedValue([{ ...found, timing: 'near' }]);
		expect(await buttonsIn('chat')).not.toContain(LYRICS_BUTTON_IDS.live);
	});

	it('빠르기를 바꾸는 필터를 켜면 숨겨요', async () => {
		const player = (mocks.container.audio as { getPlayer: () => object }).getPlayer();
		mocks.container.audio = { getPlayer: () => ({ ...player, filterState: { toggles: ['nightcore'] } }) };
		expect(await buttonsIn('chat')).not.toContain(LYRICS_BUTTON_IDS.live);
	});
});
