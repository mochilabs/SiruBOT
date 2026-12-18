export function isSafeRelativePath(path: string): boolean {
	return (
		path.startsWith("/") &&
		!path.startsWith("//") &&
		!path.includes("\\") &&
		!/[\u0000-\u001f\u007f]/.test(path)
	);
}

function extractConfiguredHost(appUrl: string | undefined): string | null {
	if (!appUrl) return null;
	try {
		const parsed = new URL(appUrl);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
		return parsed.host;
	} catch {
		return null;
	}
}

/** 오픈 리다이렉트 방지 및 동일 오리진 절대 URL을 상대 경로로 정규화 */
export function sanitizeCallbackUrl(
	raw: string | undefined,
	requestHost: string | null,
	appUrl: string | undefined = process.env.NEXT_PUBLIC_APP_URL,
): string {
	if (!raw) return "/servers";
	// Browsers treat backslashes as slashes for http(s) URLs, so "/\evil.com" would leave the site.
	if (isSafeRelativePath(raw)) return raw;
	const allowedHost = extractConfiguredHost(appUrl) ?? requestHost;
	if (allowedHost) {
		try {
			const parsed = new URL(raw);
			if (
				(parsed.protocol === "http:" || parsed.protocol === "https:") &&
				parsed.host === allowedHost
			) {
				const relative = `${parsed.pathname}${parsed.search}${parsed.hash}`;
				return isSafeRelativePath(relative) ? relative : "/servers";
			}
		} catch {
		}
	}
	return "/servers";
}
