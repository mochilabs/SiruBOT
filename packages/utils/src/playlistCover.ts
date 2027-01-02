const COVER_TILES = 4;
/** 앞쪽에 같은 앨범이 몰려 있어도 네 장을 채울 수 있게 이만큼 살펴봐요. */
export const PLAYLIST_COVER_SCAN = 16;

/** 대표 그림에 쓸 앨범 그림이에요. 서로 다른 그림이 네 장이 안 되면 첫 장만 크게 써요. */
export function playlistCovers(thumbnails: readonly (string | null | undefined)[]): string[] {
	const distinct = [...new Set(thumbnails.filter((url): url is string => /^https:\/\//i.test(url ?? '')))];
	return distinct.length >= COVER_TILES ? distinct.slice(0, COVER_TILES) : distinct.slice(0, 1);
}
