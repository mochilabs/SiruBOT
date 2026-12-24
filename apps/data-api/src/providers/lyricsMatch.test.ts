import { describe, expect, it } from 'vitest';
import { matchTrack, titleMatches } from './lyricsMatch.ts';

const wanted = (title: string, artist: string, seconds = 200, track = title) => ({ rawTitle: title, track, artist, durationMs: seconds * 1000 });
const candidate = (title: string, artist: string, seconds = 200) => ({ title, artist, durationMs: seconds * 1000 });

describe('matchTrack', () => {
	it.each([
		['밤편지', '아이유', '밤편지 (Through the Night)', 'IU'],
		['Through the Night', 'IU', '밤편지 (Through the Night)', '아이유(IU)'],
		['NO PAIN', '실리카겔', 'NO PAIN', 'Silica Gel'],
		['Ditto', 'NewJeans', 'Ditto (feat. Someone)', 'NewJeans, Someone'],
		['Yesterday', 'The Beatles', 'Yesterday - Remastered 2009', 'The Beatles'],
		['LOVE DIVE', 'IVE (아이브)', 'LOVEDIVE', 'IVE'],
		['배경', '이진아 LEE JIN AH', '배경', '이진아'],
		['한시 오분 (1:05)', '검정치마', '한시 오분 (1:05)', '黑裙子'],
		['Song (Live)', 'IU', 'Song (Live at Seoul)', 'IU']
	])('%s / %s 와 %s / %s 는 같은 곡이에요', (title, artist, otherTitle, otherArtist) => {
		expect(matchTrack(wanted(title, artist), candidate(otherTitle, otherArtist))).toBe('exact');
	});

	it.each([
		['Night', 'IU', 'Night', 'Sirius'],
		['Love is Blind', '코드 쿤스트 & 정국', 'Love Is Blind', 'Vinida Weng'],
		['Ditto', 'NewJeans', 'Ditto (250 Remix)', 'NewJeans'],
		['Ditto (A Remix)', 'NewJeans', 'Ditto (B Remix)', 'NewJeans'],
		['사건의 지평선', '윤하', '사건의 지평선 (Live)', 'YOUNHA'],
		['Ditto', 'NewJeans', 'Ditto (Cover)', 'NewJeans'],
		['Dream (Part 1)', 'A', 'Dream (Part 2)', 'A'],
		['Dream (Part 1)', 'A', 'Other (Part 1)', 'A'],
		['Fire', 'BTS', 'Fire (Japanese Ver.)', 'BTS']
	])('%s / %s 와 %s / %s 는 다른 곡이에요', (title, artist, otherTitle, otherArtist) => {
		expect(matchTrack(wanted(title, artist), candidate(otherTitle, otherArtist))).toBeNull();
	});

	it('업로드 표기를 지우기 전 제목에서 라이브 표시를 읽어요', () => {
		const live = wanted('IU - Song (Live Video)', 'IU', 200, 'Song');
		expect(matchTrack(live, candidate('Song', 'IU'))).toBeNull();
		expect(matchTrack(live, candidate('Song (Live)', 'IU'))).toBe('exact');
	});

	it('길이 차이로 얼마나 믿을지 나눠요', () => {
		const track = wanted('Ditto', 'NewJeans', 186);
		expect(matchTrack(track, candidate('Ditto', 'NewJeans', 189))).toBe('exact');
		expect(matchTrack(track, candidate('Ditto', 'NewJeans', 194))).toBe('near');
		expect(matchTrack(track, candidate('Ditto', 'NewJeans', 197))).toBeNull();
		expect(matchTrack(track, candidate('Ditto', 'NewJeans', 0))).toBe('unknown');
	});

	it('한쪽만 로마자인 모르는 가수는 길이가 거의 같을 때만 통과해요', () => {
		expect(matchTrack(wanted('노래', '모르는가수'), candidate('노래', 'Unknown Singer', 201))).toBe('exact');
		expect(matchTrack(wanted('노래', '모르는가수'), candidate('노래', 'Unknown Singer', 203))).toBeNull();
	});
});

describe('titleMatches', () => {
	it('글자가 하나도 없는 제목은 맞추지 않아요', () => {
		expect(titleMatches('!!!', '???')).toBe(false);
	});
});
