import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { setConfigForTesting } from '../../../../lib/config.ts';
import { makeTestConfig } from '../../../../lib/config.testing.ts';
import type { ChatInputCommandInteraction, Message } from 'discord.js';
import type { CustomPlayer } from './customPlayer.ts';
import { DEFAULT_LAVALINK_CONFIG } from '../deps.ts';
import { PlayerNotifier } from './playerNotifier.ts';
vi.mock('../../../../services/guildSettings/channels.ts', async (orig) => ({
	...(await orig<Record<string, unknown>>()),
	...{ getPanelChannel: mocks.pinned }
}));

const mocks = vi.hoisted(() => ({
	send: vi.fn(),
	guild: vi.fn(),
	pinned: vi.fn(),
	edits: vi.fn(),
	logger: { debug: vi.fn(), trace: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

vi.mock('@sapphire/framework', () => ({
	UserError: class extends Error {
		constructor({ message }: { message: string }) {
			super(message);
		}
	}
}));

const deps = {
	logger: { getSubLogger: () => mocks.logger },
	guildService: { getGuild: mocks.guild },
	client: { channels: { cache: new Map([['channel', { isSendable: () => true, send: mocks.send }]]) } }
} as never;
vi.mock('../../discord/views/controller.ts', () => ({
	controllerView: ({ player, volume }: { player: CustomPlayer; volume: number }) => {
		const snapshot = {
			track: player.queue.current?.info.identifier,
			paused: player.paused,
			second: Math.floor(player.position / 1000),
			volume
		};
		return { toJSON: () => snapshot };
	}
}));

interface TestMessage {
	id: string;
	editable: boolean;
	deletable: boolean;
	edit: Mock;
	delete: Mock;
}

function message(id: string): TestMessage {
	const result: TestMessage = {
		id,
		editable: true,
		deletable: true,
		edit: vi.fn(),
		delete: vi.fn().mockResolvedValue(undefined)
	};
	result.edit.mockImplementation(async (payload: unknown) => {
		mocks.edits(id, payload);
		return message(id) as unknown as Message;
	});
	return result;
}

function player(): CustomPlayer {
	return {
		guildId: 'guild',
		textChannelId: 'channel',
		messageId: null,
		controller: null,
		paused: false,
		position: 0,
		queue: { current: { info: { identifier: 'a' } }, tracks: [] }
	} as unknown as CustomPlayer;
}

function pending<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((done) => (resolve = done));
	return { promise, resolve };
}

beforeEach(() => setConfigForTesting(makeTestConfig()));
afterEach(() => setConfigForTesting(null));

describe('non-blocking player notifications', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.guild.mockResolvedValue({ enableController: true, volume: 10 });
		mocks.pinned.mockResolvedValue(null);
		let sequence = 0;
		mocks.send.mockImplementation(async () => message(`message-${++sequence}`));
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('finishes a deferred slash reply without fetching the reply again', async () => {
		mocks.pinned.mockResolvedValue('channel');
		const editReply = vi.fn().mockResolvedValue(message('slash'));
		const interaction = { deferred: true, replied: false, editReply, reply: vi.fn(), fetchReply: vi.fn(), channelId: 'channel' };
		await new PlayerNotifier(deps).sendController(player(), interaction as unknown as ChatInputCommandInteraction);
		expect(editReply).toHaveBeenCalledTimes(1);
		expect(interaction.reply).not.toHaveBeenCalled();
		expect(interaction.fetchReply).not.toHaveBeenCalled();
	});

	it('keeps the pinned panel and the player channel when the command runs in another channel', async () => {
		mocks.pinned.mockResolvedValue('channel');
		const current = player();
		const panel = message('panel');
		current.controller = panel as unknown as Message;
		current.messageId = 'panel';
		const editReply = vi.fn().mockResolvedValue(message('reply'));
		const interaction = { channelId: 'elsewhere', deferred: true, editReply } as unknown as ChatInputCommandInteraction;

		await new PlayerNotifier(deps).sendController(current, interaction);

		expect(editReply).toHaveBeenCalledOnce();
		expect(panel.delete).not.toHaveBeenCalled();
		expect(current).toMatchObject({ messageId: 'panel', textChannelId: 'channel' });
	});

	it('uses the callback message for a direct reply without an extra fetch', async () => {
		const reply = vi.fn().mockResolvedValue({ resource: { message: message('slash') } });
		const interaction = { deferred: false, replied: false, reply, fetchReply: vi.fn(), channelId: 'channel' };
		await new PlayerNotifier(deps).sendController(player(), interaction as unknown as ChatInputCommandInteraction);
		expect(reply.mock.calls[0]![0].withResponse).toBe(true);
		expect(interaction.fetchReply).not.toHaveBeenCalled();
	});

	it('skips edits when nothing on screen changed', async () => {
		mocks.pinned.mockResolvedValue('channel');
		vi.useFakeTimers();
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		for (let i = 0; i < 5; i++) {
			notifier.updateController(current);
			await vi.advanceTimersByTimeAsync(300);
		}
		expect(mocks.edits).not.toHaveBeenCalled();
		Object.defineProperty(current, 'position', { value: 1000 });
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(300);
		expect(mocks.edits).toHaveBeenCalledTimes(1);
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(300);
		expect(mocks.edits).toHaveBeenCalledTimes(1);
	});

	it('방금 고친 화면은 진행 시간만 바꾸려고 또 고치지 않아요', async () => {
		vi.useFakeTimers();
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		Object.defineProperty(current, 'position', { get: () => Date.now() });
		await vi.advanceTimersByTimeAsync(1_000);
		notifier.onPlayerUpdate(current);
		await vi.advanceTimersByTimeAsync(300);
		expect(mocks.edits).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(3_700);
		notifier.onPlayerUpdate(current);
		await vi.advanceTimersByTimeAsync(300);
		expect(mocks.edits).toHaveBeenCalledTimes(1);
	});

	it('버튼으로 다시 그릴 때는 화면이 같거나 자동 패널이 꺼져 있어도 고쳐요', async () => {
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		mocks.guild.mockResolvedValue({ enableController: false, volume: 10 });
		await notifier.redraw(current, current.controller!);
		expect(mocks.edits).toHaveBeenCalledTimes(1);
	});

	it('고정 패널은 지우지 않고, 하던 수정이 끝난 뒤 쉬는 화면으로 바꿔요', async () => {
		mocks.pinned.mockResolvedValue('channel');
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		const panel = current.controller as unknown as TestMessage;
		const slow = pending<unknown>();
		panel.edit.mockReturnValueOnce(slow.promise);
		const redraw = notifier.redraw(current, current.controller!);
		await vi.waitFor(() => expect(panel.edit).toHaveBeenCalledTimes(1));

		await notifier.deleteController(current);
		expect(panel.edit).toHaveBeenCalledTimes(1);
		slow.resolve(message('late'));
		await redraw;
		await vi.waitFor(() => expect(panel.edit).toHaveBeenCalledTimes(2));
		expect(JSON.stringify(panel.edit.mock.calls[1]![0].components[0].toJSON())).toContain('재생 중인 곡이 없어요');
		expect(panel.delete).not.toHaveBeenCalled();
		expect(current.messageId).toBeNull();
	});

	it('stop() clears debounce timers and the progress tick, and later updates create no timers', async () => {
		vi.useFakeTimers();
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		notifier.updateController(current);
		expect(vi.getTimerCount()).toBeGreaterThanOrEqual(2);

		await notifier.stop();
		expect(vi.getTimerCount()).toBe(0);

		notifier.updateController(current);
		expect(vi.getTimerCount()).toBe(0);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(mocks.edits).not.toHaveBeenCalled();
	});

	it('keeps the newest controller state when an older update is waiting on settings', async () => {
		vi.useFakeTimers();
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		const firstSettings = pending<{ enableController: boolean; volume: number }>();
		mocks.guild.mockReturnValueOnce(firstSettings.promise);
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(300);
		current.paused = true;
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(300);
		firstSettings.resolve({ enableController: true, volume: 10 });
		await vi.waitFor(() => expect(mocks.edits).toHaveBeenCalledTimes(1));
		expect(mocks.edits.mock.calls[0]![1].components[0].toJSON().paused).toBe(true);
	});

	it('does not revive a controller after deletion while the send is in flight', async () => {
		const posting = pending<TestMessage>();
		mocks.send.mockReturnValue(posting.promise);
		const notifier = new PlayerNotifier(deps);
		const current = player();
		const result = notifier.sendController(current);
		await vi.waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1));
		await notifier.deleteController(current);
		const stale = message('stale');
		posting.resolve(stale);
		await result;
		expect(stale.delete).toHaveBeenCalledTimes(1);
		expect(current.messageId).toBeNull();
	});

	it('skips queued controller sends after the player is destroyed', async () => {
		const posting = pending<TestMessage>();
		mocks.send.mockReturnValue(posting.promise);
		const notifier = new PlayerNotifier(deps);
		const current = player();
		const first = notifier.sendController(current);
		await vi.waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1));
		const second = notifier.sendController(current);
		await notifier.onPlayerDestroy(current);
		posting.resolve(message('stale'));
		await Promise.all([first, second]);
		expect(mocks.send).toHaveBeenCalledTimes(1);
		expect(current.messageId).toBeNull();
	});

	it('recreates a missing pinned controller without blocking the next queued update', async () => {
		vi.useFakeTimers();
		mocks.pinned.mockResolvedValue('channel');
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		(current.controller!.edit as Mock).mockRejectedValue({ code: 10008 });
		Object.defineProperty(current, 'position', { value: 1000, configurable: true });
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(300);
		expect(mocks.send).toHaveBeenCalledTimes(2);
		expect(current.messageId).toBe('message-2');
		Object.defineProperty(current, 'position', { value: 2000 });
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(300);
		expect(mocks.edits).toHaveBeenCalledTimes(1);
		expect(mocks.edits.mock.calls[0]![0]).toBe('message-2');
	});

	it('does not recreate a pinned controller if it is cleared while checking the channel', async () => {
		vi.useFakeTimers();
		mocks.pinned.mockResolvedValue('channel');
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		(current.controller!.edit as Mock).mockRejectedValue({ code: 10008 });
		Object.defineProperty(current, 'position', { value: 1000 });
		const recheck = pending<string | null>();
		mocks.pinned.mockResolvedValueOnce('channel').mockReturnValueOnce(recheck.promise);
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(300);
		expect(mocks.pinned).toHaveBeenCalledTimes(4);
		await notifier.deleteController(current);
		recheck.resolve('channel');
		await vi.advanceTimersByTimeAsync(0);
		expect(mocks.send).toHaveBeenCalledTimes(1);
		expect(current.messageId).toBeNull();
	});

	it('runs a queued send before further updates even while updates keep arriving', async () => {
		vi.useFakeTimers();
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		const editing = pending<TestMessage>();
		(current.controller!.edit as Mock).mockReturnValue(editing.promise);
		Object.defineProperty(current, 'position', { value: 1000, configurable: true });
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(300);
		expect(mocks.edits).not.toHaveBeenCalled();
		expect(current.controller!.edit).toHaveBeenCalledTimes(1);

		const sent = notifier.sendController(current);
		for (let i = 2; i < 6; i++) {
			Object.defineProperty(current, 'position', { value: i * 1000, configurable: true });
			notifier.updateController(current);
			await vi.advanceTimersByTimeAsync(300);
		}
		editing.resolve(message('message-1'));
		await sent;
		expect(mocks.send).toHaveBeenCalledTimes(2);
		expect(current.messageId).toBe('message-2');
		// No edit of the old controller slipped in between the slow edit and the queued send.
		expect(mocks.edits).not.toHaveBeenCalled();
	});

	it('posts only the newest of several queued automatic sends', async () => {
		const posting = pending<TestMessage>();
		mocks.send.mockReturnValueOnce(posting.promise);
		const notifier = new PlayerNotifier(deps);
		const current = player();
		const first = notifier.sendController(current);
		await vi.waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1));
		const rest = [notifier.sendController(current), notifier.sendController(current), notifier.sendController(current)];
		const stale = message('stale');
		posting.resolve(stale);
		await Promise.all([first, ...rest]);
		expect(stale.delete).toHaveBeenCalledTimes(1);
		expect(mocks.send).toHaveBeenCalledTimes(2);
		expect(current.messageId).toBe('message-1');
	});

	it('replaces an older slash reply with a newer one but never lets an automatic send swallow it', async () => {
		const notifier = new PlayerNotifier(deps);
		const current = player();
		const posting = pending<TestMessage>();
		mocks.send.mockReturnValueOnce(posting.promise);
		const blocker = notifier.sendController(current);
		await vi.waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1));
		const older = { deferred: true, editReply: vi.fn(), deleteReply: vi.fn().mockResolvedValue(undefined), channelId: 'channel' };
		const newer = { deferred: true, editReply: vi.fn().mockResolvedValue(message('newer')), deleteReply: vi.fn(), channelId: 'channel' };
		const olderRun = notifier.sendController(current, older as unknown as ChatInputCommandInteraction);
		const newerRun = notifier.sendController(current, newer as unknown as ChatInputCommandInteraction);
		const autoRun = notifier.sendController(current);
		posting.resolve(message('blocker'));
		await Promise.all([blocker, olderRun, newerRun, autoRun]);
		expect(older.editReply).not.toHaveBeenCalled();
		expect(older.deleteReply).toHaveBeenCalledTimes(1);
		expect(newer.editReply).toHaveBeenCalledTimes(1);
		expect(newer.deleteReply).not.toHaveBeenCalled();
	});

	it('releases the guild queue when a Discord call never settles', async () => {
		vi.useFakeTimers();
		mocks.send.mockReturnValueOnce(new Promise(() => {}));
		const customDeps = {
			...(deps as object),
			config: { ...DEFAULT_LAVALINK_CONFIG, notifier: { ...DEFAULT_LAVALINK_CONFIG.notifier, operationTimeoutMs: 1000 } }
		} as never;
		const notifier = new PlayerNotifier(customDeps);
		const current = player();
		const stuck = notifier.sendController(current);
		await vi.advanceTimersByTimeAsync(0);
		const next = notifier.sendController(current);
		await vi.advanceTimersByTimeAsync(1000);
		await Promise.all([stuck, next]);
		expect(mocks.send).toHaveBeenCalledTimes(2);
		expect(current.messageId).toBe('message-1');
		expect(mocks.logger.warn).toHaveBeenCalledWith(expect.stringContaining('releasing the queue'));
	});

	it('removes a deferred loading response and propagates a failed send', async () => {
		const error = new Error('Discord request failed');
		const interaction = { deferred: true, editReply: vi.fn().mockRejectedValue(error), deleteReply: vi.fn().mockResolvedValue(undefined) };
		await expect(new PlayerNotifier(deps).sendController(player(), interaction as unknown as ChatInputCommandInteraction)).rejects.toThrow(error);
		expect(interaction.deleteReply).toHaveBeenCalledTimes(1);
	});

	it('keeps rendering and updating a pinned panel channel even when enableController is false', async () => {
		vi.useFakeTimers();
		mocks.pinned.mockResolvedValue('channel');
		mocks.guild.mockResolvedValue({ enableController: false, volume: 10 });
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		expect(mocks.send).toHaveBeenCalledTimes(1);

		Object.defineProperty(current, 'position', { value: 2000, configurable: true });
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(300);
		expect(mocks.edits).toHaveBeenCalledTimes(1);
	});

	it('skips automatic send and updates on a non-pinned channel when enableController is false', async () => {
		mocks.pinned.mockResolvedValue(null);
		mocks.guild.mockResolvedValue({ enableController: false, volume: 10 });
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		expect(mocks.send).not.toHaveBeenCalled();
	});

	it('renders the live player.volume over the stored guild volume', async () => {
		mocks.guild.mockResolvedValue({ enableController: true, volume: 100 });
		const notifier = new PlayerNotifier(deps);
		const current = Object.assign(player(), { volume: 42 }) as unknown as CustomPlayer;
		await notifier.sendController(current);
		expect(mocks.send.mock.calls[0]![0].components[0].toJSON().volume).toBe(42);
	});
});
