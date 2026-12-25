import { channelToggleColumns } from '@sirubot/utils/guildSettingsContract';
import { Collection, MessageFlags, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTestConfig } from '../../lib/config.testing.ts';
import { setConfigForTesting } from '../../lib/config.ts';
import { ScreenTurns } from '../../lib/screenTurns.ts';

const mocks = vi.hoisted(() => ({
	container: {} as Record<string, unknown>,
	getGuild: vi.fn(),
	getPlayer: vi.fn(),
	open: {
		player: vi.fn(),
		playlists: vi.fn(),
		settings: vi.fn(),
		tts: vi.fn(),
		checkin: vi.fn(),
		fortune: vi.fn(),
		games: vi.fn(),
		profile: vi.fn(),
		emoji: vi.fn(),
		giveaway: vi.fn(),
		announce: vi.fn(),
		privacy: vi.fn()
	}
}));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));
vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		public container = mocks.container;
		public some = (value?: unknown) => ({ isSome: () => true, unwrap: () => value });
		public none = () => ({ isSome: () => false });
	},
	InteractionHandlerTypes: { MessageComponent: 'component' },
	UserError: class extends Error {},
	container: mocks.container
}));
vi.mock('../utils/commandMentions.ts', () => ({ fetchCommandIndex: async () => new Map() }));
vi.mock('../../features/ai-chat/index.ts', () => ({ getChatConfig: () => null }));
vi.mock('../../features/music/index.ts', async () => ({
	openSongSearch: (
		await vi.importActual<typeof import('../../features/music/discord/musicScreens.ts')>('../../features/music/discord/musicScreens.ts')
	).openSongSearch,
	openPlayer: mocks.open.player,
	openPlaylists: mocks.open.playlists,
	openSettingsPanel: mocks.open.settings
}));
vi.mock('../../features/tts/index.ts', () => ({ openTtsPanel: mocks.open.tts }));
vi.mock('../../features/games/index.ts', () => ({
	openCheckin: mocks.open.checkin,
	openFortune: mocks.open.fortune,
	openGamePicker: mocks.open.games
}));
vi.mock('../../features/user-data/index.ts', () => ({ openProfileCard: mocks.open.profile, openPrivacyPanel: mocks.open.privacy }));
vi.mock('../../features/emoji-maker/index.ts', () => ({ openEmojiMaker: mocks.open.emoji }));
vi.mock('../../features/giveaway/index.ts', () => ({ showGiveawayList: mocks.open.giveaway }));
vi.mock('../../features/scheduled-messages/index.ts', () => ({ showAnnounceList: mocks.open.announce }));

import { AppError } from '../../lib/appError.ts';
import { HELP_TARGETS, helpId, type HelpTarget } from '../customIds.ts';
import { openBotInfo } from '../help/botInfoScreen.ts';
import { openHelp } from '../help/helpScreen.ts';
import { HelpScreensHandler } from './helpScreens.ts';

const GUILD_ID = '200000000000000001';
const HERE = '300000000000000001';
const ELSEWHERE = '300000000000000002';
const OPENED: Record<Exclude<HelpTarget, 'song-search'>, keyof typeof mocks.open> = {
	player: 'player',
	playlists: 'playlists',
	voice: 'tts',
	checkin: 'checkin',
	profile: 'profile',
	fortune: 'fortune',
	games: 'games',
	emoji: 'emoji',
	settings: 'settings',
	giveaway: 'giveaway',
	announce: 'announce'
};
const everywhere = { enabled: true, enabledChannelIds: [], disabledChannelIds: [] };
const OPEN_GUILD = {
	disabledModules: [] as string[],
	panelChannelId: null,
	...channelToggleColumns('musicCommands', everywhere),
	...channelToggleColumns('commands', everywhere)
};

function interactionWith(options: { manager?: boolean; values?: string[]; page?: string; command?: boolean; publicMessage?: boolean } = {}) {
	const { manager = true, values, page, command = false, publicMessage = false } = options;
	return {
		user: { id: '100000000000000001' },
		guildId: GUILD_ID,
		channelId: HERE,
		channel: { isThread: () => false },
		guild: {
			id: GUILD_ID,
			name: '테스트 서버',
			ownerId: '100000000000000001',
			memberCount: 5,
			createdTimestamp: 0,
			channels: { cache: new Collection() },
			roles: { cache: new Collection(), highest: { id: '300000000000000009' } },
			emojis: { cache: new Collection() },
			stickers: { cache: new Collection() },
			premiumTier: 0,
			premiumSubscriptionCount: 0,
			verificationLevel: 0,
			mfaLevel: 0,
			explicitContentFilter: 0,
			preferredLocale: 'ko',
			afkChannelId: null,
			iconURL: () => null,
			bannerURL: () => null
		},
		createdTimestamp: Date.now(),
		message: {
			id: '400000000000000001',
			flags: { has: (flag: MessageFlags) => (flag === MessageFlags.Ephemeral ? !publicMessage : false) }
		},
		component: { options: page ? [{ value: page, default: true }] : [] },
		values,
		memberPermissions: new PermissionsBitField(manager ? PermissionFlagsBits.ManageGuild : 0n),
		inCachedGuild: () => true,
		isButton: () => !values && !command,
		isChatInputCommand: () => command,
		deferUpdate: vi.fn(),
		deferReply: vi.fn(),
		editReply: vi.fn(async (_payload: { components: { toJSON(): unknown }[] }) => undefined),
		showModal: vi.fn()
	};
}
type TestInteraction = ReturnType<typeof interactionWith>;

