import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SECURITY_DEFAULTS, type SecuritySettings } from '@sirubot/utils/security';
import {
	createSecurityService,
	SecurityPermissionError,
	type SecurityDiscordPort,
	type SecurityMessageIn,
	type SecurityPermission,
	type SecurityServiceDeps
} from './securityService.ts';

const GUILD = '100000000000000001';
const USER = '200000000000000001';
const CHAT = '300000000000000001';
const ALERTS = '300000000000000002';
const TRAP = '300000000000000003';

function setup(settings: Partial<SecuritySettings> = {}) {
	let row: Record<string, unknown> | null = { ...SECURITY_DEFAULTS, ...settings };
	const incidents = new Map<string, Record<string, unknown>>();
	const calls: string[] = [];
	const discord = {
		guildName: vi.fn(() => '길드'),
		guild: vi.fn(() => ({ banner: null, splash: null })),
		sweep: vi.fn(async () => [{ messageId: 'm1', channelId: CHAT, content: '스팸' }]),
		deleteMessage: vi.fn(async () => undefined),
		canPunish: vi.fn(async () => true),
		punish: vi.fn(async () => (calls.push('punish'), true)),
		dm: vi.fn(async () => (calls.push('dm'), async () => void calls.push('retract'))),
		send: vi.fn(async (): Promise<string | null> => 'sent-1'),
		edit: vi.fn(async (): Promise<'ok' | 'gone' | 'failed'> => 'ok'),
		remove: vi.fn(async () => undefined),
		inviteGuildId: vi.fn(async (): Promise<string | null | undefined> => 'other'),
		trapChannelProblem: vi.fn(async (): Promise<string | null> => null),
		postProblem: vi.fn(async (): Promise<string | null> => null),
		roleProblem: vi.fn(async (): Promise<string | null> => null),
		createTrapChannel: vi.fn(async () => TRAP),
		deleteChannel: vi.fn(async () => undefined),
		permissionStatus: vi.fn(() => ({ missingPermissions: [] as string[], permissionUrl: null }))
	} satisfies SecurityDiscordPort;
	const messages = { alert: vi.fn(() => ({})), dm: vi.fn(() => ({})), trapWarning: vi.fn(() => ({})), gate: vi.fn(() => ({})) };
	const turnstileMissing = vi.fn(async () => false);
	const db = {
		guild: { createMany: vi.fn(async () => ({ count: 1 })) },
		securitySettings: {
			findUnique: vi.fn(async () => row),
			upsert: vi.fn(async ({ update }: { update: object }) => (row = { ...row, ...update }))
		},
		securityIncident: {
			create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
				incidents.set('i1', { id: 'i1', createdAt: new Date(), ...data });
				return { id: 'i1' };
			}),
			update: vi.fn(async ({ data }: { data: object }) => incidents.set('i1', { ...incidents.get('i1'), ...data })),
			delete: vi.fn(async () => incidents.delete('i1')),
			findUnique: vi.fn(async () => incidents.get('i1') ?? null)
		}
	};
	const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
	const service = createSecurityService({
		db: db as unknown as SecurityServiceDeps['db'],
		logger: logger as unknown as SecurityServiceDeps['logger'],
		discord,
		messages,
		turnstileMissing,
		wait: async () => undefined
	});
	return { service, discord, messages, db, incidents, calls, logger, turnstileMissing };
}

let sequence = 0;
const message = (overrides: Partial<SecurityMessageIn> = {}): SecurityMessageIn => ({
	guildId: GUILD,
	channelId: CHAT,
	parentChannelId: null,
	messageId: `m${++sequence}`,
	userId: USER,
	userName: '도토리',
	content: '안녕',
	sentAt: 1_000_000,
	isTrusted: async () => false,
	...overrides
});

beforeEach(() => {
	sequence = 0;
	vi.stubEnv('DATA_ENCRYPTION_KEY', 'a-test-key-that-is-long-enough-for-this');
});

