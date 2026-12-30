import { emptyFilterState } from '@sirubot/utils/audioFilters';
import { ChannelType, Collection, PermissionFlagsBits, PermissionsBitField, type ContainerBuilder } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTestConfig } from '../../../lib/config.testing.ts';
import { setConfigForTesting } from '../../../lib/config.ts';
import type { DebugReport } from '../application/debugReport.ts';

const USER = '100000000000000001';
const GUILD = '200000000000000001';

const mocks = vi.hoisted(() => ({ issue: vi.fn(), container: {} as Record<string, unknown> }));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));
vi.mock('@sapphire/framework', async (importOriginal) => ({
	...(await importOriginal<object>()),
	Command: class {
		public container = mocks.container;
	},
	container: mocks.container
}));

import { DebugCommand } from './commands/debug.ts';

const TOGGLES = ['ai', 'tts', 'emojiEnlarge', 'quote', 'embedFix', 'flight', 'musicCommands', 'commands'];
const guildRow = {
	...Object.fromEntries(
		TOGGLES.flatMap((name) => [
			[`${name}Enabled`, true],
			[`${name}EnabledChannelIds`, []],
			[`${name}DisabledChannelIds`, name === 'tts' ? ['parent'] : []]
		])
	),
	djRoleId: 'dj',
	sponsorBlockSegments: [],
	embedFixSites: [],
	disabledModules: [],
	crossfadeMs: 5000,
	crossfadeEnabled: true,
	automixEnabled: false
};

const player = {
	playing: true,
	paused: false,
	connected: true,
	volume: 40,
	repeatMode: 'off',
	position: 1_000,
	ping: { ws: 20, lavalink: 9 },
	node: { id: 'main', connected: true },
	queue: { current: { info: { title: '밤편지', duration: 60_000 }, requester: { id: 'related_track' } }, tracks: [], previous: [] },
	filterState: { ...emptyFilterState(), toggles: ['nightcore'] },
	consecutiveErrors: 0
};

function interactionIn({ guild = true } = {}) {
	const voicePermissions = new PermissionsBitField([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect]);
	const botVoice = { id: 'voice', permissionsFor: () => voicePermissions };
	return {
		user: { id: USER },
		guildId: guild ? GUILD : null,
		guild: guild ? { id: GUILD, shardId: 0, shard: { ping: 41 }, members: { me: { voice: { channel: botVoice } } } } : null,
		channelId: 'thread',
		channel: { type: ChannelType.PublicThread, parentId: 'parent', isThread: () => true },
		appPermissions: new PermissionsBitField([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]),
		member: {
			voice: { channelId: 'voice', deaf: false },
			permissions: new PermissionsBitField(),
			roles: { cache: new Collection([['dj', {}]]) }
		},
		inCachedGuild: () => guild,
		deferReply: vi.fn(),
		editReply: vi.fn(async (_payload: { components: ContainerBuilder[] }) => undefined)
	};
}

const run = (interaction: ReturnType<typeof interactionIn>) =>
	new (DebugCommand as unknown as new () => DebugCommand)().chatInputRun(interaction as never);
const shown = (interaction: ReturnType<typeof interactionIn>) => JSON.stringify(interaction.editReply.mock.lastCall![0].components[0]!.toJSON());

const services = () => ({
	debugReports: { issue: mocks.issue },
	audio: { getPlayer: () => player, nodeManager: { nodes: new Map([['main', { id: 'main', connected: true, heartBeatPing: 12, stats: null }]]) } },
	mixerService: { hasMixerFilter: () => true, isOverlapActive: () => false },
	guildService: { getGuild: vi.fn(async () => guildRow) },
	ttsUserSettings: { get: async () => ({ enabled: true, voice: null, channel: 'both' }) },
	dataApi: {
		fetchGuildPlaybackErrors: async () => [{ guildId: GUILD, nodeId: null, type: 'track_error', count: 2, at: Date.now() }]
	},
	db: {
		guild: {
			findUniqueOrThrow: async () => ({
				securitySettings: null,
				ticketConfig: { enabled: true, supportRoleIds: ['staff'], maxOpenPerUser: 1 },
				starboardSettings: null,
				birthdaySettings: null,
				scheduledMessageSettings: null,
				rolePanels: [],
				customCommands: []
			})
		}
	},
	redisStore: { ready: true },
	client: { options: { shardCount: 1 }, ws: { ping: 50 } }
});

