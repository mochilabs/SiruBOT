import { MessageFlags, MessageFlagsBitField, PermissionsBitField } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
	const openers = {
		showGiveawayList: vi.fn(),
		openPlaylistPanel: vi.fn(),
		reopenRecommendations: vi.fn(),
		showAnnounceList: vi.fn(),
		openTtsPanel: vi.fn(),
		openTtsDictionaryPanel: vi.fn(),
		openTtsVoiceManagePanel: vi.fn(),
		showPrivacyPanel: vi.fn(),
		showAiMemoryPanel: vi.fn()
	};
	const container = {
		guildService: { getGuild: vi.fn(async () => ({ disabledModules: [] as string[] })) },
		sessionMessages: { has: vi.fn(() => false) }
	};
	return { openers, container };
});

vi.mock('@sapphire/framework', () => ({
	container: mocks.container,
	InteractionHandler: class {
		container = mocks.container;
		some = (value: unknown) => ({ isSome: () => true, unwrap: () => value });
		none = () => ({ isSome: () => false, unwrap: () => undefined });
	},
	InteractionHandlerTypes: { Button: 'button', MessageComponent: 'message-component' },
	UserError: class UserError extends Error {}
}));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));
vi.mock('../../features/giveaway/index.ts', () => mocks.openers);
vi.mock('../../features/music/index.ts', () => mocks.openers);
vi.mock('../../features/scheduled-messages/index.ts', () => mocks.openers);
vi.mock('../../features/tts/index.ts', () => mocks.openers);
vi.mock('../../features/user-data/index.ts', () => mocks.openers);

import { libraryId, trackSaveId } from '../../features/music/discord/customIds.ts';
import { expiredScreen } from '../../lib/expiredScreen.ts';
import { REOPENABLE_SCREENS, reopenId } from '../../lib/screenIds.ts';
import { ClosedSessionHandler } from './closedSession.ts';
import { ReopenScreenHandler } from './reopenScreen.ts';

const customIds = (rendered: unknown) => [...JSON.stringify(rendered).matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);

function press(customId: string, { canManage = true, ephemeral = true, dm = false } = {}) {
	return {
		customId,
		guildId: dm ? null : 'guild',
		inCachedGuild: () => !dm,
		memberPermissions: dm ? null : new PermissionsBitField(canManage ? PermissionsBitField.Flags.ManageGuild : 0n),
		message: { id: 'message', flags: new MessageFlagsBitField(ephemeral ? MessageFlags.Ephemeral : 0) },
		deferUpdate: vi.fn(),
		reply: vi.fn(),
		update: vi.fn()
	};
}

describe('닫힌 화면의 [다시 열기]', () => {
	const handler = new ReopenScreenHandler({} as never, {} as never);
	const reopen = async (screen: (typeof REOPENABLE_SCREENS)[number], options?: { canManage?: boolean; dm?: boolean }) => {
		const [customId] = customIds(expiredScreen(screen).toJSON());
		const interaction = press(customId!, options);
		await handler.run(interaction as never, handler.parse(interaction as never).unwrap() as never);
		return interaction;
	};

	beforeEach(() => vi.clearAllMocks());

	it('여는 동안 또 눌러도 한 번만 열고, 다 열린 뒤에는 다시 열 수 있어요', async () => {
		let finish!: () => void;
		mocks.openers.reopenRecommendations.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
		const first = reopen('recommend');
		await vi.waitFor(() => expect(mocks.openers.reopenRecommendations).toHaveBeenCalledOnce());
		const second = await reopen('recommend');
		expect(second.deferUpdate).toHaveBeenCalledOnce();
		expect(mocks.openers.reopenRecommendations).toHaveBeenCalledOnce();
		finish();
		await first;
		await reopen('recommend');
		expect(mocks.openers.reopenRecommendations).toHaveBeenCalledTimes(2);
	});

	it.each(REOPENABLE_SCREENS)('%s 화면은 같은 메시지에 다시 열려요', async (screen) => {
		const interaction = await reopen(screen);
		expect(interaction.deferUpdate).toHaveBeenCalledOnce();
		expect(Object.values(mocks.openers).flatMap((opener) => opener.mock.calls)).toHaveLength(1);
	});

	it.each(['giveaway', 'announce'] as const)('%s 화면은 그사이 서버 관리 권한을 잃었으면 열지 않아요', async (screen) => {
		await expect(reopen(screen, { canManage: false })).rejects.toThrow('서버 관리 권한이 필요해요');
	});

	it.each(['privacy', 'ai-memory'] as const)('%s 화면은 DM에서도 다시 열려요', async (screen) => {
		const interaction = await reopen(screen, { dm: true });
		expect(interaction.deferUpdate).toHaveBeenCalledOnce();
		expect(Object.values(mocks.openers).flatMap((opener) => opener.mock.calls)).toHaveLength(1);
	});

	it('서버가 있어야 하는 화면은 DM에서 받지 않아요', () => {
		const guildOnly = REOPENABLE_SCREENS.filter((screen) => screen !== 'privacy' && screen !== 'ai-memory');
		for (const screen of guildOnly) {
			const interaction = press(reopenId.encode('open', { screen }), { dm: true });
			expect(handler.parse(interaction as never).isSome(), screen).toBe(false);
		}
	});

	it('서버가 그 기능을 껐으면 열지 않고 알려요', async () => {
		mocks.container.guildService.getGuild.mockResolvedValue({ disabledModules: ['music'] });
		const interaction = await reopen('library');
		expect(mocks.openers.openPlaylistPanel).not.toHaveBeenCalled();
		expect(interaction.deferUpdate).not.toHaveBeenCalled();
		expect(JSON.stringify(interaction.reply.mock.calls)).toContain('기능이 꺼져 있어요');
		mocks.container.guildService.getGuild.mockResolvedValue({ disabledModules: [] });
	});

	it('다시 열 수 없는 화면에는 버튼이 없어요', () => {
		expect(customIds(expiredScreen().toJSON())).toEqual([]);
	});
});

describe('봇이 다시 켜지기 전에 연 화면', () => {
	const handler = new ClosedSessionHandler({} as never, {} as never);
	const oldLibrary = libraryId.encode('home', { sessionId: 'old' });

	beforeEach(() => mocks.container.sessionMessages.has.mockReturnValue(false));

	it('누르면 [다시 열기]가 있는 닫힌 화면으로 바꿔요', async () => {
		const interaction = press(oldLibrary);
		await handler.run(interaction as never, handler.parse(interaction as never).unwrap() as never);
		expect(JSON.stringify(interaction.update.mock.calls)).toContain('reopen:v1:open:library');
	});

	it('다시 열 수 없는 화면도 닫혔다고 알려요', async () => {
		const interaction = press(trackSaveId.encode('create'));
		const parsed = handler.parse(interaction as never);
		expect(parsed.isSome()).toBe(true);
		await handler.run(interaction as never, parsed.unwrap() as never);
		expect(customIds(interaction.update.mock.calls)).toEqual([]);
	});

	it('세션이 받고 있는 화면, 여럿이 보는 메시지, 다른 버튼은 건드리지 않아요', () => {
		expect(handler.parse(press(oldLibrary, { ephemeral: false }) as never).isSome()).toBe(false);
		expect(handler.parse(press('controller:v1:stop') as never).isSome()).toBe(false);
		mocks.container.sessionMessages.has.mockReturnValue(true);
		expect(handler.parse(press(oldLibrary) as never).isSome()).toBe(false);
	});
});
