import { expect, it, vi } from 'vitest';

vi.mock('@sapphire/framework', () => ({ Events: { ChatInputCommandError: 'chatInputCommandError' }, Listener: class {} }));
vi.mock('@sapphire/plugin-subcommands', () => ({ SubcommandPluginEvents: { ChatInputSubcommandError: 'chatInputSubcommandError' } }));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));

import { ChatInputSubcommandError } from './chatInputSubcommandError.ts';

it('하위 명령어 오류도 일반 명령어 오류처럼 누른 사람에게 답해요', () => {
	const emit = vi.fn();
	const listener = Object.assign(new ChatInputSubcommandError({} as never, {}), { container: { client: { emit } } });
	const error = new Error('boom');
	const payload = { interaction: { id: 'i' }, command: { name: 'privacy' } };
	listener.run(error, payload as never);
	expect(emit).toHaveBeenCalledExactlyOnceWith('chatInputCommandError', error, { ...payload, duration: 0 });
});
