import { describe, expect, it } from 'vitest';
import {
	CUSTOM_COMMAND_MAX_ARGS,
	CUSTOM_COMMAND_MAX_TOTAL_DELAY_SECONDS,
	customCommandGrantedRoleIds,
	customCommandPatchSchema,
	customCommandPayloadSchema,
	customCommandSpecSchema,
	customCommandSpecSchemaV2,
	normalizeCustomCommandName,
	normalizeCustomCommandPrefix,
	validateCustomCommandName,
	validateCustomCommandPrefix
} from './customCommand.ts';

describe('customCommandSpecSchema', () => {
	it('accepts a minimal send_message-only spec', () => {
		const result = customCommandSpecSchema.safeParse({ version: 1, steps: [{ type: 'send_message', text: '안녕' }] });
		expect(result.success).toBe(true);
	});

	it('rejects empty steps / unknown step types / oversized specs', () => {
		expect(customCommandSpecSchema.safeParse({ version: 1, steps: [] }).success).toBe(false);
		expect(customCommandSpecSchema.safeParse({ version: 1, steps: [{ type: 'play_music', query: 'x' }] }).success).toBe(false);
		expect(customCommandSpecSchema.safeParse({ version: 1, steps: [{ type: 'send_message', text: 'a'.repeat(2001) }] }).success).toBe(false);
		expect(customCommandSpecSchema.safeParse({ version: 3, steps: [{ type: 'send_message', text: 'x' }] }).success).toBe(false);
	});

	it('caps single delay and total delay', () => {
		expect(customCommandSpecSchema.safeParse({ version: 1, steps: [{ type: 'delay', seconds: 301 }] }).success).toBe(false);
		const tooLong = {
			version: 1,
			steps: [
				{ type: 'delay', seconds: 300 },
				{ type: 'delay', seconds: 300 },
				{ type: 'delay', seconds: 1 }
			]
		};
		const boundary = {
			version: 1,
			steps: [
				{ type: 'delay', seconds: 300 },
				{ type: 'delay', seconds: 300 }
			]
		};
		expect(customCommandSpecSchema.safeParse(tooLong).success).toBe(false);
		expect(customCommandSpecSchema.safeParse(boundary).success).toBe(true);
		expect(CUSTOM_COMMAND_MAX_TOTAL_DELAY_SECONDS).toBe(600);
	});
});

