import type { MusicChartEntry } from '@sirubot/utils/charts';
import { parse } from 'node-html-parser';
import { imageOf, textOf, type ChartSource } from './types.ts';

const CHART_URL = 'https://www.melon.com/chart/index.htm';

export function parseMelon(html: string): MusicChartEntry[] {
	return parse(html)
		.querySelectorAll('tr.lst50, tr.lst100')
		.map((row) => ({
			rank: Number(textOf(row.querySelector('span.rank'))),
			title: textOf(row.querySelector('.rank01 a')),
			// 같은 가수 이름이 .checkEllipsis 안에 한 번 더 있어서 바로 아래 링크만 읽어요.
			artist: row.querySelectorAll('.rank02 > a').map(textOf).join(', '),
			artworkUrl: imageOf(row.querySelector('img'))
		}));
}

export const melon: ChartSource = {
	id: 'melon',
	fetch: async (fetchHtml) => parseMelon(await fetchHtml(CHART_URL))
};