describe('spam', () => {
	const on = { spamLevel: 'high', alertChannelId: ALERTS } as const;

	it('acts on the fifth message within five seconds, once', async () => {
		const { service, discord, messages } = setup(on);
		for (let i = 0; i < 4; i++) await service.handleMessage(message({ sentAt: 1_000_000 + i * 100 }));
		expect(discord.punish).not.toHaveBeenCalled();
		await Promise.all([1, 2, 3].map((i) => service.handleMessage(message({ sentAt: 1_000_400 + i }))));
		expect(discord.punish).toHaveBeenCalledTimes(1);
		expect(discord.punish).toHaveBeenCalledWith(GUILD, USER, 'timeout', 'spam');
		// Only the burst is deleted, not what the member wrote before it.
		expect(discord.sweep).toHaveBeenCalledWith(GUILD, USER, 1_000_000);
		expect(messages.alert).toHaveBeenCalledTimes(1);
	});

	it('leaves slow writers and other members alone', async () => {
		const { service, discord } = setup(on);
		for (let i = 0; i < 10; i++) await service.handleMessage(message({ sentAt: 1_000_000 + i * 1_300 }));
		for (let i = 0; i < 10; i++) await service.handleMessage(message({ userId: `20000000000000010${i}` }));
		expect(discord.sweep).not.toHaveBeenCalled();
	});

	it('never touches members who manage the server', async () => {
		const { service, discord } = setup(on);
		for (let i = 0; i < 8; i++) await service.handleMessage(message({ isTrusted: async () => true }));
		expect(discord.sweep).not.toHaveBeenCalled();
	});

	it('does nothing, and reads no member, when everything is off', async () => {
		const { service, discord } = setup();
		const isTrusted = vi.fn(async () => false);
		for (let i = 0; i < 20; i++) await service.handleMessage(message({ isTrusted, content: 'discord.gg/x' }));
		expect(isTrusted).not.toHaveBeenCalled();
		expect(discord.sweep).not.toHaveBeenCalled();
	});

	it('does not repeat the alert while the same member keeps going', async () => {
		const { service, messages, discord } = setup({ ...on, spamAction: 'delete' });
		for (let i = 0; i < 15; i++) await service.handleMessage(message());
		expect(discord.sweep.mock.calls.length).toBeGreaterThan(2);
		expect(messages.alert).toHaveBeenCalledTimes(1);
	});
});

describe('trap', () => {
	const on = { trapChannelId: TRAP, alertChannelId: ALERTS } as const;

	it('sends the DM before the kick and deletes the last hour', async () => {
		const { service, discord, calls } = setup(on);
		const before = Date.now() - 60 * 60 * 1000;
		await service.handleMessage(message({ channelId: TRAP }));
		expect(calls).toEqual(['dm', 'punish']);
		expect(discord.punish).toHaveBeenCalledWith(GUILD, USER, 'kick', 'trap');
		const since = (discord.sweep.mock.calls[0] as unknown as [string, string, number])[2];
		expect(Math.abs(since - before)).toBeLessThan(1_000);
	});

	it('counts a thread inside the trap channel too', async () => {
		const { service, discord } = setup(on);
		await service.handleMessage(message({ channelId: CHAT, parentChannelId: TRAP }));
		expect(discord.punish).toHaveBeenCalledTimes(1);
	});

	it('tells nobody they were kicked when the bot cannot kick them, and says so in the alert', async () => {
		const { service, discord, messages } = setup(on);
		discord.canPunish.mockResolvedValue(false);
		await service.handleMessage(message({ channelId: TRAP }));
		expect(discord.dm).not.toHaveBeenCalled();
		expect(messages.alert).toHaveBeenCalledWith(expect.objectContaining({ punished: false, action: 'kick' }));
	});

	it('takes the DM back when the kick fails', async () => {
		const { service, discord, calls } = setup(on);
		discord.punish.mockImplementation(async () => (calls.push('punish'), false));
		await service.handleMessage(message({ channelId: TRAP }));
		expect(calls).toEqual(['dm', 'punish', 'retract']);
	});

	it('keeps the deleted messages sealed, for this server only', async () => {
		const { service, incidents } = setup(on);
		await service.handleMessage(message({ channelId: TRAP }));
		expect(JSON.stringify(incidents.get('i1')!.evidence)).not.toContain('스팸');
		expect(await service.getIncident(GUILD, 'i1')).toEqual({ userId: USER, evidence: [{ channelId: CHAT, content: '스팸' }] });
		expect(await service.getIncident('100000000000000009', 'i1')).toBeNull();
	});

	it('shows nothing after seven days, even before the nightly cleanup', async () => {
		const { service, incidents } = setup(on);
		await service.handleMessage(message({ channelId: TRAP }));
		incidents.get('i1')!.createdAt = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000 - 1);
		expect(await service.getIncident(GUILD, 'i1')).toBeNull();
	});

	it('keeps no messages when there is no alert to open them from', async () => {
		const off = setup({ ...on, alertChannelId: null });
		await off.service.handleMessage(message({ channelId: TRAP }));
		expect(off.db.securityIncident.create).not.toHaveBeenCalled();

		const failed = setup(on);
		failed.discord.send.mockResolvedValue(null);
		await failed.service.handleMessage(message({ channelId: TRAP }));
		expect(failed.incidents.size).toBe(0);
	});
});

