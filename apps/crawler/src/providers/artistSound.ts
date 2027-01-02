import { normalizeArtist } from '@sirubot/utils/trackIdentity';

const SYLLABLE_BASE = 0xac00;
const SYLLABLE_COUNT = 11_172;
const INITIALS = 'g kk n d tt r m b pp s ss - j jj ch k t p h'.split(' ').map((sound) => sound.replace('-', ''));
const VOWELS = 'a ae ya yae eo e yeo ye o wa wae oe yo u wo we wi yu - ui i'.split(' ').map((sound) => sound.replace('-', ''));
const FINALS = '- k k k n n n t l k m l l l l l m p p t t ng t t k t p t'.split(' ').map((sound) => sound.replace('-', ''));

const KANA_ROWS: readonly (readonly [string, string])[] = [
	['アイウエオ', ''],
	['カキクケコ', 'k'],
	['サシスセソ', 's'],
	['タチツテト', 't'],
	['ナニヌネノ', 'n'],
	['ハヒフヘホ', 'h'],
	['マミムメモ', 'm'],
	['ラリルレロ', 'r'],
	['ガギグゲゴ', 'g'],
	['ザジズゼゾ', 'z'],
	['ダヂヅデド', 'd'],
	['バビブベボ', 'b'],
	['パピプペポ', 'p'],
	['ァィゥェォ', '']
];
const KANA = new Map<string, string>([
	...KANA_ROWS.flatMap(([row, consonant]) => [...row].map((kana, index) => [kana, consonant + 'aiueo'[index]!] as const)),
	...Object.entries({
		チ: 'chi',
		ツ: 'tsu',
		フ: 'fu',
		ヤ: 'ya',
		ユ: 'yu',
		ヨ: 'yo',
		ャ: 'ya',
		ュ: 'yu',
		ョ: 'yo',
		ワ: 'wa',
		ヲ: 'o',
		ン: 'n',
		ヴ: 'v'
	}),
	['ー', ''],
	['ッ', '']
]);

function romanize(text: string): string {
	return [...text.normalize('NFKC').toLowerCase()]
		.map((char) => {
			const syllable = char.codePointAt(0)! - SYLLABLE_BASE;
			if (syllable >= 0 && syllable < SYLLABLE_COUNT) {
				return INITIALS[Math.floor(syllable / 588)]! + VOWELS[Math.floor((syllable % 588) / 28)]! + FINALS[syllable % 28]!;
			}
			const katakana = /[ぁ-ゖ]/u.test(char) ? String.fromCodePoint(char.codePointAt(0)! + 0x60) : char;
			return KANA.get(katakana) ?? char;
		})
		.join('')
		.replace(/[^\p{L}\p{N}]/gu, '');
}

/** 한글과 가나로 옮길 때 서로 뒤바뀌는 소리를 하나로 묶어요. 모음은 있는지만 남겨요. */
const MERGED_SOUNDS: readonly (readonly [RegExp, string])[] = [
	[/ck|q/g, 'k'],
	[/ph|f/g, 'p'],
	[/th|sh|c(?=[eiy])/g, 's'],
	[/x/g, 'ks'],
	[/ch|ts|z/g, 'j'],
	[/[cg]/g, 'k'],
	[/ng/g, 'n'],
	[/nk(?=$)/g, 'n'],
	[/l/g, 'r'],
	[/d/g, 't'],
	[/[bv]/g, 'p'],
	[/[aeiouwy]+/g, 'a'],
	[/h/g, ''],
	[/(.)\1+/g, '$1']
];

const soundOf = (name: string) => MERGED_SOUNDS.reduce((sound, [pattern, merged]) => sound.replace(pattern, merged), romanize(name));
const consonantsOf = (sound: string) => sound.replace(/(?!^)a/g, '');

function editRatio(a: string, b: string): number {
	let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		for (let j = 1; j <= b.length; j++) row[j] = Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
		previous = row;
	}
	return 1 - previous[b.length]! / Math.max(a.length, b.length, 1);
}

export function soundSimilarity(a: string, b: string): number {
	const [soundA, soundB] = [soundOf(a), soundOf(b)];
	if (!soundA || !soundB) return 0;
	return (editRatio(soundA, soundB) + editRatio(consonantsOf(soundA), consonantsOf(soundB))) / 2;
}

/** 이름과 성을 바꿔 적어도(Kenshi Yonezu, 요네즈 켄시) 같게 봐요. */
export const nameKey = (name: string): string => normalizeArtist(name).split(/\s+/).sort().join('');
export const swapWords = (name: string): string => name.trim().split(/\s+/).reverse().join(' ');
