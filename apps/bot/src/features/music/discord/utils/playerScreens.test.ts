import { MessageFlags } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { openPlaylistPanel } = vi.hoisted(() => ({ openPlaylistPanel: vi.fn() }));
vi.mock('../managers/playlistSession.ts', () => ({ openPlaylistPanel }));

import { playerMenuRow } from '../views/playerMenu.ts';
import { openPlayerScreen } from './playerScreens.ts';

beforeEach(() => {
	vi.clearAllMocks();
});

describe('더 보기의 플레이리스트', () => {
	it('고정 패널 메뉴에서 고를 수 있어요', () => {
		const options = playerMenuRow()
			.toJSON()
			.components[0]!.options.map(({ value }) => value);
		expect(options).toContain('playlist');
		expect(options).not.toContain('save');
	});

	it('나만 보이게 보관함을 열고, 나오는 곡이 없어도 열려요', async () => {
		const interaction = { deferReply: vi.fn() };
		await openPlayerScreen(interaction as never, 'playlist', undefined);
		expect(interaction.deferReply).toHaveBeenCalledWith({ flags: [MessageFlags.Ephemeral] });
		expect(openPlaylistPanel).toHaveBeenCalledExactlyOnceWith(interaction);
	});
});
