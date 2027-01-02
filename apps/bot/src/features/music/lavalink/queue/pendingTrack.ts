import type { Track, UnresolvedTrack } from 'lavalink-client';

const PENDING = 'chart';

/** 제목과 가수만 있고 영상은 아직 안 찾은 곡의 표시예요. */
export const pendingUserData = () => ({ pending: PENDING });

/** 다음 차례가 되기 직전에 `ChartTracks.prepareNext`가 영상을 찾아 채워요. */
export function isPendingTrack(track: Track | UnresolvedTrack | null | undefined): track is UnresolvedTrack {
	return !!track && !track.encoded && track.userData?.pending === PENDING;
}
