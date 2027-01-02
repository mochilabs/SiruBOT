import type { MusicChartEntry } from './charts.js';
import { normalizeMetadata } from './trackIdentity.js';

export type ChartSong = Pick<MusicChartEntry, 'title' | 'artist' | 'artworkUrl'>;

export interface ChartCandidate {
	info: { title: string; author: string; duration: number; isStream: boolean };
}

const MIN_DURATION_MS = 60_000;
const MAX_DURATION_MS = 10 * 60_000;

/** 차트 곡 대신 자주 걸리는 다른 영상들이에요. 차트 제목에 같은 말이 있으면 거르지 않아요. */
const OTHER_VERSIONS = [
	/\bcover(?:ed)?\b|커버|원곡\s*[:：]|미리\s*불러/iu,
	/\bkaraoke\b|노래방|\bmr\b|\binst(?:rumental)?\b|반주/iu,
	/\blive\b|라이브|직캠|\bfancam\b|콘서트/iu,
	/\bsped up\b|\bslowed\b|\bnightcore\b|\bremix\b|리믹스/iu,
	/1\s*시간|\b1\s*hours?\b|\bloop\b|반복\s*재생|모음|플레이리스트|\bplaylist\b/iu,
	/\breaction\b|리액션|\bteaser\b|티저|\btrailer\b|예고|\bdance practice\b|안무|\bmirror(?:ed)?\b|거울\s*모드|공부하기/iu
];

const compact = (text: string) => normalizeMetadata(text).replaceAll(' ', '');

/** "아일릿(ILLIT)"처럼 괄호로 함께 적은 표기를 각각 하나의 이름으로 봐요. */
function nameForms(text: string): string[] {
	return text
		.split(/[()[\],&]/u)
		.map(compact)
		.filter((form) => form.length > 0);
}

/** 괄호 안이 다른 제목이 아니라 참여자나 버전 설명인 경우예요. */
const NOT_A_TITLE = /^(?:feat|ft|prod|narr|with|from|by)\b|\b(?:ver|version|remix|mix|edit|inst|live|ost)\b|버전|라이브|리믹스/iu;
const MIN_ALTERNATE_LENGTH = 4;

/** "연애의 조건 (Love Options)"처럼 두 제목을 함께 적은 곡은 둘 중 하나만 맞아도 돼요. */
function titleForms(title: string): string[] {
	const main = compact(title.replace(/\s*[([].*$/u, '')) || compact(title);
	const alternates = [...title.matchAll(/[([]([^()[\]]+)[)\]]/gu)]
		.map((match) => match[1]!.trim())
		.filter((text) => !NOT_A_TITLE.test(text))
		.map(compact)
		.filter((form) => form.length >= MIN_ALTERNATE_LENGTH);
	return [main, ...alternates];
}

/** 방송 무대는 소리와 편곡이 음원과 달라서, 다른 후보가 없을 때만 써요. */
const STAGE =
	/방송|무대|음악중심|뮤직뱅크|뮤뱅|인기가요|엠카운트다운|가요대(?:전|제전|축제)|스케치북|시즌즈|불후의|리무진서비스|흠뻑쇼|페스티벌|콘서트|최초\s*공개|선공개|\b(?:kbs|mbc|sbs|mnet|mama|inkigayo|cdtv|tbs|encore|broadcast|show|stage|festival|concert|tour|perform|performs|awards|showcase)\b/iu;
const OFFICIAL_AUDIO = /\bofficial\s+(?:audio|lyric\s+video)\b/iu;
const LYRICS = /\blyrics?\b|가사/iu;
const MUSIC_VIDEO = /\bm\/?v\b|\bmusic\s+video\b|\bofficial\s+video\b/iu;
const OTHER_VIDEO = /performance|special\s+(?:clip|video)|퍼포먼스|스페셜|\d+\s*주년|\d+년\s*만에|\b(?:english|japanese|chinese|korean)\s+ver/iu;
/** "01." 같은 곡 번호 정도는 곡 이름만 적은 것으로 봐요. */
const MAX_EXTRA_CHARACTERS = 2;

function namesOnlyTheSong(videoTitle: string, names: readonly string[]): boolean {
	const rest = names.toSorted((a, b) => b.length - a.length).reduce((text, name) => text.replaceAll(name, ''), compact(videoTitle));
	return rest.length <= MAX_EXTRA_CHARACTERS;
}

/** 낮을수록 차트의 음원에 가까워요. 같으면 유튜브가 준 순서를 따라요. */
function distanceFromRecording({ info }: ChartCandidate, song: string, titles: readonly string[], artists: readonly string[]): number {
	const has = (pattern: RegExp) => pattern.test(info.title) && !pattern.test(song);
	if (has(STAGE)) return 5;
	if (has(OTHER_VIDEO)) return 4;
	const author = compact(info.author);
	const byArtist = artists.some((artist) => author.includes(artist));
	if (has(OFFICIAL_AUDIO) || (byArtist && namesOnlyTheSong(info.title, [...titles, ...artists]))) return 0;
	if (has(LYRICS)) return 1;
	return has(MUSIC_VIDEO) ? 2 : 3;
}

export function pickChartTrack<T extends ChartCandidate>(entry: ChartSong, candidates: readonly T[]): T | undefined {
	const titles = titleForms(entry.title);
	const artists = nameForms(entry.artist);
	const song = `${entry.title} ${entry.artist}`;
	const unwanted = OTHER_VERSIONS.filter((pattern) => !pattern.test(song));
	return candidates
		.filter(({ info }) => {
			if (info.isStream || info.duration < MIN_DURATION_MS || info.duration > MAX_DURATION_MS) return false;
			if (unwanted.some((pattern) => pattern.test(info.title))) return false;
			const text = compact(`${info.title} ${info.author}`);
			return titles.some((title) => text.includes(title)) && artists.some((artist) => text.includes(artist));
		})
		.map((track) => ({ track, distance: distanceFromRecording(track, song, titles, artists) }))
		.sort((a, b) => a.distance - b.distance)[0]?.track;
}

/** 콜론과 역슬래시가 있으면 lavalink-client가 검색어 앞부분을 소스 이름으로 읽어요. */
export const chartSearchQuery = ({ title, artist }: ChartSong): string => `${artist} ${title}`.replace(/[:\\/]/g, ' ').replace(/\s+/g, ' ');

/** 멜론과 지니가 같은 곡을 띄어쓰기만 다르게 적어도 같은 열쇠가 나와요. */
export const chartSongKey = ({ title, artist }: ChartSong): string => `${compact(artist)}|${compact(title)}`;
