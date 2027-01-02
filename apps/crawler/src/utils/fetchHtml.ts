const TIMEOUT_MS = 20_000;
const MAX_BYTES = 3 * 1024 * 1024;
const USER_AGENT = 'Mozilla/5.0 (compatible; chart-reader/1.0)';

export type FetchHtml = (url: string) => Promise<string>;

export const fetchHtml: FetchHtml = async (url) => {
	const response = await fetch(url, {
		headers: { 'user-agent': USER_AGENT, 'accept-language': 'ko-KR,ko;q=0.9' },
		signal: AbortSignal.timeout(TIMEOUT_MS)
	});
	if (!response.ok || !response.body) throw new Error(`HTTP ${response.status} (${new URL(url).hostname})`);
	const chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of response.body) {
		size += chunk.byteLength;
		if (size > MAX_BYTES) throw new Error(`응답이 ${MAX_BYTES}바이트를 넘어요 (${new URL(url).hostname})`);
		chunks.push(chunk);
	}
	return Buffer.concat(chunks).toString('utf8');
};
