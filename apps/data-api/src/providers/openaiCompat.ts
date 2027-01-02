import { stripCodeFences } from '@sirubot/utils';
import { getLogger } from '../utils/logger.ts';

const logger = getLogger('openai');

export interface ChatCompletionOptions {
	responseFormat?: unknown;
}

export interface ChatCompletionClient {
	readonly name?: string;
	readonly available: boolean;
	readonly model: string;
	chatCompletion(systemPrompt: string, userContent: string, providerLabel: string, options?: ChatCompletionOptions): Promise<string>;
}

export function extractJsonObject(text: string): unknown | null {
	const stripped = stripCodeFences(text);
	const start = stripped.indexOf('{');
	const end = stripped.lastIndexOf('}');
	if (start === -1 || end <= start) return null;
	try {
		return JSON.parse(stripped.slice(start, end + 1));
	} catch {
		return null;
	}
}

export async function chatCompletionJsonWithFallback(
	client: Pick<ChatCompletionClient, 'chatCompletion'>,
	systemPrompt: string,
	userContent: string,
	providerLabel: string,
	responseFormat: unknown
): Promise<string> {
	try {
		return await client.chatCompletion(systemPrompt, userContent, providerLabel, { responseFormat });
	} catch (error) {
		// Fall back to prompt-only JSON when the endpoint rejects response_format.
		if (!/failed: (?:400|422)\b/.test(String(error))) throw error;
		logger.warn('structured output rejected, retrying with prompt-only JSON:', String(error));
		return await client.chatCompletion(systemPrompt, userContent, providerLabel);
	}
}

export class OpenAICompatClient implements ChatCompletionClient {
	public readonly name = 'openai';
	public readonly available: boolean;

	public constructor(
		public readonly baseUrl: string,
		public readonly apiKey: string,
		public readonly model: string
	) {
		this.available = apiKey.length > 0;
	}

	public async chatCompletion(systemPrompt: string, userContent: string, providerLabel: string, options?: ChatCompletionOptions): Promise<string> {
		const res = await fetch(`${this.baseUrl}/chat/completions`, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {})
			},
			body: JSON.stringify({
				model: this.model,
				messages: [
					{ role: 'system', content: systemPrompt },
					{ role: 'user', content: userContent }
				],
				stream: false,
				...(options?.responseFormat ? { response_format: options.responseFormat } : {})
			}),
			signal: AbortSignal.timeout(60_000)
		});
		if (!res.ok) {
			const detail = await res.text().catch(() => '');
			const snippet = detail.replace(/\s+/g, ' ').trim().slice(0, 500);
			throw new Error(`${providerLabel} failed: ${res.status}${snippet ? ` ${snippet}` : ''}`);
		}
		const body = (await res.json()) as {
			choices?: Array<{ message?: { content?: string } }>;
		};
		return body.choices?.[0]?.message?.content ?? '';
	}

	public async chatCompletionJson(systemPrompt: string, userContent: string, providerLabel: string, responseFormat: unknown): Promise<string> {
		return chatCompletionJsonWithFallback(this, systemPrompt, userContent, providerLabel, responseFormat);
	}
}
