import { setTimeout as sleep } from 'node:timers/promises';
import { getLogger } from './logger.ts';

const logger = getLogger('discordWebhook');

export const REQUEST_TIMEOUT_MS = 5_000;
const MAX_RETRY_AFTER_MS = 10_000;
const TOO_MANY_REQUESTS = 429;

export interface WebhookMessage {
	title: string;
	description?: string;
	color: number;
}

/** 실패해도 던지지 않아요. 알림 때문에 샤드 관리가 멈추면 안 돼요. */
export class DiscordWebhook {
	private readonly url: URL;

	constructor(url: string) {
		this.url = new URL(url);
	}

	/** 나중에 고칠 수 있게 메시지 ID를 돌려줘요. 보내지 못했으면 null이에요. */
	public async send(message: WebhookMessage): Promise<string | null> {
		const url = new URL(this.url);
		url.searchParams.set('wait', 'true');
		const response = await this.request('POST', url, message);
		if (!response) return null;
		try {
			const { id } = (await response.json()) as { id?: string };
			return id ?? null;
		} catch {
			return null;
		}
	}

	public async edit(messageId: string, message: WebhookMessage): Promise<boolean> {
		const url = new URL(this.url);
		url.pathname += `/messages/${messageId}`;
		return (await this.request('PATCH', url, message)) !== null;
	}

	private async request(method: 'POST' | 'PATCH', url: URL, message: WebhookMessage, canRetry = true): Promise<Response | null> {
		try {
			const response = await fetch(url, {
				method,
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					embeds: [{ ...message, timestamp: new Date().toISOString(), footer: { text: 'SiruBOT 샤드 매니저' } }],
					allowed_mentions: { parse: [] }
				}),
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
			});
			if (response.ok) return response;

			const retryAfterMs = Number(response.headers.get('retry-after')) * 1000;
			if (response.status === TOO_MANY_REQUESTS && canRetry && retryAfterMs <= MAX_RETRY_AFTER_MS) {
				await sleep(retryAfterMs);
				return await this.request(method, url, message, false);
			}
			logger.warn(`Webhook ${method} failed: ${response.status} ${response.statusText}`);
		} catch (error) {
			logger.warn(`Webhook ${method} failed:`, error);
		}
		return null;
	}
}