describe('invites', () => {
	it.each([
		['another server', 'other', true],
		['a dead invite', null, true],
		['this server', GUILD, false],
		['no answer from Discord', undefined, false]
	])('%s', async (_name, target, deleted) => {
		const { service, discord } = setup({ inviteFilter: true });
		discord.inviteGuildId.mockResolvedValue(target);
		await service.handleMessage(message({ content: 'discord.gg/abc' }));
		expect(discord.deleteMessage).toHaveBeenCalledTimes(deleted ? 1 : 0);
	});
});

describe('settings', () => {
	it('saves nothing while a permission is missing', async () => {
		const { service, discord, db } = setup();
		discord.permissionStatus.mockReturnValue({ missingPermissions: ['멤버 추방'], permissionUrl: null });
		await expect(service.update(GUILD, { spamLevel: 'normal' })).rejects.toBeInstanceOf(SecurityPermissionError);
		await expect(service.setTrap(GUILD, null)).rejects.toBeInstanceOf(SecurityPermissionError);
		expect(discord.createTrapChannel).not.toHaveBeenCalled();
		expect(db.securitySettings.upsert).not.toHaveBeenCalled();
	});

	describe('while the bot cannot kick', () => {
		const lacking = (settings: Partial<SecuritySettings>) => {
			const made = setup(settings);
			made.discord.permissionStatus.mockImplementation(((_guildId: string, needed: readonly SecurityPermission[]) => ({
				missingPermissions: needed.includes('kick') ? ['멤버 추방'] : [],
				permissionUrl: null
			})) as never);
			return made.service;
		};
		const trapKicks = { trapChannelId: TRAP, trapMessageId: 'w', trapAction: 'kick' } as const;

		it('turns spam blocking and the invite filter off', async () => {
			const service = lacking({ ...trapKicks, spamLevel: 'normal', spamAction: 'kick', inviteFilter: true });
			expect((await service.update(GUILD, { spamLevel: 'off' })).spamLevel).toBe('off');
			expect((await service.update(GUILD, { inviteFilter: false })).inviteFilter).toBe(false);
		});

		it('changes a feature that does not kick', async () => {
			const service = lacking({ ...trapKicks, spamAction: 'timeout' });
			expect((await service.update(GUILD, { spamLevel: 'normal', inviteFilter: true })).spamLevel).toBe('normal');
		});

		it('still refuses a feature that would kick', async () => {
			const service = lacking({ spamLevel: 'normal', spamAction: 'timeout', trapChannelId: TRAP, trapAction: 'ban' });
			await expect(service.update(GUILD, { spamAction: 'kick' })).rejects.toBeInstanceOf(SecurityPermissionError);
			await expect(service.update(GUILD, { trapAction: 'kick' })).rejects.toBeInstanceOf(SecurityPermissionError);
		});
	});

	it('leaves one trap when it is created twice at once', async () => {
		const { service, discord } = setup();
		await Promise.all([service.setTrap(GUILD, null), service.setTrap(GUILD, null)]);
		expect(discord.remove).toHaveBeenCalledTimes(1);
	});

	it('removes the new channel when the warning cannot be posted', async () => {
		const { service, discord, db } = setup();
		discord.send.mockResolvedValue(null);
		await expect(service.setTrap(GUILD, null)).rejects.toThrow('경고를 올리지 못했어요');
		expect(discord.deleteChannel).toHaveBeenCalledWith(GUILD, TRAP);
		expect(db.securitySettings.upsert).not.toHaveBeenCalled();
	});

	it('refuses the alert channel as the trap and the trap as the alert channel', async () => {
		const { service } = setup({ alertChannelId: ALERTS, trapChannelId: TRAP, trapMessageId: 'w' });
		await expect(service.setTrap(GUILD, ALERTS)).rejects.toThrow('함정 채널은');
		await expect(service.update(GUILD, { alertChannelId: TRAP })).rejects.toThrow('함정 채널은');
	});

	it('brings the posted warning up to date when its action or text changes, and posts it again when it is gone', async () => {
		const { service, discord } = setup({ trapChannelId: TRAP, trapMessageId: 'w' });
		await service.update(GUILD, { trapAction: 'ban' });
		expect(discord.edit).toHaveBeenCalledTimes(1);
		discord.edit.mockResolvedValue('gone');
		await service.update(GUILD, { messages: { trapWarning: { text: '쓰지 마', accentColor: null } } });
		expect((await service.getSettings(GUILD)).trapMessageId).toBe('sent-1');
		await service.update(GUILD, { alertChannelId: ALERTS });
		expect(discord.edit).toHaveBeenCalledTimes(2);
	});
});