function press(interaction: TestInteraction, customId: string) {
	const handler = new (HelpScreensHandler as unknown as new () => HelpScreensHandler)();
	const parsed = handler.parse({ ...interaction, customId } as never) as unknown as { isSome(): boolean; unwrap(): never };
	expect(parsed.isSome()).toBe(true);
	return handler.run(interaction as never, parsed.unwrap());
}
const open = (target: HelpTarget, interaction = interactionWith()) => press(interaction, helpId.encode('open', { target }));
const choose = (interaction: TestInteraction) => press(interaction, helpId.encode('category'));
const shown = (interaction: TestInteraction) => JSON.stringify(interaction.editReply.mock.lastCall![0].components[0]!.toJSON());
const onlyIn = (channelId: string) => ({ enabled: false, enabledChannelIds: [channelId], disabledChannelIds: [] });
const nothingOpened = () => Object.values(mocks.open).every((opener) => opener.mock.calls.length === 0);

beforeEach(() => {
	vi.clearAllMocks();
	setConfigForTesting(makeTestConfig());
	mocks.getGuild.mockResolvedValue(OPEN_GUILD);
	Object.assign(mocks.container, {
		guildService: { getGuild: mocks.getGuild },
		screenTurns: new ScreenTurns(),
		stores: new Map([
			['commands', new Map(['play', 'music', 'nowplaying', 'tts', 'emojimaker', 'ping', 'privacy', 'checkin'].map((name) => [name, {}]))]
		]),
		ttsService: { isEnabled: () => true },
		emojiMaker: { isEnabled: () => true },
		client: { user: { id: '1' }, guilds: { cache: { size: 3 } }, ws: { shards: new Collection([[0, { ping: 40 }]]) } },
		audio: { nodeManager: { nodes: new Collection([['A', { id: 'A', connected: true, heartBeatPing: 5 }]]) }, getPlayer: () => null },
		redisStore: { ready: true },
		incidentNotice: { current: async () => null },
		dataApi: { fetchRecentPlaybackErrors: async () => [] }
	});
});

describe('도움말 버튼이 여는 화면', () => {
	it.each(HELP_TARGETS.filter((target) => target !== 'song-search'))('%s', async (target) => {
		await open(target);
		expect(mocks.open[OPENED[target as Exclude<HelpTarget, 'song-search'>]]).toHaveBeenCalledOnce();
	});

	it('노래 찾기는 바로 입력창을 열어요', async () => {
		const interaction = interactionWith();
		await open('song-search', interaction);
		expect(interaction.showModal).toHaveBeenCalledOnce();
		expect(interaction.deferUpdate).not.toHaveBeenCalled();
	});

	it.each([
		['song-search', 'music'],
		['player', 'music'],
		['voice', 'ai'],
		['checkin', 'community'],
		['fortune', 'fun'],
		['giveaway', 'community']
	] as const)('%s 버튼은 서버가 %s 기능을 끄면 열리지 않아요', async (target, moduleId) => {
		mocks.getGuild.mockResolvedValue({ ...OPEN_GUILD, disabledModules: [moduleId] });
		const interaction = interactionWith();
		await expect(open(target, interaction)).rejects.toThrow('기능이 꺼져 있어요');
		expect(interaction.showModal).not.toHaveBeenCalled();
		expect(nothingOpened()).toBe(true);
	});

	it.each(['settings', 'giveaway', 'announce'] as const)('%s 버튼은 서버 관리 권한을 다시 확인해요', async (target) => {
		await expect(open(target, interactionWith({ manager: false }))).rejects.toThrow(AppError);
		expect(nothingOpened()).toBe(true);
	});

	it('명령어 채널 제한을 버튼으로 지나칠 수 없어요', async () => {
		mocks.getGuild.mockResolvedValue({ ...OPEN_GUILD, ...channelToggleColumns('musicCommands', onlyIn(ELSEWHERE)) });
		for (const target of ['song-search', 'player', 'playlists'] as const) {
			const interaction = interactionWith();
			await expect(open(target, interaction)).rejects.toThrow(`<#${ELSEWHERE}>`);
			expect(interaction.showModal).not.toHaveBeenCalled();
		}
		expect(nothingOpened()).toBe(true);
		await open('checkin');
		expect(mocks.open.checkin).toHaveBeenCalledOnce();

		mocks.getGuild.mockResolvedValue({ ...OPEN_GUILD, ...channelToggleColumns('commands', onlyIn(ELSEWHERE)) });
		await expect(open('fortune')).rejects.toThrow(`<#${ELSEWHERE}>`);
		await open('settings');
		expect(mocks.open.settings).toHaveBeenCalledOnce();
	});
});

