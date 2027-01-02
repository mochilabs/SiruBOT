import { createHmac, timingSafeEqual } from 'node:crypto';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { socialEventSchema, type SocialEvent } from '@sirubot/utils';
import { safeFetch } from '@sirubot/utils/safeFetch';
import type { FetchFn } from '../utils/fetch.ts';
import { getLogger } from '../utils/logger.ts';

const logger = getLogger('youtubeWebSub');

const USER_AGENT = 'SiruBOT-Social-Notifier/1.0';
const REQUEST_TIMEOUT_MS = 8_000;
const CHANNEL_PAGE_TIMEOUT_MS = 10_000;

const YOUTUBE_HUB_URL = 'https://pubsubhubbub.appspot.com/';
// 유튜브 WebSub 최대 lease(약 5일); 만료 전 스케줄러가 재등록해요.
export const YOUTUBE_LEASE_SECONDS = 432_000;

const feedParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });

function uploadsFeedUrl(channelId: string): string {
	return `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
}

export async function subscribeYouTubeChannel(options: {
	channelId: string;
	callbackUrl: string;
	secret: string;
	leaseSeconds?: number;
	fetchFn?: FetchFn;
}): Promise<boolean> {
	const fetchFn = options.fetchFn ?? fetch;
	const leaseSeconds = options.leaseSeconds ?? YOUTUBE_LEASE_SECONDS;
	const body = new URLSearchParams({
		'hub.mode': 'subscribe',
		'hub.callback': options.callbackUrl,
		'hub.topic': uploadsFeedUrl(options.channelId),
		'hub.lease_seconds': String(leaseSeconds),
		'hub.secret': options.secret
	});
	try {
		const response = await fetchFn(YOUTUBE_HUB_URL, {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body,
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
		});
		if (!response.ok) {
			logger.warn(`유튜브 hub 등록 실패 (${options.channelId}): HTTP ${response.status}`);
			return false;
		}
		return true;
	} catch (error) {
		logger.warn(`유튜브 hub 등록 요청 실패 (${options.channelId}):`, String(error));
		return false;
	}
}

export function verifyWebSubSignature(rawBody: string, header: string | undefined, secret: string): boolean {
	// Google's hub follows PubSubHubbub 0.4, which signs with HMAC-SHA1.
	const match = header?.match(/^(sha1|sha256)=([0-9a-f]+)$/i);
	if (!match) return false;
	const expected = createHmac(match[1].toLowerCase(), secret).update(rawBody, 'utf8').digest();
	const actual = Buffer.from(match[2], 'hex');
	if (actual.length !== expected.length) return false;
	return timingSafeEqual(actual, expected);
}

export class YouTubeFeedError extends Error {
	constructor(
		message: string,
		readonly status?: number
	) {
		super(message);
		this.name = 'YouTubeFeedError';
	}
}

export async function fetchYouTubeUploadsFeed(channelId: string, fetchFn: FetchFn = fetch): Promise<string> {
	const response = await fetchFn(uploadsFeedUrl(channelId), {
		headers: { 'User-Agent': USER_AGENT, Accept: 'application/atom+xml, application/xml, text/xml, */*' },
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
	});
	if (!response.ok) throw new YouTubeFeedError(`유튜브 피드 fetch 실패: HTTP ${response.status}`, response.status);
	return response.text();
}

export interface ResolvedYouTubeChannel {
	channelId: string;
	channelName: string | null;
}

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com']);

function youTubePageUrl(raw: string): string {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		throw new Error('유튜브 채널 주소가 올바르지 않아요.');
	}
	const host = url.hostname.toLowerCase();
	// Rebuilt on www.youtube.com so a caller-supplied host never reaches the fetch; the query keeps `watch?v=` links working.
	if (host === 'youtu.be') return `https://www.youtube.com/watch?v=${encodeURIComponent(url.pathname.slice(1))}`;
	if (!YOUTUBE_HOSTS.has(host)) throw new Error('유튜브 주소만 쓸 수 있어요.');
	return `https://www.youtube.com${url.pathname}${url.search}`;
}