describe('verification message', () => {
	const ROLE = '400000000000000001';
	const GATE = '300000000000000004';
	const on = { gateChannelId: GATE, gateRoleId: ROLE, gateMessageId: 'g' } as const;

	it('starts with the image when the dashboard has no Turnstile keys', async () => {
		const { service, turnstileMissing } = setup();
		expect((await service.setGate(GUILD, GATE, ROLE)).gateMethod).toBe('turnstile');
		await service.disableGate(GUILD);
		turnstileMissing.mockResolvedValue(true);
		expect((await service.setGate(GUILD, GATE, ROLE)).gateMethod).toBe('image');
	});

	it('changes the role in place, and moves the message with the channel', async () => {
		const { service, discord } = setup(on);
		await service.setGate(GUILD, GATE, '400000000000000002');
		expect(discord.send).not.toHaveBeenCalled();
		expect((await service.getSettings(GUILD)).gateRoleId).toBe('400000000000000002');
		await service.setGate(GUILD, CHAT, ROLE);
		expect(discord.remove).toHaveBeenCalledWith(GUILD, GATE, 'g');
		expect((await service.getSettings(GUILD)).gateChannelId).toBe(CHAT);
	});

	it('saves nothing for a role the bot must not hand out', async () => {
		const { service, discord, db } = setup();
		discord.roleProblem.mockResolvedValue('관리자 권한이 있는 역할은 인증으로 줄 수 없어요.');
		await expect(service.setGate(GUILD, GATE, ROLE)).rejects.toThrow('관리자');
		expect(db.securitySettings.upsert).not.toHaveBeenCalled();
	});

	it('needs an alert channel before staff can be asked about new accounts', async () => {
		const { service } = setup(on);
		await expect(service.update(GUILD, { gateMinDays: 7 })).rejects.toThrow('알림 채널');
		await service.update(GUILD, { alertChannelId: ALERTS, gateMinDays: 7 });
		await expect(service.update(GUILD, { alertChannelId: null })).rejects.toThrow('알림 채널');
	});

	it('refuses the verification channel as the trap', async () => {
		const { service } = setup(on);
		await expect(service.setTrap(GUILD, GATE)).rejects.toThrow('인증 채널');
	});
});
