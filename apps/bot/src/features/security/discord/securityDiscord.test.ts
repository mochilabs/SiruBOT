import { Collection, DiscordAPIError, PermissionFlagsBits, PermissionsBitField, type Client, type GuildMember } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { approveProblem, createSecurityDiscord } from './securityDiscord.ts';

const GUILD = '100000000000000001';
const USER = '200000000000000001';
const CHANNEL = '300000000000000001';
const ROLE = '400000000000000001';

const apiError = (code: number) => new DiscordAPIError({ code, message: 'x' }, code, 400, 'POST', 'https://discord.test', {});

function setup({ messageCount = 0, rolePermissions = 0n }: { messageCount?: number; rolePermissions?: bigint } = {}) {
	const bulkDelete = vi.fn(async (ids: string[]) => {
		if (ids.length < 2 || ids.length > 100) throw apiError(50016);
	});
	const deleteOne = vi.fn(async (_id: string) => undefined);
	const messages = Array.from({ length: messageCount }, (_, index) => ({
		id: `m${index}`,
		author: { id: USER },
		createdTimestamp: 1_000,
		content: `글 ${index}`,
		attachments: new Collection(),
		stickers: new Collection()
	}));
	const channel = {
		id: CHANNEL,
		isTextBased: () => true,
		messages: { cache: new Collection(messages.map((message) => [message.id, message])), delete: deleteOne },
		bulkDelete
	};
	const role = { id: ROLE, managed: false, permissions: new PermissionsBitField(rolePermissions), position: 1 };
	const add = vi.fn(async () => undefined);
	const guild = {
		id: GUILD,
		ownerId: 'owner',
		channels: { cache: new Collection([[CHANNEL, channel]]) },
		roles: { cache: new Collection([[ROLE, role]]) },
		members: { me: { roles: { highest: { comparePositionTo: () => 1 } } }, fetch: vi.fn(async () => ({ id: USER, roles: { add } })) }
	};
	const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
	const client = { guilds: { cache: new Collection([[GUILD, guild]]) } } as unknown as Client;
	const staff = {
		id: 'owner',
		guild,
		permissions: new PermissionsBitField(PermissionFlagsBits.ManageRoles)
	} as unknown as GuildMember;
	return { discord: createSecurityDiscord({ getClient: () => client, logger: logger as never }), bulkDelete, deleteOne, add, logger, staff };
}

describe('sweep', () => {
	it('deletes 150 messages in requests Discord accepts', async () => {
		const { discord, bulkDelete } = setup({ messageCount: 150 });
		expect(await discord.sweep(GUILD, USER, 0)).toHaveLength(150);
		expect(bulkDelete.mock.calls.map(([ids]) => ids.length)).toEqual([100, 50]);
	});

	it('deletes a single one left over by itself', async () => {
		const { discord, deleteOne } = setup({ messageCount: 101 });
		expect(await discord.sweep(GUILD, USER, 0)).toHaveLength(101);
		expect(deleteOne).toHaveBeenCalledExactlyOnceWith('m100');
	});

	it('reports only what was deleted when one request fails', async () => {
		const { discord, bulkDelete, logger } = setup({ messageCount: 150 });
		bulkDelete.mockRejectedValueOnce(apiError(50013));
		const deleted = await discord.sweep(GUILD, USER, 0);
		expect(deleted.map(({ messageId }) => messageId)).toEqual(Array.from({ length: 50 }, (_, index) => `m${index + 100}`));
		expect(logger.warn).toHaveBeenCalledTimes(1);
	});
});

describe('giving the verification role', () => {
	it('gives a plain role', async () => {
		const { discord, add, staff } = setup();
		expect(await discord.grantRole(GUILD, USER, ROLE)).toBe('granted');
		expect(add).toHaveBeenCalledTimes(1);
		expect(approveProblem(staff, ROLE)).toBeNull();
	});

	it('refuses a role that gained a dangerous permission after it was chosen, and tells staff why', async () => {
		const { discord, add, staff } = setup({ rolePermissions: PermissionFlagsBits.Administrator });
		expect(await discord.grantRole(GUILD, USER, ROLE)).toBe('refused');
		expect(add).not.toHaveBeenCalled();
		expect(approveProblem(staff, ROLE)).toContain('관리자 권한이 있는 역할');
	});

	it('says it failed when Discord refuses', async () => {
		const { discord, add } = setup();
		add.mockRejectedValue(apiError(50013));
		expect(await discord.grantRole(GUILD, USER, ROLE)).toBe('failed');
	});
});
