import { beforeEach, describe, expect, it, vi } from 'vitest';
import { playlistImportRpc } from '@sirubot/utils';
import { createRedisSigning } from '@sirubot/utils/redisEnvelope';

const mocks = vi.hoisted(() => ({ container: { shardInfo: { shardIds: [0] }, playlistImport: { importLink: vi.fn() } } }));
vi.mock('@sapphire/framework', () => ({ container: mocks.container }));

import { AppError } from '../../../lib/appError.ts';
import type { RedisRuntime } from '../../../lib/redisResponder.ts';
import { createPlaylistImportResponder } from './playlistImport.ts';

const REQUEST = { requestId: 'c9d3a1b2-4e5f-4a6b-8c7d-2b1e3f4a5c61', userId: '123', link: 'https://www.youtube.com/playlist?list=PL1234567890' };
const RESULT = { playlistId: 'p1', playlistName: '목록', created: true, added: 2, duplicates: 0, missing: 0, overLimit: 0 };
const publish = vi.fn();
const handle = (body: object) => {
	const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
	const runtime: RedisRuntime = { logger, signing: createRedisSigning(''), publisher: { publish }, resolveGuild: () => undefined };
	return createPlaylistImportResponder().handle(JSON.stringify(body), runtime);
};

describe('대시보드의 플레이리스트 가져오기 요청', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.container.shardInfo = { shardIds: [0] };
		mocks.container.playlistImport.importLink.mockResolvedValue(RESULT);
	});

	it('0번 샤드를 맡은 봇만 한 번 가져오고 결과를 돌려줘요', async () => {
		await handle(REQUEST);
		expect(mocks.container.playlistImport.importLink).toHaveBeenCalledWith({ userId: '123', link: REQUEST.link });
		expect(publish.mock.calls[0]!.slice(0, 2)).toEqual([playlistImportRpc.responseChannel, { requestId: REQUEST.requestId, result: RESULT }]);

		vi.clearAllMocks();
		mocks.container.shardInfo = { shardIds: [1, 2] };
		await handle(REQUEST);
		expect(mocks.container.playlistImport.importLink).not.toHaveBeenCalled();
		expect(publish).not.toHaveBeenCalled();
	});

	it('거절한 이유는 코드와 함께, 내부 오류는 일반 문구로 돌려줘요', async () => {
		mocks.container.playlistImport.importLink.mockRejectedValueOnce(new AppError('not_found', '못 찾았어요.', { code: 'playlist_empty' }));
		await handle(REQUEST);
		expect(publish.mock.calls[0]![1]).toMatchObject({ error: '못 찾았어요.', code: 'playlist_empty' });
		mocks.container.playlistImport.importLink.mockRejectedValueOnce(new Error('connect ECONNREFUSED 10.0.0.5'));
		await handle(REQUEST);
		expect(publish.mock.calls[1]![1].error).toBe('플레이리스트를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.');
	});
});
