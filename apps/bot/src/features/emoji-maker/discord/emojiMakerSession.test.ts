import { EventEmitter } from 'node:events';
import { PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@sapphire/framework', () => ({ container: {}, UserError: class extends Error {} }));

import { mojiId } from './customIds.ts';
import { runEmojiMakerSession } from './emojiMakerSession.ts';

const allowed = new PermissionsBitField(PermissionFlagsBits.CreateGuildExpressions);
const none = new PermissionsBitField();
const images = ['a', 'b', 'c', 'd'].map((text) => Buffer.from(text));

async function open() {
	const collector = Object.assign(new EventEmitter(), { stop: () => collector.emit('end') });
	const interaction = {
		user: { id: 'u1', username: 'siru' },
		guildId: 'g1',
		editReply: vi.fn(async (_payload: { components: { toJSON(): unknown }[] }) => ({ createMessageComponentCollector: () => collector }))
	};
	const maker = {
		isEnabled: () => true,
		canReadImages: () => true,
		prepare: vi.fn(async () => ({ description: '고양이', prompt: 'cat', source: 'text' as const, translated: true, suggestedName: 'cat' })),
		draw: vi.fn(async () => ({ images, seed: 1 }))
	};
	const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
	await runEmojiMakerSession(interaction as never, maker, logger, { description: '고양이' });
	const create = vi.fn(async () => ({ toString: (): string => '<:cat:123456789012345678>' }));
	const guild = { members: { me: { permissions: allowed } }, emojis: { create } };

	function pick(index: number, permissions: { now: PermissionsBitField; later?: PermissionsBitField }) {
		const submitted = {
			guild,
			member: { permissions: permissions.later ?? permissions.now },
			deferReply: vi.fn(),
			editReply: vi.fn(),
			fields: { getTextInputValue: () => 'my_cat' }
		};
		const button = {
			customId: mojiId.encode('pick', { index }),
			user: interaction.user,
			guild,
			member: { permissions: permissions.now },
			inCachedGuild: () => true,
			reply: vi.fn(),
			showModal: vi.fn(),
			awaitModalSubmit: vi.fn(async () => submitted)
		};
		collector.emit('collect', button);
		return { button, submitted };
	}
	const screen = () => JSON.stringify(interaction.editReply.mock.lastCall![0].components[0]!.toJSON());
	return { create, pick, screen, end: () => collector.emit('end') };
}

describe('이모지 후보 화면', () => {
	it('누른 번호의 그림을 등록하고 화면에 남겨요', async () => {
		const { create, pick, screen } = await open();
		const { button } = pick(2, { now: allowed });
		await vi.waitFor(() => expect(screen()).toContain('<:cat:123456789012345678>'));
		expect(button.showModal).toHaveBeenCalledOnce();
		expect(create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ attachment: images[2], name: 'my_cat' }));
	});

	it('권한이 없으면 이름을 묻지 않고, 묻는 사이 없어져도 등록하지 않아요', async () => {
		const { create, pick } = await open();
		const denied = pick(0, { now: none });
		await vi.waitFor(() => expect(denied.button.reply).toHaveBeenCalledOnce());
		expect(denied.button.showModal).not.toHaveBeenCalled();

		const revoked = pick(0, { now: allowed, later: none });
		await vi.waitFor(() => expect(revoked.submitted.editReply).toHaveBeenCalledOnce());
		expect(create).not.toHaveBeenCalled();
	});

	it('시간이 지나면 버튼을 거둬요', async () => {
		const { screen, end } = await open();
		expect(screen()).toContain('custom_id');
		end();
		await vi.waitFor(() => expect(screen()).not.toContain('custom_id'));
	});
});
