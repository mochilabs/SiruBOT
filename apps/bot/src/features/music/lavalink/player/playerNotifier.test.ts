import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { setConfigForTesting } from '../../../../lib/config.ts';
import { makeTestConfig } from '../../../../lib/config.testing.ts';
import type { ChatInputCommandInteraction, Message } from 'discord.js';
import type { CustomPlayer } from './customPlayer.ts';
import { DEFAULT_LAVALINK_CONFIG } from '../deps.ts';
import { TTS_CLIP_REQUESTER_ID } from '../requester.ts';
import type { PanelLyricFrame } from './lyricCues.ts';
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
	controllerView: ({ player, volume, lyric }: { player: CustomPlayer; volume: number; lyric?: PanelLyricFrame | null }) => {
		const snapshot = {
			track: player.queue.current?.info.identifier,
			paused: player.paused,
			clock: `-# ${Math.floor(player.position / 1000)} ■□`,
			volume,
			lyric: lyric?.current.join('\n')
		};
		// 초는 진행 줄에만 적혀서, 따로 꺼내 보는 값은 화면 비교에 들어가지 않게 숨겨요.
		Object.defineProperty(snapshot, 'second', { value: Math.floor(player.position / 1000) });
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
		await vi.advanceTimersByTimeAsync(4_700);
		notifier.onPlayerUpdate(current);
		await vi.advanceTimersByTimeAsync(300);
		expect(mocks.edits).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(3_700);
		notifier.onPlayerUpdate(current);
		await vi.advanceTimersByTimeAsync(300);
		expect(mocks.edits).toHaveBeenCalledTimes(1);
	});

	it('따로 도착한 급하지 않은 변화는 쌓아서 한 번에, 급한 변화가 있으면 거기에 실어요', async () => {
		vi.useFakeTimers();
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		for (const identifier of ['b', 'c', 'd']) {
			Object.assign(current.queue, { current: { info: { identifier } } });
			notifier.updateSoon(current);
			await vi.advanceTimersByTimeAsync(500);
		}
		expect(mocks.edits).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(3_000);
		expect(mocks.edits).toHaveBeenCalledTimes(1);

		Object.assign(current.queue, { current: { info: { identifier: 'e' } } });
		notifier.updateSoon(current);
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(200);
		expect(mocks.edits).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(mocks.edits).toHaveBeenCalledTimes(2);
	});

	it('버튼으로 다시 그릴 때는 화면이 같거나 자동 패널이 꺼져 있어도 고쳐요', async () => {
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		mocks.guild.mockResolvedValue({ enableController: false, volume: 10 });
		await notifier.redraw(current, current.controller!);
		expect(mocks.edits).toHaveBeenCalledTimes(1);
	});

	it('버튼을 연달아 누르면 첫 번째만 바로 고치고 나머지는 모아서 한 번 고쳐요', async () => {
		vi.useFakeTimers();
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		await notifier.redraw(current, current.controller!);
		expect(mocks.edits).toHaveBeenCalledTimes(1);
		for (let i = 0; i < 4; i++) {
			await vi.advanceTimersByTimeAsync(100);
			await notifier.redraw(current, current.controller!);
		}
		expect(mocks.edits).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(mocks.edits).toHaveBeenCalledTimes(2);
	});

	it('버튼을 오래 연타해도 디스코드가 받는 만큼만 고쳐요', async () => {
		vi.useFakeTimers();
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		for (let i = 0; i < 50; i++) {
			await notifier.redraw(current, current.controller!);
			await vi.advanceTimersByTimeAsync(200);
		}
		// 처음 네 번과, 10초 동안 1.1초에 한 번씩이에요.
		expect(mocks.edits.mock.calls.length).toBeLessThanOrEqual(14);
		expect(mocks.edits.mock.calls.length).toBeGreaterThan(9);
	});

	it('버튼이 다시 그리면 기다리던 수정은 따로 보내지 않아요', async () => {
		vi.useFakeTimers();
		const notifier = new PlayerNotifier(deps);
		const current = player();
		await notifier.sendController(current);
		Object.defineProperty(current, 'position', { get: () => Date.now() });
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(100);
		await notifier.redraw(current, current.controller!);
		await vi.advanceTimersByTimeAsync(2_000);
		expect(mocks.edits).toHaveBeenCalledTimes(1);
	});

	it('그 사이 새 플레이어가 곡을 틀었으면 쉬는 화면으로 덮지 않아요', async () => {
		mocks.pinned.mockResolvedValue('channel');
		const current = player();
		let live = current;
		const notifier = new PlayerNotifier({ ...(deps as object), audio: { getPlayer: () => live } } as never);
		await notifier.sendController(current);
		const panel = current.controller as unknown as TestMessage;
		live = player();
		await notifier.onPlayerDestroy(current);
		await notifier.stop();
		expect(panel.edit).not.toHaveBeenCalled();
	});

	it('새 플레이어가 낭독만 하고 있으면 패널을 그릴 사람이 없어서 쉬는 화면으로 바꿔요', async () => {
		mocks.pinned.mockResolvedValue('channel');
		const current = player();
		let live = current;
		const notifier = new PlayerNotifier({ ...(deps as object), audio: { getPlayer: () => live } } as never);
		await notifier.sendController(current);
		const panel = current.controller as unknown as TestMessage;
		live = player();
		Object.assign(live.queue.current!, { requester: { id: TTS_CLIP_REQUESTER_ID } });
		await notifier.onPlayerDestroy(current);
		await notifier.stop();
		expect(JSON.stringify(panel.edit.mock.calls.at(-1)![0].components[0].toJSON())).toContain('재생 중인 곡이 없어요');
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
		await vi.advanceTimersByTimeAsync(1_250);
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

describe('고정 패널 실시간 가사', () => {
	const SONG_MS = 240_000;
	const search = vi.fn();
	let listeners: Array<{ user: { bot: boolean }; voice: { deaf: boolean } }>;

	const lrc = (startsMs: number[]) =>
		startsMs
			.map(
				(ms, index) =>
					`[${String(Math.floor(ms / 60_000)).padStart(2, '0')}:${((ms % 60_000) / 1000).toFixed(3).padStart(6, '0')}]줄 ${index}`
			)
			.join('\n');
	const answer = (syncedLyrics: string, over: object = {}) => [
		{ trackName: 'a', artistName: 'b', plainLyrics: null, syncedLyrics, timing: 'exact', ...over }
	];
	const shown = () =>
		mocks.edits.mock.calls.map(([, payload]) => payload.components[0].toJSON() as { lyric?: string; second: number; volume: number });

	function setup({ panelLyrics = true, over = {} as object } = {}) {
		const voice = { isVoiceBased: () => true, members: { filter: (test: (m: unknown) => boolean) => ({ size: listeners.filter(test).length }) } };
		const channels = new Map<string, unknown>([
			['channel', { isSendable: () => true, send: mocks.send }],
			['voice', voice]
		]);
		return new PlayerNotifier({
			...(deps as object),
			dataApi: { searchLyricsForTrack: search },
			client: { channels: { cache: channels } },
			config: { ...DEFAULT_LAVALINK_CONFIG, notifier: { ...DEFAULT_LAVALINK_CONFIG.notifier, panelLyrics } },
			...over
		} as never);
	}

	/** 실제처럼 시간이 흐르는 플레이어예요. seek로 위치를 옮겨요. */
	function playing() {
		let base = Date.now();
		let frozen: number | null = null;
		const current = player();
		Object.assign(current, { voiceChannelId: 'voice', volume: 50, repeatMode: 'off', chapters: [] });
		current.queue.current!.info.duration = SONG_MS;
		Object.defineProperties(current, {
			position: { get: () => frozen ?? Date.now() - base },
			paused: { get: () => frozen !== null }
		});
		return {
			current,
			seek: (ms: number) => void (base = Date.now() - ms),
			pause: () => void (frozen = Date.now() - base),
			resume: () => {
				base = Date.now() - frozen!;
				frozen = null;
			}
		};
	}

	async function run(notifier: PlayerNotifier, current: CustomPlayer, ms: number) {
		for (let at = 0; at < ms; at += 5_000) {
			await vi.advanceTimersByTimeAsync(Math.min(5_000, ms - at));
			notifier.onPlayerUpdate(current);
		}
	}

	beforeEach(() => {
		vi.resetAllMocks();
		vi.useFakeTimers();
		listeners = [{ user: { bot: false }, voice: { deaf: false } }];
		mocks.guild.mockResolvedValue({ enableController: true, volume: 10, panelChannelId: 'channel', panelLyrics: true });
		mocks.pinned.mockResolvedValue('channel');
		let sequence = 0;
		mocks.send.mockImplementation(async () => message(`message-${++sequence}`));
		search.mockResolvedValue(answer(lrc([4_000, 10_000, 16_000, 22_000])));
	});
	afterEach(() => vi.useRealTimers());

	it('가사를 줄이 시작하기 직전에 진행 시간과 함께 한 번에 고쳐요', async () => {
		const found = answer(lrc([4_000, 10_000, 16_000, 22_000]));
		search.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve(found), 1_000)));
		const notifier = setup();
		const { current } = playing();
		await notifier.sendController(current);
		await vi.advanceTimersByTimeAsync(3_600);
		expect(shown().at(-1)?.lyric).toBe('');
		await vi.advanceTimersByTimeAsync(200);
		expect(shown().at(-1)).toMatchObject({ lyric: '줄 0', second: 3 });
		await run(notifier, current, 20_000);
		expect(shown().map((view) => view.lyric)).toEqual(['', '줄 0', '줄 1', '줄 2', '줄 3']);
	});

	it('가사와 5초 갱신이 같은 순간에 와도 한 번만 고쳐요', async () => {
		const notifier = setup();
		const { current } = playing();
		await notifier.sendController(current);
		await vi.advanceTimersByTimeAsync(9_600);
		mocks.edits.mockClear();
		notifier.onPlayerUpdate(current);
		await vi.advanceTimersByTimeAsync(120);
		notifier.onPlayerUpdate(current);
		await vi.advanceTimersByTimeAsync(1_500);
		expect(shown().map((view) => view.lyric)).toEqual(['줄 1']);
	});

	it.each([
		['줄이 바뀐 직후 타이머보다 먼저 온', 10_005, 0],
		['위치를 조금 앞으로 고쳐서 줄을 넘긴', 9_980, 60],
		['위치를 1.5초 앞으로 고친', 9_000, 1_500]
	])('%s 5초 갱신에도 그 줄을 빼먹지 않아요', async (_name, at, correction) => {
		search.mockResolvedValue(answer(lrc([1_000, 6_800, 10_300, 13_800])));
		const notifier = setup();
		const { current, seek } = playing();
		await notifier.sendController(current);
		await vi.advanceTimersByTimeAsync(at);
		seek(at + correction);
		notifier.onPlayerUpdate(current);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(shown().at(-1)?.lyric).toBe('줄 2');
		await vi.advanceTimersByTimeAsync(4_000);
		expect(shown().map((view) => view.lyric)).toEqual(['줄 0', '줄 1', '줄 2', '줄 3']);
	});

	it('패널을 새로 보내는 동안 시작한 줄은 보낸 뒤 바로 보여줘요', async () => {
		const notifier = setup();
		const { current } = playing();
		await notifier.sendController(current);
		await vi.advanceTimersByTimeAsync(9_000);
		mocks.edits.mockClear();
		mocks.send.mockImplementationOnce(() => new Promise((resolve) => setTimeout(() => resolve(message('resent')), 1_500)));
		void notifier.sendController(current);
		await vi.advanceTimersByTimeAsync(1_700);
		expect(shown().map((view) => view.lyric)).toEqual(['줄 1']);
	});

	it.each([
		['느린 노래', 6_500, 32],
		['보통 노래', 4_000, 55],
		['빠른 랩', 1_500, 75]
	])('%s에서도 자동 수정은 어떤 5초에도 4번 이하예요', async (_name, gap, limit) => {
		let seed = 11;
		const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
		const starts: number[] = [];
		for (let at = 15_000; at < SONG_MS - 15_000; at += 300 + random() * gap * 2) starts.push(Math.round(at));
		search.mockResolvedValue(answer(lrc(starts)));
		const notifier = setup();
		const { current } = playing();
		await notifier.sendController(current);
		await vi.advanceTimersByTimeAsync(5_000);
		mocks.edits.mockReset();
		const times: number[] = [];
		mocks.edits.mockImplementation(() => void times.push(Date.now()));
		await run(notifier, current, SONG_MS - 10_000);
		for (let i = 4; i < times.length; i++) expect(times[i]! - times[i - 4]!).toBeGreaterThanOrEqual(5_000);
		expect(times.length).toBeLessThanOrEqual(limit);
		expect(times.length).toBeGreaterThan(24);
	});

	it('갱신을 부탁받아도 달라진 게 시간뿐이면 고치지 않고, 시간을 옮겼으면 고쳐요', async () => {
		search.mockResolvedValue(answer(lrc([100_000])));
		const notifier = setup();
		const { current, seek } = playing();
		await notifier.sendController(current);
		await vi.advanceTimersByTimeAsync(3_000);
		mocks.edits.mockClear();
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(500);
		expect(mocks.edits).not.toHaveBeenCalled();
		seek(60_000);
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(500);
		expect(shown().map((view) => view.second)).toEqual([60]);
	});

	it('웹이나 명령어로 시간을 옮기거나 볼륨을 바꾸면 방금 고쳤어도 다음 5초 갱신에 맞춰요', async () => {
		const notifier = setup();
		const { current, seek } = playing();
		await notifier.sendController(current);
		await vi.advanceTimersByTimeAsync(9_900);
		mocks.edits.mockClear();
		seek(17_000);
		notifier.onPlayerUpdate(current);
		await vi.advanceTimersByTimeAsync(1_300);
		expect(shown().map((view) => view.lyric)).toEqual(['줄 2']);
		current.volume = 80;
		notifier.onPlayerUpdate(current);
		await vi.advanceTimersByTimeAsync(1_300);
		expect(shown().at(-1)?.volume).toBe(80);
	});

	it('일시정지하면 마지막 줄에 멈추고, 다시 재생하면 이어져요', async () => {
		const notifier = setup();
		const { current, pause, resume } = playing();
		await notifier.sendController(current);
		await vi.advanceTimersByTimeAsync(5_000);
		pause();
		await notifier.redraw(current, current.controller!);
		mocks.edits.mockClear();
		await run(notifier, current, 30_000);
		expect(mocks.edits).not.toHaveBeenCalled();
		resume();
		await notifier.redraw(current, current.controller!);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(shown().map((view) => view.lyric)).toEqual(['줄 0', '줄 1']);
	});

	it('듣는 사람이 없으면 가사와 시간을 고치지 않고, 돌아오면 5초 안에 이어져요', async () => {
		const notifier = setup();
		const { current } = playing();
		await notifier.sendController(current);
		await run(notifier, current, 5_000);
		listeners = [
			{ user: { bot: true }, voice: { deaf: false } },
			{ user: { bot: false }, voice: { deaf: true } }
		];
		await vi.advanceTimersByTimeAsync(400);
		mocks.edits.mockClear();
		await run(notifier, current, 10_000);
		expect(mocks.edits).not.toHaveBeenCalled();
		listeners = [{ user: { bot: false }, voice: { deaf: false } }];
		await run(notifier, current, 5_000);
		await vi.advanceTimersByTimeAsync(400);
		expect(shown().at(-1)?.lyric).toBe('줄 2');
	});

	it('봇 전체 몫을 다 쓰면 쌓지 않고 그 묶음만 건너뛰어요', async () => {
		const notifier = setup({ over: { shardInfo: { shardIds: [0], shardCount: 100 } } });
		const first = playing().current;
		const second = Object.assign(playing().current, { guildId: 'other' });
		await notifier.sendController(first);
		await notifier.sendController(second);
		await vi.advanceTimersByTimeAsync(3_000);
		mocks.edits.mockClear();
		mocks.guild.mockClear();
		await vi.advanceTimersByTimeAsync(3_000);
		expect(shown().map((view) => view.lyric)).toEqual(['줄 0']);
		// 플레이어마다 한 번만 그려요. 한 번 그릴 때 설정을 두 번 읽어요.
		expect(mocks.guild).toHaveBeenCalledTimes(4);
	});

	it('일반 채널과 가사를 끈 서버와 환경 변수를 끈 봇에서는 가사를 찾지 않아요', async () => {
		const guild = { enableController: true, volume: 10, panelChannelId: 'channel', panelLyrics: true };
		mocks.guild.mockResolvedValue({ ...guild, panelChannelId: 'elsewhere' });
		await setup().sendController(playing().current);
		mocks.guild.mockResolvedValue({ ...guild, panelLyrics: false });
		await setup().sendController(playing().current);
		mocks.guild.mockResolvedValue(guild);
		const off = setup({ panelLyrics: false });
		await off.sendController(playing().current);
		expect(search).not.toHaveBeenCalled();
		expect(await off.showsLyricsIn('guild', 'channel')).toBe(false);
		expect(await setup().showsLyricsIn('guild', 'channel')).toBe(true);
		expect(await setup().showsLyricsIn('guild', 'elsewhere')).toBe(false);
	});

	it('일반 채널에서도 실시간 가사를 켜면 카드 안에서 흐르고, 끄면 멈춰요', async () => {
		mocks.guild.mockResolvedValue({ enableController: true, volume: 10, panelChannelId: 'elsewhere', panelLyrics: false });
		const { current } = playing();
		const notifier = setup({ over: { audio: { getPlayer: () => current } } });
		await notifier.sendController(current);
		expect(search).not.toHaveBeenCalled();

		current.cardLyrics = true;
		notifier.updateController(current);
		await run(notifier, current, 20_000);
		expect(shown().map((view) => view.lyric)).toEqual(expect.arrayContaining(['줄 0', '줄 1', '줄 2']));
		expect(await notifier.showsLyricsIn('guild', 'channel')).toBe(true);

		current.cardLyrics = false;
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(shown().at(-1)?.lyric).toBeUndefined();
		mocks.edits.mockClear();
		await vi.advanceTimersByTimeAsync(8_000);
		expect(mocks.edits).not.toHaveBeenCalled();
	});

	it('길이가 어긋난 가사는 패널에 나오지 않아요', async () => {
		search.mockResolvedValue(answer(lrc([4_000, 10_000]), { timing: 'near' }));
		const notifier = setup();
		const { current } = playing();
		await notifier.sendController(current);
		await run(notifier, current, 15_000);
		expect(shown().every((view) => view.lyric === undefined)).toBe(true);
	});

	it('서버에서 가사를 끄면 칸이 사라지고 타이머도 멈춰요', async () => {
		const notifier = setup();
		const { current } = playing();
		await notifier.sendController(current);
		await vi.advanceTimersByTimeAsync(5_000);
		mocks.guild.mockResolvedValue({ enableController: true, volume: 10, panelChannelId: 'channel', panelLyrics: false });
		notifier.updateController(current);
		await vi.advanceTimersByTimeAsync(400);
		expect(shown().at(-1)?.lyric).toBeUndefined();
		mocks.edits.mockClear();
		await vi.advanceTimersByTimeAsync(8_000);
		expect(mocks.edits).not.toHaveBeenCalled();
	});

	it('재생이 끝나면 늦은 가사 수정이 쉬는 화면을 덮지 않고, stop() 뒤에는 타이머가 없어요', async () => {
		const notifier = setup();
		const { current } = playing();
		await notifier.sendController(current);
		await vi.advanceTimersByTimeAsync(3_000);
		await notifier.onPlayerDestroy(current);
		await vi.advanceTimersByTimeAsync(20_000);
		expect(JSON.stringify(mocks.edits.mock.calls.at(-1)![1].components[0].toJSON())).toContain('재생 중인 곡이 없어요');

		const next = playing().current;
		await notifier.sendController(next);
		await vi.advanceTimersByTimeAsync(1_000);
		await notifier.stop();
		expect(vi.getTimerCount()).toBe(0);
	});

	it('느린 수정 뒤에는 30초 동안 5초 갱신으로만 고쳐요', async () => {
		const notifier = setup();
		search.mockResolvedValue(answer(lrc(Array.from({ length: 30 }, (_, index) => 4_000 + index * 3_100))));
		const { current } = playing();
		await notifier.sendController(current);
		await vi.advanceTimersByTimeAsync(1_000);
		(current.controller!.edit as Mock).mockImplementationOnce(
			() => new Promise((resolve) => setTimeout(() => resolve(message('message-1')), 3_500))
		);
		await vi.advanceTimersByTimeAsync(7_000);
		mocks.edits.mockClear();
		await run(notifier, current, 20_000);
		expect(mocks.edits.mock.calls.length).toBeLessThanOrEqual(4);
		expect(shown().at(-1)?.lyric).toMatch(/^줄 /);
	});
});

