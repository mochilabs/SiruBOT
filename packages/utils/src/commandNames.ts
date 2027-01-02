/** 등록하는 슬래시 명령의 영어 이름과 한국어 이름이에요. 등록과 안내 문구가 모두 이 표를 읽어요. */
export const COMMAND_NAMES = {
	play: '재생',
	music: '음악',
	nowplaying: '현재곡',
	skip: '건너뛰기',
	stop: '정지',
	pause: '일시정지',
	previous: '이전곡',
	seek: '시간이동',
	volume: '볼륨',
	repeat: '반복',
	filter: '필터',
	lyrics: '가사',
	queue: '대기열',
	playlist: '플레이리스트',
	chart: '차트',
	say: '말하기',
	tts: 'tts',
	profile: '프로필',
	checkin: '출석',
	horoscope: '운세',
	game: '게임',
	weather: '날씨',
	delivery: '택배',
	emojimaker: '이모지만들기',
	help: '도움말',
	ping: '핑',
	debug: '디버그',
	privacy: '개인정보',
	settings: '설정',
	giveaway: '나눔',
	announce: '공지',
	purge: '청소',
	dev: '개발'
} as const;

export type CommandName = keyof typeof COMMAND_NAMES;

/** 오른쪽 클릭 메뉴 이름이에요. */
export const CONTEXT_MENU_NAMES = {
	'Play This': '이 노래 재생',
	'Read Aloud': '소리 내어 읽기',
	'View Profile': '프로필 보기'
} as const;
