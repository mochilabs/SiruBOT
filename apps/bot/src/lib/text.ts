export function truncateText(text: string | null | undefined, maxLength: number): string {
	const value = text ?? '';
	return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

const WIDE_CHARACTER = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff00-\uff60]/u;

const UNCLOSED_BRACKET = /(?<=\S)\s*[[(（【「『][^\])）】」』]*$/;

/** 한글, 한자, 가나는 영문 두 글자 폭으로 세서, 어떤 말이든 화면에서 비슷한 길이로 잘라요. 잘려서 안 닫힌 괄호는 떼어요(링크 글이 깨져요). */
export function truncateWidth(text: string, maxWidth: number): string {
	const characters = [...text];
	const widths = characters.map((character) => (WIDE_CHARACTER.test(character) ? 2 : 1));
	if (widths.reduce((sum, width) => sum + width, 0) <= maxWidth) return text;
	let used = 1;
	const end = widths.findIndex((width) => (used += width) > maxWidth);
	return `${characters.slice(0, end).join('').replace(UNCLOSED_BRACKET, '').trimEnd()}…`;
}

/** 휴대폰 디스코드는 `1.`로 시작하는 줄을 목록으로 읽어 줄 사이를 크게 벌려요. 점을 글자로 적어 막아요. */
export const lineNumber = (position: number): string => `${position}\\.`;
