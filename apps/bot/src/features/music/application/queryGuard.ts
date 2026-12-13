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

/** Lavalink로 넘기기 전에 사설/내부 호스트 URL과 비-HTTP(S) URL 스킴을 차단해 blind SSRF를 막아요. */
export function assertSafeMusicQuery(rawQuery: string): void {
	const query = rawQuery.trim();
	if (!query) return;

	const authorityMatch = /^([a-z][a-z0-9+.-]*):\/\//i.exec(query);
	if (authorityMatch) {
		const scheme = authorityMatch[1]!.toLowerCase();
		if (scheme !== 'http' && scheme !== 'https') {
			throw new AppError('invalid_input', SSRF_BLOCKED_MESSAGE, { ephemeral: true });
		}
		let parsed: URL;
		try {
			parsed = new URL(query);
		} catch {
			throw new AppError('invalid_input', SSRF_BLOCKED_MESSAGE, { ephemeral: true });
		}
		if (isInternalHost(parsed.hostname) || !isPublicHttpUrl(query)) {
			throw new AppError('invalid_input', SSRF_BLOCKED_MESSAGE, { ephemeral: true });
		}
		return;
	}

	const schemeMatch = /^([a-z][a-z0-9+.-]*):(.*)$/i.exec(query);
	if (schemeMatch) {
		const scheme = schemeMatch[1]!.toLowerCase();
		const rest = schemeMatch[2] ?? '';
		if (BLOCKED_SCHEMES.has(scheme) || rest.startsWith('/')) {
			throw new AppError('invalid_input', SSRF_BLOCKED_MESSAGE, { ephemeral: true });
		}
	}
}
