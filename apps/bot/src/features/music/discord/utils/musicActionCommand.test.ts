import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicActionCommand, type MusicAction } from './musicActionCommand.ts';

const mocks = vi.hoisted(() => ({ runPreconditions: vi.fn(), getPlayer: vi.fn(), updateController: vi.fn(), deleteLater: vi.fn() }));

vi.mock('@sapphire/framework', () => ({
	Command: class {
		container = { audio: { getPlayer: mocks.getPlayer }, playerNotifier: { updateController: mocks.updateController } };
	}
}));
vi.mock('../../../../lib/subcommandDispatcher.ts', () => ({ runSubcommandPreconditions: mocks.runPreconditions }));
vi.mock('./preconditions.ts', () => ({ musicMemberPreconditionError: () => null }));
vi.mock('../../lavalink/panelNotice.ts', () => ({ deletePanelNoticeLater: mocks.deleteLater }));

const run = vi.fn();
class TestCommand extends (MusicActionCommand as unknown as new () => MusicActionCommand) {
	protected readonly action: MusicAction = { name: 'volume', description: '', preconditions: ['DJOrAlone'], run };
}
const interaction = { guildId: 'guild' } as never;

beforeEach(() => vi.resetAllMocks());

describe('음악 명령의 바탕', () => {
	it('조건을 확인하고 실행한 뒤 플레이어 카드를 새로 그려요', async () => {
		const player = { queue: { current: {} } };
		mocks.getPlayer.mockReturnValue(player);
		await new TestCommand().chatInputRun(interaction);
		expect(mocks.runPreconditions).toHaveBeenCalledWith(expect.anything(), interaction, ['DJOrAlone']);
		expect(run).toHaveBeenCalledExactlyOnceWith(interaction);
		expect(mocks.updateController).toHaveBeenCalledExactlyOnceWith(player);
	});

	it('한 줄로 답하는 명령은 고정 패널 채널의 답을 나중에 지워요', async () => {
		class ShortCommand extends TestCommand {
			protected override readonly action: MusicAction = { name: 'volume', description: '', preconditions: [], shortReply: true, run };
		}
		const reply = {};
		await new ShortCommand().chatInputRun({ guildId: 'guild', fetchReply: async () => reply } as never);
		expect(mocks.deleteLater).toHaveBeenCalledWith(undefined, 'guild', reply, undefined);
	});

	it('조건에 막히면 실행하지 않아요', async () => {
		mocks.runPreconditions.mockRejectedValue(new Error('막힘'));
		await expect(new TestCommand().chatInputRun(interaction)).rejects.toThrow('막힘');
		expect(run).not.toHaveBeenCalled();
	});

	it('나오는 곡이 없으면 카드를 건드리지 않아요', async () => {
		mocks.getPlayer.mockReturnValue(undefined);
		await new TestCommand().chatInputRun(interaction);
		expect(mocks.updateController).not.toHaveBeenCalled();
	});
});