describe('도움말 메뉴', () => {
	it('세션 없이 누른 메시지만으로 고른 화면을 그려요', async () => {
		const interaction = interactionWith({ values: ['music'] });
		await choose(interaction);
		expect(interaction.deferUpdate).toHaveBeenCalledOnce();
		expect(shown(interaction)).toContain('노래 듣기');
	});

	it('그사이 꺼진 기능을 고르면 처음 화면이에요', async () => {
		mocks.getGuild.mockResolvedValue({ ...OPEN_GUILD, disabledModules: ['music'] });
		const interaction = interactionWith({ values: ['music'] });
		await choose(interaction);
		expect(shown(interaction)).toContain('안녕하세요');
	});

	it('내 정보는 보던 화면을 두고 새 메시지로 열어요', async () => {
		const interaction = interactionWith({ values: ['privacy'], page: 'music' });
		await choose(interaction);
		expect(shown(interaction)).toContain('제목이나 링크로 바로 틀어요');
		expect(mocks.open.privacy).toHaveBeenCalledExactlyOnceWith(interaction);
	});

	it('봇 정보는 같은 메시지에서 속도를 재고, 도움말로 돌아가요', async () => {
		const interaction = interactionWith({ values: ['info'] });
		await choose(interaction);
		expect(shown(interaction)).toContain('게이트웨이 40ms');
		await press(interaction, helpId.encode('home'));
		expect(shown(interaction)).toContain('안녕하세요');
	});

	it('바뀐 명령 보기 버튼을 누르면 안내 화면을 보여주고 도움말로 돌아가요', async () => {
		const interaction = interactionWith();
		await press(interaction, helpId.encode('changed'));
		expect(shown(interaction)).toContain('바뀐 명령 보기');
		expect(shown(interaction)).toContain('`/티켓 닫기, 초대, 제외` → 티켓 채널 첫 메시지');
		await press(interaction, helpId.encode('home'));
		expect(shown(interaction)).toContain('안녕하세요');
	});

	it('유틸 기능을 끄면 봇 정보를 열지 않아요', async () => {
		mocks.getGuild.mockResolvedValue({ ...OPEN_GUILD, disabledModules: ['utility'] });
		const interaction = interactionWith({ values: ['info'] });
		await expect(choose(interaction)).rejects.toThrow('기능이 꺼져 있어요');
		expect(interaction.editReply).not.toHaveBeenCalled();
	});
});

describe('openHelp', () => {
	it('나만 보는 새 답장으로 열고, 봇에 없는 기능은 빼요', async () => {
		Object.assign(mocks.container, { ttsService: { isEnabled: () => false } });
		const interaction = interactionWith({ command: true });
		await openHelp(interaction as never);
		expect(interaction.deferReply).toHaveBeenCalledWith({ flags: [MessageFlags.Ephemeral] });
		expect(shown(interaction)).not.toContain('채팅 읽어주기');
	});

	it('공개 봇 정보(/핑)는 공개로 답장하고, 그 안의 버튼은 나만 보는 새 답장으로 열어요', async () => {
		const cmd = interactionWith({ command: true });
		await openBotInfo(cmd as never, { ephemeral: false });
		expect(cmd.deferReply).toHaveBeenCalledWith(undefined);
		expect(shown(cmd)).toContain('게이트웨이 40ms');

		const homeBtn = interactionWith({ publicMessage: true });
		await press(homeBtn, helpId.encode('home'));
		expect(homeBtn.deferReply).toHaveBeenCalledWith({ flags: [MessageFlags.Ephemeral] });
		expect(homeBtn.deferUpdate).not.toHaveBeenCalled();

		const serverBtn = interactionWith({ publicMessage: true });
		await press(serverBtn, helpId.encode('server'));
		expect(serverBtn.deferReply).toHaveBeenCalledWith({ flags: [MessageFlags.Ephemeral] });
		expect(serverBtn.deferUpdate).not.toHaveBeenCalled();
	});
});
