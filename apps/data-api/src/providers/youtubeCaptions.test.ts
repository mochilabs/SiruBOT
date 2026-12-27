import { afterEach, describe, expect, it, vi } from 'vitest';
import { sharedCache } from '../utils/cache.ts';
import { outboundPool, ProxyUnavailableError } from '../utils/proxyPool.ts';
import {
	captionFailKey,
	fetchCaptionLyrics,
	guessSpokenLanguage,
	pairKoreanLines,
	pairEmbeddedKorean,
	parseCaptionLyrics,
	pickCaptionTracks
} from './youtubeCaptions.ts';

const track = (language_code: string, kind?: string) => ({ base_url: `https://x/${language_code}`, language_code, kind });

const captions = (texts: string[]) => JSON.stringify({ events: texts.map((utf8, i) => ({ tStartMs: i * 1000, segs: [{ utf8 }] })) });

const parseJson3Captions = (raw: string) => parseCaptionLyrics(raw).lines;

describe('parseCaptionLyrics lines', () => {
	it('keeps lyric lines in order and drops sound tags and note-only lines', () => {
		const raw = JSON.stringify({
			events: [
				{ tStartMs: 3000, dDurationMs: 1500, segs: [{ utf8: 'Never gonna' }, { utf8: ' give you up\n' }] },
				{ tStartMs: 1000, dDurationMs: 1000, segs: [{ utf8: '[Music]' }] },
				{ tStartMs: 2000, segs: [{ utf8: '♪' }] },
				{ tStartMs: 5000, dDurationMs: 1000, segs: [{ utf8: '♪ Never gonna let you down ♪' }] },
				{ tStartMs: 6000, segs: [] }
			]
		});
		expect(parseJson3Captions(raw)).toEqual([
			{ startMs: 3000, text: 'Never gonna give you up', endMs: 4500 },
			{ startMs: 5000, text: 'Never gonna let you down', endMs: 6000 }
		]);
	});

	it('trims symbols around a line but keeps brackets, quotes and punctuation that belong to the text', () => {
		const lines = parseJson3Captions(captions(['~ ♡ Hello world ♡ ~', '- "Quoted?" -', '★ (Whispers) hello ★', '… and then!']));
		expect(lines.map((l) => l.text)).toEqual(['Hello world', '"Quoted?"', '(Whispers) hello', 'and then!']);
	});

	it('drops lines that repeat the same thing over and over', () => {
		const lines = parseJson3Captions(
			captions([
				'yeah yeah yeah yeah yeah yeah yeah yeah',
				'아아아아아아아아',
				'ㅋㅋㅋㅋㅋㅋㅋㅋㅋ',
				'na na na na na na na na na na',
				'I love you I love you',
				'Real line'
			])
		);
		expect(lines.map((l) => l.text)).toEqual(['I love you I love you', 'Real line']);
	});

	it('collapses a line split into quick back-to-back pieces into one that lasts until the last piece ends', () => {
		const raw = JSON.stringify({
			events: [
				{ tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: 'Hold on' }] },
				{ tStartMs: 1000, dDurationMs: 1000, segs: [{ utf8: 'one by one' }] },
				{ tStartMs: 2000, dDurationMs: 1000, segs: [{ utf8: 'one by one' }] },
				{ tStartMs: 3000, dDurationMs: 1500, segs: [{ utf8: 'one by one' }] },
				{ tStartMs: 5000, dDurationMs: 1000, segs: [{ utf8: 'Hold on' }] }
			]
		});
		expect(parseJson3Captions(raw)).toEqual([
			{ startMs: 0, text: 'Hold on', endMs: 1000 },
			{ startMs: 1000, text: 'one by one', endMs: 4500 },
			{ startMs: 5000, text: 'Hold on', endMs: 6000 }
		]);
	});

	it('keeps a line sung again later as its own line instead of stretching the first one', () => {
		const raw = JSON.stringify({
			events: [
				{ tStartMs: 0, dDurationMs: 2500, segs: [{ utf8: 'one by one' }] },
				{ tStartMs: 2500, dDurationMs: 2500, segs: [{ utf8: 'one by one' }] },
				{ tStartMs: 5000, dDurationMs: 1000, segs: [{ utf8: '[Music]' }] },
				{ tStartMs: 30000, dDurationMs: 1000, segs: [{ utf8: 'one by one' }] }
			]
		});
		expect(parseJson3Captions(raw)).toEqual([
			{ startMs: 0, text: 'one by one', endMs: 2500 },
			{ startMs: 2500, text: 'one by one', endMs: 5000 },
			{ startMs: 30000, text: 'one by one', endMs: 31000 }
		]);
	});

	it('splits quick repeats when there is a gap between them', () => {
		const raw = JSON.stringify({
			events: [
				{ tStartMs: 0, dDurationMs: 500, segs: [{ utf8: 'Hey' }] },
				{ tStartMs: 1000, dDurationMs: 500, segs: [{ utf8: 'Hey' }] }
			]
		});
		expect(parseJson3Captions(raw).map((l) => l.startMs)).toEqual([0, 1000]);
	});

	it('only merges repeats without durations when they start close together', () => {
		const lines = parseJson3Captions(captions(['Go', 'Go', 'Stop']).replace(/"tStartMs":2000/, '"tStartMs":4000'));
		expect(lines.map((l) => l.startMs)).toEqual([0, 4000]);
		const spread = parseJson3Captions(JSON.stringify({ events: [0, 3000].map((tStartMs) => ({ tStartMs, segs: [{ utf8: 'Go' }] })) }));
		expect(spread.map((l) => l.startMs)).toEqual([0, 3000]);
	});

	it('returns an empty list for broken input', () => {
		expect(parseJson3Captions('not json')).toEqual([]);
		expect(parseJson3Captions('')).toEqual([]);
	});
});

