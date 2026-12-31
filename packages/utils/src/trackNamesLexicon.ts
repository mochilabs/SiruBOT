/** 곡명도 가수도 아닌 말이에요. 괄호 안이 이 말로만 돼 있으면 지우고, 제목 끝에 붙어 있어도 떼어요. */
const NOISE_TERMS = [
	'(?:the\\s+)?official',
	'original',
	'music\\s*video',
	'lyrics?\\s*video',
	'performance\\s*(?:video|ver(?:sion|\\.)?)?',
	'special\\s*(?:video|clip)',
	'live\\s*(?:video|clip|stage)',
	'track\\s*video',
	'animated?\\s*video',
	'visuali[sz]er',
	'm\\s*\\/?\\s*v',
	'p\\s*\\/?\\s*v',
	'audio',
	'video',
	'clip',
	'lyrics?',
	'teaser',
	'trailer',
	'full\\s*(?:ver(?:sion|\\.)?|album|song)?',
	'short\\s*ver(?:sion|\\.)?',
	'dance\\s*(?:practice|ver\\.?)',
	'video\\s*(?:oficial|officiel|ufficiale)',
	'videoclip(?:\\s*(?:oficial|ufficiale))?',
	'clip\\s*officiel',
	'offizielles',
	'oficial',
	'ufficiale',
	'officiel',
	'hd',
	'hq',
	'uhd',
	'4k',
	'8k',
	'2k',
	'\\d{3,4}p',
	'60\\s*fps',
	'hi-?res',
	'remaster(?:ed)?(?=\\s*(?:hd|4k|video))',
	'upgrade',
	'color\\s*coded',
	'eng(?:lish)?\\s*sub(?:s|title[sd]?)?',
	'(?:kor|jp|jpn)\\s*sub',
	'sub(?:s|title[sd]?|bed)?',
	'cc',
	'with',
	'romanized',
	'han|rom|eng|kan|kor|jpn',
	'korean',
	'explicit',
	'clean',
	'free',
	'download',
	'new',
	'out\\s*now',
	'premiere',
	'karaoke',
	'nightcore',
	'speed\\s*up',
	'sped\\s*up',
	'뮤직\\s*비디오',
	'뮤비',
	'공식',
	'오피셜',
	'음원',
	'가사(?:\\s*(?:해석|번역|첨부|영상))?',
	'한글\\s*(?:가사|자막|발음|번역|해석)?',
	'(?:자막|발음|독음|해석|번역|한국어|일본어|한일|노래|음악|영상|고음질|추천)',
	'세로\\s*라이브',
	'킬링\\s*보이스',
	'이슬\\s*라이브\\d?',
	'잇츠\\s*라이브',
	'딩고(?:\\s*뮤직)?',
	'dingo(?:\\s*music)?',
	'sero\\s*live',
	'killing\\s*voice',
	"it['’]?s\\s*(?:k-?pop\\s*)?live",
	'band\\s*live(?:\\s*concert)?',
	'オリジナル(?:曲|楽曲|ソング|mv|pv)?',
	'公式',
	'歌詞(?:付き|翻訳)?',
	'字幕',
	'歌ってみた',
	'弾いてみた',
	'踊ってみた',
	'弾き語り',
	'ボカロ(?:曲|\\d+人)?',
	'vocaloid',
	'フル',
	'高音質',
	'期間限定(?:公開)?',
	'楽曲',
	'ホロライブ',
	'hololive(?:\\s*(?:en|id|jp))?',
	'にじさんじ',
	'nijisanji',
	'新曲',
	'映像',
	'動画',
	'試聴(?:動画)?',
	'アニメーション',
	'先行(?:配信|公開)',
	'特別',
	'本人',
	'中文字幕',
	'動態歌詞',
	'官方',
	'cover(?:ed)?',
	'커버(?:곡)?',
	'カバー',
	'3d',
	'song',
	'ver\\.?',
	'version',
	'(?:19|20)\\d{2}(?:[./-]\\d{1,2}){0,2}',
	'\\d{6}'
].join('|');
const GLUE = '[\\s\\p{P}\\p{S}]*';
const LETTER_BEFORE = '(?<![\\p{Script=Latin}\\p{N}])';
const LETTER_AFTER = '(?![\\p{Script=Latin}\\p{N}])';

export const NOISE_ONLY = new RegExp(`^${GLUE}(?:${LETTER_BEFORE}(?:${NOISE_TERMS})${LETTER_AFTER}${GLUE})+$`, 'iu');
/** 끝에 붙은 "Official Music Video", "가사/해석"이에요. ver, live처럼 곡명일 수도 있는 말은 괄호 안에서만 지워요. */
const TAIL_TERMS =
	'video(?:clip)?\\s*(?:oficial|ufficiale|officiel)|clip\\s*officiel|アニメーション(?:mv|pv)|(?:the\\s+)?(?:official|original)\\s*(?:hd\\s*|4k\\s*|music\\s*|lyrics?\\s*|audio\\s*|performance\\s*|animated\\s*)*(?:video|audio|visuali[sz]er|m\\s*\\/?\\s*v|clip|song|track)|(?:music|lyrics?|performance|special|live)\\s*(?:video|clip)|(?:official\\s*)?(?:m\\s*\\/?\\s*v|p\\s*\\/?\\s*v)|official|visuali[sz]er|lyrics|teaser|audio|hd|hq|4k|뮤직\\s*비디오|뮤비|한글\\s*(?:가사|자막|발음|번역)|가사|자막|해석|세로\\s*라이브|sero\\s*live|band\\s*live|歌ってみた|歌詞|オリジナル(?:曲|楽曲|mv)|(?:official|公式)\\s*(?:mv|video)?|cover|커버|カバー';
