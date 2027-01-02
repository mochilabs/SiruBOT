import { ComponentType, type APICollapsibleComponent } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { runCustomCommandSpec, type CustomCommandContext } from '../../application/interpreter.ts';
import { customCommandDesignView, customCommandListView } from './customCommand.ts';

describe('customCommandDesignView', () => {
	it('디자인 항목을 컨테이너로 만들고 텍스트는 치환 함수를 거쳐요', () => {
		const container = customCommandDesignView(
			{ accentColor: 'blue', items: [{ kind: 'text', content: '## 공지 {argv0}' }, { kind: 'separator' }] },
			(text) => text.replace('{argv0}', '시루')
		);
		const json = JSON.stringify(container.toJSON());
		expect(json).toContain('## 공지 시루');
		expect(json).not.toContain('{argv0}');
	});

	it('collapsible 블록을 CollapsibleBuilder로 렌더링하고 Discord 길이·개수 제한을 지켜요', () => {
		const container = customCommandDesignView(
			{
				accentColor: 'blue',
				items: [
					{
						kind: 'collapsible',
						items: [
							{ title: '제목 {argv0}', description: '설명 {argv0}', content: '본문 {argv0}' },
							{ title: ' ', description: '', content: ' ' },
							...Array.from({ length: 12 }, (_, idx) => ({ title: `항목${idx}-${'가'.repeat(120)}`, content: `내용 ${idx}` }))
						]
					}
				]
			},
			(text) => text.replaceAll('{argv0}', '시루')
		);
		const json = container.toJSON();
		const collapsible = json.components.find((c) => c.type === ComponentType.Collapsible) as APICollapsibleComponent;
		expect(collapsible).toBeDefined();
		expect(collapsible.items).toHaveLength(10);
		expect(collapsible.items[0]).toMatchObject({
			label: '제목 시루',
			description: '설명 시루',
			components: [{ type: ComponentType.TextDisplay, content: '본문 시루' }]
		});
		expect(collapsible.items[1]).toMatchObject({
			label: '항목',
			components: [{ type: ComponentType.TextDisplay, content: '(내용 없음)' }]
		});
		expect(collapsible.items[1]!.description).toBeUndefined();
		expect(collapsible.items[2]!.label.length).toBeLessThanOrEqual(100);
	});
});

describe('customCommandListView', () => {
	it('개수와 쓰는 모양을 한 줄씩 보여줘요', () => {
		const json = JSON.stringify(
			customCommandListView([
				{ usage: '!규칙', description: '서버 규칙을 보여줘요' },
				{ usage: '/노래', description: '' }
			]).toJSON()
		);
		expect(json).toContain('서버 명령어 2개');
		expect(json).toContain('`!규칙` 서버 규칙을 보여줘요');
		expect(json).toContain('`/노래` 설명 없음');
	});

	it('비어 있으면 어디서 만드는지 알려요', () => {
		expect(JSON.stringify(customCommandListView([]).toJSON())).toContain('대시보드에서 만들 수 있어요');
	});
});

describe('실제 렌더러와 인터프리터 한도 검사', () => {
	type SentPayload = { components: { toJSON(): unknown }[] };

	it('모든 종류를 쓴 디자인은 렌더러 결과가 한도 안에 있고, 인터프리터도 막지 않아요', async () => {
		const design = {
			accentColor: 'blue' as const,
			items: [
				{ kind: 'text' as const, content: '### 공지' },
				{ kind: 'separator' as const },
				{ kind: 'section' as const, content: '사진과 함께요', thumbnailUrl: 'https://example.com/a.png' },
				{ kind: 'media' as const, urls: ['https://example.com/b.png', 'https://example.com/c.png'] },
				{
					kind: 'collapsible' as const,
					items: Array.from({ length: 10 }, (_, index) => ({ title: `항목 ${index}`, description: '', content: '나'.repeat(300) }))
				}
			]
		};
		const sent: SentPayload[] = [];
		const ctx: CustomCommandContext = {
			renderDesign: customCommandDesignView,
			channel: { send: async (payload) => void sent.push(payload as SentPayload) },
			member: { id: 'u1', permissions: 0n, hasRole: () => false, addRole: async () => undefined, removeRole: async () => undefined },
			guild: { botTopRolePosition: 10, botCanManageRoles: true, getRole: () => null },
			channelId: '223456789012345678',
			args: []
		};
		const result = await runCustomCommandSpec({ version: 2, steps: [{ type: 'send_message', design }] }, ctx);
		expect(result).toEqual({ kind: 'ok', sent: 1 });

		const json = sent[0]!.components[0]!.toJSON() as { components: { type: number }[] };
		const collapsibles = json.components.filter((c) => c.type === ComponentType.Collapsible) as APICollapsibleComponent[];
		expect(collapsibles).toHaveLength(1);
		expect(collapsibles[0]!.items).toHaveLength(10);
		expect(collapsibles[0]!.items.every((item) => item.label.length > 0 && item.components.length === 1)).toBe(true);
	});
});
