import { ComponentType, MessageFlags } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { makeTestConfig } from '../../lib/config.testing.ts';
import { setConfigForTesting } from '../../lib/config.ts';

vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));
vi.mock('@sapphire/framework', () => ({ Command: class {}, UserError: class extends Error {}, container: {} }));

import { PingCommand } from './ping.ts';

async function replyWith(ping: number, dashboardUrl?: string) {
	setConfigForTesting(makeTestConfig(dashboardUrl ? { DASHBOARD_URL: dashboardUrl } : {}));
	const reply = vi.fn();
	const command = new (PingCommand as unknown as new () => PingCommand)();
	await command.chatInputRun({ guild: { shard: { ping } }, client: { ws: { ping: 999 } }, reply } as never);
	const { components, flags } = reply.mock.lastCall![0];
	expect(flags).toEqual([MessageFlags.IsComponentsV2]);
	return components[0].toJSON().components;
}

describe('/핑', () => {
	it('이 서버를 맡은 샤드의 핑과 상태 페이지 버튼만 보여줘요', async () => {
		expect(await replyWith(41.6, 'https://siru.example')).toMatchObject([
			{
				type: ComponentType.Section,
				components: [{ content: '핑 42ms' }],
				accessory: { label: '상태 페이지', url: 'https://siru.example/shards' }
			}
		]);
	});

	it('대시보드 주소가 없으면 핑만 보여줘요', async () => {
		expect(await replyWith(41.6)).toMatchObject([{ type: ComponentType.TextDisplay, content: '핑 42ms' }]);
	});

	it('봇이 막 켜져 핑을 모르면 -1을 보여주지 않아요', async () => {
		const [text] = await replyWith(-1);
		expect(text.content).toContain('재고 있어요');
	});
});
