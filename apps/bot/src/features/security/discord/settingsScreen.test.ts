import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageFlags } from 'discord.js';
import { SECURITY_DEFAULTS } from '@sirubot/utils/security';

const container = vi.hoisted(() => ({
	securityService: { getSettings: vi.fn() },
	guildService: { getGuild: vi.fn() },
	turnstileState: vi.fn(async () => 'ready'),
	logger: { error: vi.fn() }
}));
vi.mock('@sapphire/framework', async (original) => ({ ...(await original<object>()), container }));

import { AppError } from '../../../lib/appError.ts';
import { makeTestConfig } from '../../../lib/config.testing.ts';
import { setConfigForTesting } from '../../../lib/config.ts';
import { SecurityPermissionError } from '../application/securityService.ts';
import { showSecurity } from './settingsScreen.ts';

const picked = { channelId: '345678901234567890', roleId: '567890123456789012' };

function press() {
	const interaction = {
		guildId: 'g',
		guild: { channels: { cache: new Map() } },
		editReply: vi.fn(async () => undefined),
		followUp: vi.fn(async () => undefined)
	};
	const text = (call: 'editReply' | 'followUp') => JSON.stringify(interaction[call].mock.calls);
	return { interaction, text, show: (change: object) => showSecurity(interaction as never, { page: 'gate', picked, ...change } as never) };
}

beforeEach(() => {
	setConfigForTesting(makeTestConfig());
	container.securityService.getSettings.mockResolvedValue(SECURITY_DEFAULTS);
	container.guildService.getGuild.mockResolvedValue({ disabledModules: [] });
});

describe('showSecurity', () => {
	it('sends a failure as a new private message and keeps what was picked', async () => {
		const { interaction, text, show } = press();
		await show({ apply: () => Promise.reject(new AppError('invalid_input', '시루봇보다 위에 있는 역할이에요.')), done: '켰어요.' });
		expect(text('editReply')).not.toContain('위에 있는 역할');
		expect(text('editReply')).not.toContain('켰어요.');
		expect(text('editReply')).toContain(picked.channelId);
		expect(text('editReply')).toContain(picked.roleId);
		expect(text('followUp')).toContain('시루봇보다 위에 있는 역할이에요.');
		expect(interaction.followUp).toHaveBeenCalledWith(expect.objectContaining({ flags: expect.arrayContaining([MessageFlags.Ephemeral]) }));
	});

	it('does the same for missing permissions, with the link to add them', async () => {
		const { text, show } = press();
		await show({
			apply: () => Promise.reject(new SecurityPermissionError({ missingPermissions: ['역할 관리'], permissionUrl: 'https://discord.com/x' }))
		});
		expect(text('followUp')).toContain('역할 관리');
		expect(text('followUp')).toContain('https://discord.com/x');
	});

	it('says on the first page that everything is paused while the module is off', async () => {
		const on = press();
		await on.show({ page: 'home' });
		expect(on.text('editReply')).not.toContain('모두 멈춰 있어요');
		container.guildService.getGuild.mockResolvedValue({ disabledModules: ['security'] });
		const off = press();
		await off.show({ page: 'home' });
		expect(off.text('editReply')).toContain('모두 멈춰 있어요');
	});

	it('sends no extra message when it worked', async () => {
		const { interaction, text, show } = press();
		await show({ apply: async () => SECURITY_DEFAULTS, done: '켰어요.' });
		expect(text('editReply')).toContain('켰어요.');
		expect(interaction.followUp).not.toHaveBeenCalled();
	});
});
