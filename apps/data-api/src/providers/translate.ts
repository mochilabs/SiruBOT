import { z } from 'zod';

import { getLogger } from '../utils/logger.ts';
import { extractJsonObject, OpenAICompatClient, type ChatCompletionOptions } from './openaiCompat.ts';
import type { DailyHoroscope } from './types.ts';

export { OpenAICompatClient, type ChatCompletionOptions };

const logger = getLogger('translate');

export interface TranslationItem {
	zodiacCode: string;
	content: string;
	lucky: string;
}

export interface TranslationProvider {
	readonly name: string;
	readonly available: boolean;
	translateHoroscope(items: TranslationItem[]): Promise<Map<string, TranslationItem>>;
	chatCompletion(systemPrompt: string, userContent: string, providerLabel: string, options?: ChatCompletionOptions): Promise<string>;
}

const TRANSLATE_SYSTEM_PROMPT = [
	'당신은 일본어 별자리 운세를 한국어로 번역하는 전문가예요.',
	'입력은 JSON 배열이고 각 항목의 zodiacCode, content(운세 본문), lucky(럭키 원문)를 담고 있어요.',
	'규칙:',
	'- content는 자연스러운 한국어로 옮겨요. "~일 거예요", "~에 주의하세요" 같은 점괘 특유의 어조를 살려요.',
	'- lucky 원문에서 정보를 나눠 luckyColor(럭키 컬러: ラッキーカラー), luckyKey(행운의 열쇠: 幸運のカギ), luckyItem(럭키 아이템: ラッキーアイテム 또는 라벨 없는 단일 항목)에 각각 한국어 값만 담아요. 라벨 글자는 넣지 않아요.',
	'- 원문에 없는 항목은 빈 문자열로 둬요. 원문에 없는 내용을 만들거나 추가하지 않아요.',
	'- zodiacCode는 입력 그대로 되돌려요 (예: "01"). 입력의 모든 항목을 빠짐없이 돌려줘요.',
	'- 출력은 {"items":[{"zodiacCode":"01","content":"...","luckyColor":"...","luckyKey":"...","luckyItem":"..."}, ...]} 형태의 JSON 객체 하나만, 설명이나 마크다운 펜스 없이요.'
].join('\n');

const translationItemSchema = z.object({
	zodiacCode: z.string(),
	content: z.string(),
	luckyColor: z.string(),
	luckyKey: z.string(),
	luckyItem: z.string()
});
const translationOutputSchema = z.object({ items: z.array(translationItemSchema) });

const TRANSLATION_RESPONSE_FORMAT = {
	type: 'json_schema',
	json_schema: {
		name: 'horoscope_translation',
		strict: true,
		schema: {
			type: 'object',
			additionalProperties: false,
			required: ['items'],
			properties: {
				items: {
					type: 'array',
					items: {
						type: 'object',
						additionalProperties: false,
						required: ['zodiacCode', 'content', 'luckyColor', 'luckyKey', 'luckyItem'],
						properties: {
							zodiacCode: { type: 'string' },
							content: { type: 'string' },
							luckyColor: { type: 'string' },
							luckyKey: { type: 'string' },
							luckyItem: { type: 'string' }
						}
					}
				}
			}
		}
	}
} as const;

export function composeLucky(f: { luckyColor: string; luckyKey: string; luckyItem: string }): string {
	const parts: string[] = [];
	const color = f.luckyColor.trim();
	const key = f.luckyKey.trim();
	const item = f.luckyItem.trim();
	if (color) parts.push(`럭키 컬러: ${color}`);
	if (key) parts.push(`행운의 열쇠: ${key}`);
	if (item) parts.push(`럭키 아이템: ${item}`);
	return parts.join(' / ');
}

export function parseTranslation(text: string): Map<string, TranslationItem> | null {
	const json = extractJsonObject(text);
	if (json === null) return null;
	const parsed = translationOutputSchema.safeParse(json);
	if (!parsed.success) return null;
	const map = new Map<string, TranslationItem>();
	for (const e of parsed.data.items) {
		const code = /^\d$/.test(e.zodiacCode) ? e.zodiacCode.padStart(2, '0') : e.zodiacCode;
		map.set(code, { zodiacCode: code, content: e.content, lucky: composeLucky(e) });
	}
	return map.size > 0 ? map : null;
}

export class OpenAICompatTranslationProvider extends OpenAICompatClient implements TranslationProvider {
	public async translateHoroscope(items: TranslationItem[]): Promise<Map<string, TranslationItem>> {
		const content = await this.chatCompletionJson(
			TRANSLATE_SYSTEM_PROMPT,
			JSON.stringify(items),
			'translation provider',
			TRANSLATION_RESPONSE_FORMAT
		);
		const map = parseTranslation(content);
		if (!map) throw new Error('translation output does not match the schema');
		return map;
	}
}

export async function translateDaily(raw: DailyHoroscope, provider: TranslationProvider): Promise<DailyHoroscope> {
	const items: TranslationItem[] = raw.horoscopes
		.filter((h) => h.content || h.lucky)
		.map((h) => ({
			zodiacCode: h.zodiacCode,
			content: h.content,
			lucky: h.lucky
		}));
	if (items.length === 0) return raw;

	const map = await provider.translateHoroscope(items);
	let translatedCount = 0;
	const horoscopes = raw.horoscopes.map((h) => {
		const t = map.get(h.zodiacCode);
		if (!t) return h;
		translatedCount++;
		return { ...h, content: t.content || h.content, lucky: t.lucky || h.lucky };
	});
	if (translatedCount === 0) throw new Error('no items translated');
	logger.info(`translated ${translatedCount}/${raw.horoscopes.length} items via ${provider.name}`);
	return { ...raw, horoscopes, translated: true };
}
