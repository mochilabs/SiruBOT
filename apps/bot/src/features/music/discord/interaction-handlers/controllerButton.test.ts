import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageFlags, type ButtonInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
const queued = vi.hoisted(() => ({ override: null as unknown[] | null, confirm: vi.fn() }));
vi.mock('../../lavalink/autoPlayRelated.ts', async (orig) => {
	const actual = await orig<typeof import('../../lavalink/autoPlayRelated.ts')>();
	return { ...actual, getUserQueuedTracks: (player: never) => queued.override ?? actual.getUserQueuedTracks(player) };
});
vi.mock('../../../../lib/confirmation.ts', () => ({ confirmInFollowUp: queued.confirm }));
import ControllerButtonHandler from './controllerButton.ts';
import { controllerId } from '../customIds.ts';
vi.mock('../../../../services/guildSettings/channels.ts', async (orig) => ({
	...(await orig<Record<string, unknown>>()),
	...{ getPanelChannel: mocks.pinned }
}));
vi.mock('../managers/voteSkip.ts', () => ({ showVoteSkip: mocks.showVote, listenerIdsOf: () => new Set(['user']) }));
vi.mock('../../../../lib/dashboardLink.ts', () => ({ serverStatusButton: () => null, webPlayerUrl: () => null }));
vi.mock('../../application/actor.ts', () => ({ actorFromMember: () => actor }));

const mocks = vi.hoisted(() => ({
	getPlayer: vi.fn(),
	allowed: vi.fn(),
	getGuild: vi.fn(),
	updateController: vi.fn(),
	redraw: vi.fn(),
	pinned: vi.fn(),
	setVolume: vi.fn(),
	pause: vi.fn(),
	resume: vi.fn(),
	setRepeat: vi.fn(),
	setAutoplay: vi.fn(),
	stop: vi.fn(),
	skipNow: vi.fn(),
	requestSkip: vi.fn(),
	showVote: vi.fn(),
	previous: vi.fn(),
	seek: vi.fn(),
	openScreen: vi.fn(),
	voiceHistory: vi.fn(),
	renderVoiceServerCard: vi.fn()
}));
const actor = vi.hoisted(() => ({ guildId: 'guild', userId: 'user' }));
vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		some = (value: unknown) => ({ isSome: () => true, unwrap: () => value });
		none = () => ({ isSome: () => false });
		container = {
			audio: { getPlayer: mocks.getPlayer },
			voteSkip: { request: mocks.requestSkip },
			music: {
				setVolume: mocks.setVolume,
				pause: mocks.pause,
				resume: mocks.resume,
				setRepeat: mocks.setRepeat,
				setAutoplay: mocks.setAutoplay,
				stop: mocks.stop,
				skipNow: mocks.skipNow,
				previous: mocks.previous,
				seek: mocks.seek
			},
			guildService: { getGuild: mocks.getGuild },
			playerNotifier: { canShowLyrics: true },
			voiceServerHistory: { recent: mocks.voiceHistory },
			dataApi: { renderVoiceServerCard: mocks.renderVoiceServerCard }
		};
	},
	InteractionHandlerTypes: { Button: 'button' },
	container: {
		guildService: {},
		lavalink: { guildService: { getGuild: mocks.getGuild }, client: { channels: { cache: new Map() }, guilds: { cache: new Map() } } },
		music: { setAutoplay: mocks.setAutoplay, setRepeat: mocks.setRepeat },
		playerNotifier: { updateController: mocks.updateController, redraw: mocks.redraw }
	}
}));
vi.mock('../utils/permissionCheck.ts', () => ({
	checkDJOrAlone: mocks.allowed,
	djOnlyProblem: async () => ((await mocks.allowed()) ? null : 'DJ만'),
	checkInBotVoice: async (
		_guildId: string,
		member: { permissions: { has(): boolean }; voice: { channelId: string | null } },
		botVoiceChannelId: string | null
	) => member.permissions.has() || (member.voice.channelId !== null && (botVoiceChannelId === null || member.voice.channelId === botVoiceChannelId))
}));
vi.mock('../utils/playerScreens.ts', () => ({ openPlayerScreen: mocks.openScreen }));
vi.mock('../views/controller.ts', () => ({ controllerView: () => ({}), chapterSelectRow: () => null }));

