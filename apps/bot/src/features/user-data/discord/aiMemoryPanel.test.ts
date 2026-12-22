import { ComponentType } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../lib/appError.ts';

const session = vi.hoisted(() => ({ onCollect: null as null | ((component: unknown) => Promise<void>) }));
vi.mock('../../../lib/componentSession.ts', () => ({
	createComponentSession: (_message: unknown, options: { onCollect: (component: unknown) => Promise<void> }) => {
		session.onCollect = options.onCollect;
	}
}));

import { openAiMemoryPanel } from './aiMemoryPanel.ts';

const memory = {
	isOptedOut: vi.fn(async () => false),
	setOptOut: vi.fn(),
	listEntries: vi.fn(async () => [{ category: 'facts' as const, text: '부산 거주' }]),
	forgetExact: vi.fn(),
	forgetAll: vi.fn()
};
const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() };

async function open() {
	const editReply = vi.fn(async (_payload: { components: { toJSON(): unknown }[] }) => ({}));
	await openAiMemoryPanel({ user: { id: 'u' }, deferReply: vi.fn(), editReply } as never, { memory, logger });
	const lastText = () => JSON.stringify(editReply.mock.calls.at(-1)![0].components.map((component) => component.toJSON()));
	return { lastText };
}

describe('AI 기억 화면', () => {
	beforeEach(() => vi.clearAllMocks());

	it('기억 하나를 지우지 못하면 이유를 화면에 보여줘요', async () => {
		memory.forgetExact.mockRejectedValue(new AppError('unavailable', '저장된 기억을 읽지 못해서 바꾸지 않았어요.'));
		const { lastText } = await open();
		await session.onCollect!({ componentType: ComponentType.StringSelect, values: ['0'], deferUpdate: vi.fn() });
		expect(lastText()).toContain('저장된 기억을 읽지 못해서 바꾸지 않았어요.');
		expect(logger.error).toHaveBeenCalledOnce();
	});

	it('지우면 결과를 알려줘요', async () => {
		memory.forgetExact.mockResolvedValue(true);
		const { lastText } = await open();
		await session.onCollect!({ componentType: ComponentType.StringSelect, values: ['0'], deferUpdate: vi.fn() });
		expect(lastText()).toContain('기억 하나를 지웠어요.');
	});
});
