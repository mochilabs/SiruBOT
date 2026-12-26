import { describe, expect, it } from 'vitest';
import { fitName, fitWidth, fitWithDots, lineNumber, textWidth, wrapWords } from './text.ts';

describe('fitWidth', () => {
	it('폭에 맞으면 그대로 둬요', () => {
		expect(fitWidth('Paper Lanterns', 14)).toBe('Paper Lanterns');
		expect(fitWidth('노래', 4)).toBe('노래');
	});

	it('한글과 일본어는 두 칸으로 세고, 점 없이 낱말이 끝나는 곳에서 끊어요', () => {
		expect(fitWidth('가나다라마바', 7)).toBe('가나다');
		expect(fitWidth('끝까지 걸어가고 싶어 우리', 21)).toBe('끝까지 걸어가고 싶어');
		expect(fitWidth('3sadan18yeondae2daedaehq', 20)).toBe('3sadan18yeondae2daed');
	});

	it('잘려서 안 닫힌 괄호는 떼어요', () => {
		expect(fitWidth('ずっと真夜中でいいのに。『ミラーチューン』MV (ZUTOMAYO - MIRROR TUNE)', 46)).toBe(
			'ずっと真夜中でいいのに。『ミラーチューン』MV'
		);
		expect(fitWidth('노래 (Feat. A) [Official Music Video]', 24)).toBe('노래 (Feat. A)');
	});

	it('맨 앞 괄호 안에서 잘리면 괄호만 벗겨요', () => {
		const title = '[최신가요 실시간 인기차트] 2026년 12월 22일 4주차';
		expect(fitWidth(title, 24)).toBe('최신가요 실시간');
		expect(fitWidth(title, 30)).toBe('[최신가요 실시간 인기차트]');
	});
});

it('fitWithDots는 줄였을 때만 끝의 기호를 떼고 점 세 개를 붙여요', () => {
	const title = '[최신가요 실시간 인기차트] 2026년 12월 22일 4주차, 멜론차트 X, 노래모음';
	expect(fitWithDots(title, 50)).toBe('[최신가요 실시간 인기차트] 2026년 12월 22일 4주차...');
	expect(fitWithDots('크리스마스 캐럴 모음 | 매장음악', 24)).toBe('크리스마스 캐럴 모음...');
	expect(fitWithDots('밤편지', 50)).toBe('밤편지');
});

it('fitName은 긴 이름을 자르지 않고 앞의 표기만 보여줘요', () => {
	expect(fitName('네네코 마시로 NENEKO MASHIRO', 24)).toBe('네네코 마시로');
	expect(fitName('ZUTOMAYO OFFICIAL 계속 한밤중이면 좋을 텐데', 24)).toBe('ZUTOMAYO OFFICIAL');
	expect(fitName('アイナ・ジ・エンド (AiNA THE END)', 24)).toBe('アイナ・ジ・エンド');
	expect(fitName('윤하(YOUNHA)', 24)).toBe('윤하(YOUNHA)');
});

it('lineNumber는 목록 문법이 되지 않게 점을 글자로 적어요', () => {
	expect(lineNumber(3)).toBe('3\\.');
});

describe('wrapWords', () => {
	it('한 줄에 들어가면 그대로, 길면 낱말이 끝나는 곳에서 줄을 바꿔요', () => {
		expect(wrapWords('짧은 가사', 20)).toEqual(['짧은 가사']);
		expect(wrapWords('너희 인간들이 좋아하는 무책임함을 마셔', 24)).toEqual(['너희 인간들이 좋아하는', '무책임함을 마셔']);
		expect(wrapWords("Nobody's saying it, but they're all thinking", 24)).toEqual(["Nobody's saying it, but", "they're all thinking"]);
	});

	it('띄어 쓰지 않는 일본어도 낱말 가운데서 끊지 않고, 글자를 잃지 않아요', () => {
		const text = '夜に駆ける明日を迎えにいこうと思っていたのに';
		const lines = wrapWords(text, 20);
		expect(lines.join('')).toBe(text);
		expect(lines.every((line) => textWidth(line) <= 20)).toBe(true);
		expect(lines[0]).toBe('夜に駆ける明日を迎え');
	});

	it('줄보다 긴 낱말은 글자에서 끊고, 줄 수를 넘으면 끝에 …를 붙여요', () => {
		expect(wrapWords('a'.repeat(25), 10)).toEqual(['a'.repeat(10), 'a'.repeat(10), 'a'.repeat(5)]);
		expect(wrapWords('하나 둘 셋 넷 다섯 여섯 일곱', 8, 2)).toEqual(['하나 둘', '셋 넷…']);
	});
});
