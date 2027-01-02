import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageFlags } from 'discord.js';
import { SECURITY_DEFAULTS } from '@sirubot/utils/security';

const container = vi.hoisted(() => ({
	verificationService: { start: vi.fn(), requestReview: vi.fn() },
	securityService: { getSettings: vi.fn() }
}));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => () => undefined }));
vi.mock('@sapphire/framework', () => ({
	container,
	InteractionHandlerTypes: { Button: 'button' },
	InteractionHandler: class {
		public container = container;
	}
}));

import { VerifyHandler } from './verify.ts';

const screen = (key: string) => ({ key, variables: {} });
const press = (userId = 'u', ephemeral = false) => ({
	guildId: 'g',
	member: { id: userId, displayName: 'n', user: { username: 'n' }, displayAvatarURL: () => 'https://cdn.discordapp.com/a.webp' },
	message: { flags: { has: (flag: number) => ephemeral && flag === MessageFlags.Ephemeral } },
	deferReply: vi.fn(async () => undefined),
	deferUpdate: vi.fn(async () => undefined),
	editReply: vi.fn(async () => undefined),
	deleteReply: vi.fn(async () => undefined)
});

let handler: VerifyHandler;
const run = (interaction: ReturnType<typeof press>, action: 'start' | 'help' = 'help') => handler.run(interaction as never, { action } as never);

beforeEach(() => {
	vi.useFakeTimers();
	handler = new VerifyHandler({} as never, {} as never);
	container.securityService.getSettings.mockResolvedValue(SECURITY_DEFAULTS);
	container.verificationService.requestReview.mockReset().mockResolvedValue(screen('reviewSent'));
	container.verificationService.start.mockReset().mockResolvedValue(screen('verifyDown'));
});
afterEach(() => void vi.useRealTimers());

describe('pressing the verification buttons again and again', () => {
	it('answers once however fast it is pressed', async () => {
		const presses = Array.from({ length: 6 }, () => press());
		await Promise.all(presses.map((item) => run(item)));
		expect(presses.filter((item) => item.deferReply.mock.calls.length > 0)).toHaveLength(1);
		expect(presses.filter((item) => item.deferUpdate.mock.calls.length > 0)).toHaveLength(5);
		expect(container.verificationService.requestReview).toHaveBeenCalledTimes(1);
	});

	it('replaces the message before instead of adding one', async () => {
		const [first, second] = [press(), press()];
		await run(first);
		vi.advanceTimersByTime(3_001);
		first.deleteReply.mockRejectedValue(new Error('dismissed'));
		await run(second, 'start');
		expect(first.deleteReply).toHaveBeenCalledTimes(1);
		expect(second.editReply).toHaveBeenCalledTimes(1);
	});

	it('does not hold up other members', async () => {
		const [one, other] = [press('u'), press('v')];
		await Promise.all([run(one), run(other)]);
		expect(other.deferReply).toHaveBeenCalledTimes(1);
	});

	it('lets buttons on the private message work right away, in place', async () => {
		await run(press());
		const next = press('u', true);
		await run(next, 'start');
		expect(next.editReply).toHaveBeenCalledTimes(1);
		expect(next.deferReply).not.toHaveBeenCalled();
	});

	it('shows success on the newest message, but not that an older link ran out', async () => {
		const [first, second] = [press(), press()];
		await run(first, 'start');
		const show = container.verificationService.start.mock.calls[0]![2] as (value: object) => Promise<void>;
		vi.advanceTimersByTime(3_001);
		await run(second);
		await show(screen('verifyExpired'));
		expect(second.editReply).toHaveBeenCalledTimes(1);
		await show(screen('verified'));
		expect(second.editReply).toHaveBeenCalledTimes(2);
		expect(first.editReply).toHaveBeenCalledTimes(1);
	});

	it('works again after a failure', async () => {
		container.verificationService.requestReview.mockRejectedValueOnce(new Error('x'));
		await expect(run(press())).rejects.toThrow('x');
		vi.advanceTimersByTime(3_001);
		const next = press();
		await run(next);
		expect(next.editReply).toHaveBeenCalledTimes(1);
	});
});
