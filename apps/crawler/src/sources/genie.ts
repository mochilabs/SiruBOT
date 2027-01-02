import { setTimeout as sleep } from 'node:timers/promises';
import type { MusicChartEntry } from '@sirubot/utils/charts';
import { parse } from 'node-html-parser';
import { imageOf, textOf, type ChartSource } from './types.ts';

const CHART_URL = 'https://www.genie.co.kr/chart/top200';
const PAGES = [1, 2];
const PAGE_DELAY_MS = 2_000;

export function parseGenie(html: string): MusicChartEntry[] {
	return parse(html)
		.querySelectorAll('tr.list')
		.map((row) => {
			const title = row.querySelector('a.title');
			// "TITLE", "19금" 표시는 곡 제목이 아니에요.
			title?.querySelectorAll('span').forEach((badge) => badge.remove());
			return {
				rank: Number.parseInt(textOf(row.querySelector('td.number')), 10),
				title: textOf(title),
				artist: textOf(row.querySelector('a.artist')),
				artworkUrl: imageOf(row.querySelector('img'))
			};
		});
}

export const createGenie = (pageDelayMs = PAGE_DELAY_MS): ChartSource => ({
	id: 'genie',
	async fetch(fetchHtml) {
		const entries: MusicChartEntry[] = [];
		for (const page of PAGES) {
			if (page > 1) await sleep(pageDelayMs);
			entries.push(...parseGenie(await fetchHtml(`${CHART_URL}?pg=${page}`)));
		}
		return entries;
	}
});
