import {
	AGGREGATOR,
	CHANNEL_SUFFIX,
	COLLECTION,
	COVER,
	COVER_BY,
	FEAT,
	FIRST_TAKE_TAIL,
	NOISE_GROUP,
	NOISE_HEAD,
	NOISE_ONLY,
	NOISE_TAIL,
	NIGHTCORE,
	NOISE_TO_END,
	RELEASE,
	SHOW,
	SUBTITLED,
	TIE_AFTER,
	TIE_BEFORE,
	TIE_HEAD,
	TIE_IN,
	TIE_TAIL,
	TIE_TEXT,
	VERSION,
	VERSION_BY,
	VOICE_SYNTH,
	namesVoiceSynth
} from './trackNamesLexicon.ts';

export interface VideoTrack {
	title: string;
	author?: string | null;
	sourceName?: string | null;
	/** 밀리초예요. */
	duration?: number | null;
	isStream?: boolean;
}

export interface SplitNames {
	title: string;
	/** 제목에도 채널 이름에도 가수가 없으면 null이에요. 자막이나 모음 채널의 이름을 가수로 내세우지 않아요. */
	artist: string | null;
}

/** 괄호나 따옴표 하나예요. 글에서는 자리표 한 글자로 바꿔 두어서, 그 안의 `-`나 `/`에서 잘리지 않아요. */
interface Part {
	raw: string;
	inner: string;
	quote: boolean;
}

interface Parsed {
	text: string;
	parts: Part[];
	performer: string | null;
	cover: boolean;
	tieIn: boolean;
}

const MARK = 0xe000;
const MARKS = /[\uE000-\uE0FF]/gu;
const HAS_MARK = /[\uE000-\uE0FF]/u;
const BRACKETS: Record<string, string> = { '(': ')', '（': '）', '[': ']', '［': '］', '【': '】', '〔': '〕', '<': '>' };
const QUOTES: Record<string, string> = { '「': '」', '『': '』', '｢': '｣', '《': '》', '〈': '〉', '“': '”', '"': '"', '‘': "’‘'", "'": "'’" };

const PIPE = /\s*(?:[|｜│┃]+|(?<![\p{Script=Hangul}])ㅣ|ㅣ(?![\p{Script=Hangul}])|ㅣ|\s\/{2,}\s|\s[⊹✧✦]\s|\s(?:[·⋯…]+|\.{3,})\s)\s*/u;
const DASH = /\s+[-–—―－]+\s+|\s+_\s+/u;
const LOOSE_DASH = /\s+[-–—―－]\s*|\s*[-–—―－]\s+/u;
const TIGHT_DASH = /(?<=[^\s\p{Script=Latin}\p{N}])[-–](?=\S)|(?<=\S)[-–](?=[^\s\p{Script=Latin}\p{N}])/u;
/** 붙여 쓴 영문의 `/`(tape/stop/night, AC/DC)는 이름의 일부예요. */
const SLASH = /\s*(?:(?<![\p{Script=Latin}\p{N}])[/／]|[/／](?![\p{Script=Latin}\p{N}]))\s*/u;
const FEAT_TAIL = new RegExp(`\\s*[([（]?(?:${FEAT.source}).*$`, 'iu');
const PEOPLE = /\s*(?:[,、&＆×✕]|\sx\s|(?<=[^\s\p{Script=Latin}])[xX](?=[^\s\p{Script=Latin}])|\s\+\s)\s*/u;

const TRACK_NUMBER = /^\d{1,2}\.\s+(?=\p{L})/u;

const hasLetters = (text: string) => /[\p{L}\p{N}\uE000-\uE0FF]/u.test(text);
const fold = (text: string) =>
	text
		.normalize('NFKC')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, '');
const tidy = (text: string) =>
	text
		.replace(/\s+/gu, ' ')
		.replace(/^[\s\-–—_/|:：,.、·•~〜]+(?=\S)/u, '')
		.replace(/[\s\-–—_/|:：,、·•]+$/u, '')
		.trim();