export async function resolveYouTubeChannel(input: string, fetchFn: FetchFn = safeFetch): Promise<ResolvedYouTubeChannel> {
	const trimmed = input.trim();
	const direct = trimmed.match(/(UC[\w-]{22})/);
	if (direct) return { channelId: direct[1], channelName: null };

	let pageUrl: string;
	if (trimmed.startsWith('@')) pageUrl = `https://www.youtube.com/${trimmed}`;
	else if (/^https?:\/\//.test(trimmed)) pageUrl = youTubePageUrl(trimmed);
	else pageUrl = `https://www.youtube.com/@${encodeURIComponent(trimmed)}`;

	const response = await fetchFn(pageUrl, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(CHANNEL_PAGE_TIMEOUT_MS) });
	if (!response.ok) throw new Error(`유튜브 채널 페이지 조회 실패: HTTP ${response.status}`);
	const html = await response.text();
	const channelId = html.match(/"channelId":"(UC[\w-]{22})"/)?.[1] ?? html.match(/channel\/(UC[\w-]{22})/)?.[1];
	if (!channelId) throw new Error('채널 ID(UC...)를 찾지 못했어요. 입력값을 확인해 주세요.');
	const rawTitle = html.match(/<title>([^<]*)<\/title>/)?.[1];
	const channelName = rawTitle
		? decodeEntities(rawTitle)
				.replace(/\s*-\s*YouTube\s*$/, '')
				.trim() || null
		: null;
	return { channelId, channelName };
}

export function parseYouTubeAtomFeed(xml: string): { channelId: string | null; events: SocialEvent[] } {
	const validation = XMLValidator.validate(xml);
	if (validation !== true) {
		logger.warn('유튜브 피드 XML 검증 실패: 파싱을 건너뛰어요.');
		return { channelId: null, events: [] };
	}
	const doc = asRecord(feedParser.parse(xml));
	if (!doc) return { channelId: null, events: [] };
	const feed = asRecord(doc['feed']) ?? doc;
	const channelId = firstString(feed['yt:channelId']);
	if (!channelId) return { channelId: null, events: [] };

	const rawEntries = feed['entry'];
	const entries = Array.isArray(rawEntries) ? rawEntries : rawEntries ? [rawEntries] : [];
	const events: SocialEvent[] = [];
	for (const raw of entries) {
		const entry = asRecord(raw);
		if (!entry) continue;
		const videoId = firstString(entry['yt:videoId']);
		const title = firstString(entry['title']);
		const published = firstString(entry['published']);
		if (!videoId || !title || !published) continue;
		const url = pickAlternateHref(entry['link']) ?? `https://www.youtube.com/watch?v=${videoId}`;
		const publishedAt = Date.parse(published);
		if (!Number.isFinite(publishedAt)) continue;
		const authorRecord = asRecord(entry['author']);
		const event: SocialEvent = {
			platform: 'youtube',
			sourceId: channelId,
			contentId: videoId,
			title,
			url,
			thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
			author: (authorRecord ? firstString(authorRecord['name']) : null) ?? channelId,
			publishedAt
		};
		const parsed = socialEventSchema.safeParse(event);
		if (parsed.success) events.push(parsed.data);
	}
	return { channelId, events };
}

function asRecord(value: unknown): Record<string, unknown> | null {
	return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function firstString(value: unknown): string | null {
	if (typeof value === 'string' && value.length > 0) return value;
	if (typeof value === 'number' && Number.isFinite(value)) return String(value);
	return null;
}

function pickAlternateHref(linkField: unknown): string | null {
	const links = Array.isArray(linkField) ? linkField : [linkField];
	let fallback: string | null = null;
	for (const raw of links) {
		const record = asRecord(raw);
		if (!record) continue;
		const href = firstString(record['@_href']);
		if (!href) continue;
		const rel = firstString(record['@_rel']);
		if (rel === 'alternate') return href;
		if (fallback === null && rel !== 'hub' && rel !== 'self') fallback = href;
	}
	return fallback;
}

function decodeNumericEntity(match: string, raw: string, radix: number): string {
	const codePoint = Number.parseInt(raw, radix);
	if (!Number.isInteger(codePoint) || codePoint < 0 || codePoint > 0x10ffff) return match;
	if (codePoint >= 0xd800 && codePoint <= 0xdfff) return match;
	return String.fromCodePoint(codePoint);
}

function decodeEntities(value: string): string {
	return value
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&#x([0-9a-fA-F]+);/gi, (match, hex: string) => decodeNumericEntity(match, hex, 16))
		.replace(/&#(\d+);/g, (match, dec: string) => decodeNumericEntity(match, dec, 10))
		.replace(/&amp;/g, '&');
}
