import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FetchFn } from '../utils/fetch.ts';
import { getLogger } from '../utils/logger.ts';

const logger = getLogger('twitchApi');

const TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
const HELIX_BASE = 'https://api.twitch.tv/helix';
const REQUEST_TIMEOUT_MS = 8_000;
const EVENTSUB_MAX_CLOCK_SKEW_MS = 10 * 60 * 1000;
// Refresh the app token this long before Twitch says it expires, but never cache it for less than the floor.
const TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000;
const TOKEN_MIN_LIFETIME_MS = 60_000;

interface AppTokenResponse {
	access_token: string;
	expires_in: number;
	token_type: string;
}

export interface TwitchUser {
	id: string;
	login: string;
	displayName: string;
}

export interface CreatedSubscription {
	subscriptionId: string;
}

export interface StreamOnlineSubscription {
	id: string;
	status: string;
	broadcasterUserId: string;
	callbackUrl: string | null;
}

interface EventSubListResponse {
	data?: Array<{
		id: string;
		status: string;
		type: string;
		condition: { broadcaster_user_id?: string };
		transport: { callback?: string };
	}>;
	pagination?: { cursor?: string };
}

export function verifyEventSubSignature(
	rawBody: string,
	messageId: string,
	messageTimestamp: string,
	signatureHeader: string,
	secret: string
): boolean {
	const expected = `sha256=${createHmac('sha256', secret)
		.update(messageId + messageTimestamp + rawBody)
		.digest('hex')}`;
	if (expected.length !== signatureHeader.length) return false;
	return timingSafeEqual(Buffer.from(expected), Buffer.from(signatureHeader));
}

export function isEventSubTimestampFresh(
	messageTimestamp: string,
	now: number = Date.now(),
	maxSkewMs: number = EVENTSUB_MAX_CLOCK_SKEW_MS
): boolean {
	const timestampMs = Date.parse(messageTimestamp);
	if (!Number.isFinite(timestampMs)) return false;
	return Math.abs(now - timestampMs) <= maxSkewMs;
}

export class TwitchApiClient {
	private readonly fetchFn: FetchFn;
	private token: string | null = null;
	private tokenExpiresAt = 0;

	public constructor(
		private readonly options: {
			clientId: string;
			clientSecret: string;
			fetchFn?: FetchFn;
		}
	) {
		this.fetchFn = options.fetchFn ?? fetch;
	}

	private async fetchAppToken(): Promise<string> {
		const body = new URLSearchParams({
			client_id: this.options.clientId,
			client_secret: this.options.clientSecret,
			grant_type: 'client_credentials'
		});
		const response = await this.fetchFn(TOKEN_URL, {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body,
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
		});
		if (!response.ok) throw new Error(`Twitch app token 발급 실패: HTTP ${response.status}`);
		const payload = (await response.json()) as AppTokenResponse;
		if (!payload.access_token) throw new Error('Twitch app token 응답에 access_token이 없어요.');
		this.token = payload.access_token;
		this.tokenExpiresAt = Date.now() + Math.max(payload.expires_in * 1000 - TOKEN_REFRESH_MARGIN_MS, TOKEN_MIN_LIFETIME_MS);
		return this.token;
	}

	private async getAccessToken(): Promise<string> {
		if (!this.token || Date.now() >= this.tokenExpiresAt) await this.fetchAppToken();
		return this.token!;
	}

	private async helix(url: string, init: RequestInit): Promise<Response> {
		const send = (accessToken: string) =>
			this.fetchFn(url, {
				...init,
				headers: {
					'Client-Id': this.options.clientId,
					Authorization: `Bearer ${accessToken}`,
					...init.headers
				},
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
			});
		let response = await send(await this.getAccessToken());
		if (response.status === 401) {
			logger.warn('Twitch 토큰이 거부됐어요. 재발급 후 재시도해요.');
			this.token = null;
			response = await send(await this.getAccessToken());
		}
		return response;
	}

	public async getTwitchUser(login: string): Promise<TwitchUser | null> {
		const url = `${HELIX_BASE}/users?${new URLSearchParams({ login })}`;
		const response = await this.helix(url, { method: 'GET' });
		if (!response.ok) throw new Error(`Twitch 사용자 조회 실패: HTTP ${response.status}`);
		const body = (await response.json()) as { data?: Array<{ id: string; login: string; display_name: string }> };
		const user = body.data?.[0];
		if (!user) return null;
		return { id: user.id, login: user.login, displayName: user.display_name };
	}

	public async createStreamOnlineSubscription(options: {
		broadcasterUserId: string;
		callbackUrl: string;
		secret: string;
	}): Promise<CreatedSubscription | null> {
		const response = await this.helix(`${HELIX_BASE}/eventsub/subscriptions`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				type: 'stream.online',
				version: '1',
				condition: { broadcaster_user_id: options.broadcasterUserId },
				transport: { method: 'webhook', callback: options.callbackUrl, secret: options.secret }
			})
		});
		if (!response.ok) {
			const detail = await response.text().catch(() => '');
			throw new Error(`Twitch EventSub 구독 생성 실패: HTTP ${response.status} ${detail.slice(0, 200)}`);
		}
		const body = (await response.json()) as { data?: Array<{ id: string }> };
		const subscriptionId = body.data?.[0]?.id;
		if (!subscriptionId) return null;
		return { subscriptionId };
	}

	/** Every stream.online subscription of this client ID, including ones another deployment made with its own callback. */
	public async listStreamOnlineSubscriptions(): Promise<StreamOnlineSubscription[]> {
		const subscriptions: StreamOnlineSubscription[] = [];
		let cursor: string | undefined;
		do {
			const query = new URLSearchParams({ type: 'stream.online', ...(cursor ? { after: cursor } : {}) });
			const response = await this.helix(`${HELIX_BASE}/eventsub/subscriptions?${query}`, { method: 'GET' });
			if (!response.ok) throw new Error(`Twitch EventSub 구독 목록 조회 실패: HTTP ${response.status}`);
			const body = (await response.json()) as EventSubListResponse;
			if (!body.data) throw new Error('Twitch EventSub 구독 목록 응답에 data가 없어요.');
			for (const entry of body.data) {
				if (entry.type !== 'stream.online' || !entry.condition.broadcaster_user_id) continue;
				subscriptions.push({
					id: entry.id,
					status: entry.status,
					broadcasterUserId: entry.condition.broadcaster_user_id,
					callbackUrl: entry.transport.callback ?? null
				});
			}
			cursor = body.pagination?.cursor || undefined;
		} while (cursor);
		return subscriptions;
	}

	public async deleteSubscription(subscriptionId: string): Promise<boolean> {
		const url = `${HELIX_BASE}/eventsub/subscriptions?${new URLSearchParams({ id: subscriptionId })}`;
		const response = await this.helix(url, { method: 'DELETE' });
		return response.ok || response.status === 404;
	}
}
