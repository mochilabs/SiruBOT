import { MUSIC_CHART_IDS } from '@sirubot/utils/charts';
import { SPATIAL_LEVEL_IDS, SPATIAL_SOUND_IDS } from '@sirubot/utils/audioFilters';
import { REPEAT_MODES } from '@sirubot/utils/guildSettingsContract';
import { defineCustomId, field } from '../../../lib/customId.ts';

/** 플레이어의 더 보기에서 여는 화면이에요. */
export const PLAYER_SCREENS = ['lyrics', 'playlist', 'save', 'recommend', 'recent', 'filter', 'volume', 'seek'] as const;
export type PlayerScreen = (typeof PLAYER_SCREENS)[number];

export const controllerId = defineCustomId({
	namespace: 'controller',
	version: 1,
	actions: {
		prev: {},
		pause: {},
		resume: {},
		next: {},
		stop: {},
		repeat: { mode: field.oneOf(REPEAT_MODES) },
		// 이전/다음 챕터 버튼. 지금은 chapterPick 셀렉트를 그리고, 배포 전에 떠 있던 컨트롤러 버튼을 위해 디코드만 남겨요.
		chapter: { direction: field.oneOf(['prev', 'next'] as const) },
		chapterPick: {},
		// 챕터 메뉴를 따로 열던 버튼이에요. 배포 전에 떠 있던 카드에서만 눌러요.
		chapterMenu: {},
		volume: { direction: field.oneOf(['up', 'down'] as const) },
		shuffle: {},
		undoShuffle: {},
		autoplay: {},
		favorite: {},
		queueView: {},
		queuePage: { page: field.uint({ maxDigits: 4 }) },
		queuePageOpen: {},
		queuePageForm: {},
		queuePageNumber: {},
		queuePick: {},
		voiceServer: {},
		more: {},
		morePick: { choice: field.oneOf([...PLAYER_SCREENS, 'shuffle', 'repeat', 'autoplay', 'liveLyrics'] as const) },
		seekForm: {},
		seekTime: {},
		volumeForm: {},
		volumeMusic: {},
		volumeTts: {},
		volumeDuck: {},
		lyricsForm: {},
		lyricsQuery: {}
	}
});

export const panelId = defineCustomId({
	namespace: 'panel',
	version: 1,
	actions: {
		recent: {},
		playlist: {}
	}
});

export const recommendId = defineCustomId({
	namespace: 'recommend',
	version: 1,
	actions: { pick: {}, all: {}, more: {} }
});

export const trackSaveId = defineCustomId({
	namespace: 'track-save',
	version: 1,
	actions: { pick: {}, create: {}, other: {} }
});

export const filterId = defineCustomId({
	namespace: 'filter',
	version: 1,
	actions: { select: {}, eq: {}, userEq: { owner: field.snowflake() }, reset: {} }
});

export const spatialId = defineCustomId({
	namespace: 'spatial',
	version: 1,
	actions: {
		open: {},
		back: {},
		on: {},
		off: {},
		sound: {},
		pick: { sound: field.oneOf(SPATIAL_SOUND_IDS) },
		level: { level: field.oneOf(SPATIAL_LEVEL_IDS) }
	}
});

export const settingsId = defineCustomId({
	namespace: 'settings',
	version: 1,
	actions: {
		navigate: {},
		selectModules: {},
		back: {},
		toggleController: {},
		toggleRelated: {},
		togglePanelLyrics: {},
		toggleFairQueue: {},
		toggleRepeat: {},
		toggleJtc: {},
		selectSponsorblock: {},
		selectDj: {},
		removeDj: {},
		selectText: {},
		selectVoice: {},
		selectInputMode: {},
		removeText: {},
		removeVoice: {},
		jtcTemplate: {},
		selectJtcCategory: {},
		selectJtcLimit: {},
		selectTransition: {},
		toggleSilenceSkip: {},
		toggleGapless: {},
		toggleNormalization: {},
		editCrossfade: {},
		selectAnnounceMode: {},
		selectAiMode: {},
		resetAiHistory: {},
		selectChatTools: {},
		openEmbedFix: {},
		backToChatTools: {},
		selectCountingChannel: {},
		disableCounting: {},
		resetCounting: {},
		selectEmbedFixSites: {},
		toggleEmbedFixSuppress: {},
		selectEmbedFixTranslate: {},
		jtcTemplateModal: {},
		jtcTemplateInput: {},
		crossfadeModal: {},
		crossfadeInput: {}
	}
});

export const searchId = defineCustomId({
	namespace: 'search',
	version: 1,
	actions: { select: {}, cancel: {}, open: {}, form: {}, query: {} }
});

export const libraryId = defineCustomId({
	namespace: 'library',
	version: 1,
	actions: {
		prev: { sessionId: field.token({ maxLength: 36 }) },
		next: { sessionId: field.token({ maxLength: 36 }) },
		page: { sessionId: field.token({ maxLength: 36 }) },
		create: { sessionId: field.token({ maxLength: 36 }) },
		add: { sessionId: field.token({ maxLength: 36 }) },
		import: { sessionId: field.token({ maxLength: 36 }) },
		home: { sessionId: field.token({ maxLength: 36 }) },
		open: { sessionId: field.token({ maxLength: 36 }) },
		playTrack: { sessionId: field.token({ maxLength: 36 }) },
		removePick: { sessionId: field.token({ maxLength: 36 }) },
		remove: { sessionId: field.token({ maxLength: 36 }) },
		delete: { sessionId: field.token({ maxLength: 36 }) },
		cancel: { sessionId: field.token({ maxLength: 36 }) },
		confirm: { sessionId: field.token({ maxLength: 36 }) },
		play: { sessionId: field.token({ maxLength: 36 }) },
		form: { formId: field.token({ maxLength: 36 }) },
		formValue: {},
		formDescription: {}
	}
});

export const playlistAddId = defineCustomId({
	namespace: 'playlist-add',
	version: 1,
	actions: { addRemaining: {}, skipRemaining: {} }
});

export const addedTrackId = defineCustomId({
	namespace: 'added-track',
	version: 1,
	actions: { change: {}, next: {}, favorite: {}, cancel: {}, pick: {}, platform: {} }
});

export const chartId = defineCustomId({
	namespace: 'chart',
	version: 2,
	actions: {
		pick: {},
		page: { chart: field.oneOf(MUSIC_CHART_IDS), page: field.uint({ maxDigits: 3 }) },
		song: { chart: field.oneOf(MUSIC_CHART_IDS) },
		play: { chart: field.oneOf(MUSIC_CHART_IDS), count: field.uint({ maxDigits: 3 }) }
	}
});

export const voteSkipId = defineCustomId({
	namespace: 'skip-vote',
	version: 1,
	actions: { vote: { interactionId: field.snowflake() }, force: { interactionId: field.snowflake() } }
});

export const lyricsId = defineCustomId({
	namespace: 'lyrics',
	version: 1,
	actions: { mode: {}, search: {}, refresh: {}, live: {}, liveStop: {} }
});
