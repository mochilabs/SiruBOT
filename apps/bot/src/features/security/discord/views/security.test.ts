import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ContainerBuilder, MessageCreateOptions } from 'discord.js';
import {
	SECURITY_DEFAULTS,
	SECURITY_MESSAGE_KEYS,
	SECURITY_MESSAGE_MAX_LENGTH,
	SECURITY_MESSAGES,
	VERIFY_MESSAGE_KEYS,
	type SecuritySettings
} from '@sirubot/utils/security';
import { setConfigForTesting } from '../../../../lib/config.ts';
import { makeTestConfig } from '../../../../lib/config.testing.ts';
import type { SecurityAlert } from '../../application/securityService.ts';
import { SECURITY_PAGES, securityId, securitySettingsId, verifyId } from '../customIds.ts';
import { banConfirmView, evidenceView, resolvedView, securityMessages, verifyScreenPayload } from './securityMessages.ts';
import { botPermissionView, messageModal, securitySettingsView, trapPickView } from './securitySettings.ts';

const INCIDENT = '0b2b8f0e-7f0e-4a53-9d5b-0f3d7a6b1c2d';
const ALERT: SecurityAlert = {
	kind: 'spam',
	guildName: '길드',
	userId: '789012345678901234',
	userName: '도토리',
	channelId: '456789012345678901',
	count: 8,
	action: 'timeout',
	punished: true,
	incidentId: INCIDENT,
	message: undefined
};
const json = (payload: MessageCreateOptions) => JSON.stringify(payload.components);
const buttons = (payload: MessageCreateOptions) =>
	['evidence', 'release', 'ban'].filter((action) => json(payload).includes(`security:v1:${action}:`));

function measure(view: ContainerBuilder) {
	let count = 0;
	let length = 0;
	const walk = (component: { components?: unknown[]; content?: string; accessory?: unknown }) => {
		count++;
		length += component.content?.length ?? 0;
		if (component.accessory) walk(component.accessory);
		component.components?.forEach((child) => walk(child as typeof component));
	};
	walk(view.toJSON() as Parameters<typeof walk>[0]);
	return { count, length };
}

beforeAll(() => setConfigForTesting(makeTestConfig()));
afterAll(() => setConfigForTesting(null));

describe('alerts', () => {
	it('offers what still makes sense', () => {
		expect(buttons(securityMessages.alert(ALERT))).toEqual(['evidence', 'release', 'ban']);
		expect(buttons(securityMessages.alert({ ...ALERT, punished: false }))).toEqual(['evidence', 'ban']);
		expect(buttons(securityMessages.alert({ ...ALERT, action: 'ban' }))).toEqual(['evidence']);
	});

	it('says it when the bot could not act, whatever the server wrote', () => {
		const message = { text: '우리 서버 알림', accentColor: '#112233' };
		const text = json(securityMessages.alert({ ...ALERT, action: 'kick', punished: false, message }));
		expect(text).toContain('우리 서버 알림');
		expect(text).toContain('추방하지 못했어요');
		expect(text).toContain(String(0x112233));
	});

	it('shows names as typed and pings nobody', () => {
		const payload = securityMessages.alert({
			...ALERT,
			userName: '**<@1>** [x](https://a.b)',
			message: { text: '{유저이름}', accentColor: null }
		});
		expect(json(payload)).not.toContain('**<@1>**');
		expect(payload.allowedMentions).toEqual({ parse: [] });
	});

	it('marks a DM the server wrote as theirs, and only that', () => {
		const dm = (message?: { text: string; accentColor: null }) =>
			json(securityMessages.dm({ kind: 'trap', guildName: '길드', userName: '도토리', action: 'kick', message }));
		expect(dm({ text: '안녕', accentColor: null })).toContain('운영진이 쓴 안내예요');
		expect(dm()).not.toContain('운영진이 쓴 안내예요');
	});

	it('the longest custom text still fits a message', () => {
		const message = { text: '{유저이름}'.repeat(SECURITY_MESSAGE_MAX_LENGTH / 6), accentColor: null };
		const view = securityMessages.alert({ ...ALERT, userName: '*'.repeat(32), message, punished: false }).components![0] as ContainerBuilder;
		expect(measure(view).length).toBeLessThanOrEqual(4000);
	});
});

describe('deleted messages', () => {
	it('shows each text once and no working link', () => {
		const text = JSON.stringify(
			evidenceView([
				{ channelId: '1', content: '무료 https://evil.example/x' },
				{ channelId: '2', content: '무료 https://evil.example/x' },
				{ channelId: '1', content: 'discord.gg/abc' }
			]).toJSON()
		);
		expect(text).toContain('지운 글 3개');
		expect(text).toContain('겹치거나 더 있는 글 1개');
		expect(text).toContain('evil[.]example');
		expect(text).not.toMatch(/https?:|discord\.gg/);
	});
});

