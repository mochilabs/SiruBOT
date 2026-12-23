import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageFlags, type ChatInputCommandInteraction } from 'discord.js';
import { NowPlayingCommand } from './nowplaying.ts';

const mocks = vi.hoisted(() => ({ getPlayer: vi.fn(), sendController: vi.fn(), idleView: vi.fn() }));
vi.mock('@sapphire/framework', () => ({ Command: class {} }));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => () => undefined }));

describe('nowplaying reply acknowledgement', () => {
	beforeEach(() => {
		vi.resetAllMocks();
	});

	it('acknowledges before waiting for the controller pipeline', async () => {
		const player = { queue: { current: {} } };
		mocks.getPlayer.mockReturnValue(player);
		mocks.sendController.mockResolvedValue(undefined);
		const interaction = { inCachedGuild: () => true, guildId: 'guild', deferReply: vi.fn().mockResolvedValue(undefined) };
		const command = { container: { audio: { getPlayer: mocks.getPlayer }, playerNotifier: { sendController: mocks.sendController } } };
		await NowPlayingCommand.prototype.chatInputRun.call(
			command as unknown as NowPlayingCommand,
			interaction as unknown as ChatInputCommandInteraction
		);
		expect(mocks.sendController).toHaveBeenCalledWith(player, interaction);
		expect(mocks.sendController.mock.invocationCallOrder[0]!).toBeGreaterThan(interaction.deferReply.mock.invocationCallOrder[0]!);
	});

	it('재생 중인 곡이 없으면 최근 곡과 노래 찾기를 나에게만 보여줘요', async () => {
		mocks.getPlayer.mockReturnValue(undefined);
		mocks.idleView.mockResolvedValue('idle-view');
		const interaction = { inCachedGuild: () => true, guildId: 'guild', deferReply: vi.fn(), editReply: vi.fn() };
		const command = { container: { audio: { getPlayer: mocks.getPlayer }, playerNotifier: { idleView: mocks.idleView } } };
		await NowPlayingCommand.prototype.chatInputRun.call(
			command as unknown as NowPlayingCommand,
			interaction as unknown as ChatInputCommandInteraction
		);
		expect(interaction.deferReply).toHaveBeenCalledWith({ flags: [MessageFlags.Ephemeral] });
		expect(interaction.editReply).toHaveBeenCalledWith(expect.objectContaining({ components: ['idle-view'] }));
	});
});
