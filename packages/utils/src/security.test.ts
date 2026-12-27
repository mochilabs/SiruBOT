import { describe, expect, it } from 'vitest';
import {
	inviteCodes,
	mergeSecurityMessages,
	readSecuritySettings,
	renderSecurityText,
	SECURITY_DEFAULTS,
	SECURITY_MESSAGE_KEYS,
	SECURITY_MESSAGES,
	SECURITY_VARIABLES,
	securityMessageSchema,
	securityPatchSchema
} from './security.ts';

describe('security messages', () => {
	it.each(SECURITY_MESSAGE_KEYS)('%s: the default text is valid and uses only its own variables', (key) => {
		const { text, variables, sample } = SECURITY_MESSAGES[key];
		expect(securityMessageSchema.safeParse({ text, accentColor: null }).success).toBe(true);
		const used = Object.keys(SECURITY_VARIABLES).filter((variable) => text.includes(variable));
		expect(variables).toEqual(expect.arrayContaining(used));
		expect(renderSecurityText(text, sample)).not.toMatch(/\{[^}]+\}/);
	});

	it('fills variables once, so a name that looks like a variable stays a name', () => {
		expect(renderSecurityText('{유저이름} / {서버}', { '{유저이름}': '{서버}', '{서버}': '길드' })).toBe('{서버} / 길드');
	});

	it('never grows past what a Discord message can hold', () => {
		expect(renderSecurityText('{유저이름}'.repeat(300), { '{유저이름}': 'x'.repeat(32) }).length).toBeLessThanOrEqual(3_500);
	});

	it('keeps other messages when one changes, and drops one that is null or equal to the default', () => {
		const custom = { text: '직접 씀', accentColor: '#123456' };
		const current = { spamDm: custom, trapDm: custom };
		expect(mergeSecurityMessages(current, { trapWarning: custom })).toEqual({ ...current, trapWarning: custom });
		expect(mergeSecurityMessages(current, { spamDm: null })).toEqual({ trapDm: custom });
		expect(mergeSecurityMessages(current, { trapDm: { text: SECURITY_MESSAGES.trapDm.text, accentColor: null } })).toEqual({ spamDm: custom });
	});
});

describe('security settings', () => {
	it('reads unknown or broken values as the defaults', () => {
		expect(readSecuritySettings(null)).toEqual(SECURITY_DEFAULTS);
		expect(
			readSecuritySettings({
				...SECURITY_DEFAULTS,
				spamLevel: 'extreme',
				trapAction: 'explode',
				messages: { spamDm: { text: '', accentColor: null }, nope: 1 }
			})
		).toEqual(SECURITY_DEFAULTS);
	});

	it('the patch cannot move the trap channel, because only the bot can post its warning', () => {
		expect(securityPatchSchema.parse({ trapChannelId: '123456789012345678', spamLevel: 'high' })).toEqual({ spamLevel: 'high' });
	});
});

describe('inviteCodes', () => {
	it.each([
		['discord.gg/abc', ['abc']],
		['https://discord.com/invite/AbC-1 어서와', ['AbC-1']],
		['discordapp.com/invite/xyz discord.gg/xyz', ['xyz']],
		['discord . gg / hidden', ['hidden']],
		['discord.com/channels/1/2', []],
		['그냥 글', []]
	])('%s', (content, codes) => expect(inviteCodes(content)).toEqual(codes));
});
