import type { Guild } from '@sirubot/prisma';
import { emptyFilterState } from '@sirubot/utils/audioFilters';
import { describe, expect, it } from 'vitest';
import {
	communitySection,
	connectionSection,
	playbackSection,
	securitySection,
	serverSettingsSection,
	ticketSection,
	type DebugPlayer,
	type FeatureSettings
} from './debugSections.ts';

const player = (overrides: Partial<DebugPlayer> = {}): DebugPlayer => ({
	playing: true,
	paused: false,
	connected: true,
	volume: 40,
	repeatMode: 'queue',
	position: 62_000,
	ping: { ws: 21, lavalink: 9 },
	node: { id: 'main', connected: true },
	queue: {
		current: { info: { title: '밤편지', uri: 'https://youtu.be/x', sourceName: 'youtube', duration: 253_000 } },
		tracks: [1, 2],
		previous: [1]
	},
	filterState: emptyFilterState(),
	consecutiveErrors: 0,
	...overrides
});

describe('재생 정보', () => {
	it('플레이어가 없으면 그렇게 적어요', () => {
		expect(playbackSection(undefined)).toEqual({ 상태: '플레이어 없음' });
	});

	it('켜 둔 필터와 이퀄라이저 값을 적어요', () => {
		const eq = [6, 6, 4.5, 2.5, 0, 0, 0, 0, 0, 0];
		const section = playbackSection(
			player({
				filterState: { toggles: ['nightcore', 'karaoke'], eq, eqPreset: { kind: 'builtin', id: 'bass', name: '베이스', modified: true } }
			})
		);
		expect(section).toMatchObject({ 상태: '재생 중', 위치: '1:02 / 4:13', 볼륨: 40, 필터: '나이트코어, 노래방', 이퀄라이저: '베이스 (수정함)' });
		expect(section['이퀄라이저 값']).toContain('125Hz 4.5dB');
	});

	it('필터를 안 켰으면 비워 두고, 이용자가 지은 프리셋 이름은 담지 않아요', () => {
		expect(playbackSection(player())).toMatchObject({ 필터: null, 이퀄라이저: null, '이퀄라이저 값': null });
		const filterState = { ...emptyFilterState(), eqPreset: { kind: 'user' as const, id: 'p', name: '비밀 이름', modified: false } };
		expect(JSON.stringify(playbackSection(player({ filterState })))).not.toContain('비밀 이름');
	});
});

describe('서버 설정', () => {
	const toggles = Object.fromEntries(
		['ai', 'emojiEnlarge', 'quote', 'embedFix', 'flight', 'musicCommands', 'commands'].flatMap((feature) => [
			[`${feature}Enabled`, true],
			[`${feature}EnabledChannelIds`, []],
			[`${feature}DisabledChannelIds`, []]
		])
	);

	it('이 채널에서 켜져 있는지와 끈 기능을 적어요', () => {
		const guild = {
			...toggles,
			musicCommandsDisabledChannelIds: ['c1', 'c2'],
			disabledModules: ['fun'],
			embedFixSites: [],
			jtcUserLimit: 0,
			jtcTemplate: '{user}의 방',
			welcome: { enabled: true, channelId: 'w1', useImage: false, template: '비밀 인사말' },
			goodbye: null
		} as unknown as Guild;
		const section = serverSettingsSection(guild, 'c1');
		expect(section).toMatchObject({
			'끈 기능': '놀이',
			'음악 명령어': '이 채널 꺼짐, 서버 기본 켜짐, 따로 정한 채널 2개',
			명령어: '이 채널 켜짐, 서버 기본 켜짐, 따로 정한 채널 0개',
			'임시 음성 방 이름': '{user}의 방',
			'임시 음성 인원': '무제한',
			'환영 인사': '켜짐, 채널 w1, 그림 카드 꺼짐',
			'작별 인사': '꺼짐'
		});
		expect(JSON.stringify(section)).not.toContain('비밀 인사말');
	});
});

describe('기능별 설정', () => {
	const empty = {
		securitySettings: null,
		ticketConfig: null,
		starboardSettings: null,
		birthdaySettings: null,
		scheduledMessageSettings: null,
		rolePanels: [],
		customCommands: []
	} as FeatureSettings;

	it('정한 적 없는 기능은 그렇게 적어요', () => {
		expect(securitySection(null)).toEqual({ 상태: '정한 적 없음' });
		expect(ticketSection(null)).toEqual({ 상태: '정한 적 없음' });
		expect(communitySection(empty)).toMatchObject({
			스타보드: null,
			'생일 축하': null,
			'예약 공지': '기본',
			'역할 패널': null,
			'커스텀 명령어': null
		});
	});

	it('서버가 쓴 문구는 담지 않고 고친 개수만 적어요', () => {
		const settings = { spamLevel: 'high', gateMinDays: 7, gateMessageId: 'm', messages: { gate: { text: '비밀 문구' } }, gatePage: {} };
		const section = securitySection(settings as unknown as FeatureSettings['securitySettings']);
		expect(section).toMatchObject({ '도배 차단': 'high', '인증 최소 계정 나이': '7일', '인증 안내 글': '올라감', '고친 문구': '1개' });
		expect(JSON.stringify(section)).not.toContain('비밀 문구');
	});

	it('역할 패널과 커스텀 명령어를 적고, 많으면 줄여요', () => {
		const section = communitySection({
			...empty,
			rolePanels: [{ mode: 'button', channelId: 'c1', messageId: null, _count: { buttons: 3 } }],
			customCommands: Array.from({ length: 23 }, (_, index) => ({ name: `명령${index}`, method: 'prefix' }))
		});
		expect(section['역할 패널']).toBe('button 3개, 채널 안 올림');
		expect(section['커스텀 명령어']).toMatch(/^명령0 \(prefix\), .* 외 3개$/);
	});
});

describe('연결 정보', () => {
	const base = { version: '1.0', shard: '0 / 1', uptime: '1분', gatewayMs: 41.4, redisReady: true };

	it('노드 상태와 이 서버의 최근 오류를 적어요', () => {
		const nodes = [
			{ id: 'main', connected: true, pingMs: 12.3, playing: 4 },
			{ id: 'sub', connected: false, pingMs: -1, playing: null }
		];
		expect(connectionSection({ ...base, nodes, errors: [{ type: 'track_error', nodeId: 'main', count: 2, minutesAgo: 3 }] })).toMatchObject({
			'노드 main': '연결됨, 12ms, 재생 4',
			'노드 sub': '끊김',
			'최근 재생 오류': 'track_error main 2번 (3분 전)'
		});
		expect(connectionSection({ ...base, nodes: [], errors: null })['최근 재생 오류']).toBe('읽지 못함');
		expect(connectionSection({ ...base, nodes: [], errors: [] })['최근 재생 오류']).toBeNull();
	});
});
