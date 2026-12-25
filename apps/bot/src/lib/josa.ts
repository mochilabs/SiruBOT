export type JosaPair = '을/를' | '이/가' | '과/와' | '은/는' | '으로/로';

const DIGITS_WITH_FINAL = new Set(['0', '1', '3', '6', '7', '8']);
const DIGITS_WITH_RIEUL = new Set(['1', '7', '8']);
const RIEUL = 8;

/** 앞말에 맞는 조사를 골라요. 영어처럼 읽는 소리를 알 수 없으면 `을(를)`처럼 둘 다 보여요. */
export function josa(word: string, pair: JosaPair): string {
	const [withFinal, withoutFinal] = pair.split('/') as [string, string];
	const last = word.trim().at(-1) ?? '';
	// ㄹ 받침 뒤에는 '으로'가 아니라 '로'가 와요.
	const rieulTakesShort = pair === '으로/로';
	if (/[가-힣]/.test(last)) {
		const final = (last.charCodeAt(0) - 0xac00) % 28;
		return final > 0 && !(rieulTakesShort && final === RIEUL) ? withFinal : withoutFinal;
	}
	if (/\d/.test(last)) return DIGITS_WITH_FINAL.has(last) && !(rieulTakesShort && DIGITS_WITH_RIEUL.has(last)) ? withFinal : withoutFinal;
	return `${withFinal}(${withoutFinal})`;
}
