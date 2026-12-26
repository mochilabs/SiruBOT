import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ requestPlay: vi.fn() }));
vi.mock('@sapphire/framework', () => ({ Command: class {}, container: {} }));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => () => undefined }));
vi.mock('../utils/playRequest.ts', async (original) => ({ ...(await original<object>()), requestPlay: mocks.requestPlay }));

import { PlayThisCommand } from './playThis.ts';

const run = (content: string) => {
	const interaction = { inCachedGuild: () => true, targetMessage: { content, embeds: [] } };
	return { interaction, done: PlayThisCommand.prototype.contextMenuRun(interaction as never) };
};

beforeEach(() => vi.resetAllMocks());

it('메시지의 링크를 /재생과 같은 흐름으로 넘겨요', async () => {
	const { interaction, done } = run('이거 들어봐 https://youtu.be/abc');
	await done;
	expect(mocks.requestPlay).toHaveBeenCalledExactlyOnceWith(interaction, { query: 'https://youtu.be/abc' });
});

it('재생할 것이 없으면 이유를 알려요', async () => {
	await expect(run('<@123>').done).rejects.toMatchObject({ message: expect.stringContaining('재생할 링크나 곡 제목이 없어요'), ephemeral: true });
	expect(mocks.requestPlay).not.toHaveBeenCalled();
});
