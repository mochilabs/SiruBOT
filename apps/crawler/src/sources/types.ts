import type { MusicChartEntry, MusicChartId } from '@sirubot/utils/charts';
import type { HTMLElement } from 'node-html-parser';
import type { FetchHtml } from '../utils/fetchHtml.ts';

/** `//`로 시작하는 주소도 https로 맞춰요. */
export function imageOf(element: HTMLElement | null): string | undefined {
	const src = element?.getAttribute('src');
	return src ? src.replace(/^(?:http:)?\/\//, 'https://') : undefined;
}

export interface ChartSource {
	readonly id: MusicChartId;
	fetch(fetchHtml: FetchHtml): Promise<MusicChartEntry[]>;
}

export const textOf = (element: HTMLElement | null | undefined): string => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
