import { container } from '@sapphire/framework';
import type { MusicChartEntry } from '@sirubot/utils/charts';
import type { PlaylistPlaybackContext } from '../../application/playlistPlayback.ts';

/** 1위 곡의 영상이 없으면 그다음 곡부터 틀어요. */
const FIRST_SONG_TRIES = 5;

/** 첫 곡만 영상을 찾아 틀고, 나머지는 제목만 대기열에 넣어요. 영상은 차례가 되기 직전에 찾아요. */
export async function playChart(context: PlaylistPlaybackContext, entries: MusicChartEntry[]): Promise<number> {
	let used = 0;
	await container.playlistPlayback.playSavedTracks(context, [
		{
			track: { title: entries[0]!.title, url: '', source: 'youtube' },
			resolve: async (node, requester) => {
				while (used < Math.min(entries.length, FIRST_SONG_TRIES)) {
					const track = await container.chartTracks.find(entries[used++]!, node, requester);
					if (track) return track;
				}
				return undefined;
			}
		}
	]);
	const rest = entries.slice(used);
	const player = container.audio.getPlayer(context.guildId);
	if (!player || rest.length === 0) return 1;
	const requester = { id: context.user.id, username: context.user.username };
	const tracks = await container.chartTracks.createTracks(rest, requester, player.node);
	if (tracks.length > 0) await container.audioService.enqueueTrack(player, tracks);
	container.playerNotifier.updateController(player);
	return tracks.length + 1;
}