describe('parseCaptionLyrics with several languages in one scene', () => {
	const ORIGINAL = ['夜の街を歩いた', '君の声が聞こえる', '明日も笑おう', '星が降る空'];
	const PHONETIC = ['요루노 마치오 아루이타', '키미노 코에가 키코에루', '아시타모 와라오오', '호시가 후루 소라'];
	const KOREAN = ['밤거리를 걸었어', '너의 목소리가 들려', '내일도 웃자', '별이 쏟아지는 하늘'];
	const byLine = Object.fromEntries(ORIGINAL.map((line, i) => [line, KOREAN[i]]));

	it('keeps the original line, drops the reading and returns the translation apart', () => {
		const { lines, koreanByLine } = parseCaptionLyrics(
			captions(ORIGINAL.map((line, i) => `\u200b ${line}\n${PHONETIC[i]}\n${KOREAN[i]}\u200b\u200b`))
		);
		expect(lines.map((line) => line.text)).toEqual(ORIGINAL);
		expect(koreanByLine).toEqual(byLine);
	});

	it('reads a translation without a reading, even when it takes two rows', () => {
		const { koreanByLine } = parseCaptionLyrics(captions(ORIGINAL.map((line, i) => `${line}\n${KOREAN[i]!.replace(' ', '\n')}`)));
		expect(koreanByLine).toEqual(byLine);
	});

	it('does not pass a reading off as a translation', () => {
		const { lines, koreanByLine } = parseCaptionLyrics(captions(ORIGINAL.map((line, i) => `${line}\n${PHONETIC[i]}`)));
		expect(lines.map((line) => line.text)).toEqual(ORIGINAL);
		expect(koreanByLine).toBeNull();
	});

	it('merges pieces of one line that differ only by invisible characters', () => {
		const raw = JSON.stringify({
			events: [
				{ tStartMs: 0, dDurationMs: 200, segs: [{ utf8: '\u200bHello' }] },
				{ tStartMs: 200, dDurationMs: 3000, segs: [{ utf8: 'Hello\u200b' }] }
			]
		});
		expect(parseCaptionLyrics(raw).lines).toEqual([{ startMs: 0, text: 'Hello', endMs: 3200 }]);
	});

	it('merges the fade-out pieces after a long line into it', () => {
		const raw = JSON.stringify({
			events: [
				[0, 67],
				[67, 4900],
				[67, 4900],
				[4967, 67],
				[5034, 67]
			].map(([tStartMs, dDurationMs]) => ({ tStartMs, dDurationMs, segs: [{ utf8: 'Hello' }] }))
		});
		expect(parseCaptionLyrics(raw).lines).toEqual([{ startMs: 0, text: 'Hello', endMs: 5101 }]);
	});

	it('leaves Korean lyrics with some English rows whole', () => {
		const { lines, koreanByLine } = parseCaptionLyrics(
			captions(['Oh my love\n너를 사랑해', '밤하늘 아래\n둘이서', '손을 잡고\n걸어가', '이 길을', '끝없이'])
		);
		expect(lines[0]!.text).toBe('Oh my love 너를 사랑해');
		expect(koreanByLine).toBeNull();
	});

	it('takes only the translation from a Korean track that repeats the original', () => {
		const korean = parseCaptionLyrics(captions(ORIGINAL.map((line, i) => `${line}\n${PHONETIC[i]}\n${KOREAN[i]}`)));
		expect(
			pairEmbeddedKorean(
				ORIGINAL.map((text, i) => ({ startMs: i * 1000, text })),
				korean
			)
		).toEqual(byLine);
	});
});

