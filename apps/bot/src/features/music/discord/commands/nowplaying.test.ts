import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageFlags, type ChatInputCommandInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { openPlayer } from '../musicScreens.ts';
import { NowPlayingCommand } from './nowplaying.ts';

const mocks = vi.hoisted(() => ({ nodes: [] as { connected: boolean }[], getPlayer: vi.fn(), sendController: vi.fn(), idleView: vi.fn() }));
vi.mock('@sapphire/framework', () => ({
	Command: class {},
	UserError: class extends Error {},
	container: {
		audio: {
			getPlayer: mocks.getPlayer,
			nodeManager: {
				nodes: { filter: (check: (node: { connected: boolean }) => boolean) => ({ size: mocks.nodes.filter(check).length }) }
			}
		},
		playerNotifier: { sendController: mocks.sendController, idleView: mocks.idleView }
	}
}));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => () => undefined }));

describe('nowplaying reply acknowledgement', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.nodes = [{ connected: true }];
	});

	it('acknowledges before waiting for the controller pipeline', async () => {
		const player = { queue: { current: {} } };
		mocks.getPlayer.mockReturnValue(player);
		mocks.sendController.mockResolvedValue(undefined);
		const interaction = { inCachedGuild: () => true, guildId: 'guild', deferReply: vi.fn().mockResolvedValue(undefined) };
		await NowPlayingCommand.prototype.chatInputRun(interaction as unknown as ChatInputCommandInteraction);
		expect(mocks.sendController).toHaveBeenCalledWith(player, interaction);
		expect(mocks.sendController.mock.invocationCallOrder[0]!).toBeGreaterThan(interaction.deferReply.mock.invocationCallOrder[0]!);
	});

	it('재생 중인 곡이 없으면 최근 곡과 노래 찾기를 나에게만 보여줘요', async () => {
		mocks.getPlayer.mockReturnValue(undefined);
		mocks.idleView.mockResolvedValue('idle-view');
		const interaction = { inCachedGuild: () => true, guildId: 'guild', deferReply: vi.fn(), editReply: vi.fn() };
		await NowPlayingCommand.prototype.chatInputRun(interaction as unknown as ChatInputCommandInteraction);
		expect(interaction.deferReply).toHaveBeenCalledWith({ flags: [MessageFlags.Ephemeral] });
		expect(interaction.editReply).toHaveBeenCalledWith(expect.objectContaining({ components: ['idle-view'] }));
	});

	it('연결된 음악 노드가 없으면 플레이어를 새로 올리지 않고 나에게만 알려요', async () => {
		mocks.nodes = [{ connected: false }];
		mocks.getPlayer.mockReturnValue({ queue: { current: {} } });
		const interaction = { guildId: 'guild', deferReply: vi.fn(), editReply: vi.fn() };
		const failure = await openPlayer(interaction as never).catch((error: unknown) => error);
		expect(failure).toBeInstanceOf(AppError);
		expect(failure).toMatchObject({ kind: 'unavailable', ephemeral: true });
		expect(interaction.deferReply).not.toHaveBeenCalled();
		expect(mocks.sendController).not.toHaveBeenCalled();
	});
});
