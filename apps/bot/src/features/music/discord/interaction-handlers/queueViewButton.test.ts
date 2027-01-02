import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ButtonInteraction, StringSelectMenuInteraction } from 'discord.js';
import QueueFormsHandler from './queueForms.ts';
import QueueViewButtonHandler from './queueViewButton.ts';
import QueueViewSelectHandler from './queueViewSelect.ts';
import { createQueueControl } from '../../application/queueControlService.ts';
import { getTrackUid } from '../../lavalink/queue/queueWrapper.ts';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { queueList, queueTrackView } from '../views/queue.ts';
import { queueSelectionValue } from '../utils/queueSelection.ts';
import { queueViewId } from '../utils/queueViewId.ts';

const mocks = vi.hoisted(() => ({
	getPlayer: vi.fn(),
	allowed: vi.fn(),
	authorize: vi.fn(),
	skip: vi.fn(),
	preload: vi.fn(),
	move: vi.fn(),
	recommend: vi.fn(),
	confirm: vi.fn()
}));

vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		some = (value: unknown) => ({ isSome: () => true, unwrap: () => value });
		none = () => ({ isSome: () => false });
		container = {
			audio: { getPlayer: mocks.getPlayer },
			mixerService: { skip: mocks.skip, preloadUpcoming: mocks.preload },
			music: { skipNow: (_actor: unknown, opts?: { to?: number; uid?: string }) => mocks.skip(mocks.getPlayer(), opts?.to, opts?.uid) },
			queueControl: createQueueControl({
				access: { authorize: mocks.authorize } as never,
				getPlayer: () => mocks.getPlayer(),
				getUserQueuedTracks,
				removeStaleRelatedTracks: vi.fn().mockResolvedValue(undefined),
				preloadUpcoming: (...args) => mocks.preload(...args),
				publishState: vi.fn()
			})
		};
	},
	InteractionHandlerTypes: { Button: 'button', SelectMenu: 'select-menu' },
	UserError: class UserError extends Error {},
	container: { queueControl: { move: mocks.move } }
}));
vi.mock('../managers/recommendSession.ts', () => ({ openRecommendations: mocks.recommend }));
vi.mock('../../../../lib/confirmation.ts', () => ({ confirmInFollowUp: mocks.confirm }));
vi.mock('../utils/permissionCheck.ts', () => ({
	checkDJOrAlone: mocks.allowed,
	djOnlyProblem: async () => ((await mocks.allowed()) ? null : 'DJ만'),
	checkInBotVoice: async (
		_guildId: string,
		member: { permissions: { has(): boolean }; voice: { channelId: string | null } },
		botVoiceChannelId: string | null
	) => member.permissions.has() || (member.voice.channelId !== null && (botVoiceChannelId === null || member.voice.channelId === botVoiceChannelId))
}));

const USER_A = '111111111111111111';
const USER_B = '222222222222222222';

type FakeTrack = { info: { identifier: string; uri: string; title: string; author: string; duration: number }; requester: { id: string } };
type FakePlayer = {
	voiceChannelId: string;
	queue: { tracks: FakeTrack[]; current: FakeTrack | null; previous: never[]; splice: (index: number, count: number) => Promise<FakeTrack[]> };
};

function makePlayer(count: number): FakePlayer {
	const tracks: FakeTrack[] = Array.from({ length: count }, (_, index) => ({
		info: { identifier: `id-${index}`, uri: `https://music/${index}`, title: `곡 ${index}`, author: 'a', duration: 1000 },
		requester: { id: 'u' }
	}));
	return {
		voiceChannelId: 'voice',
		queue: {
			tracks,
			current: null,
			previous: [],
			splice: async (index, deleteCount) => {
				return tracks.splice(index, deleteCount);
			}
		}
	};
}

function render(player: FakePlayer, ownerId: string, page: number) {
	return queueList({ player: player as never, page, ownerId }).toJSON();
}

function renderTrack(player: FakePlayer, ownerId: string, index: number) {
	return queueTrackView({ player: player as never, index, ownerId }).toJSON();
}

function customIds(rendered: unknown): string[] {
	return [...JSON.stringify(rendered).matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);
}

function pageOf(rendered: unknown): number {
	return Number(/"label":"(\d+)\/\d+"/.exec(JSON.stringify(rendered))![1]);
}

function idFor(rendered: unknown, action: string): string {
	return customIds(rendered).find((id) => id.startsWith(`queue:v1:${action}:`))!;
}