describe('1시간이 지난 메시지', () => {
	const MINUTE = 60_000;
	const NOW = new Date('2026-01-01T12:00:00Z').getTime();
	const order: string[] = [];
	const row: Record<string, unknown> = {};
	let channel: { lastMessageId: string | null; [key: string]: unknown };

	const aged = (id: string, minutes: number) => {
		const made = message(id);
		Object.assign(made, { createdTimestamp: Date.now() - minutes * MINUTE });
		made.edit.mockImplementation(async () => (order.push(`edit ${id}`), made));
		made.delete.mockImplementation(async () => void order.push(`delete ${id}`));
		return made;
	};

	function setup(panel: TestMessage | null) {
		Object.assign(row, { enableController: true, volume: 10, panelChannelId: panel && 'channel', panelMessageId: panel?.id ?? null });
		mocks.pinned.mockResolvedValue(panel && 'channel');
		channel = {
			guildId: 'guild',
			lastMessageId: null,
			isSendable: () => true,
			isTextBased: () => true,
			isDMBased: () => false,
			messages: { fetch: async () => panel },
			send: mocks.send
		};
		return new PlayerNotifier({
			...(deps as object),
			guildService: {
				getGuild: async () => row,
				upsertField: async (_guild: string, key: string, value: unknown) => {
					order.push(`store ${String(value)}`);
					row[key] = value;
					return row;
				}
			},
			trackService: { getRecentGuildTracks: async () => [] },
			client: { channels: { cache: new Map([['channel', channel]]) } }
		} as never);
	}

	/** 볼륨을 바꿔 가며 화면을 여러 번 고쳐요. */
	async function editFor(notifier: PlayerNotifier, target: CustomPlayer, seconds: number) {
		for (let at = 0; at < seconds; at += 5) {
			Object.assign(target, { position: target.position + 5_000 });
			notifier.onPlayerUpdate(target);
			await vi.advanceTimersByTimeAsync(5_000);
		}
	}

	beforeEach(() => {
		vi.resetAllMocks();
		vi.useFakeTimers({ now: NOW });
		order.length = 0;
		mocks.send.mockImplementation(async () => (order.push('send new'), aged('new', 0)));
	});
	afterEach(() => vi.useRealTimers());

	it('오래된 고정 패널에서 틀기 시작하면 새로 보내 저장한 뒤 옛것을 지워요', async () => {
		const target = player();
		await setup(aged('old', 90)).sendController(target);
		expect(order).toEqual(['send new', 'store new', 'delete old']);
		expect(target.messageId).toBe('new');
	});

	it('얼마 안 된 고정 패널은 그대로 고쳐 써요', async () => {
		await setup(aged('old', 10)).sendController(player());
		expect(order).toEqual(['edit old']);
	});

	it('트는 동안 1시간에 가까워지면 한 번만 갈아 끼워요', async () => {
		const target = player();
		const notifier = setup(aged('old', 29));
		await notifier.sendController(target);
		for (let minute = 0; minute < 40; minute++) await editFor(notifier, target, 60);
		const swap = order.indexOf('send new');
		expect(swap).toBeGreaterThan(0);
		expect(order.slice(0, swap).every((step) => step === 'edit old')).toBe(true);
		expect(order.slice(swap, swap + 3)).toEqual(['send new', 'store new', 'delete old']);
		expect(order.slice(swap + 3).every((step) => step === 'edit new')).toBe(true);
		await notifier.stop();
	});

	it('새로 보낼 수 없으면 옛 패널을 고쳐 쓰고, 고칠 때마다 다시 보내 보지 않아요', async () => {
		const target = player();
		const notifier = setup(aged('old', 90));
		mocks.send.mockRejectedValue(new Error('Missing Permissions'));
		await notifier.sendController(target);
		await editFor(notifier, target, 60);
		expect(mocks.send).toHaveBeenCalledOnce();
		expect(row.panelMessageId).toBe('old');
		// 저절로 고치는 것은 10초에 한 번까지예요.
		expect(order.filter((step) => step === 'edit old').length).toBeLessThanOrEqual(7);
		expect(order).not.toContain('delete old');
		await notifier.stop();
	});

	it('갈아 끼우는 사이 재생이 끝나면 지난 곡이 남은 메시지를 모두 지워요', async () => {
		const target = player();
		const notifier = setup(aged('old', 90));
		const sent = pending<TestMessage>();
		mocks.send.mockReturnValue(sent.promise);
		const sending = notifier.sendController(target);
		await vi.advanceTimersByTimeAsync(0);
		await notifier.onPlayerDestroy(target);
		sent.resolve(aged('new', 0));
		await sending;
		expect(order).toEqual(['delete new', 'delete old']);
	});

	it('대화 사이에 낀 일반 카드는 자리를 지키고 천천히 고쳐요', async () => {
		const target = player();
		const notifier = setup(null);
		mocks.send.mockImplementation(async () => aged('card', 0));
		await notifier.sendController(target);
		channel.lastMessageId = 'chat';
		await vi.advanceTimersByTimeAsync(60 * MINUTE);
		order.length = 0;
		await editFor(notifier, target, 60);
		expect(mocks.send).toHaveBeenCalledOnce();
		expect(order.length).toBeGreaterThan(0);
		expect(order.length).toBeLessThanOrEqual(6);
		await notifier.stop();
	});

	it.each([
		['카드가 맨 아래면 그 자리에서 고쳐요', 5, 'card', ['edit card']],
		['아래에 대화가 있으면 새로 보내고 옛것을 지워요', 5, 'chat', ['delete card', 'send new']],
		['맨 아래여도 30분이 지났으면 새로 보내요', 40, 'card', ['delete card', 'send new']]
	])('일반 카드는 곡이 넘어가면 바로 바뀌어요: %s', async (_name, minutes, lastMessageId, steps) => {
		const target = player();
		const notifier = setup(null);
		mocks.send.mockImplementationOnce(async () => aged('card', 0));
		await notifier.sendController(target);
		await vi.advanceTimersByTimeAsync(minutes * MINUTE);
		channel.lastMessageId = lastMessageId;
		order.length = 0;
		Object.assign(target.queue, { current: { info: { identifier: 'b' } } });
		await notifier.onTrackStart(target);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(order).toEqual(steps);
		await notifier.stop();
	});
});