function context() {
	const original = { id: 'controller', channelId: 'controller-channel' };
	const updated = { ...original };
	const edit = vi.fn().mockResolvedValue(updated);
	const interaction = {
		guildId: 'guild',
		guild: {
			members: {
				me: { voice: { channelId: 'voice' } }
			}
		},
		member: {
			permissions: { has: vi.fn(() => false) },
			voice: { channel: { id: 'voice' }, channelId: 'voice' }
		},
		deferred: false,
		message: { ...original, edit, flags: { has: vi.fn(() => false) } },
		deferUpdate: vi.fn(async () => {
			interaction.deferred = true;
		}),
		deferReply: vi.fn(async () => {
			interaction.deferred = true;
		}),
		editReply: vi.fn().mockResolvedValue(undefined),
		reply: vi.fn().mockResolvedValue(undefined),
		followUp: vi.fn().mockResolvedValue(undefined)
	};
	const player = {
		voiceChannelId: 'voice',
		messageId: original.id,
		controller: original,
		volume: 40,
		repeatMode: 'off',
		pause: vi.fn().mockResolvedValue(undefined),
		resume: vi.fn().mockResolvedValue(undefined),
		setVolume: vi.fn()
	};
	mocks.getPlayer.mockReturnValue(player);
	const handler = new ControllerButtonHandler(
		{} as ConstructorParameters<typeof ControllerButtonHandler>[0],
		{} as ConstructorParameters<typeof ControllerButtonHandler>[1]
	);
	return { original, edit, interaction, player, handler };
}

