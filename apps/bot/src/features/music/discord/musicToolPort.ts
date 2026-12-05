import { actorFromMember } from '../application/actor.ts';
import { canAddTracks } from '../application/access.ts';
import type { MusicToolPort } from '../application/musicToolPort.ts';
import * as guildPlayback from '../../../services/guildSettings/playback.ts';
import type { LavalinkDeps } from '../lavalink/deps.ts';
import { getUserQueuedTracks, queueRelatedUpfront, removeStaleRelatedTracks } from '../lavalink/autoPlayRelated.ts';
import { isSameTrack } from '../lavalink/handlers/playbackWatchdog.ts';
import { nowPlayingTrack } from '../lavalink/player/nowPlaying.ts';
import { checkDJOrAlone, checkManageGuild } from './utils/permissionCheck.ts';
import { parseTimeToMs } from './utils/timeParse.ts';

export function createMusicToolPort(deps: { lavalink: LavalinkDeps }): MusicToolPort {
	return {
		actorFromMember,
		checkDJOrAlone,
		checkManageGuild,
		checkCanAddTracks: async (guildId, member) => {
			const botVoiceChannelId =
				member.guild.members.me?.voice.channelId ?? deps.lavalink.audio.getPlayer(guildId)?.voiceChannelId ?? null;
			const djRoleId = await guildPlayback.getDJRole(deps.lavalink.guildService, guildId);
			return canAddTracks(actorFromMember(member), botVoiceChannelId, djRoleId);
		},
		nowPlayingTrack,
		isSameTrack,
		getUserQueuedTracks,
		removeStaleRelatedTracks: (player) => removeStaleRelatedTracks(deps.lavalink, player),
		queueRelatedUpfront: (player, track) => queueRelatedUpfront(deps.lavalink, player, track),
		parseTimeToMs
	};
}
