import type { ButtonInteraction } from 'discord.js';
import type { Track } from 'lavalink-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../../lib/appError.ts';
import { trackSaveId } from '../customIds.ts';
import { saveToFavorites } from './favorites.ts';

const mocks = vi.hoisted(() => ({
	session: vi.fn(),
	addTrack: vi.fn(),
	playlists: vi.fn()
}));
vi.mock('@sapphire/framework', () => ({
	container: {
		playlistService: {
			getOrCreateFavoritesPlaylist: async () => ({ id: 'fav', name: '즐겨찾기' }),
			getUserPlaylists: mocks.playlists,
			addTrack: mocks.addTrack
		}
	}
}));
vi.mock('../../../../lib/componentSession.ts', () => ({ createComponentSession: mocks.session }));

const track = { info: { title: '밤편지', author: '아이유' } } as Track;
const FAVORITES = { id: 'fav', name: '즐겨찾기', _count: { tracks: 3 } };
const DRIVE = { id: 'drive', name: '드라이브', _count: { tracks: 5 } };

function fakeInteraction(customId = '') {
	return {
		customId,
		user: { id: 'user' },
		inCachedGuild: () => true,
		deferReply: vi.fn(),
		deferUpdate: vi.fn(),
		editReply: vi.fn(async () => ({}))
	};
}
type FakeInteraction = ReturnType<typeof fakeInteraction>;
const shown = (interaction: FakeInteraction) => {
	const [payload] = interaction.editReply.mock.calls.at(-1) as unknown as [{ components: { toJSON(): unknown }[] }];
	return JSON.stringify(payload.components[0]!.toJSON());
};

async function pressHeart() {
	const interaction = fakeInteraction();
	await saveToFavorites(interaction as unknown as ButtonInteraction<'cached'>, track);
	return interaction;
}

async function pressOther() {
	const settle = vi.fn();
	const button = fakeInteraction(trackSaveId.encode('other'));
	await mocks.session.mock.calls.at(-1)![1].onCollect(button, { settle });
	expect(settle).toHaveBeenCalledOnce();
	return button;
}

describe('하트로 담기', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.addTrack.mockResolvedValue(undefined);
		mocks.playlists.mockResolvedValue([DRIVE, FAVORITES]);
	});

	it('즐겨찾기에 바로 담고, 같은 메시지에서 다른 목록에도 담아요', async () => {
		const heart = await pressHeart();
		expect(mocks.addTrack).toHaveBeenCalledWith('user', '즐겨찾기', track);
		expect(shown(heart)).toContain('즐겨찾기에 담았어요');

		const other = await pressOther();
		expect(other.deferUpdate).toHaveBeenCalledOnce();
		expect(shown(other)).toContain('드라이브 (5곡)');
		expect(shown(other)).not.toContain('즐겨찾기 (3곡)');

		const pick = { ...fakeInteraction(trackSaveId.encode('pick')), values: ['drive'], isButton: () => false, isStringSelectMenu: () => true };
		await mocks.session.mock.calls.at(-1)![1].onCollect(pick, { settle: vi.fn() });
		expect(mocks.addTrack).toHaveBeenLastCalledWith('user', '드라이브', track);
	});

	it('이미 즐겨찾기에 있어도 다른 목록에는 담을 수 있어요', async () => {
		mocks.addTrack.mockRejectedValue(new AppError('conflict', '이미 즐겨찾기에 추가된 곡이에요.'));
		const heart = await pressHeart();
		expect(shown(heart)).toContain('이미 즐겨찾기에 있어요');
		expect(shown(heart)).toContain(trackSaveId.encode('other'));
	});

	it('다른 목록이 없으면 빈 메뉴 대신 새 플레이리스트 버튼만 보여요', async () => {
		mocks.playlists.mockResolvedValue([FAVORITES]);
		await pressHeart();
		const other = shown(await pressOther());
		expect(other).toContain(trackSaveId.encode('create'));
		expect(other).not.toContain(trackSaveId.encode('pick'));
	});

	it('담지 못한 다른 이유는 오류로 넘겨요', async () => {
		mocks.addTrack.mockRejectedValue(new Error('db'));
		await expect(pressHeart()).rejects.toThrow('db');
	});
});