function closingIndex(text: string, start: number): number {
	const open = text[start]!;
	const close = BRACKETS[open];
	if (close) {
		let depth = 0;
		for (let index = start; index < text.length; index++) {
			if (text[index] === open) depth++;
			else if (text[index] === close && --depth === 0) return index;
		}
		return -1;
	}
	const closers = QUOTES[open]!;
	const apostrophe = open === "'" || open === '‘' || open === '"';
	if (apostrophe && /[\p{Script=Latin}\p{N}]/u.test(text[start - 1] ?? '')) return -1;
	for (let index = start + 1; index < text.length; index++) {
		if (!closers.includes(text[index]!)) continue;
		if (apostrophe && /[\p{Script=Latin}\p{N}]/u.test(text[index + 1] ?? '')) continue;
		return index;
	}
	return -1;
}

function parse(source: string): Parsed {
	const parsed: Parsed = { text: '', parts: [], performer: null, cover: false, tieIn: false };
	for (let index = 0; index < source.length; index++) {
		const character = source[index]!;
		const quote = character in QUOTES;
		const end = quote || character in BRACKETS ? closingIndex(source, index) : -1;
		const inner = end > index ? source.slice(index + 1, end).trim() : '';
		if (!hasLetters(inner)) {
			parsed.text += end > index ? ' ' : character;
			if (end > index) index = end;
			continue;
		}
		parsed.text += quote ? keep(parsed, source.slice(index, end + 1), inner, true) : bracket(parsed, source.slice(index, end + 1), inner);
		index = end;
	}
	return parsed;
}

function keep(parsed: Parsed, raw: string, inner: string, quote: boolean): string {
	// 따옴표 안의 숫자는 연도가 아니라 곡명이에요(羊文学 "1999").
	if (NOISE_ONLY.test(inner) && !(quote && /^\d+$/u.test(inner))) return ' ';
	parsed.parts.push({ raw, inner, quote });
	return String.fromCharCode(MARK + parsed.parts.length - 1);
}

function bracket(parsed: Parsed, raw: string, inner: string): string {
	const coverBy = COVER_BY.exec(inner)?.[1];
	if (coverBy) {
		parsed.cover = true;
		parsed.performer ??= tidy(coverBy);
		return ' ';
	}
	if (COVER.test(inner)) parsed.cover = true;
	if (NOISE_ONLY.test(inner)) return ' ';
	if (FEAT.test(inner)) return keep(parsed, raw, inner, false);
	if (TIE_IN.test(inner)) {
		parsed.tieIn = true;
		return ' ';
	}
	if (NOISE_GROUP.test(inner)) return ' ';
	return keep(parsed, raw, inner, false);
}

const expand = (text: string, parts: readonly Part[]) => text.replace(MARKS, (mark) => parts[mark.charCodeAt(0) - MARK]?.raw ?? '');

function trimNoise(text: string): string {
	let result = tidy(text);
	for (let previous = ''; previous !== result;) {
		previous = result;
		for (const pattern of [TIE_TAIL, NOISE_TO_END, NOISE_TAIL, NOISE_HEAD]) {
			const next = tidy(result.replace(pattern, ''));
			if (hasLetters(next)) result = next;
		}
	}
	return result;
}

