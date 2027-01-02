export const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_SCAN = 1000;
const PAGE_SIZE = 100;
const LINK_PATTERN = /https?:\/\/\S+/i;

export type PurgeCandidate = {
	id: string;
	createdTimestamp: number;
	content: string;
	author: { id: string; bot: boolean };
	attachments: { size: number };
};

export type PurgeFilter = {
	excludeId?: string;
	userId?: string;
	botId?: string;
	keyword?: string;
	hasAttachment?: boolean;
	hasLink?: boolean;
	sinceMs?: number;
};

export function matchesPurgeFilter(message: PurgeCandidate, filter: PurgeFilter, now: number) {
	if (filter.excludeId && message.id === filter.excludeId) return false;
	if (filter.userId && message.author.id !== filter.userId) return false;
	if (filter.botId && message.author.id !== filter.botId) return false;
	if (filter.keyword && !message.content.toLowerCase().includes(filter.keyword.toLowerCase())) return false;
	if (filter.hasAttachment && message.attachments.size === 0) return false;
	if (filter.hasLink && !LINK_PATTERN.test(message.content)) return false;
	if (filter.sinceMs !== undefined && now - message.createdTimestamp > filter.sinceMs) return false;
	return true;
}

export async function findMessagesToPurge<T extends PurgeCandidate>(
	fetchPage: (limit: number, before?: string) => Promise<T[]>,
	amount: number,
	filter: PurgeFilter = {},
	now = Date.now()
) {
	const messages: T[] = [];
	let scanned = 0;
	let before: string | undefined;
	while (messages.length < amount && scanned < MAX_SCAN) {
		const page = await fetchPage(PAGE_SIZE, before);
		if (!page.length) break;
		for (const message of page) {
			if (now - message.createdTimestamp >= MAX_AGE_MS) return { messages, scanned, limitReached: false };
			if (filter.sinceMs !== undefined && now - message.createdTimestamp > filter.sinceMs) {
				return { messages, scanned, limitReached: false };
			}
			scanned += 1;
			if (matchesPurgeFilter(message, filter, now)) messages.push(message);
			if (messages.length === amount) break;
		}
		before = page.at(-1)!.id;
	}
	return { messages, scanned, limitReached: scanned >= MAX_SCAN && messages.length < amount };
}