function baseInteraction(userId: string, customId: string) {
	return {
		customId,
		guildId: 'guild',
		message: { id: 'message' },
		showModal: vi.fn().mockResolvedValue(undefined),
		user: { id: userId },
		inCachedGuild: () => true,
		guild: { members: { me: { voice: { channelId: 'voice' } } } },
		member: {
			id: userId,
			guild: { id: 'guild' },
			permissions: { has: vi.fn(() => false) },
			roles: { cache: { keys: () => [] } },
			voice: { channel: { id: 'voice', members: { filter: () => ({ size: 1 }) } }, channelId: 'voice' }
		},
		reply: vi.fn().mockResolvedValue(undefined),
		update: vi.fn().mockResolvedValue(undefined),
		deferUpdate: vi.fn().mockResolvedValue(undefined),
		editReply: vi.fn().mockResolvedValue(undefined)
	};
}

const buttons = new QueueViewButtonHandler({} as never, {} as never);
const selects = new QueueViewSelectHandler({} as never, {} as never);

async function click(userId: string, customId: string, messageId = 'message') {
	const interaction = { ...baseInteraction(userId, customId), message: { id: messageId } };
	const parsed = buttons.parse(interaction as unknown as ButtonInteraction);
	if (!parsed.isSome()) throw new Error(`not handled: ${customId}`);
	await buttons.run(interaction as unknown as ButtonInteraction<'cached'>, parsed.unwrap());
	return interaction;
}

async function select(userId: string, customId: string, value: string) {
	const interaction = { ...baseInteraction(userId, customId), values: [value], inCachedGuild: () => true };
	const parsed = selects.parse(interaction as unknown as StringSelectMenuInteraction);
	if (!parsed.isSome()) throw new Error(`not handled: ${customId}`);
	await selects.run(interaction as unknown as StringSelectMenuInteraction<'cached'>, parsed.unwrap());
	return interaction;
}