describe('customCommandSpecSchemaV2 — 신규 스텝', () => {
	it('accepts every v2 step type at least once', () => {
		const result = customCommandSpecSchemaV2.safeParse({
			version: 2,
			access: { mode: 'roles', roleIds: ['123456789012345678'] },
			steps: [
				{ type: 'send_message', text: '안녕' },
				{ type: 'delay', seconds: 1 },
				{ type: 'add_role', roleId: '123456789012345678' },
				{ type: 'remove_role', roleId: '234567890123456789' },
				{ type: 'add_reaction', emoji: '🎉' },
				{ type: 'pin_message' },
				{ type: 'delete_trigger', afterSeconds: 5 },
				{
					type: 'if',
					condition: { kind: 'has_role', roleId: '123456789012345678' },
					then: [{ type: 'send_message', text: '역할 있음' }],
					else: [{ type: 'send_message', text: '역할 없음' }]
				}
			]
		});
		expect(result.success).toBe(true);
	});

	it('accepts v1 specs unchanged (호환)', () => {
		expect(customCommandSpecSchema.safeParse({ version: 1, steps: [{ type: 'send_message', text: 'hi' }] }).success).toBe(true);
		expect(customCommandSpecSchema.safeParse({ version: 2, steps: [{ type: 'send_message', text: 'x' }] }).success).toBe(true);
	});

	it('requires role actions to have access control', () => {
		const noAccess = {
			version: 2,
			steps: [{ type: 'add_role', roleId: '123456789012345678' }]
		};
		expect(customCommandSpecSchemaV2.safeParse(noAccess).success).toBe(false);
		expect(
			customCommandSpecSchemaV2.safeParse({
				...noAccess,
				access: { mode: 'roles', roleIds: ['123456789012345678'] }
			}).success
		).toBe(true);
		expect(
			customCommandSpecSchemaV2.safeParse({
				version: 2,
				access: { mode: 'roles' },
				steps: [{ type: 'send_message', text: 'x' }]
			}).success
		).toBe(false);
	});

	it('requires access control for role actions nested in if branches', () => {
		const nestedThen = {
			version: 2,
			steps: [
				{
					type: 'if',
					condition: { kind: 'arg_matches', index: 0, value: 'x' },
					then: [{ type: 'add_role', roleId: '123456789012345678' }]
				}
			]
		};
		expect(customCommandSpecSchemaV2.safeParse(nestedThen).success).toBe(false);
		const nestedElse = {
			version: 2,
			steps: [
				{
					type: 'if',
					condition: { kind: 'channel_match', channelId: '123456789012345678' },
					then: [{ type: 'send_message', text: 'x' }],
					else: [{ type: 'remove_role', roleId: '123456789012345678' }]
				}
			]
		};
		expect(customCommandSpecSchemaV2.safeParse(nestedElse).success).toBe(false);
		expect(
			customCommandSpecSchemaV2.safeParse({
				...nestedThen,
				access: { mode: 'everyone' }
			}).success
		).toBe(false);
		expect(
			customCommandSpecSchemaV2.safeParse({
				...nestedThen,
				access: { mode: 'roles', roleIds: ['123456789012345678'] }
			}).success
		).toBe(true);
	});

	it('rejects nested if and oversized then/else', () => {
		const innerIf = { type: 'if', condition: { kind: 'channel_match', channelId: '123456789012345678' }, then: [{ type: 'pin_message' }] };
		expect(
			customCommandSpecSchemaV2.safeParse({
				version: 2,
				steps: [{ type: 'if', condition: { kind: 'has_role', roleId: '123456789012345678' }, then: [innerIf] }]
			}).success
		).toBe(false);
		const tooMany = Array.from({ length: 11 }, () => ({ type: 'pin_message' }));
		expect(
			customCommandSpecSchemaV2.safeParse({
				version: 2,
				steps: [{ type: 'if', condition: { kind: 'has_role', roleId: '123456789012345678' }, then: tooMany }]
			}).success
		).toBe(false);
	});

	it('counts nested if delays toward the total cap', () => {
		expect(
			customCommandSpecSchemaV2.safeParse({
				version: 2,
				steps: [
					{ type: 'delay', seconds: 300 },
					{
						type: 'if',
						condition: { kind: 'arg_matches', index: 0, value: 'x' },
						then: [{ type: 'delay', seconds: 301 }]
					}
				]
			}).success
		).toBe(false);
	});

	it('validates send_message content and CV2 design limits', () => {
		expect(customCommandSpecSchemaV2.safeParse({ version: 2, steps: [{ type: 'send_message' }] }).success).toBe(false);
		const httpDesign = {
			version: 2,
			steps: [
				{
					type: 'send_message',
					design: { items: [{ kind: 'media', urls: ['http://example.com/a.png'] }] }
				}
			]
		};
		expect(customCommandSpecSchemaV2.safeParse(httpDesign).success).toBe(false);
		const bigDesign = {
			version: 2,
			steps: [
				{
					type: 'send_message',
					design: {
						items: Array.from({ length: 11 }, () => ({ kind: 'text', content: 'x' }))
					}
				}
			]
		};
		expect(customCommandSpecSchemaV2.safeParse(bigDesign).success).toBe(false);
		const okDesign = {
			version: 2,
			steps: [
				{
					type: 'send_message',
					design: {
						accentColor: 'blue',
						items: [
							{ kind: 'text', content: '## 공지' },
							{ kind: 'separator' },
							{ kind: 'section', content: '본문', thumbnailUrl: 'https://example.com/a.png' },
							{ kind: 'media', urls: ['https://example.com/b.png'] },
							{
								kind: 'collapsible',
								items: [
									{ title: '항목 1', description: '간단 설명', content: '상세 내용' },
									{ title: '항목 2', content: '설명 없는 내용' }
								]
							}
						]
					}
				}
			]
		};
		expect(customCommandSpecSchemaV2.safeParse(okDesign).success).toBe(true);
	});

	it('validates collapsible design block constraints', () => {
		const wrap = (items: unknown[]) => ({
			version: 2,
			steps: [{ type: 'send_message', design: { items: [{ kind: 'collapsible', items }] } }]
		});
		expect(customCommandSpecSchemaV2.safeParse(wrap([])).success).toBe(false);
		expect(customCommandSpecSchemaV2.safeParse(wrap(Array.from({ length: 11 }, (_, i) => ({ title: `t${i}`, content: 'c' })))).success).toBe(
			false
		);
		expect(customCommandSpecSchemaV2.safeParse(wrap([{ title: '', content: 'c' }])).success).toBe(false);
		expect(customCommandSpecSchemaV2.safeParse(wrap([{ title: 'a'.repeat(101), content: 'c' }])).success).toBe(false);
		expect(customCommandSpecSchemaV2.safeParse(wrap([{ title: 't', description: 'd'.repeat(101), content: 'c' }])).success).toBe(false);
		expect(customCommandSpecSchemaV2.safeParse(wrap([{ title: 't', content: '' }])).success).toBe(false);
		expect(customCommandSpecSchemaV2.safeParse(wrap([{ title: 't', content: 'c'.repeat(2001) }])).success).toBe(false);
		const parsed = customCommandSpecSchemaV2.parse(wrap([{ title: 'a'.repeat(100), description: 'd'.repeat(100), content: 'c'.repeat(2000) }]));
		expect(parsed.steps[0]?.type === 'send_message' && parsed.steps[0].design?.accentColor).toBe('blue');
	});

	it('보낼 수 없는 크기의 디자인은 저장할 때 막아요', () => {
		const parse = (items: unknown[]) => customCommandSpecSchemaV2.safeParse({ version: 2, steps: [{ type: 'send_message', design: { items } }] });
		const collapsible = (count: number, content: string) => ({
			kind: 'collapsible',
			items: Array.from({ length: count }, (_, i) => ({ title: `t${i}`, content }))
		});
		const message = (items: unknown[]) => parse(items).error?.issues[0]?.message;

		expect(parse([collapsible(2, 'c'.repeat(2000))]).success).toBe(true);
		expect(message([collapsible(3, 'c'.repeat(2000))])).toContain('4000자');
		expect(message(Array.from({ length: 4 }, () => collapsible(10, 'c')))).toContain('40개');
	});

	it('인수 자리는 실행할 때 정해지므로 저장할 때 글자 수에 세지 않아요', () => {
		const items = [
			{ kind: 'text', content: 'a'.repeat(2000) },
			{ kind: 'text', content: `${'b'.repeat(1990)}{argv0}` },
			{ kind: 'text', content: `${'c'.repeat(10)}{argv1}` }
		];
		expect(customCommandSpecSchemaV2.safeParse({ version: 2, steps: [{ type: 'send_message', design: { items } }] }).success).toBe(true);
	});

	it('exports the argv substitution bound', () => {
		expect(CUSTOM_COMMAND_MAX_ARGS).toBe(5);
	});
});

