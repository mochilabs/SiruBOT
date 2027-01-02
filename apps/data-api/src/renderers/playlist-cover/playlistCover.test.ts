import { beforeEach, describe, expect, it, vi } from 'vitest';
import { imageSizeOf } from '@sirubot/cards';

const { fetchImageDataUri } = vi.hoisted(() => ({ fetchImageDataUri: vi.fn() }));
vi.mock('../shared/takumiKit.tsx', async (original) => ({ ...(await original<object>()), fetchImageDataUri }));

import { PLAYLIST_COVER_SIZE, renderPlaylistCover } from './playlistCover.tsx';
import { renderSvgRaster } from '../shared/takumiKit.tsx';

async function tile(color: string): Promise<string> {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${color}"/></svg>`;
	return `data:image/png;base64,${(await renderSvgRaster(svg, 64, 64, 'png')).toString('base64')}`;
}

describe('renderPlaylistCover', () => {
	beforeEach(() => {
		fetchImageDataUri.mockReset();
	});

	it('네 장이면 정사각형 한 장으로 그리고, 일부가 안 불러와져도 그려요', async () => {
		const image = await tile('#c04040');
		fetchImageDataUri.mockImplementation(async (url: string) => (url.endsWith('missing') ? null : image));
		const cover = await renderPlaylistCover(['https://a/1', 'https://a/2', 'https://a/missing', 'https://a/4']);
		expect(imageSizeOf(cover!)).toEqual({ width: PLAYLIST_COVER_SIZE, height: PLAYLIST_COVER_SIZE });
	});

	it('한 장도 불러오지 못하면 null이에요', async () => {
		fetchImageDataUri.mockResolvedValue(null);
		await expect(renderPlaylistCover(['https://b/1'])).resolves.toBeNull();
	});
});
