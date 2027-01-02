import { describe, expect, it } from 'vitest';
import { isLongVideo, splitNames } from './trackNames.ts';

const youtube = (title: string, author = '채널') => splitNames({ title, author, sourceName: 'youtube' });
type Case = [title: string, author: string, song: string, artist: string | null];

const expectAll = (cases: Case[]) => {
	for (const [title, author, song, artist] of cases) expect(youtube(title, author), title).toEqual({ title: song, artist });
};

describe('splitNames', () => {
	it('가수와 곡명이 구분 기호로 나뉜 제목', () => {
		expectAll([
			["Queen - Don't Stop Me Now (Official Video)", 'Queen Official', "Don't Stop Me Now", 'Queen'],
			['윤하(YOUNHA) - 염라 M/V', 'YOUNHA OFFICIAL', '염라', '윤하(YOUNHA)'],
			['米津玄師　－　Lemon　(Official Video)', '米津玄師', 'Lemon', '米津玄師'],
			['[MV] 10cm _ Perfect (Love Playlist3(연애플레이리스트3) Part.1)', '1theK (원더케이)', 'Perfect', '10cm'],
			['Tic! Tac! Toe! by TAK x Corbin', 'DJMAX ARCHIVE', 'Tic! Tac! Toe!', 'TAK x Corbin']
		]);
	});

	it('"곡명 - 음성 합성 이름"은 뒤집어 읽지 않아요', () => {
		expectAll([
			['イガク - 重音テト', '原口沙輔', 'イガク', '原口沙輔'],
			['イガク / Kasane Teto', '原口沙輔', 'イガク', '原口沙輔'],
			['イガク - Kasane Teto', '原口沙輔', 'イガク', '原口沙輔'],
			['LISA - FLOWER', '채널', 'FLOWER', 'LISA']
		]);
	});

	it('따옴표 안이 곡명인 제목', () => {
		expectAll([
			[
				'ずっと真夜中でいいのに。『ミラーチューン』MV (ZUTOMAYO - MIRROR TUNE)',
				'ずっと真夜中でいいのに。 ZUTOMAYO',
				'ミラーチューン',
				'ずっと真夜中でいいのに。'
			],
			["EXO-K 엑소케이 '중독(Overdose)' MV", 'SMTOWN', '중독(Overdose)', 'EXO-K 엑소케이'],
			["Red Velvet - IRENE & SEULGI 'Monster' MV", 'SMTOWN', 'Monster', 'Red Velvet - IRENE & SEULGI'],
			['羊文学 "1999" (Official Music Video)', '羊文学', '1999', '羊文学']
		]);
	});

	it('작품 이름을 곡명으로 고르지 않아요', () => {
		expectAll([
			[
				'TVアニメ「ダンダダン」第2期オープニング映像｜アイナ・ジ・エンド「革命道中」',
				'MBS Animation 公式チャンネル',
				'革命道中',
				'アイナ・ジ・エンド'
			],
			['LiSA - 紅蓮華 (アニメ「鬼滅の刃」OP)', 'LiSA Official', '紅蓮華', 'LiSA'],
			[
				'BAND-MAID / Ready to Rock (Official Music Video)  TVアニメ「ロックは淑女の嗜みでして」オープニングテーマソング',
				'BAND-MAID',
				'Ready to Rock',
				'BAND-MAID'
			]
		]);
	});

	it('앞에 적은 작품 이름과 op, ed를 가수로 보지 않아요', () => {
		expectAll([
			[
				'[한글자막] 학생회에도 구멍은 있다! op Full - 바람 속에서는 달릴 수밖에 없어! (Run, Anyway.) / 삼월의 판타시아',
				'자막 채널',
				'바람 속에서는 달릴 수밖에 없어! (Run, Anyway.)',
				'삼월의 판타시아'
			],
			['최애의 아이 OP - YOASOBI - 아이돌 [가사/해석]', '번역 채널', '아이돌', 'YOASOBI'],
			['장송의 프리렌 엔딩 Full ver. - Anytime Anywhere / milet [한글자막]', '번역 채널', 'Anytime Anywhere', 'milet'],
			['Uncle Ed - Blue Song', 'Uncle Ed', 'Blue Song', 'Uncle Ed']
		]);
	});

	it('"곡명 / 가수"와 커버는 부른 사람을 가수로 봐요', () => {
		expectAll([
			['IRIS OUT - 米津玄師 / AZKi (Cover)', 'AZKi Channel', 'IRIS OUT', 'AZKi'],
			['セレナーデ / なとり (Covered by 夢追翔)【歌ってみた/にじさんじ】', '夢追翔のJUKE BOX', 'セレナーデ', '夢追翔'],
			['【COVER】Over and Out - Twelve Foot Ninja | Apricot x @GavisBettel', 'Apricot (Froot)', 'Over and Out', 'Apricot x @GavisBettel'],
			['코레사와 - 담배(타바코) / cover', '히쿠스 ficus', '담배(타바코)', '히쿠스 ficus'],
			['縛れると思うなよ / 初音ミク 重音テトSV 【 VOCALOID Original Song MV 】', 'MAMIZU', '縛れると思うなよ', 'MAMIZU'],
			['봄날 - BTS', 'BTS', '봄날', 'BTS']
		]);
	});

	it('자막을 붙여 올린 채널은 가수로 보지 않아요', () => {
		expectAll([
			[
				'처음 뵙겠습니다, 음악 씨☀️: 요아소비 - 러브레터(ラブレター) [가사/발음/한글 자막/해석]',
				'한본어 하는 고양이',
				'러브레터(ラブレター)',
				'요아소비'
			],
			[
				'❌부끄러울 정도로 살았으니까 비웃지 말아 줘 // 요네즈 켄시(米津玄師) - ナンバーナイン(넘버 나인) [가사/발음/해석]',
				'번역채널 현준',
				'ナンバーナイン(넘버 나인)',
				'요네즈 켄시(米津玄師)'
			],
			['[한글자막] 吉澤嘉代子 - 月曜日戦争🤜요시자와 카요코 - 월요일 전쟁 (가사,발음,번역)', 'ミカヅキ 미카즈키', '月曜日戦争', '吉澤嘉代子'],
			['夜に駆ける [가사/해석]', '노래 번역하는 고양이', '夜に駆ける', null]
		]);
	});

	it('점 세 개 뒤의 설명은 빼요', () => {
		expectAll([
			['Warak - 끝까지 걸어가고 싶어 (Feat. 앤씨아) ··· 트릭컬 오프닝 Full Ver.', 'Warak', '끝까지 걸어가고 싶어 (Feat. 앤씨아)', 'Warak']
		]);
	});

	it('라이브 방송과 레이블 채널 이름은 가수가 아니에요', () => {
		expectAll([
			['ずっと真夜中でいいのに。 - 秒針を噛む  / THE FIRST TAKE', 'THE FIRST TAKE', '秒針を噛む', 'ずっと真夜中でいいのに。'],
			['[세로라이브] 샘김 (SAM KIM) - Make up (Feat. Crush)', '딩고 뮤직 / dingo music', 'Make up (Feat. Crush)', '샘김 (SAM KIM)']
		]);
	});

	it('곡명의 일부인 기호와 버전 정보는 남겨요', () => {
		expectAll([
			['Sugar&Co. - tape\u200b/\u200bstop\u200b/\u200bnight', 'Sugar&Co. Official', 'tape/stop/night', 'Sugar&Co.'],
			["Hebi - '하강기류' Demo (UmYull Ver.)", '음율 UmYull', '하강기류 (UmYull Ver.)', '음율 UmYull'],
			['Artist - Song (Live) (Official Video)', 'Artist', 'Song (Live)', 'Artist'],
			['The Chainsmokers - #SELFIE (Official Music Video)', 'DimMakRecords', '#SELFIE', 'The Chainsmokers']
		]);
	});

	it('나눌 수 없으면 제목을 그대로 두고 채널을 가수로 봐요', () => {
		expectAll([
			['Paper Lanterns', 'Les Neons', 'Paper Lanterns', 'Les Neons'],
			['Official Music Video', '밴드', 'Official Music Video', '밴드'],
			['★★★ --- !!!', '밴드', '★★★ --- !!!', '밴드'],
			['[PLAYLIST] 노동요 모음 | 1시간', '플리', '[PLAYLIST] 노동요 모음 | 1시간', '플리']
		]);
	});

	it('20분이 넘는 영상과 라이브는 나누지 않고 원래 제목을 써요', () => {
		const title = 'Lofi Hip Hop Mix - Beats to Relax/Study to [24/7]';
		const video = { title, author: 'Lofi Girl', sourceName: 'youtube' };
		const whole = { title, artist: 'Lofi Girl' };
		expect(splitNames({ ...video, duration: 3 * 60 * 60_000 })).toEqual(whole);
		expect(splitNames({ ...video, duration: 0, isStream: true })).toEqual(whole);
		expect(isLongVideo({ duration: 20 * 60_000 })).toBe(false);
		expect(isLongVideo({ duration: 20 * 60_000 + 1 })).toBe(true);
	});

	it('제목이 길어도 영상이 짧으면 가수를 나눠요', () => {
		const title = 'YAO - ありふれた世界の果てに (feat. Awich, CHICO CARLITO, ONE OK ROCK & Paledusk) [Official Music Video]';
		expect(splitNames({ title, author: 'YAO', sourceName: 'youtube', duration: 11 * 60_000 })).toEqual({
			title: 'ありふれた世界の果てに (feat. Awich, CHICO CARLITO, ONE OK ROCK & Paledusk)',
			artist: 'YAO'
		});
	});

	it('다른 서비스와 유튜브 Topic 채널은 이미 나뉘어 있어서 건드리지 않아요', () => {
		const title = 'Song - Remastered 2011';
		expect(splitNames({ title, author: 'Artist', sourceName: 'spotify' })).toEqual({ title, artist: 'Artist' });
		expect(youtube(title, 'SCH - Topic')).toEqual({ title, artist: 'SCH' });
	});

	it('이상한 제목에도 멈추거나 느려지지 않아요', () => {
		const hostile = [
			'official '.repeat(30) + 'x',
			'('.repeat(200),
			'「'.repeat(100) + '」'.repeat(100),
			' - '.repeat(80),
			"'a' ".repeat(60),
			'cover by '.repeat(25),
			'\uE000\uE001 - \uE0FF',
			'가사/'.repeat(50) + '!',
			'',
			' ',
			'mv'.repeat(100),
			'🎵'.repeat(90)
		];
		const started = performance.now();
		for (const title of hostile) for (const author of ['', '채널', title]) expect(typeof youtube(title, author).title).toBe('string');
		expect(performance.now() - started).toBeLessThan(2_000);
	});
});