/** 이름과 괄호 속 별칭을 따로 비교해요. "아이유(IU)"는 어느 쪽으로 맞아도 같은 사람이에요. */
function aliases(name: string): string[] {
	const groups = [...name.matchAll(/[([（【［〔]([^()[\]（）【】［］〔〕]+)[)\]）】］〕]/gu)].map((match) => match[1]!);
	const bare = name.replace(/[([（【［〔][^()[\]（）【】［］〔〕]*[)\]）】］〕]/gu, ' ');
	const scripts = bare.match(/[\p{Script=Latin}\p{N}][\p{Script=Latin}\p{N}\s.'’&-]*|[^\p{Script=Latin}\p{N}\s]+/gu) ?? [];
	return [name, bare, ...groups, ...bare.split(PEOPLE), ...(scripts.length === 2 ? scripts : [])].map(fold).filter((alias) => alias.length > 1);
}

function cleanChannel(author: string): string {
	let name = tidy(author.replace(/[([（【［「『].*?[)\]）】］」』]/gu, ' '));
	for (let previous = ''; previous !== name;) {
		previous = name;
		const next = tidy(name.replace(CHANNEL_SUFFIX, ''));
		if (hasLetters(next)) name = next;
	}
	return name || author.trim();
}

function channelAliases(author: string): string[] {
	const name = cleanChannel(author);
	const parts = name.split(/\s*(?:[/|@×・]|\s[-–]\s|(?<=[^\s\p{Script=Latin}\p{N}])[-–]|\bch\.?\s)\s*/iu);
	const words = name.split(/\s+/u).filter((word) => /[^\p{Script=Latin}\p{N}\p{P}]/u.test(word));
	return [...new Set([author, name, ...parts, ...words].flatMap(aliases))];
}

/** 0이면 다른 이름, 1이면 같은 이름이에요. 짧은 이름이 우연히 들어 있는 것은 치지 않아요. */
function similarity(text: string, channel: readonly string[]): number {
	let best = 0;
	for (const alias of aliases(text)) {
		for (const name of channel) {
			if (alias === name) return 1;
			const [short, long] = alias.length < name.length ? [alias, name] : [name, alias];
			const enough = /^[\x20-\x7e]+$/u.test(short) ? short.length >= 4 : short.length >= 2;
			if (enough && long.includes(short)) best = Math.max(best, 0.4 + (0.5 * short.length) / long.length);
		}
	}
	return best;
}

interface Candidate {
	title: string;
	artist: string | null;
	score: number;
}

class Splitter {
	public readonly aggregator: boolean;
	private readonly nightcore: boolean;
	private readonly tieHead: boolean;
	private readonly channel: string[];
	private readonly parsed: Parsed;

	public constructor(
		source: string,
		private readonly author: string
	) {
		this.aggregator = AGGREGATOR.test(author) || SUBTITLED.test(source);
		this.channel = this.aggregator ? [] : channelAliases(author);
		this.nightcore = NIGHTCORE.test(source);
		this.parsed = parse(source);
		const withoutTie = this.parsed.text.replace(TIE_HEAD, '');
		this.tieHead = withoutTie !== this.parsed.text;
		this.parsed.text = withoutTie;
		const coverBy = COVER_BY.exec(this.parsed.text);
		if (coverBy) {
			this.parsed.cover = true;
			this.parsed.performer ??= this.read(coverBy[1]!.split(PIPE)[0]!);
			this.parsed.text = this.parsed.text.slice(0, coverBy.index);
		} else if (this.parsed.cover || COVER.test(this.parsed.text)) {
			this.parsed.cover = true;
			const marked = /^(.+?)\s*歌ってみた\s*([\uE000-\uE0FF])/u.exec(this.parsed.text);
			if (marked && !this.part(marked[2]!).quote) {
				this.parsed.performer ??= this.part(marked[2]!).inner;
				this.parsed.text = marked[1]!;
			}
			const [first, ...rest] = this.parsed.text.split(PIPE);
			const named = rest
				.map((piece) => /^(.+?)\s+cover\s*$/iu.exec(piece)?.[1] ?? (similarity(this.read(piece), this.channel) > 0.6 ? piece : undefined))
				.find(Boolean);
			if (named) {
				this.parsed.performer ??= this.read(named);
				this.parsed.text = first!;
			}
		}
	}

	public best(): Candidate | null {
		const candidates = [...this.fromQuotes(), ...this.fromSeparators(), ...this.fromChannelName(), ...this.fromGroups()];
		const usable = candidates
			.map((candidate) => ({
				...candidate,
				title: this.cleanTitle(candidate.title),
				artist: candidate.artist && this.cleanArtist(candidate.artist)
			}))
			.filter((candidate) => hasLetters(candidate.title) && (/^\d+$/u.test(candidate.title) || !NOISE_ONLY.test(candidate.title)));
		return usable.reduce<Candidate | null>((best, candidate) => (!best || candidate.score > best.score ? candidate : best), null);
	}

	public wholeTitle(): string {
		return this.cleanTitle(trimNoise(this.parsed.text.split(PIPE).find((piece) => hasLetters(piece)) ?? ''));
	}

	/** "곡명 (채널 이름 Ver.)"이면 그 버전을 부른 사람은 올린 채널이에요. */
	public get ownVersion(): boolean {
		return this.parsed.parts.some(({ inner, quote }) => {
			const by = quote ? undefined : VERSION_BY.exec(inner)?.[1];
			return by !== undefined && similarity(by, this.channel) > 0.6;
		});
	}

	/** 커버라고만 적고 부른 사람은 적지 않은 제목("원곡 가수 - 곡명 / cover")이에요. */
	public isUnnamedCover(artist: string | null): boolean {
		const { cover, performer, text } = this.parsed;
		if (!cover || performer || /[/／]\s*[^\s/／]+.*[\p{L}\uE000-\uE0FF]/u.test(text.replace(COVER, ''))) return false;
		return !artist || similarity(artist, this.channel) <= 0.6;
	}

	public get performer(): string | null {
		return this.parsed.performer && this.cleanArtist(this.parsed.performer);
	}

	private read(text: string): string {
		return expand(tidy(text), this.parsed.parts);
	}

	private cleanTitle(title: string): string {
		return tidy(this.read(trimNoise(title)).replace(TRACK_NUMBER, ''));
	}

	private cleanArtist(artist: string): string | null {
		const name = tidy(this.read(trimNoise(artist)).replace(FEAT_TAIL, '').replace(RELEASE, ''));
		return hasLetters(name) ? name : null;
	}

	/** 따옴표 안이 곡명인 제목이에요. 작품 이름이 든 따옴표는 건너뛰어요. */
	private *fromQuotes(): Generator<Candidate> {
		for (const piece of this.parsed.text.split(PIPE)) {
			const marks = [...piece.matchAll(MARKS)].filter((mark) => this.part(mark[0]).quote);
			for (const [order, mark] of marks.entries()) {
				const before = piece.slice(0, mark.index);
				const after = piece.slice(mark.index + 1);
				if (TIE_BEFORE.test(before) || TIE_AFTER.test(after)) continue;
				const dashed = before.split(DASH);
				// "가수 - 곡명 『작품』"이면 따옴표는 곡명이 아니에요.
				const by = /^\s*by\s/iu.test(after);
				const last = !hasLetters(after) || NOISE_ONLY.test(this.read(after));
				if (dashed.length > 1 && hasLetters(dashed.at(-1)!) && !by && !last) continue;
				const { inner } = this.part(mark[0]);
				const left = tidy(trimNoise(this.lastNamed((last && !by ? before : dashed[0]!).replace(TIE_TEXT, ''))));
				const right = tidy(after.replace(/^\s*(?:by|\/|／)\s*/iu, '').split(SLASH)[0]!);
				const version = this.versionAfter(after);
				const title = tidy(inner.replace(FEAT_TAIL, '')) + version;
				const singer = this.parsed.cover && SLASH.test(after) ? tidy(after.split(SLASH)[1] ?? '') : '';
				const named = [singer, by ? right : left, by ? left : right, ...this.otherPieces(piece)];
				const artist = named.find((name) => hasLetters(name) && !NOISE_ONLY.test(this.read(name))) ?? '';
				yield {
					title,
					artist: hasLetters(artist) ? artist : null,
					score: 5 - 1.5 * order + (hasLetters(left) ? 1 : 0) + similarity(this.read(artist), this.channel)
				};
			}
		}
	}

	private lastNamed(text: string): string {
		return text.split(SLASH).findLast((part) => hasLetters(part)) ?? '';
	}

	private otherPieces(piece: string): string[] {
		return this.parsed.text
			.split(PIPE)
			.filter((other) => other !== piece && !HAS_MARK.test(other))
			.map((other) => trimNoise(other));
	}

	private versionAfter(after: string): string {
		const mark = /^[^\uE000-\uE0FF]*([\uE000-\uE0FF])/u.exec(after)?.[1];
		const part = mark && this.part(mark);
		return part && !part.quote && VERSION.test(part.inner) && !/^from\s/iu.test(part.inner) ? ` ${part.raw}` : '';
	}

	private part(mark: string): Part {
		return this.parsed.parts[mark.charCodeAt(0) - MARK]!;
	}

	private *fromSeparators(): Generator<Candidate> {
		const pieces = this.parsed.text.split(PIPE).filter((piece) => hasLetters(piece));
		for (const [index, piece] of pieces.entries()) {
			const early = -0.3 * index;
			const slashed = piece
				.split(SLASH)
				.map((part) => trimNoise(part))
				.filter((part) => hasLetters(part) && !NOISE_ONLY.test(part) && !SHOW.test(part));
			const dashed = this.dashParts(slashed.length > 1 ? piece : (slashed[0] ?? piece), slashed.length > 1);
			if (dashed && slashed.length > 1 && (this.parsed.cover ? LOOSE_DASH : DASH).test(slashed[0]!)) {
				yield* this.dashThenSlash(slashed, early);
			} else if (dashed) {
				yield* this.pair(dashed.left, dashed.right, dashed.weight + early, dashed.tight);
			} else if (slashed.length > 1) {
				const singer = this.parsed.cover ? slashed.at(-1)! : slashed[1]!;
				const reversed = similarity(this.read(slashed[0]!), this.channel);
				const labelStyle = this.aggregator && !this.parsed.cover && !this.tieHead ? 0.8 : 0;
				yield { title: slashed[0]!, artist: singer, score: 2 + early + similarity(this.read(singer), this.channel) };
				if (reversed + labelStyle > 0) yield { title: slashed[1]!, artist: slashed[0]!, score: 1.5 + early + reversed + labelStyle };
			}
		}
		if (pieces.length > 1) {
			const [first, second] = pieces.map((piece) => trimNoise(piece)) as [string, string];
			if (NOISE_ONLY.test(second) || SHOW.test(second)) return;
			if (pieces.length > 2) yield { title: first, artist: second, score: 1.7 };
			else yield* this.pair(first, second, 0.6);
		}
	}

	private dashParts(piece: string, slashed: boolean): { left: string; right: string; weight: number; tight: boolean } | null {
		for (const [separator, weight] of [
			[DASH, 3],
			[LOOSE_DASH, 2.6],
			[TIGHT_DASH, slashed ? 0 : 2.2]
		] as const) {
			if (weight === 0) continue;
			const parts = this.splitAll(piece, separator);
			if (parts.length > 1) return { left: parts[0]!, right: parts[1]!, weight, tight: separator === TIGHT_DASH };
		}
		return null;
	}

	private splitAll(piece: string, separator: RegExp): string[] {
		return piece
			.split(separator)
			.map((part) => trimNoise(part))
			.filter((part) => hasLetters(part) && !NOISE_ONLY.test(part));
	}

	/** "곡명 - 원곡 가수 / 부른 사람 (cover)"와 "가수 - 곡명 / 방송 이름"을 갈라요. */
	private *dashThenSlash(slashed: string[], early: number): Generator<Candidate> {
		const [left, right] = this.splitAll(slashed[0]!, DASH.test(slashed[0]!) ? DASH : LOOSE_DASH) as [string, string | undefined];
		if (!right) return;
		if (this.parsed.cover) yield { title: left, artist: slashed.at(-1)!, score: 4 + early };
		yield* this.pair(left, right, 3 + early);
	}

	private *pair(left: string, right: string, weight: number, tight = false): Generator<Candidate> {
		const artist = this.afterCommentary(left);
		const leftMatch = similarity(this.read(artist), this.channel);
		const rightMatch = similarity(this.read(right).replace(FEAT_TAIL, ''), this.channel);
		yield { title: right, artist, score: weight + 1 + leftMatch * 2 + this.artistLikeness(artist) - this.artistLikeness(right) };
		yield {
			title: left,
			artist: right,
			score: weight + this.titleFirst(left, right, tight) + rightMatch * 2 + this.artistLikeness(right) - this.artistLikeness(left)
		};
	}

	/** "곡명 - 작곡가 | 작품 Soundtrack"처럼 뒤에 작품 이름이 다시 나와요. */
	private namedInSoundtrack(left: string): boolean {
		const name = fold(left.replace(MARKS, ' '));
		return (
			name.length > 3 &&
			(this.parsed.tieIn || TIE_IN.test(this.parsed.text)) &&
			this.parsed.text
				.split(PIPE)
				.slice(1)
				.some((piece) => fold(piece).startsWith(name))
		);
	}

	/** "곡명 - 가수" 순서로 볼 만한 단서예요. */
	private titleFirst(left: string, right: string, tight: boolean): number {
		if (this.nightcore) return 1.5;
		if (this.parsed.cover && this.parsed.performer) return 1.9;
		if (this.namedInSoundtrack(left)) return 1.9;
		if (namesVoiceSynth(this.read(right)) && !namesVoiceSynth(this.read(left))) return 1.9;
		const capitals = (text: string) => /^[A-Z][A-Z0-9.&'’]*(?:\s+[A-Z0-9][A-Z0-9.&'’]*)+/u.test(text);
		return tight && capitals(right) && !/\p{Script=Latin}/u.test(left) ? 1.5 : 0;
	}

	/** 자막 채널이 가수 앞에 붙인 한마디("처음 뵙겠습니다: 요아소비")를 떼어요. */
	private afterCommentary(text: string): string {
		const last = text.split(/[:：]\s+|[?？!！…]\s+/u).at(-1)!;
		return hasLetters(last) ? tidy(last) : text;
	}

	private artistLikeness(text: string): number {
		const name = this.read(text);
		let score = 0;
		if (PEOPLE.test(text)) score += 0.3;
		if (VERSION.test(name)) score -= 0.8;
		if (FEAT.test(name)) score -= 0.3;
		if (/[?？!！~〜]|\d{4}/u.test(text)) score -= 0.3;
		if (text.length > 30) score -= 0.4;
		return score;
	}

	/** 구분 기호 없이 채널 이름만 앞이나 뒤에 붙은 제목이에요. */
	private *fromChannelName(): Generator<Candidate> {
		const text = trimNoise(this.parsed.text.split(PIPE)[0]!);
		const name = cleanChannel(this.author);
		const by = this.aggregator ? /^(.+?)\s+by\s+(?=[\p{Lu}\p{Lo}])(.+)$/u.exec(text) : null;
		if (by) yield { title: by[1]!, artist: by[2]!, score: 1.6 };
		if (name.length < 2 || text.length <= name.length) return;
		const at = text.toLowerCase().indexOf(name.toLowerCase());
		if (at === 0) yield { title: text.slice(name.length), artist: name, score: 1.8 };
		else if (at > 0 && at + name.length === text.length) yield { title: text.slice(0, at).replace(/\s+by\s*$/iu, ''), artist: name, score: 1.8 };
	}

	private *fromGroups(): Generator<Candidate> {
		const text = this.parsed.text.trim();
		const first = text[0];
		const mark = HAS_MARK.exec(text);
		if (mark && mark.index > 0 && !this.part(mark[0]).quote) {
			const head = text.slice(0, mark.index + 1);
			const match = similarity(this.read(head), this.channel);
			if (match > 0.6 && hasLetters(trimNoise(text.slice(mark.index + 1))))
				yield { title: text.slice(mark.index + 1), artist: head, score: 1.9 };
			if (this.nightcore && !VERSION.test(this.part(mark[0]).inner) && !FEAT.test(this.part(mark[0]).inner) && !DASH.test(trimNoise(text)))
				yield { title: text.slice(0, mark.index), artist: this.part(mark[0]).inner, score: 2.5 };
		}
		if (!first || !HAS_MARK.test(first) || this.part(first).quote || !hasLetters(text.slice(1))) return;
		yield { title: text.slice(1), artist: this.part(first).inner, score: 1.2 };
	}
}

/** 실제 노래 제목을 모아 봤을 때 가장 긴 노래가 11분이었어요. */
const LONG_VIDEO_MS = 20 * 60 * 1000;

/** 노래 한 곡이 아니라 모음이나 방송으로 볼 만큼 긴 영상이에요. 제목 길이로는 피처링이 긴 보통 노래와 갈리지 않아요. */
export const isLongVideo = ({ duration, isStream }: Pick<VideoTrack, 'duration' | 'isStream'>): boolean =>
	isStream === true || (duration ?? 0) > LONG_VIDEO_MS;

const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F/gu;
const HASHTAG = /#[^\s#]+/gu;
/** 자리표로 쓰는 글자라 제목에 원래 있으면 지워요. */
const PRIVATE_USE = /[\uE000-\uF8FF]/gu;
/** 유튜브 제목은 100자까지라 정상 제목은 잘리지 않아요. */
const TITLE_MAX = 200;
const INVISIBLE = /[\u200B-\u200D\uFE0E\uFE0F\u2060]/gu;

function cleanText(title: string): string {
	const hashtags = title.match(HASHTAG)?.length ?? 0;
	const text = title
		.slice(0, TITLE_MAX)
		.normalize('NFC')
		.replace(PRIVATE_USE, ' ')
		// 하나뿐인 해시태그는 곡명일 수 있어요(#SELFIE).
		.replace(HASHTAG, (tag) => (hashtags > 1 ? ' ' : tag))
		.replace(/(?<![\p{L}\p{N}])([MP])\s?\/\s?V(?![\p{L}\p{N}])/giu, '$1V');
	return text
		.replace(EMOJI, (emoji, index: number) => {
			// "가수 - 곡명🤜가수 - 곡명(번역)"처럼 이모지로 두 번 적은 제목은 앞의 것만 써요.
			const repeated = DASH.test(text.slice(0, index)) && DASH.test(text.slice(index + emoji.length));
			return repeated ? ' | ' : ' ';
		})
		.replace(INVISIBLE, '')
		.replace(/\s+/gu, ' ')
		.trim()
		.replace(TRACK_NUMBER, '');
}

/** 유튜브 영상 제목과 채널 이름에서 곡명과 가수를 나눠요. 가능한 나누기에 점수를 매겨 가장 높은 것을 골라요. */
export function splitNames({ title, author, sourceName, duration, isStream }: VideoTrack): SplitNames {
	const channel = author?.trim() ?? '';
	if (!sourceName?.startsWith('youtube')) return { title, artist: channel || null };
	if (/\s[-–]\sTopic$/u.test(channel)) return { title: title.replace(FIRST_TAKE_TAIL, ''), artist: channel.replace(/\s[-–]\sTopic$/u, '') };
	if (isLongVideo({ duration, isStream })) return { title, artist: channel || null };

	const text = cleanText(title);
	if (NOISE_ONLY.test(text)) return { title, artist: channel || null };
	const uploader = channel ? cleanChannel(channel) : null;
	if (COLLECTION.test(text.normalize('NFKC').replace(/\([^()]*(?:\([^()]*\)[^()]*)*\)/gu, ' '))) return { title, artist: channel || null };

	const splitter = new Splitter(text, channel);
	const best = splitter.best();
	const fallback = uploader && !splitter.aggregator ? uploader : null;
	const name = best?.title || splitter.wholeTitle() || title;
	const artist = splitter.performer ?? best?.artist ?? null;
	// 채널 이름을 적은 버전, 부른 사람을 적지 않은 커버, 음성 합성 노래는 올린 사람의 곡이에요.
	const uploadersOwn =
		fallback !== null && (splitter.ownVersion || splitter.isUnnamedCover(artist) || (artist !== null && VOICE_SYNTH.test(artist)));
	return { title: name, artist: uploadersOwn ? fallback : (artist ?? fallback) };
}