describe('controller button', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		queued.override = null;
		mocks.allowed.mockResolvedValue(true);
		mocks.pinned.mockResolvedValue(null);
		mocks.getGuild.mockResolvedValue({ related: false, themePreset: null });
		mocks.setRepeat.mockImplementation(async (_actor: unknown, mode: string) => ({ mode }));
		mocks.setAutoplay.mockResolvedValue({ enabled: true });
		mocks.setVolume.mockImplementation(async (_actor: unknown, volume: number) => ({ volume, playing: true }));
	});

	it.each([
		[{ action: 'pause' }, '일시정지'],
		[{ action: 'resume' }, '재생'],
		[{ action: 'repeat', mode: 'queue' }, '전체 곡 반복을 켰어요.'],
		[{ action: 'repeat', mode: 'off' }, '반복을 껐어요.'],
		[{ action: 'autoplay' }, '자동재생을 켰어요.']
	] as const)('%o 버튼은 누른 사람에게만 결과를 알리고 플레이어를 다시 그려요', async (pressed, message) => {
		const { edit, interaction, handler } = context();
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, pressed);
		expect(interaction.deferReply).toHaveBeenCalledExactlyOnceWith({ flags: [MessageFlags.Ephemeral] });
		expect(JSON.stringify(interaction.editReply.mock.calls[0]![0].components[0].toJSON())).toContain(message);
		expect(edit).not.toHaveBeenCalled();
		expect(mocks.redraw).toHaveBeenCalledTimes(1);
	});

	it('더 보기는 음성 채널 밖에서도 나만 보이는 화면을 열어요', async () => {
		const { edit, interaction, handler } = context();
		interaction.member.voice.channelId = null as never;
		queued.override = [{}, {}];
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'more' });
		const [reply] = interaction.reply.mock.calls[0]!;
		expect(reply.flags).toContain(MessageFlags.Ephemeral);
		expect(JSON.stringify(reply.components[0].toJSON())).toContain('섞기');
		expect(edit).not.toHaveBeenCalled();
	});

	it('더 보기에서 반복과 자동재생은 그 화면에서 바로 바뀌고 화면을 닫지 않아요', async () => {
		const { interaction, player, handler } = context();
		const deleteMessage = vi.fn(async () => undefined);
		Object.assign(interaction, { webhook: { deleteMessage } });
		interaction.message.flags.has.mockReturnValue(true);
		queued.override = [];
		mocks.setRepeat.mockImplementation(async (_actor: unknown, mode: string) => {
			Object.assign(player, { repeatMode: mode });
			return { mode };
		});
		const shown = () => JSON.stringify(interaction.editReply.mock.lastCall![0].components[0].toJSON());

		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'morePick', choice: 'repeat' });
		expect(mocks.setRepeat).toHaveBeenCalledExactlyOnceWith(actor, 'queue');
		expect(shown()).toContain('전체 곡 반복');

		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'morePick', choice: 'autoplay' });
		expect(shown()).toContain('자동재생 켜짐');
		expect(mocks.updateController).toHaveBeenCalledTimes(2);
		expect(deleteMessage).not.toHaveBeenCalled();
	});

	it('실시간 가사는 같은 음성 채널에 있을 때만 켜지고, 상태가 바로 보여요', async () => {
		const { interaction, player, handler } = context();
		queued.override = [];
		Object.assign(player, { cardLyrics: false });
		interaction.message.flags.has.mockReturnValue(true);
		const press = () => handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'morePick', choice: 'liveLyrics' });

		await press();
		expect(player).toMatchObject({ cardLyrics: true });
		expect(JSON.stringify(interaction.editReply.mock.lastCall![0].components[0].toJSON())).toContain('실시간 가사 켜짐');
		expect(mocks.updateController).toHaveBeenCalledOnce();

		interaction.deferred = false;
		interaction.member.voice.channelId = 'elsewhere';
		await press();
		expect(player).toMatchObject({ cardLyrics: true });
	});

	it('더 보기에서 다른 화면을 열면 더 보기는 닫아요', async () => {
		const { interaction, player, handler } = context();
		const deleteMessage = vi.fn(async () => undefined);
		Object.assign(interaction, { webhook: { deleteMessage } });
		interaction.message.flags.has.mockReturnValue(true);
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'morePick', choice: 'filter' });
		expect(mocks.openScreen).toHaveBeenCalledExactlyOnceWith(interaction, 'filter', player);
		expect(deleteMessage).toHaveBeenCalledExactlyOnceWith('controller');
	});

	it('나만 보이는 메시지에서 누르면 그 메시지가 아니라 플레이어를 다시 그려요', async () => {
		const { edit, interaction, player, handler } = context();
		interaction.message.flags.has.mockReturnValue(true);
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'autoplay' });
		expect(edit).not.toHaveBeenCalled();
		expect(mocks.updateController).toHaveBeenCalledExactlyOnceWith(player);
		expect(interaction.followUp).not.toHaveBeenCalled();
	});

	it('updates the controller after a pause press', async () => {
		const { edit, interaction, player, handler } = context();
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'pause' });
		expect(mocks.pause).toHaveBeenCalledExactlyOnceWith(actor);
		expect(player.pause).not.toHaveBeenCalled();
		expect(edit).not.toHaveBeenCalled();
		expect(mocks.redraw).toHaveBeenCalledExactlyOnceWith(player, interaction.message);
	});

	it('lets the use case refusal of a pause press reach the central error listener without touching the controller', async () => {
		const refusal = new AppError('forbidden', 'DJ만 가능해요.', { ephemeral: true });
		mocks.pause.mockRejectedValue(refusal);
		const { edit, interaction, handler } = context();
		await expect(handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'pause' })).rejects.toBe(refusal);
		expect(edit).not.toHaveBeenCalled();
	});

	it('does not check DJ permission itself for pause and resume, the use case owns authorization', async () => {
		const { interaction, handler } = context();
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'pause' });
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'resume' });
		expect(mocks.allowed).not.toHaveBeenCalled();
	});

	it('refreshes the player message too when the pressed message is only a snapshot', async () => {
		const { edit, interaction, player, handler } = context();
		player.messageId = 'panel';
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'pause' });
		expect(edit).toHaveBeenCalledTimes(1);
		expect(mocks.updateController).toHaveBeenCalledExactlyOnceWith(player);
	});

	it('나만 보이는 답장이 늦어도 플레이어는 기다리지 않고 다시 그려요', async () => {
		const { interaction, handler } = context();
		let finishReply!: () => void;
		interaction.editReply.mockReturnValue(new Promise<void>((resolve) => (finishReply = resolve)));
		const running = handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'pause' });
		await vi.waitFor(() => expect(mocks.redraw).toHaveBeenCalledOnce());
		finishReply();
		await running;
	});

	it('handles resume button correctly', async () => {
		const { edit, interaction, player, handler } = context();
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'resume' });
		expect(mocks.resume).toHaveBeenCalledExactlyOnceWith(actor);
		expect(player.resume).not.toHaveBeenCalled();
		expect(edit).not.toHaveBeenCalled();
		expect(mocks.redraw).toHaveBeenCalledExactlyOnceWith(player, interaction.message);
	});

	it('rejects button interaction when player does not exist', async () => {
		const { interaction, handler } = context();
		mocks.getPlayer.mockReturnValue(undefined);
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'pause' });
		expect(interaction.reply).toHaveBeenCalledTimes(1);
	});

	it('prev button delegates to the use case without checking DJ permission itself and without editing the controller', async () => {
		const { edit, interaction, handler } = context();
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'prev' });
		expect(mocks.previous).toHaveBeenCalledExactlyOnceWith(actor);
		expect(mocks.allowed).not.toHaveBeenCalled();
		expect(interaction.deferUpdate).toHaveBeenCalledOnce();
		expect(edit).not.toHaveBeenCalled();
	});

	it('lets the use case refusal of a prev press reach the central error listener', async () => {
		const refusal = new AppError('not_found', '이전에 재생한 곡이 없어요.', { ephemeral: true });
		mocks.previous.mockRejectedValue(refusal);
		const { interaction, handler } = context();
		await expect(handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'prev' })).rejects.toBe(refusal);
	});

	it('next button skips right away for a DJ', async () => {
		const { edit, interaction, handler } = context();
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'next' });
		expect(mocks.skipNow).toHaveBeenCalledExactlyOnceWith(actor);
		expect(mocks.requestSkip).not.toHaveBeenCalled();
		expect(interaction.deferUpdate).toHaveBeenCalledOnce();
		expect(edit).not.toHaveBeenCalled();
	});

	it('next button opens a vote for a listener without the DJ role', async () => {
		mocks.allowed.mockResolvedValue(false);
		mocks.requestSkip.mockResolvedValue({ kind: 'vote-started', voteId: '100000000000000001', votes: 1, requiredVotes: 2, djCanForce: true });
		const { interaction, player, handler } = context();
		const current = { info: { title: '곡' } };
		Object.assign(player, { queue: { current, tracks: [], previous: [] } });
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'next' });
		expect(mocks.skipNow).not.toHaveBeenCalled();
		expect(mocks.showVote).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ currentTrack: current, requiredVotes: 2, djCanForce: true })
		);
	});

	it('next button from another voice channel neither skips nor votes', async () => {
		mocks.allowed.mockResolvedValue(false);
		const { interaction, handler } = context();
		interaction.member.voice.channelId = 'other';
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'next' });
		expect(interaction.followUp).toHaveBeenCalledOnce();
		expect(mocks.requestSkip).not.toHaveBeenCalled();
	});

	it('lets the use case refusal of a next press reach the central error listener', async () => {
		const refusal = new AppError('not_found', '대기열에 곡이 없어요.', { ephemeral: true });
		mocks.skipNow.mockRejectedValue(refusal);
		const { interaction, handler } = context();
		await expect(handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'next' })).rejects.toBe(refusal);
	});

	it('next button answers with the no-player guard message when the player is gone', async () => {
		const { interaction, handler } = context();
		mocks.getPlayer.mockReturnValue(undefined);
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'next' });
		expect(interaction.reply).toHaveBeenCalledTimes(1);
		expect(mocks.skipNow).not.toHaveBeenCalled();
	});

	it('raises volume by the step and applies it', async () => {
		const { interaction, handler } = context();
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'volume', direction: 'up' });
		expect(mocks.setVolume).toHaveBeenCalledWith(actor, 50);
		expect(mocks.redraw).toHaveBeenCalledTimes(1);
	});

	it('lowers volume by the step and applies it', async () => {
		const { interaction, handler } = context();
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'volume', direction: 'down' });
		expect(mocks.setVolume).toHaveBeenCalledWith(actor, 30);
		expect(mocks.redraw).toHaveBeenCalledTimes(1);
	});

	it('clamps volume at the lower bound without applying a change', async () => {
		const { interaction, player, handler } = context();
		player.volume = 0;
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'volume', direction: 'down' });
		expect(mocks.setVolume).not.toHaveBeenCalled();
		expect(interaction.reply).toHaveBeenCalledTimes(1);
	});

	it('lets the use case refusal of a volume press reach the central error listener without touching the controller', async () => {
		const refusal = new AppError('forbidden', 'DJ만 가능해요.', { ephemeral: true });
		mocks.setVolume.mockRejectedValue(refusal);
		const { edit, interaction, handler } = context();
		await expect(handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'volume', direction: 'up' })).rejects.toBe(refusal);
		expect(edit).not.toHaveBeenCalled();
	});

	it('does not check DJ permission itself for volume, the use case owns authorization', async () => {
		const { interaction, handler } = context();
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'volume', direction: 'up' });
		expect(mocks.allowed).not.toHaveBeenCalled();
	});

	it.each([
		['track', 'track'],
		['queue', 'queue'],
		['off', 'off']
	] as const)('repeat button %s sets the %s mode through the use case', async (mode, expected) => {
		const { interaction, handler } = context();
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'repeat', mode });
		expect(mocks.setRepeat).toHaveBeenCalledExactlyOnceWith(actor, expected);
		expect(mocks.allowed).not.toHaveBeenCalled();
		expect(mocks.redraw).toHaveBeenCalledTimes(1);
	});

	it('stop button delegates stopping to the use case and replaces the clicked message with the stop view', async () => {
		queued.override = [];
		const { edit, interaction, handler } = context();
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'stop' });
		expect(mocks.stop).toHaveBeenCalledExactlyOnceWith(actor);
		expect(mocks.allowed).not.toHaveBeenCalled();
		expect(edit).toHaveBeenCalledTimes(1);
	});

	it('stop button asks first when many tracks are queued and keeps playing on cancel', async () => {
		queued.override = new Array(5).fill({});
		queued.confirm.mockResolvedValue({ confirmed: false, reason: 'cancelled' });
		const { edit, interaction, handler } = context();
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'stop' });
		expect(queued.confirm).toHaveBeenCalledTimes(1);
		expect(mocks.stop).not.toHaveBeenCalled();
		expect(edit).not.toHaveBeenCalled();
	});

	it('stop button stops after the confirmation is accepted', async () => {
		queued.override = new Array(5).fill({});
		queued.confirm.mockResolvedValue({ confirmed: true, finish: vi.fn() });
		const { interaction, handler } = context();
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'stop' });
		expect(mocks.stop).toHaveBeenCalledExactlyOnceWith(actor);
	});

	it('고정 패널에서 정지하면 패널은 직접 고치지 않고 누른 사람에게만 알려요', async () => {
		queued.override = [];
		mocks.pinned.mockResolvedValue('controller-channel');
		const { edit, interaction, handler } = context();
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'stop' });
		expect(edit).not.toHaveBeenCalled();
		expect(interaction.followUp.mock.calls[0]![0].flags).toContain(MessageFlags.Ephemeral);
	});

	it('stop button falls back to a follow-up when the controller message is already gone', async () => {
		queued.override = [];
		const { edit, interaction, handler } = context();
		edit.mockRejectedValue(Object.assign(new Error('Unknown Message'), { code: 10008 }));
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'stop' });
		expect(interaction.followUp).toHaveBeenCalledTimes(1);
	});

	it('stop button does not touch the message when the use case refuses', async () => {
		queued.override = [];
		const refusal = new AppError('forbidden', 'DJ만 가능해요.', { ephemeral: true });
		mocks.stop.mockRejectedValue(refusal);
		const { edit, interaction, handler } = context();
		await expect(handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'stop' })).rejects.toBe(refusal);
		expect(edit).not.toHaveBeenCalled();
	});

	it('opens the queue view with every control bound to the opener', async () => {
		const { interaction, player, handler } = context();
		const tracks = Array.from({ length: 12 }, (_, index) => ({
			info: { identifier: `id-${index}`, uri: `https://music/${index}`, title: `t${index}`, author: 'a', duration: 1000 },
			requester: { id: 'u' }
		}));
		Object.assign(player, { queue: { tracks, current: null, previous: [] } });
		Object.assign(interaction, { user: { id: '123456789012345678' } });
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'queueView' });

		const json = JSON.stringify(interaction.reply.mock.calls[0]![0].components.map((component: { toJSON(): unknown }) => component.toJSON()));
		const ids = [...json.matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);
		expect(ids).toContain('queue:v1:sel:123456789012345678:1');
		expect(ids).toContain('queue:v1:page:123456789012345678:2');
		expect(ids.filter((id) => id.startsWith('queue:v1:') && id !== 'queue:v1:ind').every((id) => id.includes('123456789012345678'))).toBe(true);
	});

	it('쪽 버튼은 지금 곡의 쪽을 기억하고 패널을 다시 그려요', async () => {
		const { interaction, player, handler } = context();
		Object.assign(player, { queue: { tracks: [], current: { info: { identifier: 'now' } }, previous: [] } });
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'queuePage', page: 2 });
		expect(player).toMatchObject({ panelQueuePage: { page: 2, trackIdentifier: 'now' } });
	});

	it.each([
		['기록이 쌓였으면 그래프를 붙여서', 3, Buffer.from('png'), 1],
		['그래프를 못 그려도 글은', 3, null, 0],
		['기록이 하나뿐이면 그래프 없이', 1, Buffer.from('png'), 0]
	])('음성 서버 버튼은 %s 나만 보이게 보여줘요', async (_name, count, png, files) => {
		const { interaction, player, handler } = context();
		Object.assign(player, { node: { id: 'BETA-1', connected: true, heartBeatPing: 23, stats: { uptime: 60_000 } } });
		mocks.voiceHistory.mockReturnValue(Array.from({ length: count }, (_, at) => ({ at, pingMs: 23, playing: 1 })));
		mocks.renderVoiceServerCard.mockResolvedValue(png);
		await handler.run(interaction as unknown as ButtonInteraction<'cached'>, { action: 'voiceServer' });
		expect(interaction.deferReply).toHaveBeenCalledWith({ flags: [MessageFlags.Ephemeral] });
		const payload = interaction.editReply.mock.calls[0]![0] as { files: unknown[]; components: { toJSON(): unknown }[] };
		expect(payload.files).toHaveLength(files);
		expect(JSON.stringify(payload.components[0]!.toJSON())).toContain('BETA-1');
	});
});

describe('controller button custom id parsing', () => {
	it('parses the ids the view encodes and ignores everything else', () => {
		const { handler } = context();
		const parse = (customId: string) => handler.parse({ customId, inCachedGuild: () => true } as unknown as ButtonInteraction);
		const parsed = parse(controllerId.encode('repeat', { mode: 'track' }));
		expect(parsed.isSome() && parsed.unwrap()).toEqual({ action: 'repeat', mode: 'track' });
		expect(parse(controllerId.encode('queueView')).isSome()).toBe(true);
		for (const legacy of [
			'controller:pause',
			'controller:queue:view',
			'controller:repeat:queue',
			'controller:queue:select',
			'controller:v2:pause',
			'other:v1:pause'
		]) {
			expect(parse(legacy).isSome()).toBe(false);
		}
	});
});
