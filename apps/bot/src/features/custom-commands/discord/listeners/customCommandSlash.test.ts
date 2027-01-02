import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatInputCommandInteraction } from 'discord.js';

import { handleCustomCommandSlashInteraction } from './customCommandSlash.ts';

const { deferReply, editReply, deleteReply, channelSend, addRole, react, pin } = vi.hoisted(() => ({
	deferReply: vi.fn(async () => undefined),
	editReply: vi.fn(async () => undefined),
	deleteReply: vi.fn(async () => undefined),
	channelSend: vi.fn(async () => undefined),
	addRole: vi.fn(async () => undefined),
	react: vi.fn(async () => undefined),
	pin: vi.fn(async () => undefined)
}));

const { findCustomCommand, getGuild } = vi.hoisted(() => ({
	findCustomCommand: vi.fn(async () => null),
	getGuild: vi.fn(async () => ({ disabledModules: [] as string[] }))
}));

vi.mock('@sapphire/framework', () => ({
	container: { customCommandStore: { findCustomCommand }, guildService: { getGuild } },
	Events: { InteractionCreate: 'interactionCreate' },
	Listener: class {}
}));

function fakeInteraction(overrides: { commandName?: string; roles?: string[]; args?: Record<string, string> } = {}) {
	const roles = new Set(overrides.roles ?? []);
	const args = overrides.args ?? {};
	return {
		isChatInputCommand: () => true,
		inGuild: () => true,
		guildId: 'guild-1',
		commandName: overrides.commandName ?? '인사',
		user: { id: 'user-1' },
		options: { getString: (name: string) => args[name] ?? null },
		deferReply,
		editReply,
		deleteReply,
		fetchReply: async () => ({ react, pin }),
		memberPermissions: { bitfield: 0x2000n },
		channel: { send: channelSend },
		guild: {
			members: {
				cache: {
					get: () => ({
						id: 'user-1',
						roles: {
							cache: { has: (roleId: string) => roles.has(roleId) },
							add: addRole,
							remove: vi.fn()
						}
					})
				},
				me: { roles: { highest: { position: 10 } }, permissions: { has: () => true } }
			},
			roles: { cache: { get: (roleId: string) => ({ id: roleId, position: 5, managed: false, permissions: { bitfield: 0n } }) } }
		}
	} as unknown as ChatInputCommandInteraction;
}

async function mockEntry(entry: unknown) {
	vi.mocked(findCustomCommand).mockResolvedValue(entry as never);
}

beforeEach(() => {
	vi.clearAllMocks();
	getGuild.mockResolvedValue({ disabledModules: [] });
});

describe('handleCustomCommandSlashInteraction', () => {
	it('ignores names that are not slash custom commands', async () => {
		await mockEntry(null);
		expect(await handleCustomCommandSlashInteraction(fakeInteraction({ commandName: 'play' }))).toBe(false);
		expect(deferReply).not.toHaveBeenCalled();
	});

	it('runs the spec and routes the first message to the interaction reply', async () => {
		await mockEntry({
			id: 'row-1',
			name: '인사',
			description: 'd',
			method: 'slash',
			spec: {
				version: 2,
				steps: [
					{ type: 'send_message', text: '첫 인사 {argv0}' },
					{ type: 'send_message', text: '둘째' }
				]
			}
		});
		const handled = await handleCustomCommandSlashInteraction(fakeInteraction({ args: { argument1: '홍길동' } }));
		expect(handled).toBe(true);
		expect(deferReply).toHaveBeenCalled();
		expect(editReply).toHaveBeenCalledWith(expect.objectContaining({ content: '첫 인사 홍길동' }));
		expect(channelSend).toHaveBeenCalledWith(expect.objectContaining({ content: '둘째' }));
	});

	it('커뮤니티 모듈이 꺼진 서버에서는 실행하지 않고 ephemeral로 거절해요', async () => {
		await mockEntry({
			id: 'row-1',
			name: '인사',
			description: 'd',
			method: 'slash',
			spec: { version: 2, steps: [{ type: 'send_message', text: '안녕' }] }
		});
		getGuild.mockResolvedValue({ disabledModules: ['community'] });
		const reply = vi.fn(async () => undefined);
		const interaction = Object.assign(fakeInteraction(), { reply });
		expect(await handleCustomCommandSlashInteraction(interaction)).toBe(true);
		expect(JSON.stringify(reply.mock.calls)).toContain('커뮤니티 기능이 꺼져 있어요');
		expect(deferReply).not.toHaveBeenCalled();
		expect(channelSend).not.toHaveBeenCalled();
	});

	it('reports access denial through the reply', async () => {
		await mockEntry({
			id: 'row-1',
			name: '인사',
			description: 'd',
			method: 'slash',
			spec: {
				version: 2,
				access: { mode: 'roles', roleIds: ['999000000000000001'] },
				steps: [{ type: 'add_role', roleId: '123456789012345678' }]
			}
		});
		await handleCustomCommandSlashInteraction(fakeInteraction({ roles: [] }));
		expect(JSON.stringify(editReply.mock.calls)).toContain('권한이 없어요');
		expect(addRole).not.toHaveBeenCalled();
	});

	it('acks with a small message when the spec sends nothing', async () => {
		await mockEntry({
			id: 'row-1',
			name: '역할부여',
			description: 'd',
			method: 'slash',
			spec: {
				version: 2,
				access: { mode: 'roles', roleIds: ['999000000000000001'] },
				steps: [{ type: 'add_role', roleId: '123456789012345678' }]
			}
		});
		await handleCustomCommandSlashInteraction(fakeInteraction({ roles: ['999000000000000001'] }));
		expect(addRole).toHaveBeenCalledWith('123456789012345678');
		expect(JSON.stringify(editReply.mock.calls)).toContain('처리했어요');
	});
});
