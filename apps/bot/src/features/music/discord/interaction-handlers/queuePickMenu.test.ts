import { UserError } from '@sapphire/framework';
import { MessageFlags } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { controllerId } from '../customIds.ts';
import { queueSelectionValue } from '../utils/queueSelection.ts';

const mocks = vi.hoisted(() => ({ getPlayer: vi.fn(), redraw: vi.fn(), guard: vi.fn() }));

vi.mock('@sapphire/framework', async (importOriginal) => ({
	...(await importOriginal<typeof import('@sapphire/framework')>()),
	InteractionHandler: class {
		container = { audio: { getPlayer: mocks.getPlayer } };
		some = (value: unknown) => ({ value });
		none = () => null;
	}
}));
vi.mock('../utils/controllerRefresh.ts', () => ({ redrawController: mocks.redraw }));
vi.mock('../utils/interactionGuards.ts', () => ({ guardPlayerAccess: mocks.guard }));

const { default: QueuePickMenuHandler } = await import('./queuePickMenu.ts');

const USER = '123456789012345678';
const song = (title: string) => ({
	info: { identifier: title, uri: `https://x/${title}`, title, author: '가수', duration: 60_000 },
	requester: { id: USER }
});

describe('고정 패널의 대기열 메뉴', () => {
	const handler = new QueuePickMenuHandler({} as never, {} as never);
	const reply = vi.fn();
	const interaction = { guildId: 'guild', user: { id: USER }, reply } as never;
	const player = { queue: { current: song('지금'), tracks: [song('첫째'), song('둘째')] } } as never;

	beforeEach(() => {
		vi.resetAllMocks();
		mocks.redraw.mockResolvedValue(undefined);
		mocks.getPlayer.mockReturnValue(player);
		mocks.guard.mockResolvedValue(player);
	});

	it('고른 곡을 바꾸는 화면을 고른 사람에게만 열고, 메뉴를 다시 그려요', async () => {
		await handler.run(interaction, queueSelectionValue(player, 1));
		const sent = reply.mock.calls[0]![0] as { flags: number[]; components: { toJSON(): unknown }[] };
		expect(sent.flags).toContain(MessageFlags.Ephemeral);
		const json = JSON.stringify(sent.components[0]!.toJSON());
		expect(json).toContain('둘째');
		expect(json).toContain(`queue:v1:jump:${USER}`);
		expect(mocks.redraw).toHaveBeenCalledOnce();
	});

	it('그사이 대기열이 바뀌었으면 다른 곡을 열지 않고 알려요', async () => {
		await expect(handler.run(interaction, '1.0123456789abcdef')).rejects.toBeInstanceOf(UserError);
		expect(reply).not.toHaveBeenCalled();
		expect(mocks.redraw).toHaveBeenCalledOnce();
	});

	it('다른 음성 채널에 있으면 열지 않아요', async () => {
		mocks.guard.mockResolvedValue(null);
		await handler.run(interaction, queueSelectionValue(player, 0));
		expect(reply).not.toHaveBeenCalled();
	});

	it('대기열 메뉴만 맡아요', () => {
		const parse = (customId: string) => handler.parse({ customId, values: ['1'], inCachedGuild: () => true } as never);
		expect(parse(controllerId.encode('queuePick'))).toEqual({ value: '1' });
		expect(parse(controllerId.encode('more'))).toBeNull();
	});
});
