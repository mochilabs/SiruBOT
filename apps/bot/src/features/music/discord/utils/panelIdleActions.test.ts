import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ assertMusicChannel: vi.fn(), ensurePlayable: vi.fn(async () => false) }));
vi.mock('./playGate.ts', () => mocks);
vi.mock('@sapphire/framework', () => ({ container: {}, UserError: class extends Error {} }));

import { playRecent } from './panelIdleActions.ts';

describe('playRecent', () => {
	it('음악 명령을 막아 둔 채널에서는 최근 곡도 넣지 않아요', async () => {
		mocks.assertMusicChannel.mockRejectedValueOnce(new Error('막힌 채널'));
		await expect(playRecent({} as never, ['1'])).rejects.toThrow('막힌 채널');
		expect(mocks.ensurePlayable).not.toHaveBeenCalled();
	});
});
