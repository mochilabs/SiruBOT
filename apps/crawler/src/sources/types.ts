import type { MusicChartEntry, MusicChartId } from '@sirubot/utils/charts';
import type { HTMLElement } from 'node-html-parser';
import type { FetchHtml } from '../utils/fetchHtml.ts';

export interface ChartSource {
	readonly id: MusicChartId;
	fetch(fetchHtml: FetchHtml): Promise<MusicChartEntry[]>;
}

export const textOf = (element: HTMLElement | null | undefined): string => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
