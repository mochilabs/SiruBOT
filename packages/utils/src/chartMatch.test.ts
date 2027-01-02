import { describe, expect, it } from 'vitest';
import { chartSearchQuery, chartSongKey, pickChartTrack } from './chartMatch.js';

const track = (title: string, author: string, duration = 200_000) => ({ info: { title, author, duration, isStream: false } });

describe('차트 곡 고르기', () => {
	const entry = { title: 'Magnetic (Prod. Someone)', artist: '아일릿(ILLIT)' };

	it('한 시간 반복, 커버, 라이브를 건너뛰고 제목과 가수가 맞는 곡을 골라요', () => {
		const right = track("ILLIT 'Magnetic' Official MV", 'HYBE LABELS');
		const found = pickChartTrack(entry, [
			track('ILLIT Magnetic 1시간', '채널', 3_600_000),
			track('Magnetic - ILLIT (Cover)', '누군가'),
			track('ILLIT Magnetic Live', '방송'),
			track('Another Song', 'ILLIT'),
			right
		]);
		expect(found).toBe(right);
	});

	it('방송 무대보다 음원을 먼저 고르고, 무대밖에 없으면 무대라도 골라요', () => {
		const stage = track('ILLIT - Magnetic | KBS 261113 방송', 'KBS Kpop');
		const lyrics = track('ILLIT - Magnetic [가사/Lyrics]', '가사 채널');
		const official = track('Magnetic', 'ILLIT');
		expect(pickChartTrack(entry, [stage, lyrics, official])).toBe(official);
		expect(pickChartTrack(entry, [stage, lyrics])).toBe(lyrics);
		expect(pickChartTrack(entry, [stage])).toBe(stage);
	});

	it('안무 거울 모드는 거르고, 다른 언어 버전은 원래 버전보다 뒤에 둬요', () => {
		const english = track('ILLIT Magnetic (English Ver.) (Official Audio)', 'ILLIT');
		const lyrics = track('ILLIT - Magnetic [가사/Lyrics]', '가사 채널');
		expect(pickChartTrack(entry, [track('ILLIT Magnetic Mirror Mode', '춤 채널'), english, lyrics])).toBe(lyrics);
		expect(pickChartTrack({ title: 'Magnetic (English Ver.)', artist: 'ILLIT' }, [lyrics, english])).toBe(english);
	});

	it('가수 채널이라도 공연이나 예고편이면 음원으로 보지 않아요', () => {
		const lyrics = track('ILLIT - Magnetic [가사/Lyrics]', '가사 채널');
		expect(pickChartTrack(entry, [track("Magnetic WORLD TOUR 'GRAVITY'", 'ILLIT'), track('다른가수 X ILLIT - Magnetic', 'ILLIT'), lyrics])).toBe(
			lyrics
		);
		expect(pickChartTrack(entry, [track('ILLIT Trailer : The Magnetic Syndrome', 'ILLIT')])).toBeUndefined();
	});

	it('괄호에 적힌 다른 제목은 인정하고, 참여자나 버전 표시는 제목으로 보지 않아요', () => {
		const english = track('BESTie - Love Options MV', 'BESTie 베스티');
		expect(pickChartTrack({ title: '연애의 조건 (Love Options)', artist: '베스티' }, [english])).toBe(english);
		expect(pickChartTrack({ title: '퇴사 (Narr. 기안84)', artist: '소연' }, [track('기안84와 소연', '방송')])).toBeUndefined();
	});

	it('차트 제목에 있는 말은 거르지 않고, 맞는 곡이 없으면 비워요', () => {
		const live = track('가수 노래 (Live)', '가수');
		expect(pickChartTrack({ title: '노래 (Live)', artist: '가수' }, [live])).toBe(live);
		expect(pickChartTrack(entry, [track('다른 노래', '다른 가수')])).toBeUndefined();
	});
});

describe('차트 곡 검색어와 열쇠', () => {
	it('검색어 앞부분이 소스 이름으로 읽히지 않게 콜론을 빼요', () => {
		expect(chartSearchQuery({ title: 'A:B', artist: '가: 수' })).toBe('가 수 A B');
	});

	it('띄어쓰기만 다른 같은 곡은 열쇠가 같아요', () => {
		expect(chartSongKey({ title: '사랑인가 봐', artist: '제니 (JENNIE)' })).toBe(chartSongKey({ title: '사랑인가봐', artist: '제니(JENNIE)' }));
	});
});
