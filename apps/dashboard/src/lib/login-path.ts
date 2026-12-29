/**
 * Never link to `/api/auth/signin`: it stores `callbackUrl` in the cookie that decides where Discord login returns to,
 * so a prefetched menu link sends everyone to that menu's page.
 */
export const loginPath = (callbackUrl: string): string => `/login?callbackUrl=${encodeURIComponent(callbackUrl)}`;