describe('customCommandPayloadSchema — 실행 방식', () => {
	const baseSpec = { version: 2, steps: [{ type: 'send_message', text: 'x' }] };

	it('accepts both methods with valid names', () => {
		expect(customCommandPayloadSchema.safeParse({ name: '아침브리핑', method: 'prefix', spec: baseSpec }).success).toBe(true);
		expect(customCommandPayloadSchema.safeParse({ name: '아침브리핑', method: 'slash', description: '설명', spec: baseSpec }).success).toBe(true);
	});

	it('rejects slash names the Discord pattern forbids', () => {
		expect(customCommandPayloadSchema.safeParse({ name: 'Greet', method: 'slash', description: 'd', spec: baseSpec }).success).toBe(false);
		expect(customCommandPayloadSchema.safeParse({ name: 'has space', method: 'slash', description: 'd', spec: baseSpec }).success).toBe(false);
		expect(customCommandPayloadSchema.safeParse({ name: 'a'.repeat(33), method: 'slash', description: 'd', spec: baseSpec }).success).toBe(false);
		expect(customCommandPayloadSchema.safeParse({ name: 'greet-v2_x', method: 'slash', description: 'd', spec: baseSpec }).success).toBe(true);
	});

	it('requires a description for slash commands and rejects v1 specs in new payloads', () => {
		expect(customCommandPayloadSchema.safeParse({ name: 'greet', method: 'slash', spec: baseSpec }).success).toBe(false);
		expect(
			customCommandPayloadSchema.safeParse({
				name: 'greet',
				method: 'prefix',
				spec: { version: 1, steps: [{ type: 'send_message', text: 'x' }] }
			}).success
		).toBe(false);
	});
});

