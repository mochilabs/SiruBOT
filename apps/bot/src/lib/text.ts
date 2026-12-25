export function truncateText(text: string | null | undefined, maxLength: number): string {
	const value = text ?? '';
	return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

const WIDE_CHARACTER = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff00-\uff60]/u;

const UNCLOSED_BRACKET = /(?<=\S)\s*[[(（【「『][^\])）】」』]*$/;

/** 한글, 한자, 가나는 영문 두 글자 폭으로 세요. */
export const textWidth = (text: string) => [...text].reduce((sum, character) => sum + (WIDE_CHARACTER.test(character) ? 2 : 1), 0);

/** 화면 폭에 맞게 줄여요. 점 세 개를 붙이지 않고 낱말이 끝나는 곳에서 끊고, 잘려서 안 닫힌 괄호는 떼어요(링크 글이 깨져요). */
export function fitWidth(text: string, maxWidth: number): string {
	if (textWidth(text) <= maxWidth) return text;
	let cut = '';
	for (const character of text) {
		if (textWidth(cut + character) > maxWidth) break;
		cut += character;
	}
	const wordEnd = cut.lastIndexOf(' ');
	const midWord = wordEnd > 0 && !/^\s/u.test(text.slice(cut.length)) && textWidth(cut.slice(0, wordEnd)) >= maxWidth / 2;
	return (midWord ? cut.slice(0, wordEnd) : cut).replace(UNCLOSED_BRACKET, '').trimEnd();
}

/** 이름이 길면 "네네코 마시로 NENEKO MASHIRO", "윤하(YOUNHA)"처럼 두 번 적은 표기 중 앞의 것만 온전히 보여줘요. */
export function fitName(name: string, maxWidth: number): string {
	if (textWidth(name) <= maxWidth) return name;
	const bare = name.replace(/\s*[([（【][^)\]）】]*[)\]）】]/gu, '').trim();
	const firstScript = /^(?:[^\p{Script=Latin}]+(?=\s\p{Script=Latin})|[\p{Script=Latin}\p{N}\p{P}\s]+(?=\s[^\p{Script=Latin}\p{N}\p{P}\s]))/u
		.exec(bare)?.[0]
		.trim();
	return [bare, firstScript].find((short) => short && textWidth(short) <= maxWidth) ?? fitWidth(bare || name, maxWidth);
}

/** 휴대폰 디스코드는 `1.`로 시작하는 줄을 목록으로 읽어 줄 사이를 크게 벌려요. 점을 글자로 적어 막아요. */
export const lineNumber = (position: number): string => `${position}\\.`;
