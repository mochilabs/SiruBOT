import { PermissionFlagsBits } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { createBirthdayDiscord } from './birthdayDiscord.ts';

function grant(role: { managed?: boolean; permissions?: bigint } | null) {
	const add = vi.fn(async () => undefined);
	const guild = {
		id: 'g',
		members: { fetch: async () => ({ roles: { add } }) },
		roles: { cache: new Map(role ? [['r', { id: 'r', managed: role.managed ?? false, permissions: { bitfield: role.permissions ?? 0n } }]] : []) }
	};
	const discord = createBirthdayDiscord({
		getClient: () => ({ guilds: { cache: new Map([['g', guild]]) } }) as never,
		logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
		renderMemberCard: vi.fn(),
		messages: {} as never
	});
	return { add, result: discord.addRole('g', 'u', 'r') };
}

describe('생일 역할 부여', () => {
	it('평범한 역할은 줘요', async () => {
		const { add, result } = grant({});
		expect(await result).toBe(true);
		expect(add).toHaveBeenCalledWith('r', '생일 축하');
	});

	it.each([
		{ name: '관리자 권한 역할', role: { permissions: PermissionFlagsBits.Administrator } },
		{ name: '역할 관리 권한 역할', role: { permissions: PermissionFlagsBits.ManageRoles } },
		{ name: '봇이 관리하는 역할', role: { managed: true } },
		{ name: '없어진 역할', role: null }
	])('$name은 저장돼 있어도 주지 않아요', async ({ role }) => {
		const { add, result } = grant(role);
		expect(await result).toBe(false);
		expect(add).not.toHaveBeenCalled();
	});
});
