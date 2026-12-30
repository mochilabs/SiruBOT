export const MIXER_IDLE_CARRIER_ID = 'lavalink-mixer:idle-carrier';

interface PlayerWithTrack {
	track?: { info?: { identifier?: string } } | null;
}

/**
 * The mixer parks a silent carrier on the server player while only overlays (TTS) play; it is not a user track.
 * `idleCarrier` stays on the result because Lavalink still counts the carrier as a track and ignores `noReplace: true` plays.
 */
export function withoutIdleCarrier<T>(serverPlayer: T): T {
	const track = (serverPlayer as PlayerWithTrack | null | undefined)?.track;
	if (track?.info?.identifier !== MIXER_IDLE_CARRIER_ID) return serverPlayer;
	return { ...serverPlayer, track: null, idleCarrier: true };
}
