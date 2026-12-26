import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ButtonInteraction, GuildMember, RepliableInteraction } from 'discord.js';
import { ensurePlayable, findPlayBlocker } from './playGate.ts';

const mocks = vi.hoisted(() => ({
	nodes: [] as { connected: boolean }[],
	session: vi.fn(),
	getPlayer: vi.fn()
}));

vi.mock('@sapphire/framework', () => ({
	UserError: class extends Error {},
	container: {
		guildService: {},
		audio: {
			getPlayer: mocks.getPlayer,
			nodeManager: {
				nodes: {
					filter: (check: (node: { connected: boolean }) => boolean) => ({ size: mocks.nodes.filter(check).length })
				}
			}
		}
	}
}));
vi.mock('../../../../services/guildSettings/playback.ts', () => ({ getDJRole: vi.fn().mockResolvedValue(null) }));
vi.mock('../../../../lib/componentSession.ts', () => ({ createComponentSession: mocks.session }));

function member({ voice, bot, deaf = false }: { voice: string | null; bot: string | null; deaf?: boolean }) {
	return {
		id: 'user',
		guild: { id: 'guild', members: { me: { voice: { channelId: bot } } } },
		permissions: { has: () => false },
		roles: { cache: new Map() },
		voice: { channelId: voice, channel: voice ? { members: { filter: () => ({ size: 2 }) } } : null, deaf }
	} as unknown as GuildMember;
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.nodes = [{ connected: true }];
});

describe('findPlayBlocker', () => {
	it('막힌 이유마다 무엇을 하면 되는지 알려줘요', async () => {
		expect(await findPlayBlocker(member({ voice: 'a', bot: 'a' }))).toBeNull();
		expect((await findPlayBlocker(member({ voice: null, bot: null })))?.message).toContain('음성 채널에 먼저 들어가');
		expect((await findPlayBlocker(member({ voice: 'b', bot: 'a' })))?.message).toContain('<#a>');
		expect((await findPlayBlocker(member({ voice: 'a', bot: 'a', deaf: true })))?.message).toContain('헤드셋');
		mocks.nodes = [{ connected: false }];
		expect((await findPlayBlocker(member({ voice: 'a', bot: 'a' })))?.message).toContain('음악 서버');
	});
});

describe('ensurePlayable', () => {
	function blocked() {
		const interaction = {
			user: { id: 'user' },
			member: member({ voice: null, bot: null }),
			deferReply: vi.fn(),
			editReply: vi.fn(),
			deleteReply: vi.fn().mockResolvedValue(null)
		};
		return interaction as typeof interaction & RepliableInteraction<'cached'>;
	}
	const press = (voice: string | null) => ({ member: member({ voice, bot: null }), update: vi.fn() }) as unknown as ButtonInteraction<'cached'>;

	it('막히지 않았으면 아무 것도 보내지 않아요', async () => {
		const interaction = { ...blocked(), member: member({ voice: 'a', bot: null }) } as never;
		await expect(ensurePlayable(interaction, vi.fn())).resolves.toBe(true);
		expect(mocks.session).not.toHaveBeenCalled();
	});

	it('채널에 들어온 뒤 버튼을 누르면 하던 일을 한 번만 이어서 해요', async () => {
		const interaction = blocked();
		const retry = vi.fn().mockResolvedValue(undefined);
		await expect(ensurePlayable(interaction, retry)).resolves.toBe(false);
		const { onCollect } = mocks.session.mock.calls[0]![1];
		const settle = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);

		const early = press(null);
		await onCollect(early, { settle });
		expect(early.update).toHaveBeenCalledOnce();
		expect(retry).not.toHaveBeenCalled();

		const button = press('a');
		await onCollect(button, { settle });
		await onCollect(button, { settle });
		expect(retry).toHaveBeenCalledExactlyOnceWith(button);
		expect(interaction.deleteReply).toHaveBeenCalledOnce();
	});
});