describe('다른 채널에 올린 지금 상태 카드', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.guild.mockResolvedValue({ enableController: true, volume: 10 });
		mocks.pinned.mockResolvedValue('channel');
	});

	it.each([
		[false, 1],
		[true, 0]
	])('답장이 나만 보이는지(%s)에 따라 지울 예약을 %i개 만들어요', async (ephemeral, count) => {
		const schedule = vi.fn().mockResolvedValue({ id: 'job' });
		const fetchReply = vi.fn().mockResolvedValue({ id: 'reply', channelId: 'elsewhere', flags: { has: () => ephemeral } });
		const interaction = { channelId: 'elsewhere', deferred: true, editReply: vi.fn(), fetchReply };
		await new PlayerNotifier({ ...(deps as object), guildJobScheduler: { schedule } } as never).sendController(
			player(),
			interaction as unknown as ChatInputCommandInteraction
		);
		expect(schedule).toHaveBeenCalledTimes(count);
	});
});

describe('알림 채널이 지워졌을 때', () => {
	const voice = {
		id: 'voice',
		guildId: 'guild',
		isDMBased: () => false,
		isSendable: () => true,
		send: mocks.send,
		guild: { members: { me: {} } },
		permissionsFor: () => ({ has: () => true })
	};
	const relocateDeps = { ...(deps as object), client: { channels: { cache: new Map([['voice', voice]]) } } } as never;

	beforeEach(() => {
		vi.resetAllMocks();
		mocks.guild.mockResolvedValue({ enableController: true, volume: 10 });
		mocks.pinned.mockResolvedValue(null);
		let sequence = 0;
		mocks.send.mockImplementation(async () => message(`sent-${++sequence}`));
	});

	it('음성 채널 채팅으로 옮겨 알리고 컨트롤러를 다시 보내요', async () => {
		const current = Object.assign(player(), { voiceChannelId: 'voice', messageId: 'old' });
		await new PlayerNotifier(relocateDeps).relocate(current, 'channel');
		expect(current.textChannelId).toBe('voice');
		expect(mocks.send).toHaveBeenCalledTimes(2);
		expect(current.messageId).toBe('sent-2');
	});

	it('다른 채널이 지워지면 그대로 둬요', async () => {
		const current = Object.assign(player(), { voiceChannelId: 'voice' });
		await new PlayerNotifier(relocateDeps).relocate(current, 'other');
		expect(current.textChannelId).toBe('channel');
		expect(mocks.send).not.toHaveBeenCalled();
	});
});