describe('pickCaptionTracks', () => {
	it('ignores auto-generated tracks', () => {
		expect(pickCaptionTracks([track('en', 'asr')])).toBeNull();
	});

	it('uses the spoken language track as the original and a Korean track as translation', () => {
		const picked = pickCaptionTracks([track('ko'), track('en'), track('en', 'asr'), track('ja')]);
		expect(picked?.original.language_code).toBe('en');
		expect(picked?.korean?.language_code).toBe('ko');
	});

	it('treats a Korean-only upload as the original', () => {
		const picked = pickCaptionTracks([track('ko'), track('ko', 'asr')]);
		expect(picked?.original.language_code).toBe('ko');
		expect(picked?.korean).toBeNull();
	});

	it('falls back to Korean, then English, when the spoken language track is missing', () => {
		const zutomayo = 'ずっと真夜中でいいのに。『袖のキルト』MV (ZUTOMAYO - QUILT)';
		const quilt = [track('zh-Hans'), track('zh-Hant'), track('en'), track('id'), track('ko')];
		expect(pickCaptionTracks(quilt, zutomayo)).toMatchObject({ original: { language_code: 'ko' }, korean: null });
		const noKorean = pickCaptionTracks([track('ar'), track('en'), track('ja', 'asr')]);
		expect(noKorean).toMatchObject({ original: { language_code: 'en' }, korean: null });
	});

	it('prefers the spoken language track over the fallbacks', () => {
		const picked = pickCaptionTracks([track('ar'), track('ko'), track('ja')], 'ずっと真夜中でいいのに。『残機』MV');
		expect(picked).toMatchObject({ original: { language_code: 'ja' }, korean: { language_code: 'ko' } });
	});

	it('uses the fallbacks when neither an auto-generated track nor the title tells the spoken language', () => {
		expect(pickCaptionTracks([track('zh-Hans'), track('en')], '残響散歌')?.original.language_code).toBe('en');
	});

	it('never uses other translations as the original', () => {
		expect(pickCaptionTracks([track('zh-Hans'), track('ar'), track('id')], 'ずっと真夜中でいいのに。『残機』MV')).toBeNull();
	});
});

describe('guessSpokenLanguage', () => {
	it('reads kana, hangul and Latin-only titles', () => {
		expect(guessSpokenLanguage('ZUTOMAYO『袖のキルト』')).toBe('ja');
		expect(guessSpokenLanguage('아이유 - 밤편지')).toBe('ko');
		expect(guessSpokenLanguage('Rick Astley - Never Gonna Give You Up (Official Video) 4K')).toBe('en');
		expect(guessSpokenLanguage('残響散歌')).toBeNull();
		expect(guessSpokenLanguage('عمرو دياب')).toBeNull();
		expect(guessSpokenLanguage(undefined)).toBeNull();
	});
});

describe('pairKoreanLines', () => {
	it('pairs by nearest start time within 1.5 seconds', () => {
		const original = [
			{ startMs: 1000, text: 'Hello', endMs: null },
			{ startMs: 5000, text: 'Goodbye', endMs: null }
		];
		const korean = [
			{ startMs: 1200, text: '안녕', endMs: null },
			{ startMs: 9000, text: '멀리 떨어진 줄', endMs: null }
		];
		expect(pairKoreanLines(original, korean)).toEqual({ Hello: '안녕' });
	});
});

describe('fetchCaptionLyrics', () => {
	afterEach(async () => {
		vi.restoreAllMocks();
		await sharedCache.disconnect();
	});

	it('skips videos that were blocked on every route recently', async () => {
		const run = vi.spyOn(outboundPool(), 'run');
		await sharedCache.set(captionFailKey('dQw4w9WgXcQ'), '1', 60);
		await expect(fetchCaptionLyrics('dQw4w9WgXcQ')).resolves.toEqual({ status: 'error' });
		expect(run).not.toHaveBeenCalled();
	});

	it('remembers a video for six hours when every route is blocked', async () => {
		vi.spyOn(outboundPool(), 'run').mockRejectedValue(new ProxyUnavailableError('captions', 'all routes cooling down'));
		const set = vi.spyOn(sharedCache, 'set');
		await expect(fetchCaptionLyrics('aaaaaaaaaaa')).resolves.toEqual({ status: 'error' });
		expect(set).toHaveBeenCalledWith(captionFailKey('aaaaaaaaaaa'), '1', 6 * 3600);
	});

	it('does not remember ordinary failures', async () => {
		vi.spyOn(outboundPool(), 'run').mockRejectedValue(new Error('parse failed'));
		const set = vi.spyOn(sharedCache, 'set');
		await expect(fetchCaptionLyrics('bbbbbbbbbbb')).resolves.toEqual({ status: 'error' });
		expect(set).not.toHaveBeenCalled();
	});

	it('reports none when the video has no uploader captions', async () => {
		vi.spyOn(outboundPool(), 'run').mockResolvedValue(null);
		await expect(fetchCaptionLyrics('ccccccccccc')).resolves.toEqual({ status: 'none' });
	});

	it('rejects malformed ids without any lookup', async () => {
		const run = vi.spyOn(outboundPool(), 'run');
		await expect(fetchCaptionLyrics('bad id')).resolves.toEqual({ status: 'none' });
		expect(run).not.toHaveBeenCalled();
	});
});
