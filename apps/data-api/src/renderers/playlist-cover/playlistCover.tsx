import { createAsyncLru } from '@sirubot/cards';
import { prepareArtwork } from '../shared/artwork.ts';
import { Box, fetchImageDataUri, renderCardPng } from '../shared/takumiKit.tsx';

export const PLAYLIST_COVER_SIZE = 320;
/** 영상 섬네일의 검은 띠를 잘라도 가장자리에 한두 줄 남아서 살짝 키워요. */
const EDGE_TRIM = 1.06;
const EMPTY_TILE = '#3a3a40';

const loadTile = createAsyncLru<string>(64, async (url) => (await prepareArtwork(await fetchImageDataUri(url), PLAYLIST_COVER_SIZE))?.art ?? null);

/** 네 장이면 2×2로, 한 장이면 꽉 채워 그려요. 한 장도 못 불러오면 null이에요. */
export async function renderPlaylistCover(urls: readonly string[]): Promise<Buffer | null> {
	const tiles = await Promise.all(urls.map((url) => loadTile(url)));
	const loaded = tiles.filter((tile) => tile !== null);
	if (loaded.length === 0) return null;
	const shown = tiles.length === 4 && loaded.length > 1 ? tiles : loaded.slice(0, 1);
	const size = shown.length === 4 ? PLAYLIST_COVER_SIZE / 2 : PLAYLIST_COVER_SIZE;
	return renderCardPng(
		<Box style={{ width: PLAYLIST_COVER_SIZE, height: PLAYLIST_COVER_SIZE, flexWrap: 'wrap', overflow: 'hidden' }}>
			{shown.map((tile, index) =>
				tile ? (
					<Box key={index} style={{ width: size, height: size, overflow: 'hidden' }}>
						<img src={tile} style={{ width: size, height: size, transform: `scale(${EDGE_TRIM})` }} />
					</Box>
				) : (
					<Box key={index} style={{ width: size, height: size, background: EMPTY_TILE }} />
				)
			)}
		</Box>,
		{ width: PLAYLIST_COVER_SIZE, height: PLAYLIST_COVER_SIZE }
	);
}
