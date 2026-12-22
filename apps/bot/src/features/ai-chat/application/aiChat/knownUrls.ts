import { parseSearchSources } from './traceCitation.ts';

const URL_IN_TEXT = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING_PUNCTUATION = new Set('.,;:!?)]}*_~|');

export function normalizeUrl(raw: string): string | null {
	try {
		return new URL(raw.trim()).href;
	} catch {
		return null;
	}
}

function withoutTrailingPunctuation(url: string): string {
	let end = url.length;
	while (end > 0 && TRAILING_PUNCTUATION.has(url[end - 1]!)) end--;
	return url.slice(0, end);
}

function normalized(urls: readonly string[]): string[] {
	return urls.map(normalizeUrl).filter((url): url is string => url !== null);
}

export function urlsInText(text: string): string[] {
	return normalized((text.match(URL_IN_TEXT) ?? []).flatMap((url) => [url, withoutTrailingPunctuation(url)]));
}

export function urlsInSearchOutput(output: string): string[] {
	return normalized(parseSearchSources(output).map((source) => source.url));
}