let collected: DebugReport;

beforeEach(() => {
	setConfigForTesting(makeTestConfig());
	Object.assign(mocks.container, services());
	mocks.issue.mockReset().mockImplementation(async (_from: unknown, collect: () => Promise<DebugReport>) => {
		collected = await collect();
		return { kind: 'issued', code: 'ABCD2345', expiresAt: Date.now() + 1000 };
	});
});

describe('디버그 코드 명령', () => {
	it('나만 보이게 코드를 주고, 지금 상태를 담아요', async () => {
		const interaction = interactionIn();
		await run(interaction);
		expect(interaction.deferReply).toHaveBeenCalledExactlyOnceWith({ flags: [64] });
		expect(shown(interaction)).toContain('DBG-ABCD2345');
		expect(mocks.issue.mock.lastCall![0]).toEqual({ userId: USER, guildId: GUILD });
		expect(collected.sections).toMatchObject({
			재생: { 필터: '나이트코어', '추천으로 나온 곡': true, '믹서 연결': true },
			'채널과 권한': {
				'채널 종류': 'GuildPublicThread',
				'시루에게 없는 권한': '링크 첨부, 파일 첨부, 메시지 기록 보기, 반응 추가, 외부 이모지 사용, 메시지 관리',
				'음성 채널에서 없는 권한': '말하기',
				'코드를 만든 사람의 음성 채널': '시루와 같은 채널',
				'서버 관리 권한': false,
				'DJ 역할': true
			},
			연결: { Redis: '연결됨', '최근 재생 오류': 'track_error 2번 (0분 전)' },
			'음악 설정': { '곡 전환': '크로스페이드' },
			보안: { 상태: '정한 적 없음' },
			티켓: { 켜짐: true, '담당 역할': 'staff' }
		});
		expect(JSON.stringify(collected)).not.toContain('읽지 못함');
		expect(JSON.stringify(collected)).not.toContain(USER);
	});

	it('스레드에서는 부모 채널의 설정을 읽어요', async () => {
		await run(interactionIn());
		expect(collected.sections['읽어주기 설정']!['읽어주기']).toMatch(/^이 채널 꺼짐, 서버 기본 켜짐/);
	});

	it('DB가 끊겨도 재생과 연결 정보는 담아요', async () => {
		Object.assign(mocks.container, { guildService: { getGuild: async () => Promise.reject(new Error('DB 끊김')) } });
		await run(interactionIn());
		for (const title of ['음악 설정', '보안', '티켓', '커뮤니티']) expect(collected.sections[title]).toEqual({ '읽지 못함': 'DB 끊김' });
		expect(collected.sections['재생']).toMatchObject({ 곡: '밤편지' });
	});

	it('DM에서는 연결 정보만 담아요', async () => {
		await run(interactionIn({ guild: false }));
		expect(Object.keys(collected.sections)).toEqual(['연결']);
	});

	it('너무 자주 쓰면 앞의 코드나 다시 만들 수 있는 때를 알려줘요', async () => {
		const interaction = interactionIn();
		mocks.issue.mockResolvedValueOnce({ kind: 'cooldown', code: 'WXYZ6789', retryAt: 1_800_000_000_000 });
		await run(interaction);
		expect(shown(interaction)).toContain('DBG-WXYZ6789');
		expect(shown(interaction)).toContain('<t:1800000000:R>');
		mocks.issue.mockResolvedValueOnce({ kind: 'daily', retryAt: 1_800_000_000_000 });
		await run(interaction);
		expect(shown(interaction)).toContain('하루에 10개까지');
	});

	it('저장하지 못하면 코드를 보여주지 않고 알려요', async () => {
		const interaction = interactionIn();
		mocks.issue.mockResolvedValueOnce({ kind: 'unavailable' });
		await expect(run(interaction)).rejects.toMatchObject({ kind: 'unavailable' });
		expect(interaction.editReply).not.toHaveBeenCalled();
	});
});