describe('queue view state is per view, not per player', () => {
	let player: FakePlayer;
	beforeEach(() => {
		vi.resetAllMocks();
		player = makePlayer(35);
		mocks.getPlayer.mockReturnValue(player);
		mocks.allowed.mockResolvedValue(true);
		mocks.skip.mockResolvedValue(undefined);
		mocks.preload.mockResolvedValue(undefined);
	});

	describe('쪽 번호로 이동하기', () => {
		const forms = new QueueFormsHandler({} as never, {} as never);
		async function jump(typed: string) {
			const opened = await click(USER_A, idFor(render(player, USER_A, 2), 'pageOpen'));
			const modal = opened.showModal.mock.calls[0]![0].toJSON();
			expect(JSON.stringify(modal)).toContain('1~4');
			const submitted = { ...baseInteraction(USER_A, modal.custom_id), fields: { getTextInputValue: () => typed } };
			const parsed = forms.parse(submitted as never);
			if (!parsed.isSome()) throw new Error('입력창을 받지 못했어요');
			await forms.run(submitted as never, parsed.unwrap() as never);
			return submitted;
		}

		it('입력한 쪽으로 옮겨요', async () => {
			const submitted = await jump('3쪽');
			expect(pageOf(submitted.editReply.mock.calls[0]![0].components[0].toJSON())).toBe(3);
		});

		it('없는 쪽이면 쓸 수 있는 번호를 알려요', async () => {
			await expect(jump('5')).rejects.toThrow('**1**부터 **4**까지');
		});
	});

	it('two users paging the same player do not affect each other', async () => {
		const viewA = render(player, USER_A, 1);
		const viewB = render(player, USER_B, 1);

		const a2 = await click(USER_A, idFor(viewA, 'page').replace(/:\d+$/, ':2'));
		const a2Rendered = a2.update.mock.calls[0]![0].components[0].toJSON();
		expect(pageOf(a2Rendered)).toBe(2);
		const a3 = await click(
			USER_A,
			customIds(a2Rendered)
				.filter((id) => id.startsWith('queue:v1:page:'))
				.at(-1)!
		);
		expect(pageOf(a3.update.mock.calls[0]![0].components[0].toJSON())).toBe(3);

		const bNext = await click(
			USER_B,
			customIds(viewB)
				.filter((id) => id.startsWith('queue:v1:page:'))
				.at(-1)!
		);
		expect(pageOf(bNext.update.mock.calls[0]![0].components[0].toJSON())).toBe(2);
	});

	it('picking a track opens its own screen, and remove uses the selection carried by that view', async () => {
		const token = queueSelectionValue(player as never, 25);
		const picked = await select(USER_A, idFor(render(player, USER_A, 3), 'sel'), token);
		const screen = picked.update.mock.calls[0]![0].components[0].toJSON();
		expect(JSON.stringify(screen)).toContain('대기열 26번째');

		const removed = await click(USER_A, idFor(screen, 'rm'));
		expect(player.queue.tracks.map((track) => track.info.identifier)).not.toContain('id-25');
		const redrawn = removed.editReply.mock.calls[0]![0].components[0].toJSON();
		expect(pageOf(redrawn)).toBe(3);
		expect(JSON.stringify(redrawn)).toContain('대기열에서 뺐어요');
	});

	it('refuses a selection made before the queue changed', async () => {
		const stale = renderTrack(player, USER_A, 25);
		await click(USER_B, idFor(renderTrack(player, USER_B, 2), 'rm'));
		await expect(click(USER_A, idFor(stale, 'jump'))).rejects.toThrow();
		expect(mocks.skip).not.toHaveBeenCalled();
		expect(player.queue.tracks).toHaveLength(34);
	});

	it('removes one song when two members remove the same row at once', async () => {
		const [viewA, viewB] = [renderTrack(player, USER_A, 5), renderTrack(player, USER_B, 5)];
		const results = await Promise.allSettled([click(USER_A, idFor(viewA, 'rm')), click(USER_B, idFor(viewB, 'rm'), 'other')]);
		expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
		expect(String((results[1] as PromiseRejectedResult).reason)).toContain('대기열이 바뀌었어요');
		const left = player.queue.tracks.map((track) => track.info.identifier);
		expect(left).toHaveLength(34);
		expect(left).not.toContain('id-5');
	});

	it('removes the song on the screen when the queue moves on during the permission check', async () => {
		const view = renderTrack(player, USER_A, 5);
		mocks.authorize.mockImplementationOnce(async () => void player.queue.tracks.shift());
		await click(USER_A, idFor(view, 'rm'));
		const left = player.queue.tracks.map((track) => track.info.identifier);
		expect(left).not.toContain('id-5');
		expect(left).toContain('id-6');
	});

	it('jump skips to the track chosen in the clicked view', async () => {
		const jump = await click(USER_A, idFor(renderTrack(player, USER_A, 14), 'jump'));
		expect(mocks.skip).toHaveBeenCalledWith(player, 15, getTrackUid(player.queue.tracks[14] as never));
		expect(pageOf(jump.editReply.mock.calls[0]![0].components[0].toJSON())).toBe(1);
	});

	it('moves to the first, last or a chosen place', async () => {
		const token = queueSelectionValue(player as never, 14);
		mocks.move.mockImplementation(async (_actor, from: number, to: number) => ({ track: player.queue.tracks[from], from: from + 1, to: to + 1 }));
		const moveId = idFor(renderTrack(player, USER_A, 14), 'mv');
		for (const [value, to] of [
			['first', 0],
			['last', 34],
			['4', 3]
		] as const) {
			await select(USER_A, moveId, value);
			expect(mocks.move).toHaveBeenLastCalledWith(expect.anything(), 14, to, {
				source: 'queue-view',
				uid: getTrackUid(player.queue.tracks[14] as never)
			});
		}
		expect(moveId).toContain(token);

		const custom = await select(USER_A, moveId, 'custom');
		expect(custom.showModal).toHaveBeenCalledOnce();
		expect(mocks.move).toHaveBeenCalledTimes(3);
	});

	it('opens the add form and the recommendations without the DJ check', async () => {
		mocks.allowed.mockResolvedValue(false);
		const add = await click(USER_A, idFor(render(player, USER_A, 1), 'add'));
		expect(add.showModal).toHaveBeenCalledOnce();
		player.queue.current = player.queue.tracks[0]!;
		await click(USER_A, queueViewId.encode('recommend', { ownerId: USER_A, page: 1 }));
		expect(mocks.recommend).toHaveBeenCalledOnce();
	});

	it('clears the queue only after the confirmation', async () => {
		const clearId = idFor(render(player, USER_A, 1), 'clear');
		mocks.confirm.mockResolvedValueOnce({ confirmed: false, reason: 'cancelled' });
		await click(USER_A, clearId);
		expect(player.queue.tracks).toHaveLength(35);

		const finish = vi.fn();
		mocks.confirm.mockResolvedValueOnce({ confirmed: true, finish });
		const cleared = await click(USER_A, clearId);
		expect(player.queue.tracks).toHaveLength(0);
		expect(finish).toHaveBeenCalledOnce();
		expect(JSON.stringify(cleared.editReply.mock.calls[0]![0])).toContain('대기열이 비어 있어요');
	});

	it('refuses controls that belong to another user', async () => {
		const list = render(player, USER_A, 1);
		const track = renderTrack(player, USER_A, 0);
		for (const id of [idFor(list, 'page'), idFor(list, 'shuffle'), idFor(list, 'clear'), idFor(track, 'rm'), idFor(track, 'jump')]) {
			const interaction = await click(USER_B, id);
			expect(interaction.reply).toHaveBeenCalledTimes(1);
			expect(interaction.update).not.toHaveBeenCalled();
		}
		for (const id of [idFor(list, 'sel'), idFor(track, 'mv')]) {
			const interaction = await select(USER_B, id, queueSelectionValue(player as never, 0));
			expect(interaction.reply).toHaveBeenCalledTimes(1);
		}
		expect(player.queue.tracks).toHaveLength(35);
		expect(mocks.skip).not.toHaveBeenCalled();
	});

	it('내 곡이 2곡 이상일 때만 "내 곡 모두 빼기"가 보이고, DJ가 아니어도 써요', async () => {
		player.queue.tracks[3]!.requester.id = USER_A;
		expect(idFor(render(player, USER_A, 1), 'mine')).toBeUndefined();
		player.queue.tracks[20]!.requester.id = USER_A;
		mocks.allowed.mockResolvedValue(false);

		const clicked = await click(USER_A, idFor(render(player, USER_A, 1), 'mine'));

		expect(player.queue.tracks).toHaveLength(33);
		expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), { dj: false });
		expect(JSON.stringify(clicked.editReply.mock.calls[0]![0])).toContain('2곡');
	});

	it('DJ가 아니면 남의 곡을 모두 뺄 수 없고, DJ는 곡 수를 확인한 뒤 빼요', async () => {
		player.queue.tracks[0]!.requester.id = USER_B;
		player.queue.tracks[1]!.requester.id = USER_B;
		const removeId = idFor(renderTrack(player, USER_A, 0), 'rmUser');

		mocks.allowed.mockResolvedValue(false);
		await click(USER_A, removeId);
		expect(mocks.confirm).not.toHaveBeenCalled();
		expect(player.queue.tracks).toHaveLength(35);

		mocks.allowed.mockResolvedValue(true);
		mocks.confirm.mockResolvedValueOnce({ confirmed: true, finish: vi.fn() });
		await click(USER_A, removeId);
		expect(mocks.confirm.mock.calls[0]![1].body).toContain('2곡');
		expect(player.queue.tracks).toHaveLength(33);
	});

	it('clamps a page past the end after the queue shrank', async () => {
		const stale = queueViewId.encode('page', { ownerId: USER_A, page: 9 });
		const interaction = await click(USER_A, stale);
		expect(pageOf(interaction.update.mock.calls[0]![0].components[0].toJSON())).toBe(4);
	});

	it('shows the empty view when paging an emptied queue', async () => {
		player.queue.tracks.length = 0;
		const interaction = await click(USER_A, queueViewId.encode('page', { ownerId: USER_A, page: 2 }));
		expect(interaction.update).toHaveBeenCalledTimes(1);
	});

	it.each(['queue:page:111111111111111111:2', 'queue:v1:garbage', 'queue:v1:page:abc:2', 'queue:v2:page:111111111111111111:2'])(
		'does not claim legacy or malformed id %s',
		(customId) => {
			expect(buttons.parse(baseInteraction(USER_A, customId) as unknown as ButtonInteraction).isSome()).toBe(false);
		}
	);

	it('claims every button id the views render and no select id', () => {
		for (const id of [...customIds(render(player, USER_A, 2)), ...customIds(renderTrack(player, USER_A, 14))]) {
			const claimed = buttons.parse(baseInteraction(USER_A, id) as unknown as ButtonInteraction).isSome();
			expect(claimed, id).toBe(!/^queue:v1:(sel|mv):/.test(id));
		}
	});
});
