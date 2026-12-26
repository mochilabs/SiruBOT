/** 대화 기록에도 남는 글이라 앱 이모지 태그를 넣지 않고, 화면에 그릴 때 바꿔요. */
export const CITED_SOURCES_HEADING = '> -# **📚 사용한 출처**';

interface SourceItem {
	id: string;
	title: string;
	url: string;
}

function parseSourcesFromResult(parsed: Record<string, unknown>): SourceItem[] {
	const raw = parsed.sources ?? (Array.isArray(parsed.results) ? parsed.results : null);
	if (!Array.isArray(raw)) return [];
	return raw
		.map((s: unknown, index: number) => {
			if (!s || typeof s !== 'object') return null;
			const obj = s as Record<string, unknown>;
			const rawId = typeof obj.id === 'string' ? obj.id.trim() : `S${index + 1}`;
			const title = typeof obj.title === 'string' ? obj.title.trim() : '';
			const url = typeof obj.url === 'string' ? obj.url.trim() : '';
			return { id: rawId, title, url };
		})
		.filter((s): s is SourceItem => Boolean(s && s.id && s.url));
}

export function parseSearchSources(output: string): SourceItem[] {
	try {
		const parsed = JSON.parse(output) as unknown;
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parseSourcesFromResult(parsed as Record<string, unknown>) : [];
	} catch {
		return [];
	}
}

export function extractWebSearchSources(
	messages: ReadonlyArray<{ role: string; content?: unknown; tool_call_id?: string; name?: string }>
): Map<string, { title: string; url: string }> {
	const out = new Map<string, { title: string; url: string }>();
	if (!Array.isArray(messages)) return out;

	for (const msg of messages) {
		if (!msg || msg.role !== 'tool') continue;
		const sources = parseSearchSources(typeof msg.content === 'string' ? msg.content : '');
		for (const s of sources) {
			const id = s.id.toUpperCase();
			if (!/^S\d+$/.test(id) || !s.url) continue;
			out.set(id, { title: s.title || id, url: s.url });
		}
	}
	return out;
}

/**
 * [S1, S2, S3] 또는 (S1, S2) 같은 묶음 인용 표기를 [S1] [S2] [S3] 형태로 정규화해요
 */
export function normalizeCommaCitations(text: string): string {
	let current = text.replace(/\[\s*(S\d+(?:\s*,\s*S\d+)+)\s*\]/gi, (_full, match) => {
		const parts = match.split(',').map((p: string) => `[${p.trim()}]`);
		return parts.join(' ');
	});
	current = current.replace(/\(\s*(S\d+(?:\s*,\s*S\d+)+)\s*\)/gi, (_full, match) => {
		const parts = match.split(',').map((p: string) => `(${p.trim()})`);
		return parts.join(' ');
	});
	return current;
}

const SUPERSCRIPTS: Record<string, string> = {
	'0': '⁰',
	'1': '¹',
	'2': '²',
	'3': '³',
	'4': '⁴',
	'5': '⁵',
	'6': '⁶',
	'7': '⁷',
	'8': '⁸',
	'9': '⁹'
};

function toSuperscript(numStr: string): string {
	return numStr
		.split('')
		.map((c) => SUPERSCRIPTS[c] || c)
		.join('');
}

/**
 * 모델이 생성한 최종 답변에 인용된 [S1], [S2] 태그를 위첨자 하이퍼링크 [¹](url)로 바꾸고,
 * 사용된 출처 목록(Bibliography)을 하단에 Discord 소형 인용문(-#)으로 첨부해요.
 */
export function appendCitedSources(
	finalText: string,
	messages: ReadonlyArray<{ role: string; content?: unknown; tool_call_id?: string; name?: string }>
): string {
	const text = normalizeCommaCitations(String(finalText ?? '').trim());
	if (!text) return text;

	const sourceMap = extractWebSearchSources(messages);
	if (sourceMap.size === 0) return text;

	const usedSources = new Map<string, { id: string; title: string; url: string }>();

	const renderCitation = (rawId: unknown): string => {
		const id = String(rawId ?? '').toUpperCase();
		const src = sourceMap.get(id);
		if (!src) return `[${id}]`;

		usedSources.set(id, { id, title: src.title, url: src.url });
		const num = id.replace(/[^0-9]/g, '');
		const superNum = toSuperscript(num);
		return `[${superNum}](${src.url})`;
	};

	let renderedText = text
		.replace(/\[(S\d+)\]/gi, (_, rawId) => renderCitation(rawId) + ' ')
		.replace(/\((S\d+)\)/gi, (_, rawId) => renderCitation(rawId) + ' ')
		.replace(/[ \t]+\n/g, '\n')
		.replace(/ {2,}/g, ' ')
		.trim();

	if (usedSources.size > 0) {
		const sourceLines = Array.from(usedSources.values())
			.sort((a, b) => {
				const numA = parseInt(a.id.replace(/[^0-9]/g, ''), 10) || 0;
				const numB = parseInt(b.id.replace(/[^0-9]/g, ''), 10) || 0;
				return numA - numB;
			})
			.map((s) => {
				const num = s.id.replace(/[^0-9]/g, '');
				// Titles come from search results: escape link syntax so they can't inject a link.
				const title = (s.title.trim() || s.url).replace(/([\\[\]])/g, '\\$1');
				return `> -# [${num}] [${title}](${s.url})`;
			});

		renderedText += `\n\n${CITED_SOURCES_HEADING}\n${sourceLines.join('\n')}`;
	}

	return renderedText;
}
