// Runtime-independent public-host SSRF guard (shared by safeFetch and browser-safe Zod contracts).

export function normalizeHostKey(hostname: string): string {
	return hostname
		.trim()
		.toLowerCase()
		.replace(/^\[/, '')
		.replace(/\]$/, '')
		.replace(/%.*$/, '')
		.replace(/\.+$/, '');
}

function isPrivateIpv4(ip: string): boolean {
	const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
	if (!v4) return false;
	const a = Number(v4[1]);
	const b = Number(v4[2]);
	return (
		a === 0 ||
		a === 10 ||
		a === 127 ||
		a >= 224 ||
		(a === 169 && b === 254) ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && b === 168) ||
		(a === 192 && b === 0 && Number(v4[3]) === 0) ||
		(a === 198 && (b === 18 || b === 19)) ||
		(a === 100 && b >= 64 && b <= 127)
	);
}

function isIpv4Literal(host: string): boolean {
	const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
	if (!match) return false;
	return match.slice(1, 5).every((part) => {
		const n = Number(part);
		return n >= 0 && n <= 255 && String(n) === part;
	});
}

function expandIpv6(host: string): string[] | null {
	let normalized = host;
	const dottedTail = normalized.match(/^(.*:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
	if (dottedTail) {
		const octets = [Number(dottedTail[2]), Number(dottedTail[3]), Number(dottedTail[4]), Number(dottedTail[5])];
		if (octets.some((n) => n > 255)) return null;
		normalized = `${dottedTail[1]}${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`;
	}

	const [head, tail] = normalized.split('::');
	if (normalized.includes('::')) {
		const headParts = head ? head.split(':') : [];
		const tailParts = tail ? tail.split(':') : [];
		const missing = 8 - headParts.length - tailParts.length;
		if (missing <= 0) return null;
		const groups = [...headParts, ...Array<string>(missing).fill('0'), ...tailParts];
		return groups.every((g) => /^[0-9a-f]{1,4}$/i.test(g)) ? groups : null;
	}

	const groups = normalized.split(':');
	return groups.length === 8 && groups.every((g) => /^[0-9a-f]{1,4}$/i.test(g)) ? groups : null;
}

function toDottedIpv4(hexHigh: string, hexLow: string): string {
	const high = Number.parseInt(hexHigh, 16);
	const low = Number.parseInt(hexLow, 16);
	return `${(high >> 8) & 255}.${high & 255}.${(low >> 8) & 255}.${low & 255}`;
}

function mappedIpv6ToIpv4(host: string): string | null {
	const groups = expandIpv6(host);
	if (!groups) return null;
	if (!groups.slice(0, 5).every((g) => g === '0')) return null;
	if (groups[5] !== 'ffff' && groups[5] !== '0') return null;
	return toDottedIpv4(groups[6], groups[7]);
}

function isInternalNat64(host: string): boolean {
	const groups = expandIpv6(host);
	if (!groups) return false;
	if (groups[0] !== '64' || groups[1] !== 'ff9b') return false;
	if (groups[2] === '1') return true;
	if (!groups.slice(2, 6).every((g) => g === '0')) return false;
	return isPrivateIpv4(toDottedIpv4(groups[6], groups[7]));
}

export function isInternalHost(hostname: string): boolean {
	const host = normalizeHostKey(hostname);
	if (!host) return true;
	const mapped = mappedIpv6ToIpv4(host);
	if (mapped) return isPrivateIpv4(mapped);
	if (isInternalNat64(host)) return true;
	const ipv6Groups = expandIpv6(host);
	if (ipv6Groups) {
		const isAllZero = ipv6Groups.every((g) => g === '0' || g === '0000');
		const isLoopback = ipv6Groups.slice(0, 7).every((g) => g === '0' || g === '0000') && (ipv6Groups[7] === '1' || ipv6Groups[7] === '0001');
		if (isAllZero || isLoopback) return true;
		const first = Number.parseInt(ipv6Groups[0]!, 16);
		// fc00::/7 (ULA), fe80::/10 (link-local), ff00::/8 (multicast)
		if ((first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00) return true;
		return false;
	}
	if (isIpv4Literal(host)) return isPrivateIpv4(host);
	if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
	if (!host.includes('.')) return true;
	return false;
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
