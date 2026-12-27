import { beforeEach, describe, expect, it, vi } from 'vitest';

const container = vi.hoisted(() => ({
	guildService: { getGuild: vi.fn() },
	securityService: { handleMessage: vi.fn(), getSettings: vi.fn(async () => ({})), status: vi.fn(() => ({})) },
	verificationService: { completeLink: vi.fn() }
}));
const responder = vi.hoisted(() => ({ handle: null as null | ((context: { request: object }) => Promise<unknown>) }));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => () => undefined }));
vi.mock('@sapphire/framework', () => ({
	container,
	Events: { MessageCreate: 'messageCreate' },
	Listener: class {
		public container = container;
	}
}));
vi.mock('../../../lib/guildThemeScope.ts', () => ({ inGuildTheme: (_guildId: string, run: () => unknown) => run() }));
vi.mock('../../../lib/redisResponder.ts', () => ({
	createRedisResponder: (_rpc: unknown, handle: typeof responder.handle) => {
		responder.handle = handle;
		return {};
	}
}));

import { createSecurityResponder } from '../inbound/securityRequest.ts';
import { SecurityGuardListener } from './listeners/securityGuard.ts';

const message = {
	author: { id: 'u', bot: false, displayName: 'n' },
	guildId: 'g',
	guild: { ownerId: 'o' },
	channel: { isThread: () => false },
	inGuild: () => true
};
const send = () => new SecurityGuardListener({} as never, {} as never).run(message as never);
const finishLink = () => responder.handle!({ request: { op: 'verified', guildId: 'g', userId: 'u' } });

beforeEach(() => {
	vi.clearAllMocks();
	createSecurityResponder();
});

describe('security while the module is on or off', () => {
	it('checks messages and finishes links while it is on', async () => {
		container.guildService.getGuild.mockResolvedValue({ disabledModules: ['fun'] });
		await send();
		await finishLink();
		expect(container.securityService.handleMessage).toHaveBeenCalledOnce();
		expect(container.verificationService.completeLink).toHaveBeenCalledWith('g', 'u');
	});

	it('does neither while it is off', async () => {
		container.guildService.getGuild.mockResolvedValue({ disabledModules: ['security'] });
		await send();
		await expect(finishLink()).rejects.toThrow('새 멤버 인증을 쉬고 있어요');
		expect(container.securityService.handleMessage).not.toHaveBeenCalled();
		expect(container.verificationService.completeLink).not.toHaveBeenCalled();
	});
});
