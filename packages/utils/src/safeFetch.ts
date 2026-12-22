// SSRF guard for server-side fetches of user-supplied URLs (node-only).
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Agent, buildConnector } from 'undici';
import { assertPublicHost, isInternalHost, normalizeHostKey } from './publicHost.js';

export { assertPublicHost, isInternalHost };

/**
 * DNS 조회 결과(A/AAAA 전부)를 사설 주소 필터에 통과시켜요 (DNS 리바인딩 완화).
 * 하나라도 내부 주소면 조회 자체를 거절해요.
 */
async function resolvePublicAddresses(hostname: string): Promise<{ address: string; family: number }[]> {
	if (isInternalHost(hostname)) throw new Error('내부 주소는 조회할 수 없어요.');
	const results = await lookup(hostname, { all: true, verbatim: true }).catch(() => undefined);
	if (!results?.length) throw new Error('호스트를 찾지 못했어요.');
	for (const { address } of results) {
		if (isInternalHost(address)) throw new Error('내부 주소는 조회할 수 없어요.');
	}
	return results;
}

// fetch 직전 소켓 연결 단계에서도 DNS 재검증을 수행해요 (토이 호스트 표기 우회·리바인딩 방화벽)
const connect = buildConnector({});
const ssrfGuardAgent = new Agent({
	connect: (options, callback) => {
		resolvePublicAddresses(options.hostname)
			.then((addresses) => {
				// 듀얼스택이면 IPv4 우선 — 기본 동작과 비슷한 도달성을 유지해요
				const pick = addresses.find((a) => a.family === 4) ?? addresses[0];
				if (!pick) throw new Error('호스트를 찾지 못했어요.');
				// SNI·인증서 검증은 원래 hostname 기준을 유지해요. IP 주소는 SNI로 보낼 수 없어요 (RFC 6066).
				const host = normalizeHostKey(options.hostname);
				const servername = options.servername ?? (isIP(host) ? undefined : host);
				connect({ ...options, hostname: pick.address, servername }, callback);
			})
			.catch((error) => callback(error instanceof Error ? error : new Error(String(error)), null));
	}
});
// Node 내장 fetch의 Dispatcher 타입과 undici 버전 간 시그니처 차이를 묶어주는 어댑터예요
export const ssrfDispatcher = ssrfGuardAgent as unknown as Parameters<typeof fetch>[1] extends infer TInit
	? TInit extends { dispatcher?: infer D }
		? D
		: never
	: never;

export function parseHttpUrl(raw: string): URL {
	let url: URL;
	try {
		url = new URL(raw.trim());
	} catch {
		throw new Error('올바른 URL이 아니에요. (예: https://example.com)');
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('http/https 주소만 조회할 수 있어요.');
	assertPublicHost(url.hostname);
	return url;
}

export function safeFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
	const url = parseHttpUrl(String(input));
	return fetch(url.href, { ...init, dispatcher: ssrfDispatcher } as RequestInit);
}
