import { beforeEach, describe, expect, it, vi } from 'vitest';
import { controllerId } from '../customIds.ts';

const mocks = vi.hoisted(() => ({
	getPlayer: vi.fn(),
	allowed: vi.fn(),
	setVolume: vi.fn(),
	seek: vi.fn(),
	updateController: vi.fn(),
	openLyrics: vi.fn(),
	upsertField: vi.fn()
}));

vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		some = (value: unknown) => ({ isSome: () => true, unwrap: () => value });
		none = () => ({ isSome: () => false });
		container = {
			audio: { getPlayer: mocks.getPlayer },
			music: { setVolume: mocks.setVolume, seek: mocks.seek },
			playerNotifier: { updateController: mocks.updateController },
			guildService: { getGuild: async () => ({ volume: 80, ttsVolume: 100, ttsDuckLevel: 0.29 }), upsertField: mocks.upsertField }
		};
	},
	InteractionHandlerTypes: { ModalSubmit: 'modal-submit' }
}));
vi.mock('../managers/lyricsSession.ts', () => ({ openLyrics: mocks.openLyrics }));
vi.mock('../../application/actor.ts', () => ({ actorFromMember: () => 'actor' }));
vi.mock('../utils/permissionCheck.ts', () => ({
	djOnlyProblem: async () => ((await mocks.allowed()) ? null : 'DJ만'),
	checkInBotVoice: async () => true
}));

const { default: PlayerFormsHandler } = await import('./playerForms.ts');

function submit(values: Record<string, string>) {
	const interaction = {
		guildId: 'guild',
		guild: { members: { me: null } },
		member: {},
		deferred: false,
		replied: false,
		fields: { getTextInputValue: (id: string) => values[controllerId.decode(id)!.action]! },
		deferReply: vi.fn(),
		editReply: vi.fn(),
		deferUpdate: vi.fn(),
		reply: vi.fn()
	};
	return interaction as never as typeof interaction & Parameters<InstanceType<typeof PlayerFormsHandler>['run']>[0];
}

describe('플레이어 입력창', () => {
	const handler = new PlayerFormsHandler({} as never, {} as never);

	beforeEach(() => {
		vi.resetAllMocks();
		mocks.getPlayer.mockReturnValue({});
		mocks.allowed.mockResolvedValue(true);
	});

	it('바뀐 볼륨만 저장해요', async () => {
		await handler.run(submit({ volumeMusic: '60', volumeTts: '100', volumeDuck: '29' }), 'volumeForm');
		expect(mocks.setVolume).toHaveBeenCalledExactlyOnceWith('actor', 60);
		expect(mocks.upsertField).not.toHaveBeenCalled();
	});

	it('낭독 볼륨은 설정에 저장해요', async () => {
		await handler.run(submit({ volumeMusic: '80', volumeTts: '120', volumeDuck: '50%' }), 'volumeForm');
		expect(mocks.setVolume).not.toHaveBeenCalled();
		expect(mocks.upsertField.mock.calls).toEqual([
			['guild', 'ttsVolume', 120],
			['guild', 'ttsDuckLevel', 0.5]
		]);
	});

	it.each(['', '조금', '151', '-1', '1.5'])('노래 크기에 %j를 쓰면 아무것도 바꾸지 않아요', async (volumeMusic) => {
		await expect(handler.run(submit({ volumeMusic, volumeTts: '120', volumeDuck: '50' }), 'volumeForm')).rejects.toThrow('숫자로 입력해 주세요');
		expect(mocks.setVolume).not.toHaveBeenCalled();
		expect(mocks.upsertField).not.toHaveBeenCalled();
	});

	it('DJ가 아니면 볼륨과 시간을 바꾸지 못해요', async () => {
		mocks.allowed.mockResolvedValue(false);
		const interaction = submit({ volumeMusic: '10', volumeTts: '10', volumeDuck: '10' });
		await handler.run(interaction, 'volumeForm');
		expect(interaction.reply).toHaveBeenCalledOnce();
		expect(mocks.setVolume).not.toHaveBeenCalled();
	});

	it('시간 이동은 쓴 시간을 밀리초로 넘겨요', async () => {
		mocks.seek.mockResolvedValue({ positionMs: 90_000 });
		await handler.run(submit({ seekTime: '1:30' }), 'seekForm');
		expect(mocks.seek).toHaveBeenCalledExactlyOnceWith('actor', 90_000);
		expect(mocks.updateController).toHaveBeenCalledOnce();
	});

	describe('대기열 쪽 이동', () => {
		const song = { info: { identifier: 'a' }, requester: { id: 'user' } };
		const player = (count: number) => ({
			queue: { current: { info: { identifier: 'now' } }, tracks: Array.from({ length: count }, () => song) }
		});

		it('DJ가 아니어도 쓴 쪽으로 넘겨요', async () => {
			const target = player(12);
			mocks.getPlayer.mockReturnValue(target);
			mocks.allowed.mockResolvedValue(false);
			await handler.run(submit({ queuePageNumber: '3' }), 'queuePageForm');
			expect(target).toMatchObject({ panelQueuePage: { page: 3, trackIdentifier: 'now' } });
			expect(mocks.updateController).toHaveBeenCalledOnce();
		});

		it.each(['0', '4', '둘', ''])('없는 쪽(%j)이면 쓸 수 있는 번호를 알려요', async (queuePageNumber) => {
			const target = player(12);
			mocks.getPlayer.mockReturnValue(target);
			await expect(handler.run(submit({ queuePageNumber }), 'queuePageForm')).rejects.toThrow('**1**부터 **3**까지');
			expect(target).not.toHaveProperty('panelQueuePage');
		});
	});

	it('가사 찾기는 재생 중이 아니어도 누구나 쓸 수 있어요', async () => {
		mocks.getPlayer.mockReturnValue(undefined);
		mocks.allowed.mockResolvedValue(false);
		const interaction = submit({ lyricsQuery: ' 밤편지 아이유 ' });
		await handler.run(interaction, 'lyricsForm');
		expect(mocks.openLyrics).toHaveBeenCalledExactlyOnceWith(interaction, '밤편지 아이유');
	});
});
