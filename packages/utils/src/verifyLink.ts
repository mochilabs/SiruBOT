/** The token in a verification link is the login itself, so it is masked wherever a link is reported. Route patterns such as `/verify/[token]` stay readable. */
const VERIFY_TOKEN_PATTERN = /((?:\/|%2F)verify(?:\/|%2F))[\w-]{20,}/gi;

export const maskVerifyLinks = (text: string): string => text.replace(VERIFY_TOKEN_PATTERN, '$1[redacted]');

export const isVerifyPath = (pathname: string): boolean => pathname.startsWith('/verify/');
