import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getPlayer: vi.fn(), redraw: vi.fn(), open: vi.fn() }));

vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		container = { audio: { getPlayer: mocks.getPlayer } };
	},
	InteractionHandlerTypes: { SelectMenu: 'select-menu' }
}));
vi.mock('../utils/controllerRefresh.ts', () => ({ redrawController: mocks.redraw }));
vi.mock('../utils/playerScreens.ts', () => ({ openPlayerScreen: mocks.open }));

const { default: PlayerMenuHandler } = await import('./playerMenu.ts');

describe('고정 패널의 더 보기 메뉴', () => {
	const handler = new PlayerMenuHandler({} as never, {} as never);
	const interaction = { guildId: 'guild' } as never;

	beforeEach(() => {
		vi.resetAllMocks();
		mocks.redraw.mockResolvedValue(undefined);
	});

	it('고른 화면을 열고, 같은 항목을 또 고를 수 있게 플레이어를 다시 그려요', async () => {
		const player = { queue: { current: { info: { title: '곡' } } } };
		mocks.getPlayer.mockReturnValue(player);
		await handler.run(interaction, 'filter');
		expect(mocks.open).toHaveBeenCalledExactlyOnceWith(interaction, 'filter', player);
		expect(mocks.redraw).toHaveBeenCalledOnce();
	});

	it('화면을 여는 데 실패해도 다시 그려요', async () => {
		mocks.getPlayer.mockReturnValue({ queue: { current: {} } });
		mocks.open.mockRejectedValue(new Error('실패'));
		await expect(handler.run(interaction, 'lyrics')).rejects.toThrow('실패');
		expect(mocks.redraw).toHaveBeenCalledOnce();
	});
});
