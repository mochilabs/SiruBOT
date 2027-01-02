import { describe, expect, it } from 'vitest';
import {
	CROSSFADE_MS_RANGE,
	GUILD_SETTINGS_INVALIDATE_REASONS,
	JTC_TEMPLATE_MAX_LENGTH,
	JTC_USER_LIMIT_RANGE,
	MIXER_SETTING_KEYS,
	MUSIC_LIVE_SETTING_KEYS,
	MUSIC_VOLUME_RANGE,
	PANEL_INPUT_MODES,
	PANEL_SETTING_KEYS,
	REPEAT_MODES,
	SPONSORBLOCK_SEGMENTS,
	TTS_ANNOUNCE_MODES,
	TTS_DUCK_LEVEL_RANGE,
	TTS_VOLUME_RANGE,
	normalizePanelInputMode,
	normalizeRepeatMode,
	normalizeSponsorBlockSegments,
	normalizeTtsAnnounceMode
} from './guildSettingsContract.ts';
import { SPONSORBLOCK_SKIP_CATEGORIES } from './sponsorblock.ts';

describe('guildSettingsContract 열거값', () => {
	it('열거값과 순서를 고정해요', () => {
		expect(REPEAT_MODES).toEqual(['off', 'track', 'queue']);
		expect(PANEL_INPUT_MODES).toEqual(['play', 'select']);
		expect(TTS_ANNOUNCE_MODES).toEqual(['sequential', 'parallel', 'interrupt']);
		expect(SPONSORBLOCK_SEGMENTS).toEqual(['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'preview', 'music_offtopic', 'filler']);
	});

	it('정규화는 알 수 없는 값을 각 기본값으로 되돌려요', () => {
		expect(normalizeRepeatMode('queue')).toBe('queue');
		expect(normalizeRepeatMode('bogus')).toBe('off');
		expect(normalizePanelInputMode('select')).toBe('select');
		expect(normalizePanelInputMode(undefined)).toBe('play');
		expect(normalizeTtsAnnounceMode('interrupt')).toBe('interrupt');
		expect(normalizeTtsAnnounceMode('bogus')).toBe('sequential');
	});

	it('SponsorBlock 정규화는 계약에 없는 구간을 버려요', () => {
		expect(normalizeSponsorBlockSegments(['sponsor', 'nope', 'filler'])).toEqual(['sponsor', 'filler']);
	});

	it('SponsorBlock 건너뛰기 카테고리는 같은 목록을 써요', () => {
		expect(SPONSORBLOCK_SKIP_CATEGORIES).toEqual(SPONSORBLOCK_SEGMENTS);
	});
});

describe('guildSettingsContract 수치 범위', () => {
	it('볼륨 범위는 playerLimits 상한(150%)을 따라요', () => {
		expect(MUSIC_VOLUME_RANGE).toEqual({ min: 0, max: 150 });
		expect(TTS_VOLUME_RANGE).toEqual({ min: 0, max: 150 });
	});

	it('덕킹 비율은 0~1이에요', () => {
		expect(TTS_DUCK_LEVEL_RANGE).toEqual({ min: 0, max: 1 });
	});

	it('크로스페이드는 500ms~15000ms예요', () => {
		expect(CROSSFADE_MS_RANGE).toEqual({ min: 500, max: 15000 });
	});

	it('임시 음성방 인원 제한은 0~99, 이름 템플릿은 100자예요', () => {
		expect(JTC_USER_LIMIT_RANGE).toEqual({ min: 0, max: 99 });
		expect(JTC_TEMPLATE_MAX_LENGTH).toBe(100);
	});

	it('음악 라이브 동기화·패널·무효화 사유 키 계약을 유지해요', () => {
		expect(MIXER_SETTING_KEYS).toEqual(['silenceSkip', 'crossfadeEnabled', 'crossfadeMs', 'normalizationEnabled', 'automixEnabled']);
		expect(PANEL_SETTING_KEYS).toEqual(['panelChannelId', 'panelInputMode', 'djRoleId']);
		expect(MUSIC_LIVE_SETTING_KEYS).toEqual([
			'repeat',
			'related',
			'volume',
			'enableController',
			'panelLyrics',
			'sponsorBlockSegments',
			'silenceSkip',
			'crossfadeEnabled',
			'crossfadeMs',
			'normalizationEnabled',
			'automixEnabled'
		]);
		expect(GUILD_SETTINGS_INVALIDATE_REASONS).toEqual(['mixer', 'panel', 'music']);
	});
});