export const NOISE_TAIL = new RegExp(
	`(?<=[^\\s])(?:\\s+|(?<=[\\uE000-\\uE0FF\\p{Script=Hangul}\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}])|\\s*[-–—_/:,]\\s*)(?:${TAIL_TERMS})${LETTER_AFTER}[\\s\\p{P}\\p{S}]*$`,
	'iu'
);
export const NOISE_HEAD = new RegExp(
	`^${GLUE}(?:(?:official\\s*)?(?:m\\s*\\/?\\s*v|p\\s*\\/?\\s*v)|nightcore|music\\s*video|뮤비|歌ってみた)${LETTER_AFTER}[\\s\\p{P}]*(?=\\S)`,
	'iu'
);
/** "곡명 Music Video (영어 제목) 설명"처럼 뒤가 모두 설명일 때, 이 말부터 끝까지예요. */
export const NOISE_TO_END =
	/(?<=\S)\s+(?:official\s+)?(?:music\s*video|lyrics?\s*video|official\s*(?:video|audio)|m\s*\/\s*v|mv|band\s*live)(?![\p{L}\p{N}]).*$/iu;

/** 괄호 안에 하나만 있어도 통째로 설명인 말이에요. */
export const NOISE_GROUP =
	/歌ってみた|弾いてみた|ホロライブ|hololive|にじさんじ|nijisanji|オリジナル|노래\s*방|가사|자막|발음|해석|번역|字幕|歌詞|翻訳|잇츠\s*라이브|세로\s*라이브|kpop\s*live|lyrics?|official|music\s*video|(?<![\p{L}\p{N}])(?:m\/?v|pv)(?![\p{L}\p{N}])|vocaloid|ボカロ|prod\.|#|free\s*download|out\s*now|sub(?:title|bed)|performance/iu;
/** 주제가라는 설명이라 작품 이름만 들어 있어요. */
export const TIE_IN =
	/(?<![\p{Script=Latin}])ost(?![\p{Script=Latin}])|soundtrack|主題歌|オープニング|エンディング|挿入歌|テーマ(?:曲|ソング)?|アニメ|映画|ドラマ|劇場版|cmソング|드라마|영화|애니|주제가|part\.?\s*\d+$|^from\s|opening|ending\s*theme|(?<![\p{Script=Latin}])(?:op|ed)\d*(?![\p{Script=Latin}])/iu;
/** 곡명 뒤에 붙은 'TVアニメ「작품」オープニング…'이에요. 작품 이름은 자리표 한 글자로 바뀌어 있어요. */
export const TIE_TAIL = /(?<=\S)\s*(?:tv)?\s*(?:アニメ|映画|ドラマ|劇場版)\s*[\uE000-\uE0FF].*$/iu;
/** "작품 이름 op Full - 곡명 / 가수"의 앞부분이에요. 사람 이름 Ed와 헷갈리지 않게 op와 ed는 대소문자를 섞지 않은 것만 봐요. */
export const TIE_HEAD =
	/^\s*\S.*?[\s\uE000-\uE0FF](?:(?:op|OP|ed|ED)|오프닝|엔딩|주제가)\s*\d*\s*(?:(?:[Ff]ull|FULL|풀|TV|tv|[Ss]ize|사이즈|[Vv]er\.?|버전)\s*)*[-–—|:]\s+(?=\S)/u;
export const TIE_BEFORE = /(?:アニメ|映画|ドラマ|劇場版|番組|ゲーム|드라마|영화|애니(?:메이션)?|시리즈)\s*$/u;
export const TIE_AFTER =
	/^\s*(?:第?\s*[\d０-９一二三]+\s*(?:期|クール|話)|ノンクレジット|オープニング|エンディング|主題歌|挿入歌|テーマ|より|ost(?![\p{Script=Latin}])|(?:op|ed)(?![\p{Script=Latin}])|cm|の?(?:op|ed)曲)/iu;
export const TIE_TEXT =
	/^.*(?:オープニング|エンディング|ノンクレジット|主題歌|挿入歌|テーマ|(?<![\p{Script=Latin}])(?:op|ed)(?![\p{Script=Latin}]))(?:ムービー|映像|テーマ|主題歌|曲|ソング)*\s*[:：]?/iu;

