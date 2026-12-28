import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SECURITY_DEFAULTS, type SecuritySettings } from '@sirubot/utils/security';
import {
	accountDays,
	createTurnstileCheck,
	createVerificationService,
	verifyTokenHash,
	type GrantResult,
	type TurnstileState,
	type VerificationServiceDeps
} from './verificationService.ts';

const GUILD = '100000000000000001';
const NOW = Date.UTC(2026, 11, 27);
const DAY = 24 * 60 * 60 * 1000;
const idMadeAt = (at: number) => String(BigInt(at - 1_420_070_400_000) << 22n);
const OLD = { id: idMadeAt(NOW - 400 * DAY), name: '도토리' };
const YOUNG = { id: idMadeAt(NOW - 3 * DAY), name: '새싹' };

function setup(overrides: Partial<SecuritySettings> = {}, turnstile: TurnstileState = 'ready') {
	const settings: SecuritySettings = {
		...SECURITY_DEFAULTS,
		gateChannelId: 'gate',
		gateRoleId: 'role',
		gateMessageId: 'm',
		alertChannelId: 'alerts',
		...overrides
	};
	const discord = {
		guild: vi.fn(() => ({ name: '길드', icon: null, banner: 'bannerhash', splash: 'splashhash' })),
		hasRole: vi.fn(async () => false),
		grantRole: vi.fn(async (): Promise<GrantResult> => 'granted'),
		send: vi.fn(async (): Promise<string | null> => 'sent'),
		dm: vi.fn(async () => null)
	};
	const create = vi.fn(async (_args: { data: { id: string; userId: string; expiresAt: Date } }) => ({}));
	const deleteMany = vi.fn(async () => ({ count: 0 }));
	const renderCaptcha = vi.fn(async (_text: string): Promise<Buffer | null> => Buffer.from('png'));
	const messages = { reviewAlert: vi.fn(() => ({})), reviewDm: vi.fn(() => ({})) };
	const service = createVerificationService({
		db: { verifySession: { create, deleteMany } } as unknown as VerificationServiceDeps['db'],
		logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as VerificationServiceDeps['logger'],
		getSettings: async () => settings,
		getDashboardUrl: () => 'https://siru.example',
		turnstileState: async () => turnstile,
		renderCaptcha,
		discord,
		messages
	});
	const lastAnswer = () => renderCaptcha.mock.calls.at(-1)![0];
	return { service, discord, create, deleteMany, renderCaptcha, messages, lastAnswer };
}

const show = () => vi.fn(async () => undefined);

beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => void vi.useRealTimers());

describe('Turnstile link', () => {
	it('hands out a link whose token is not in the database, and replaces the older one', async () => {
		const { service, create, deleteMany } = setup();
		const screen = await service.start(GUILD, { ...OLD, handle: 'old.member', avatarUrl: 'https://cdn.discordapp.com/a.webp' }, show());
		const token = /^https:\/\/siru\.example\/verify\/([\w-]{43})$/.exec(screen.link!.url)![1]!;
		const { data } = create.mock.calls[0]![0];
		expect(data.id).toBe(verifyTokenHash(token));
		expect(JSON.stringify(data)).not.toContain(token);
		expect(data).toMatchObject({ guildBanner: 'bannerhash', guildSplash: 'splashhash' });
		expect(data).toMatchObject({ memberName: OLD.name, memberHandle: 'old.member', memberAvatar: 'https://cdn.discordapp.com/a.webp' });
		expect(data.expiresAt.getTime()).toBe(NOW + 10 * 60_000);
		expect(deleteMany).toHaveBeenCalledWith({ where: { guildId: GUILD, userId: OLD.id } });
	});

	it('gives the role and changes the screen in Discord when the page is passed', async () => {
		const { service, discord } = setup();
		const screen = show();
		await service.start(GUILD, OLD, screen);
		await service.completeLink(GUILD, OLD.id);
		expect(discord.grantRole).toHaveBeenCalledWith(GUILD, OLD.id, 'role');
		expect(screen).toHaveBeenCalledWith(expect.objectContaining({ key: 'verified' }));
		await vi.advanceTimersByTimeAsync(11 * 60_000);
		expect(screen).toHaveBeenCalledTimes(1);
	});

	it('says the link ran out after ten minutes', async () => {
		const { service } = setup();
		const screen = show();
		await service.start(GUILD, OLD, screen);
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(screen).toHaveBeenCalledWith(expect.objectContaining({ key: 'verifyExpired' }));
	});

	it('still works after a restart, when the old screen is forgotten', async () => {
		const { service, discord } = setup();
		await service.completeLink(GUILD, OLD.id);
		expect(discord.grantRole).toHaveBeenCalledTimes(1);
	});

	it('fails loudly when the role cannot be given', async () => {
		const { service, discord } = setup();
		discord.grantRole.mockResolvedValue('failed');
		await expect(service.completeLink(GUILD, OLD.id)).rejects.toThrow('역할을 주지 못했어요');
	});

	it('sends the member to staff, and tells nobody they got in, when the role must not be given', async () => {
		const { service, discord } = setup();
		discord.grantRole.mockResolvedValue('refused');
		await expect(service.completeLink(GUILD, OLD.id)).rejects.toThrow('인증 역할을 확인해 달라고');
		await expect(service.approve(GUILD, OLD)).rejects.toThrow('인증 역할을 확인해 달라고');
		expect(discord.dm).not.toHaveBeenCalled();
	});

	it.each(['missing', 'down'] as const)('asks to wait and makes no link when the page is %s', async (state) => {
		const { service, create } = setup({}, state);
		expect((await service.start(GUILD, OLD, show())).key).toBe('verifyDown');
		expect(create).not.toHaveBeenCalled();
	});
});

