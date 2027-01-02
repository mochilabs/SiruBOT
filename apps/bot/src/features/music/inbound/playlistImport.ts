import { container } from '@sapphire/framework';
import { playlistImportRpc } from '@sirubot/utils';
import { claimOrPrimary } from '../../../lib/primaryProcess.ts';
import { createGlobalRedisResponder, type RedisBinding } from '../../../lib/redisResponder.ts';

export function createPlaylistImportResponder(): RedisBinding {
	return createGlobalRedisResponder(
		playlistImportRpc,
		async ({ request }) => {
			if (!(await claimOrPrimary('playlist-import', request.requestId))) return null;
			const { userId, link, playlistId } = request;
			return { result: await container.playlistImport.importLink({ userId, link, ...(playlistId ? { playlistId } : {}) }) };
		},
		{ errorMessage: '플레이리스트를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.' }
	);
}
