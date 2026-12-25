import { normalizeArtist, normalizeMetadata } from '@sirubot/utils/trackIdentity';

interface TitledTrack {
	title: string;
	author?: string | null;
	sourceName?: string | null;
}

const UPLOAD_TERM =
	'(?:official\\s+)?(?:music\\s+video|lyrics?\\s+video|m\\/?v|p\\/?v|audio|video|visualizer)|official|lyrics?|teaser|가사|자막|hd|4k(?:\\s+upgrade)?|(?:full|short)\\s+ver\\.?|期間限定';
const UPLOAD_ONLY = new RegExp(`^(?:(?:${UPLOAD_TERM})[\\s/|,.+&-]*)+$`, 'iu');
/** 곡명 뒤에 붙은 "MV", "Music Video (영어 제목)"부터 끝까지예요. */
const UPLOAD_TAIL = /(?<=\S)\s+(?:official\s+)?(?:music\s+video|lyrics?\s+video|m\/?v)(?![\p{L}\p{N}]).*$/iu;
const VERSION_GROUP = /\([^()]*(?<![\p{L}\p{N}])(?:ver\.?|version|remix|acoustic|inst(?:rumental|\.)?|live|cover)\s*\)/iu;

const BRACKETED = /\([^()]*\)|（[^（）]*）|\[[^[\]]*\]|【[^【】]*】/gu;
const LEADING_BRACKET = /^(?:\[[^[\]]+\]|【[^【】]+】)\s*(?=\S)/u;
const QUOTED = [/『([^『』]+)』/u, /「([^「」]+)」/u, /"([^"]+)"/u, /“([^“”]+)”/u, /‘([^‘’]+)[’‘]/u, /(?<=^|\s)'([^']+)'(?=$|[\s([])/u];
const SEPARATOR = /\s+[-–—―－|｜]\s+/u;

const hasLetters = (text: string) => /[\p{L}\p{N}]/u.test(text);
/** 자리를 유지한 채 괄호 안을 가려서, 괄호 안의 따옴표나 `-`를 제목의 경계로 잘못 읽지 않아요. */
const maskBrackets = (text: string) => text.replace(BRACKETED, (group) => '\0'.repeat(group.length));

function quotedTitle(text: string): string | null {
	const masked = maskBrackets(text);
	for (const pattern of QUOTED) {
		// 따옴표 안에 괄호가 있는 제목도 있어서, 위치만 가린 글로 확인하고 내용은 원래 글에서 꺼내요.
		const match = pattern.exec(text);
		if (!match || masked[match.index] === '\0' || !hasLetters(match[1]!)) continue;
		const beforeQuote = masked.slice(0, match.index).split(SEPARATOR);
		// "가수 - 곡명 『작품 이름』"에서는 따옴표가 곡명이 아니에요.
		if (beforeQuote.length > 1 && hasLetters(beforeQuote.at(-1)!)) continue;
		const version = VERSION_GROUP.exec(text.slice(match.index + match[0].length))?.[0];
		return [match[1]!.trim(), version].filter(Boolean).join(' ');
	}
	return null;
}

function splitOutsideBrackets(text: string): string[] {
	const parts: string[] = [];
	let rest = text;
	for (let match = SEPARATOR.exec(maskBrackets(rest)); match; match = SEPARATOR.exec(maskBrackets(rest))) {
		parts.push(rest.slice(0, match.index));
		rest = rest.slice(match.index + match[0].length);
	}
	return [...parts, rest].map((part) => part.trim()).filter((part) => hasLetters(part) && !UPLOAD_ONLY.test(part));
}

/** "곡명 / THE FIRST TAKE"처럼 채널 이름이 섞인 곡명은 올린 사람이 아니라서, 채널 이름 안에 드는지만 봐요. */
function isUploader(part: string, author: string): boolean {
	const name = normalizeMetadata(part);
	const uploader = normalizeArtist(author);
	return name.length > 1 && uploader.includes(name);
}

function stripUploadLabels(text: string): string {
	const withoutGroups = text.replace(BRACKETED, (group) => (UPLOAD_ONLY.test(group.slice(1, -1).trim()) ? ' ' : group));
	const tail = UPLOAD_TAIL.exec(maskBrackets(withoutGroups));
	return (tail ? withoutGroups.slice(0, tail.index) : withoutGroups)
		.replace(/\s+/gu, ' ')
		.replace(/\s+[-–—―－|｜]\s*$/u, '')
		.trim();
}

/** 유튜브 영상 제목에서 곡명만 꺼내요. 자신이 없으면 원래 제목을 그대로 돌려줘요. */
export function songTitle({ title, author, sourceName }: TitledTrack): string {
	const uploader = author ?? '';
	// 다른 서비스와 유튜브 Topic 채널은 이미 곡명만 줘요. "곡명 - Remastered"를 가수와 곡명으로 나누면 안 돼요.
	if (!sourceName?.startsWith('youtube') || /\s-\sTopic$/u.test(uploader)) return title;

	const labelled = title.replace(/\s+/gu, ' ').trim();
	if (UPLOAD_ONLY.test(labelled)) return title;
	const text = stripUploadLabels(labelled.replace(LEADING_BRACKET, (group) => (UPLOAD_ONLY.test(group.trim().slice(1, -1)) ? '' : group)));
	const quoted = quotedTitle(text);
	if (quoted) return quoted;

	const parts = splitOutsideBrackets(text);
	if (parts.length > 1) {
		const titleFirst = isUploader(parts.at(-1)!, uploader) && !isUploader(parts[0]!, uploader);
		return titleFirst ? parts.slice(0, -1).join(' - ') : parts.slice(1).join(' - ');
	}
	const withoutArtist = text.replace(LEADING_BRACKET, '');
	return hasLetters(withoutArtist) ? withoutArtist : title;
}