describe('who may verify', () => {
	it('sends young accounts to staff, on the web page too', async () => {
		const { service, discord } = setup({ gateMinDays: 7 });
		expect((await service.start(GUILD, YOUNG, show())).key).toBe('verifyWait');
		await expect(service.completeLink(GUILD, YOUNG.id)).rejects.toThrow('운영진');
		expect(discord.grantRole).not.toHaveBeenCalled();
		expect((await service.start(GUILD, OLD, show())).key).toBe('verifyLink');
	});

	it('does nothing for verified members or when verification is off', async () => {
		const done = setup();
		done.discord.hasRole.mockResolvedValue(true);
		expect((await done.service.start(GUILD, OLD, show())).key).toBe('verifyAlready');
		await expect(setup({ gateChannelId: null }).service.start(GUILD, OLD, show())).rejects.toThrow('쓰지 않아요');
	});
});

describe('image', () => {
	const image = { gateMethod: 'image' } as const;

	it('accepts the letters in any case', async () => {
		const { service, discord, lastAnswer } = setup(image);
		expect((await service.start(GUILD, OLD, show())).image).toBeInstanceOf(Buffer);
		expect((await service.answer(GUILD, OLD, ` ${lastAnswer().toLowerCase()} `)).key).toBe('verified');
		expect(discord.grantRole).toHaveBeenCalledTimes(1);
	});

	it('takes one answer per picture, and rests ten minutes after three wrong ones', async () => {
		const { service, lastAnswer, discord } = setup(image);
		await service.start(GUILD, OLD, show());
		const first = lastAnswer();
		expect(await service.answer(GUILD, OLD, 'XXXXX')).toMatchObject({ key: 'verifyWrong', variables: { '{횟수}': '2' } });
		expect((await service.answer(GUILD, OLD, first)).key).toBe('verifyExpired');
		for (const expected of ['verifyWrong', 'verifyRest']) {
			await service.start(GUILD, OLD, show());
			expect((await service.answer(GUILD, OLD, 'XXXXX')).key).toBe(expected);
		}
		expect((await service.start(GUILD, OLD, show())).key).toBe('verifyRest');
		expect(discord.grantRole).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(10 * 60_000 + 1);
		expect((await service.start(GUILD, OLD, show())).key).toBe('verifyImage');
	});

	it('does not hand out pictures without end', async () => {
		const { service, renderCaptcha } = setup(image);
		for (let i = 0; i < 20; i++) await service.start(GUILD, OLD, show());
		expect(renderCaptcha).toHaveBeenCalledTimes(8);
	});
});

describe('asking staff', () => {
	it('tells staff once an hour, however often it is pressed', async () => {
		const { service, discord } = setup();
		for (let i = 0; i < 3; i++) expect((await service.requestReview(GUILD, YOUNG)).key).toBe('reviewSent');
		expect(discord.send).toHaveBeenCalledTimes(1);
	});

	it('does not claim it told staff when it could not', async () => {
		await expect(setup({ alertChannelId: null }).service.requestReview(GUILD, YOUNG)).rejects.toThrow('직접 말해 주세요');
	});
});

it('reads the age of an account from its ID', () => {
	expect([accountDays(OLD.id, NOW), accountDays(YOUNG.id, NOW)]).toEqual([400, 3]);
});

describe('createTurnstileCheck', () => {
	it.each([
		[async () => Response.json({ turnstile: true }), 'ready'],
		[async () => Response.json({ turnstile: false }), 'missing'],
		[async () => new Response('', { status: 502 }), 'down'],
		[async () => Promise.reject(new Error('refused')), 'down']
	])('%#: %s', async (fetchFn, state) => {
		const spy = vi.fn(fetchFn);
		const check = createTurnstileCheck(() => 'https://siru.example', spy as unknown as typeof fetch);
		expect([await check(), await check()]).toEqual([state, state]);
		expect(spy).toHaveBeenCalledTimes(1);
	});
});
