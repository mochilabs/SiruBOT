import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ update: vi.fn(), showSecurity: vi.fn() }));
vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		container = { securityService: { update: mocks.update } };
	},
	InteractionHandlerTypes: {},
	container: {}
}));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));
vi.mock('../../../../lib/manageGuild.ts', () => ({ assertCanManageGuild: vi.fn() }));
vi.mock('../settingsScreen.ts', () => ({ showSecurity: mocks.showSecurity }));

import { SecurityMessageFormHandler } from './securityMessageForm.ts';

const submit = (color: number | null) => ({
	guildId: 'g1',
	deferUpdate: vi.fn(),
	fields: { getTextInputValue: () => '글', getField: () => ({ value: color }) }
});

describe('보안 메시지 색', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.showSecurity.mockImplementation((_interaction: unknown, change: { apply(): unknown }) => change.apply());
	});

	it.each([
		[0xff85c0, '#ff85c0'],
		[0x00000f, '#00000f'],
		[0, '#000000'],
		[null, null]
	])('고른 색 %j을 %j로 저장해요', async (picked, saved) => {
		const handler = new SecurityMessageFormHandler({} as never, {} as never);
		await handler.run(submit(picked) as never, 'trapWarning' as never);
		const [[guildId, change]] = mocks.update.mock.calls as [[string, { messages: Record<string, { accentColor: string | null }> }]];
		expect(guildId).toBe('g1');
		expect(Object.values(change.messages)[0]!.accentColor).toBe(saved);
	});
});
