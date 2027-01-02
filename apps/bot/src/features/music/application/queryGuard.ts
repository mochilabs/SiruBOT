import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { emoji } from '@sirubot/utils';
import { isInternalHost, isPublicHttpUrl } from '@sirubot/utils/publicHost';
import { AppError } from '../../../lib/appError.ts';

const BLOCKED_SCHEMES = new Set([
	'local',
	'file',
	'ftp',
	'ftps',
	'sftp',
	'gopher',
	'data',
	'javascript',
	'vbscript',
	'blob',
	'about',
	'jar',
	'netdoc',
	'smb',
	'ldap',
	'ldaps',
	'dict',
	'tts',
	'ftts',
	'http',
	'https'
]);

const SSRF_BLOCKED_MESSAGE = `${emoji('error')} 내부 주소나 허용되지 않는 URL 형식은 재생할 수 없어요.`;

const LOOKUP_FAILED_MESSAGE = `${emoji('error')} 주소를 확인하지 못해 재생할 수 없어요. 잠시 후 다시 시도해 주세요.`;

// lavalink-client와 같은 접두사 문법이에요. "apple music:"처럼 공백이 든 소스 이름도 있어요.
const SOURCE_PREFIX = /^([a-z][a-z0-9+. -]*):(.*)$/is;
/** 이 접두사 뒤의 값은 검색어가 아니라 그대로 Lavalink identifier가 돼요. */
const RAW_IDENTIFIER_SOURCES = new Set(['link', 'uri']);

function blocked(): AppError {
	return new AppError('invalid_input', SSRF_BLOCKED_MESSAGE, { ephemeral: true });
}

function parsePublicUrl(query: string): URL {
	// WHATWG와 Lavalink(Java)는 역슬래시를 다르게 읽어서 확인한 호스트와 접속할 호스트가 달라질 수 있어요.
	if (!/^https?:\/\//i.test(query) || query.includes('\\') || !isPublicHttpUrl(query)) throw blocked();
	return new URL(query);
}

/** lavalink-client가 접두사를 벗긴 뒤 요청하게 될 URL을 돌려줘요. 검색어면 null이에요. */
function checkMusicQuery(rawQuery: string): URL | null {
	let query = rawQuery.trim();
	let rawIdentifier = false;
	for (;;) {
		if (/^[a-z][a-z0-9+.-]*:\/\//i.test(query)) return parsePublicUrl(query);

		const match = SOURCE_PREFIX.exec(query);
		if (!match) break;
		const scheme = match[1]!.toLowerCase();
		const rest = match[2]!.trim();
		if (BLOCKED_SCHEMES.has(scheme) || rest.startsWith('/')) throw blocked();
		rawIdentifier ||= RAW_IDENTIFIER_SOURCES.has(scheme);
		query = rest;
	}
	if (rawIdentifier) throw blocked();
	return null;
}

/** Lavalink로 넘기기 전에 사설/내부 호스트 URL과 비-HTTP(S) URL 스킴을 차단해 blind SSRF를 막아요. */
export function assertSafeMusicQuery(rawQuery: string): void {
	checkMusicQuery(rawQuery);
}

type LookupFn = (hostname: string) => Promise<Array<{ address: string }>>;

const defaultLookup: LookupFn = (hostname) => lookup(hostname, { all: true, verbatim: true });

/**
 * DNS A/AAAA 응답에 내부 주소가 하나라도 있으면 막아요. Lavalink가 다시 조회하고 리다이렉트를 따라가는 것까지는
 * 여기서 막을 수 없어서, 노드의 아웃바운드 방화벽을 대신하지는 못해요.
 */
export async function assertSafeMusicUrlTargets(rawQuery: string, options: { lookupFn?: LookupFn } = {}): Promise<void> {
	const url = checkMusicQuery(rawQuery);
	// IP 주소는 위에서 이미 확인했어요.
	if (!url || url.hostname.startsWith('[') || isIP(url.hostname)) return;
	const records = await (options.lookupFn ?? defaultLookup)(url.hostname).catch(() => undefined);
	if (!records?.length) throw new AppError('invalid_input', LOOKUP_FAILED_MESSAGE, { ephemeral: true });
	if (records.some(({ address }) => isInternalHost(address))) throw blocked();
}
