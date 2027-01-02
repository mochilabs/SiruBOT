import {
	type EmbedFixBoothLink,
	type EmbedFixLink,
	type EmbedFixResult,
	type EmbedFixSwapLink,
	type EmbedFixTranslateLang,
	parseBoothOg
} from '@sirubot/utils';
import { safeFetch } from '@sirubot/utils/safeFetch';
import { fetchEmbedFixMetadata, type EmbedFixGatewayDeps } from './embedFixGateway.ts';

const BOOTH_FETCH_TIMEOUT_MS = 10_000;
/** BOOTH OG 서버는 Discord 봇 UA에만 메타를 내려줘요 */
const BOOTH_USER_AGENT = 'Discordbot/2.0';

export type EmbedFixResolvedItem = { kind: 'card'; result: EmbedFixResult } | { kind: 'links'; urls: string[] };

export type EmbedFixServiceDeps = EmbedFixGatewayDeps;

function itemsFromResults(results: EmbedFixResult[]): EmbedFixResolvedItem[] {
	const items: EmbedFixResolvedItem[] = [];
	const fixedUrls: string[] = [];
	for (const result of results) {
		if (result.mode === 'skip') continue;
		if (result.mode === 'link') {
			if (result.fixedUrl) fixedUrls.push(result.fixedUrl);
			continue;
		}
		items.push({ kind: 'card', result });
	}
	if (fixedUrls.length > 0) items.push({ kind: 'links', urls: fixedUrls });
	return items;
}

async function fetchBoothOg(url: string) {
	try {
		const response = await safeFetch(url, {
			headers: { 'user-agent': BOOTH_USER_AGENT },
			signal: AbortSignal.timeout(BOOTH_FETCH_TIMEOUT_MS)
		});
		if (!response.ok) return null;
		return parseBoothOg(await response.text(), url);
	} catch {
		return null;
	}
}

async function buildLegacyItems(links: EmbedFixLink[]): Promise<EmbedFixResolvedItem[]> {
	const items: EmbedFixResolvedItem[] = [];
	const swapLinks = links.filter((link): link is EmbedFixSwapLink => link.site !== 'booth');
	if (swapLinks.length > 0) items.push({ kind: 'links', urls: swapLinks.map((link) => link.fixed) });

	const boothLinks = links.filter((link): link is EmbedFixBoothLink => link.site === 'booth');
	if (boothLinks.length > 0) {
		const metas = await Promise.all(boothLinks.map((link) => fetchBoothOg(link.original)));
		for (const meta of metas) {
			if (!meta) continue;
			items.push({
				kind: 'card',
				result: {
					site: 'booth',
					mode: 'card',
					title: meta.title,
					description: meta.description,
					...(meta.price ? { price: meta.price } : {}),
					images: [meta.image],
					sourceUrl: meta.url
				}
			});
		}
	}
	return items;
}

export class EmbedFixService {
	public constructor(private readonly deps: EmbedFixServiceDeps) {}

	public async resolvePayloads(links: EmbedFixLink[], translateTo: EmbedFixTranslateLang = 'off'): Promise<EmbedFixResolvedItem[]> {
		const gatewayResults = await fetchEmbedFixMetadata(this.deps, {
			links: links.map((link) =>
				link.site === 'booth' ? { site: link.site, url: link.original } : { site: link.site, url: link.original, fixedUrl: link.fixed }
			),
			...(translateTo !== 'off' ? { translateTo } : {})
		});
		if (gatewayResults) return itemsFromResults(gatewayResults);
		return buildLegacyItems(links);
	}
}
