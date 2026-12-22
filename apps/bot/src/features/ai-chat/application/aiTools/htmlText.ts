// Pages are attacker-controlled and parsed on the bot's event loop, so every scan here must stay linear:
// a search that finds no terminator ends the parse instead of being retried from the next position.

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'", '#39': "'", nbsp: ' ' };
const TAG_START = /[a-z/!?]/i;
const RAW_TEXT_TAG = /^<(script|style)(?=[\s/>])/i;

export function decodeEntities(text: string): string {
	return text.replace(/&(amp|lt|gt|quot|#x27|#39|nbsp);/g, (_match, name: string) => ENTITIES[name]!);
}

function indexOfClosingTag(html: string, name: string, from: number): number {
	const closing = new RegExp(`</${name}`, 'gi');
	closing.lastIndex = from;
	return closing.exec(html)?.index ?? -1;
}

export function stripTags(html: string): string {
	const parts: string[] = [];
	let position = 0;
	while (position < html.length) {
		const open = html.indexOf('<', position);
		if (open === -1) {
			parts.push(html.slice(position));
			break;
		}
		parts.push(html.slice(position, open));

		if (html.startsWith('<!--', open)) {
			const end = html.indexOf('-->', open + 4);
			if (end === -1) break;
			parts.push(' ');
			position = end + 3;
			continue;
		}
		if (!TAG_START.test(html[open + 1] ?? '')) {
			parts.push('<');
			position = open + 1;
			continue;
		}

		let end = html.indexOf('>', open);
		if (end === -1) break;
		const rawTextTag = RAW_TEXT_TAG.exec(html.slice(open, open + 8))?.[1];
		if (rawTextTag) {
			const closing = indexOfClosingTag(html, rawTextTag, end + 1);
			if (closing === -1) break;
			end = html.indexOf('>', closing);
			if (end === -1) break;
			parts.push(' ');
		}
		position = end + 1;
	}
	return decodeEntities(parts.join('')).replace(/\s+/g, ' ').trim();
}

export function* elements(html: string, name: string): Generator<{ tag: string; body: string }> {
	const opening = new RegExp(`<${name}(?=[\\s/>])`, 'gi');
	for (let match = opening.exec(html); match; match = opening.exec(html)) {
		const tagEnd = html.indexOf('>', match.index);
		if (tagEnd === -1) return;
		const closing = indexOfClosingTag(html, name, tagEnd + 1);
		if (closing === -1) return;
		yield { tag: html.slice(match.index, tagEnd + 1), body: html.slice(tagEnd + 1, closing) };
		opening.lastIndex = closing;
	}
}
