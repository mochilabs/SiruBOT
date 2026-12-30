import type { AttachmentBuilder, ContainerBuilder } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTestConfig } from '../../lib/config.testing.ts';
import { setConfigForTesting } from '../../lib/config.ts';

const OWNER = '100000000000000001';

const mocks = vi.hoisted(() => ({ open: vi.fn(), container: {} as Record<string, unknown> }));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));
vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		public container = mocks.container;
		public some = () => ({ isSome: () => true });
		public none = () => ({ isSome: () => false });
	},
	InteractionHandlerTypes: { ModalSubmit: 'modal' },
	UserError: class extends Error {},
	container: mocks.container
}));

import { developerId } from '../customIds.ts';
import { debugCodeModal } from '../views/debugCode.ts';
import { DebugCodeFormHandler } from './debugCodeForm.ts';

function submit(userId = OWNER) {
	const modal = JSON.stringify(debugCodeModal().toJSON());
	const interaction = {
		customId: debugCodeModal().toJSON().custom_id,
		user: { id: userId },
		fields: { getTextInputValue: (id: string) => (modal.includes(`"${id}"`) ? 'DBG-ABCD2345' : '') },
		deferReply: vi.fn(),
		editReply: vi.fn(async (_payload: { components: ContainerBuilder[]; files?: AttachmentBuilder[] }) => undefined)
	};
	const handler = new (DebugCodeFormHandler as unknown as new () => DebugCodeFormHandler)();
	return { interaction, handler, run: () => handler.run(interaction as never), sent: () => interaction.editReply.mock.lastCall![0] };
}

beforeEach(() => {
	mocks.open.mockReset();
	Object.assign(mocks.container, { debugReports: { open: mocks.open } });
	setConfigForTesting(makeTestConfig({ OWNERS: OWNER }));
});

describe('디버그 코드 열기', () => {
	it('봇 운영자가 아니면 코드를 찾아보지도 않아요', async () => {
		const { interaction, run } = submit('100000000000000002');
		await expect(run()).rejects.toMatchObject({ kind: 'forbidden', ephemeral: true });
		expect(mocks.open).not.toHaveBeenCalled();
		expect(interaction.deferReply).not.toHaveBeenCalled();
	});

	it('입력창을 받고, 다른 개발자 버튼은 넘겨요', () => {
		const { interaction, handler } = submit();
		expect(handler.parse(interaction as never).isSome()).toBe(true);
		expect(handler.parse({ customId: developerId.encode('menu') } as never).isSome()).toBe(false);
	});

	it('내용을 화면과 파일로 보여줘요', async () => {
		const report = { createdAt: '2026-12-29T03:00:00.000Z', sections: { 재생: { 곡: '[a](https://x) <@1>', 필터: null, 연결: true } } };
		mocks.open.mockResolvedValue({ kind: 'found', code: 'ABCD2345', report });
		const { run, sent } = submit();
		await run();
		expect(mocks.open).toHaveBeenCalledExactlyOnceWith('DBG-ABCD2345');
		const { components, files } = sent();
		const shown = JSON.stringify(components[0]!.toJSON());
		expect(shown).toContain('필터: 없음');
		expect(shown).toContain('연결: 예');
		expect(shown).not.toContain('곡: [a](https://x)');
		expect(shown).toContain(`attachment://${files![0]!.name}`);
		expect(JSON.parse(String(files![0]!.attachment))).toEqual({ code: 'DBG-ABCD2345', ...report });
	});

	it('아주 긴 내용도 디스코드 글자 수와 컴포넌트 수 안에 들어가요', async () => {
		const section = Object.fromEntries(Array.from({ length: 40 }, (_, index) => [`항목 ${index}`, '가'.repeat(500)]));
		const sections = Object.fromEntries(Array.from({ length: 6 }, (_, index) => [`부분 ${index}`, section]));
		mocks.open.mockResolvedValue({ kind: 'found', code: 'ABCD2345', report: { createdAt: '2026-12-29T03:00:00.000Z', sections } });
		const { run, sent } = submit();
		await run();
		expect(JSON.stringify(sent().components[0]!.toJSON())).toContain('파일에만 넣었어요: 부분 0');
		const { components } = sent().components[0]!.toJSON();
		const text = components.map((component) => ('content' in component ? component.content : '')).join('');
		expect(text.length).toBeLessThanOrEqual(4_000);
		expect(components.length).toBeLessThan(40);
	});

	it.each([
		['invalid', '디버그 코드가 아니에요'],
		['missing', '7일이 지나'],
		['unavailable', '연결이 끊겨서']
	])('%s이면 이유를 알려줘요', async (kind, text) => {
		mocks.open.mockResolvedValue({ kind });
		const { run, sent } = submit();
		await run();
		expect(JSON.stringify(sent().components[0]!.toJSON())).toContain(text);
	});
});
