// Runtime-independent public-host SSRF guard (shared by safeFetch and browser-safe Zod contracts).

export function normalizeHostKey(hostname: string): string {
	return hostname.trim().toLowerCase().replace(/^\[/, '').replace(/\]$/, '').replace(/%.*$/, '').replace(/\.+$/, '');
}

type Ipv4 = readonly [number, number, number, number];

// 127.1, 0177.0.0.1, 0x7f000001처럼 URL 파서가 IPv4로 읽는 표기까지 IPv4로 봐요.
function looksLikeIpv4(host: string): boolean {
	return /^(\d+|0x[0-9a-f]*)$/.test(host.slice(host.lastIndexOf('.') + 1));
}

function parseCanonicalIpv4(host: string): Ipv4 | null {
	const parts = host.split('.');
	if (parts.length !== 4 || !parts.every((part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)) return null;
	return parts.map(Number) as unknown as Ipv4;
}

function isPublicIpv4([a, b, c]: Ipv4): boolean {
	return !(
		a === 0 ||
		a === 10 ||
		a === 127 ||
		a >= 224 ||
		(a === 100 && b >= 64 && b <= 127) ||
		(a === 169 && b === 254) ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && b === 0 && (c === 0 || c === 2)) ||
		(a === 192 && b === 88 && c === 99) ||
		(a === 192 && b === 168) ||
		(a === 198 && (b === 18 || b === 19)) ||
		(a === 198 && b === 51 && c === 100) ||
		(a === 203 && b === 0 && c === 113)
	);
}

function parseIpv6Groups(part: string): number[] | null {
	if (!part) return [];
	const groups = part.split(':');
	return groups.every((group) => /^[0-9a-f]{1,4}$/.test(group)) ? groups.map((group) => Number.parseInt(group, 16)) : null;
}

/** 8개의 16비트 정수로 풀어요. 형식이 어긋나면 null이에요. */
function parseIpv6(host: string): number[] | null {
	let normalized = host;
	if (host.includes('.')) {
		const tailStart = host.lastIndexOf(':') + 1;
		const tail = parseCanonicalIpv4(host.slice(tailStart));
		if (!tail) return null;
		const [a, b, c, d] = tail;
		normalized = `${host.slice(0, tailStart)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
	}

	const halves = normalized.split('::');
	if (halves.length > 2) return null;
	const head = parseIpv6Groups(halves[0]!);
	const tail = parseIpv6Groups(halves[1] ?? '');
	if (!head || !tail) return null;
	if (halves.length === 1) return head.length === 8 ? head : null;
	const missing = 8 - head.length - tail.length;
	return missing > 0 ? [...head, ...Array<number>(missing).fill(0), ...tail] : null;
}

function startsWithGroups(groups: readonly number[], prefix: readonly number[]): boolean {
	return prefix.every((value, index) => groups[index] === value);
}

const IPV4_MAPPED_PREFIX = [0, 0, 0, 0, 0, 0xffff];
const NAT64_PREFIX = [0x64, 0xff9b, 0, 0, 0, 0];

function isPublicIpv6(groups: readonly number[]): boolean {
	if (startsWithGroups(groups, IPV4_MAPPED_PREFIX) || startsWithGroups(groups, NAT64_PREFIX)) {
		const [high, low] = [groups[6]!, groups[7]!];
		return isPublicIpv4([high >> 8, high & 255, low >> 8, low & 255]);
	}
	const [first, second] = [groups[0]!, groups[1]!];
	// 공인 유니캐스트는 2000::/3뿐이라, 나머지는 목록을 두지 않고 모두 막아요.
	if (first >> 13 !== 0b001) return false;
	const isSpecialPurpose = first === 0x2001 && second < 0x200; // 2001::/23 (Teredo, ORCHID)
	const isDocumentation = (first === 0x2001 && second === 0xdb8) || (first === 0x3fff && second < 0x1000);
	const is6to4 = first === 0x2002;
	return !(isSpecialPurpose || isDocumentation || is6to4);
}

const INTERNAL_NAME_SUFFIXES = ['.localhost', '.local', '.internal'];

export function isInternalHost(hostname: string): boolean {
	const host = normalizeHostKey(hostname);
	if (host.includes(':')) {
		const groups = parseIpv6(host);
		return !groups || !isPublicIpv6(groups);
	}
	if (looksLikeIpv4(host)) {
		const ipv4 = parseCanonicalIpv4(host);
		return !ipv4 || !isPublicIpv4(ipv4);
	}
	return !host.includes('.') || INTERNAL_NAME_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export function assertPublicHost(hostname: string): void {
	if (isInternalHost(hostname)) throw new Error('내부 주소는 조회할 수 없어요.');
}

export function isPublicHttpUrl(raw: string): boolean {
	try {
		const url = new URL(raw.trim());
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
		return !isInternalHost(url.hostname);
	} catch {
		return false;
	}
}