describe('customCommandPatchSchema', () => {
	it('accepts partial updates without method', () => {
		expect(customCommandPatchSchema.safeParse({ description: '새 설명' }).success).toBe(true);
		expect(
			customCommandPatchSchema.safeParse({ name: 'greet', spec: { version: 2, steps: [{ type: 'send_message', text: 'x' }] } }).success
		).toBe(true);
		expect(customCommandPatchSchema.safeParse({ name: '' }).success).toBe(false);
	});
});

describe('normalizeCustomCommandName', () => {
	it('trims and lowercases', () => {
		expect(normalizeCustomCommandName('  Greet  ')).toBe('greet');
		expect(normalizeCustomCommandName('아침브리핑')).toBe('아침브리핑');
	});
});

describe('validateCustomCommandName', () => {
	it('rejects empty, spaced, long and reserved names', () => {
		expect(validateCustomCommandName('')).not.toBeNull();
		expect(validateCustomCommandName('두 단어')).not.toBeNull();
		expect(validateCustomCommandName('a'.repeat(21))).not.toBeNull();
		expect(validateCustomCommandName('도움말')).not.toBeNull();
	});

	it('accepts Korean and ASCII single-token names', () => {
		expect(validateCustomCommandName('아침브리핑')).toBeNull();
		expect(validateCustomCommandName('greet')).toBeNull();
	});
});

describe('prefix', () => {
	it('validates prefix rules', () => {
		expect(validateCustomCommandPrefix('')).not.toBeNull();
		expect(validateCustomCommandPrefix('!!!!')).not.toBeNull();
		expect(validateCustomCommandPrefix('a b')).not.toBeNull();
		expect(validateCustomCommandPrefix('!')).toBeNull();
		expect(validateCustomCommandPrefix('시루야')).toBeNull();
	});

	it('normalizes invalid stored values back to default', () => {
		expect(normalizeCustomCommandPrefix('?')).toBe('?');
		expect(normalizeCustomCommandPrefix('')).toBe('!');
		expect(normalizeCustomCommandPrefix(null)).toBe('!');
		expect(normalizeCustomCommandPrefix('공백 접두사')).toBe('!');
	});
});

describe('customCommandGrantedRoleIds', () => {
	it('collects add_role targets, including nested if branches, and skips remove_role', () => {
		const spec = {
			steps: [
				{ type: 'add_role', roleId: '1' },
				{ type: 'remove_role', roleId: '2' },
				{ type: 'if', then: [{ type: 'add_role', roleId: '3' }], else: [{ type: 'add_role', roleId: '1' }] }
			]
		};
		expect(customCommandGrantedRoleIds(spec)).toEqual(['1', '3']);
	});
});