describe('settings screens', () => {
	const long = { text: '가'.repeat(SECURITY_MESSAGE_MAX_LENGTH), accentColor: '#ff85c0', buttonLabel: '가'.repeat(40) };
	const full: SecuritySettings = {
		...SECURITY_DEFAULTS,
		alertChannelId: '234567890123456789',
		spamLevel: 'normal',
		inviteFilter: true,
		trapChannelId: '456789012345678902',
		trapMessageId: '1',
		gateChannelId: '345678901234567890',
		gateRoleId: '567890123456789012',
		gateMessageId: '2',
		messages: Object.fromEntries(SECURITY_MESSAGE_KEYS.map((key) => [key, long]))
	};
	const props = { guildId: '123456789012345678', readsContent: true };

	it.each(SECURITY_PAGES)('%s fits Discord and its buttons can be read back', (page) => {
		for (const settings of [SECURITY_DEFAULTS, full]) {
			for (const messageKey of [undefined, ...SECURITY_MESSAGE_KEYS]) {
				const view = securitySettingsView(page, { ...props, settings, messageKey, trapExists: settings.trapChannelId !== null });
				const size = measure(view);
				expect(size.count).toBeLessThanOrEqual(40);
				expect(size.length).toBeLessThanOrEqual(4000);
				for (const [, id] of JSON.stringify(view.toJSON()).matchAll(/"custom_id":"(security-settings:[^"]+)"/g)) {
					expect(securitySettingsId.decode(id!), id).not.toBeNull();
				}
			}
		}
	});

	it('asks to set the trap again when its channel was deleted', () => {
		const text = JSON.stringify(securitySettingsView('trap', { ...props, settings: full, trapExists: false }).toJSON());
		expect(text).toContain('없어졌어요');
		expect(text).toContain(securitySettingsId.encode('trapCreate'));
	});

	it('the other screens build, and the form starts from the current text', () => {
		trapPickView('456789012345678902', full).toJSON();
		botPermissionView({ missingPermissions: ['멤버 추방'], permissionUrl: 'https://discord.com/oauth2/authorize?x=1' }).toJSON();
		resolvedView('banned', '123456789012345678', ALERT.userId, INCIDENT).toJSON();
		expect(JSON.stringify(banConfirmView(ALERT.userId, INCIDENT).toJSON())).toContain(securityId.encode('banYes', { incidentId: INCIDENT }));
		for (const key of SECURITY_MESSAGE_KEYS) {
			expect(JSON.stringify(messageModal(key, full).toJSON())).toContain(long.text);
			expect(JSON.stringify(messageModal(key, SECURITY_DEFAULTS).toJSON())).toContain('"type":28');
		}
	});
});

describe('verification screens', () => {
	const variables = { '{유저이름}': '**도토리**', '{서버}': '길드', '{역할}': '<@&1>', '{일수}': '7', '{횟수}': '2' };
	const screens = VERIFY_MESSAGE_KEYS.filter((key) => key.startsWith('verif') || key === 'reviewSent') as Array<
		`verif${string}` & (typeof VERIFY_MESSAGE_KEYS)[number]
	>;

	it.each(screens)('%s has a way on whenever its message promises a button', (key) => {
		const screen = {
			key,
			variables,
			...(key === 'verifyLink' ? { link: { url: 'https://siru.example/verify/x', expiresAt: 0 } } : {}),
			...(key === 'verifyImage' ? { image: Buffer.from('x') } : {})
		};
		const payload = verifyScreenPayload(screen, SECURITY_DEFAULTS);
		const text = JSON.stringify(payload.components);
		expect(text).not.toMatch(/\{[가-힣]+\}/);
		const label = SECURITY_MESSAGES[key].button;
		if (label) expect(text).toContain(label);
		for (const [, id] of text.matchAll(/"custom_id":"(verify:[^"]+)"/g)) expect(verifyId.decode(id!), id).not.toBeNull();
		expect(payload.files).toHaveLength(key === 'verifyImage' ? 1 : 0);
	});

	it("the posted message keeps the safety line and takes the server's button label", () => {
		const message = { text: '환영', accentColor: null, buttonLabel: '문 열기' };
		const text = json(securityMessages.gate({ guildName: '길드', roleId: '567890123456789012', message }));
		expect(text).toContain('문 열기');
		expect(text).toContain('비밀번호나 QR 코드를 묻지 않아요');
	});
});
