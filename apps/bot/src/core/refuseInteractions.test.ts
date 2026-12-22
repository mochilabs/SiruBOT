import { EventEmitter } from 'node:events';
import { Events } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { refuseInteractions } from './refuseInteractions.ts';

const interaction = (kind: 'command' | 'autocomplete') => ({
	isAutocomplete: () => kind === 'autocomplete',
	isRepliable: () => kind === 'command',
	reply: vi.fn(async () => {}),
	respond: vi.fn(async () => {})
});

describe('refuseInteractions', () => {
	it('기존 상호작용/메시지 처리를 떼고, 새 상호작용에는 재시작 중이라고 답해요', () => {
		const client = new EventEmitter();
		const handled = vi.fn();
		client.on(Events.InteractionCreate, handled);
		client.on(Events.MessageCreate, handled);

		refuseInteractions(client as never);
		const command = interaction('command');
		const autocomplete = interaction('autocomplete');
		client.emit(Events.InteractionCreate, command);
		client.emit(Events.InteractionCreate, autocomplete);
		client.emit(Events.MessageCreate, {});

		expect(handled).not.toHaveBeenCalled();
		expect(command.reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining('다시 시작') }));
		expect(autocomplete.respond).toHaveBeenCalledWith([]);
	});
});
