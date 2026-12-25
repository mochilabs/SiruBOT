import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	getPlayer: vi.fn(),
	redraw: vi.fn(),
	close: vi.fn(),
	shuffle: vi.fn(),
	setAutoplay: vi.fn(),
	setRepeat: vi.fn(),
	favorite: vi.fn()
}));

vi.mock('@sapphire/framework', () => {
	const container = {
		audio: { getPlayer: mocks.getPlayer },
		queueControl: { shuffle: mocks.shuffle },
		music: { setAutoplay: mocks.setAutoplay, setRepeat: mocks.setRepeat }
	};
	return {
		InteractionHandler: class {
			container = container;
		},
		InteractionHandlerTypes: { SelectMenu: 'select-menu' },
		container
	};
});
vi.mock('../managers/lyricsSession.ts', () => ({ openLyrics: vi.fn() }));
vi.mock('../managers/recommendSession.ts', () => ({ openRecommendations: vi.fn() }));
vi.mock('../managers/trackSaveSession.ts', () => ({ openTrackSave: vi.fn() }));
vi.mock('../utils/panelIdleActions.ts', () => ({ openRecentTracks: vi.fn() }));
vi.mock('../utils/controllerRefresh.ts', () => ({ redrawController: mocks.redraw, closeEphemeralMenu: mocks.close }));
vi.mock('../utils/favorites.ts', () => ({ saveToFavorites: mocks.favorite }));
vi.mock('../utils/interactionGuards.ts', () => ({
	GUARD_MESSAGES: { noPlayer: () => 'none' },
	guardPlayerAccess: vi.fn(),
	replyGuardError: vi.fn()
}));
vi.mock('../../application/actor.ts', () => ({ actorFromMember: () => 'actor' }));

const { default: PlayerMenuHandler } = await import('./playerMenu.ts');
const { replyGuardError } = await import('../utils/interactionGuards.ts');

const pick = () =>
	({ guildId: 'guild', member: {}, deferReply: vi.fn(), editReply: vi.fn() }) as never as Parameters<
		InstanceType<typeof PlayerMenuHandler>['run']
	>[0];

describe('더 보기 메뉴로 옮긴 버튼', () => {
	const handler = new PlayerMenuHandler({} as never, {} as never);
	const current = { info: { title: '곡' } };

	beforeEach(() => {
		vi.resetAllMocks();
		mocks.getPlayer.mockReturnValue({ queue: { current } });
		mocks.redraw.mockResolvedValue(undefined);
		mocks.shuffle.mockResolvedValue({ count: 3 });
		mocks.setAutoplay.mockResolvedValue({ enabled: true });
	});

	it('섞고 플레이어를 한 번만 다시 그려요', async () => {
		await handler.run(pick(), 'shuffle');
		expect(mocks.shuffle).toHaveBeenCalledExactlyOnceWith('actor', { source: 'controller' });
		expect(mocks.redraw).toHaveBeenCalledOnce();
	});

	it('자동재생을 켜고 끄고, 지금 곡을 즐겨찾기에 담아요', async () => {
		await handler.run(pick(), 'autoplay');
		expect(mocks.setAutoplay).toHaveBeenCalledExactlyOnceWith('actor');
		await handler.run(pick(), 'favorite');
		expect(mocks.favorite).toHaveBeenCalledExactlyOnceWith(expect.anything(), current);
	});

	it('고른 반복 방식으로 바로 바꿔요', async () => {
		mocks.setRepeat.mockResolvedValue({ mode: 'track' });
		await handler.run(pick(), 'repeat:track');
		expect(mocks.setRepeat).toHaveBeenCalledExactlyOnceWith('actor', 'track');
		expect(mocks.redraw).toHaveBeenCalledOnce();
	});

	it('버튼으로 연 메뉴는 고르면 닫아요', async () => {
		await handler.run(pick(), 'shuffle');
		expect(mocks.close).toHaveBeenCalledOnce();
	});

	it('플레이어가 없으면 안내만 해요', async () => {
		mocks.getPlayer.mockReturnValue(undefined);
		await handler.run(pick(), 'shuffle');
		expect(mocks.shuffle).not.toHaveBeenCalled();
		expect(replyGuardError).toHaveBeenCalledOnce();
	});
});
