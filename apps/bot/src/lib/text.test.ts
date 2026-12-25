import { describe, expect, it } from 'vitest';
import { fitName, fitWidth, lineNumber } from './text.ts';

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
