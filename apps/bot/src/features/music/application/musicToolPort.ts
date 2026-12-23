import type { GuildMember } from 'discord.js';
import type { Track } from 'lavalink-client';
import type { CustomPlayer } from '../lavalink/player/customPlayer.ts';
import type { Actor, ActorMemberSource } from './actor.ts';

export interface MusicTrackLike {
	encoded?: unknown;
	info?: { identifier?: unknown };
}

export interface MusicToolPort {
	actorFromMember(member: ActorMemberSource): Actor;
	checkManageGuild(member: GuildMember): boolean;
	checkCanAddTracks(guildId: string, member: GuildMember): Promise<boolean>;
	nowPlayingTrack(player: CustomPlayer): Track | null;
	isSameTrack(a: MusicTrackLike | null | undefined, b: MusicTrackLike | null | undefined): boolean;
	queueRelatedUpfront(player: CustomPlayer, track: Track): Promise<Track | null>;
	parseTimeToMs(input: string): number | null;
}