export const FEAT = /(?<![\p{L}\p{N}])(?:feat|ft|featuring)(?![\p{L}])\.?\s*|(?<![\p{L}])(?:うた|唄|歌|vocal|vo)\s*[:：.]\s*/iu;
export const COVER = /(?<![\p{Script=Latin}])cover(?:ed)?(?![\p{Script=Latin}])|歌ってみた|커버|カバー|弾き語り/iu;
export const COVER_BY = /(?<![\p{Script=Latin}])(?:covered|coverd|cover)\s*(?:by|\.)\s*[:：]?\s*(.+)$/iu;
export const VERSION =
	/(?<![\p{L}\p{N}])(?:ver\.?|version|remix|mix|acoustic|inst(?:rumental|\.)?|live|remaster(?:ed)?|edit|demo|reprise|sped\s*up|speed(?:\s*|-)up|slowed)(?![\p{L}])|リミックス|버전/iu;
/** "(음율 Ver.)"처럼 누가 부른 버전인지 적은 괄호예요. */
export const VERSION_BY = /^(.+?)\s*(?:ver\.?|version|버전)$/iu;
/** 노래 뒤에 붙는 라이브 방송 이름이라 가수가 아니에요. */
export const SHOW =
	/^(?:from\s+)?(?:the\s+)?first\s*take$|^(?:it['’]?s\s*live|dingo\s*music|딩고\s*뮤직|세로\s*라이브|sero\s*live|kexp|colors(?:\s*show)?|live|stone\s*music.*|1thek.*)$/iu;

export const COLLECTION =
	/play\s*-?\s*list|플레이\s*리스트|플리(?![\p{L}])|노래\s*모음|모음(?:집|\.zip)?|메들리|medley|メドレー|作業用|作業(?:bgm|用)|노동요|ランキング|full\s*album|전곡|mix\s*vol|(?<![\p{L}])bgm(?![\p{L}])|all\s+(?:battle\s+)?themes|(?:\d+\s*(?:hours?|시간|時間))|top\s*\d{2,}|팝송\s*\d+곡/iu;

/** 가수가 아니라 노래를 모아 올리는 채널이에요. */
export const AGGREGATOR =
	/가사|자막|번역|해석|발음|플레이리스트|플리|노래방|뮤직(?:플레이어)?|음악|팝송|lyrics?|playlist|music|records?|labels?|entertainment|nightcore|karaoke|sub(?:s|title)|animation|アニメ|チャンネル公式|animelody|ost|archive|smtown|1thek|원더케이|dingo|딩고|it['’]s\s*live|the\s*first\s*take|starship|jyp|yg\s|hybe|cube|fncent|avex|mix(?:es)?$|topic/iu;
export const CHANNEL_SUFFIX =
	/\s*[-–—]?\s*(?:vevo|official(?:\s*(?:youtube|artist|music))?(?:\s*channel)?|channel|(?<=\s)(?:ch\.?|tv)|채널|公式(?:チャンネル)?|オフィシャル|ちゃんねる|チャンネル|공식(?:\s*채널)?|오피셜)\s*$/iu;

/** 노래를 부른 사람이 아니라 음성 합성 프로그램이라, 만든 사람을 가수로 보여줘요. */
export const VOICE_SYNTH =
	/^(?:[\s\p{P}\p{S}xX]|初音ミク|重音テト|鏡音(?:リン|レン)|巡音ルカ|可不|星界|裏命|狐子|羽累|音街ウナ|神威がくぽ|がくぽ|東北きりたん|小春六花|知声|ずんだもん|歌愛ユキ|結月ゆかり|紲星あかり|足立レイ|ナースロボ_?タイプt|v\s*flower|flower|gumi|kaito|meiko|ia|kafu|hatsune\s*miku|kasane\s*teto|miku|teto|하츠네\s*미쿠|미쿠|카사네\s*테토|테토|카후|오토마치\s*우나|sv2?|ai)+$/iu;
/** flower, ai처럼 곡명으로도 쓰는 영문 이름은 빼고 봐요. */
export const namesVoiceSynth = (name: string): boolean =>
	VOICE_SYNTH.test(name) && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|hatsune|kasane/iu.test(name);
export const FIRST_TAKE_TAIL = /\s*[-–(（]\s*from\s+the\s+first\s+take\s*[)）]?\s*$/iu;
export const RELEASE = /\s+(?:\d+(?:st|nd|rd|th)|debut|new|digital)\s+(?:mini\s*|full\s*)?(?:single|album|ep)\s*$/iu;
export const NIGHTCORE = /nightcore/iu;
/** 남의 노래에 자막이나 해석을 붙여 올린 영상이라, 올린 사람은 가수가 아니에요. */
export const SUBTITLED =
	/한글\s*(?:가사|자막|발음|번역)|가사\s*(?:[/,|&]|해석|번역)|(?:해석|번역|독음|발음)\s*(?:[/,|)\]】]|$)|歌詞\s*(?:翻訳|付き)|日本語字幕|(?:kor|eng|jpn?)\s*sub|color\s*coded|lyrics?\s*(?:han|rom|eng)/iu;
