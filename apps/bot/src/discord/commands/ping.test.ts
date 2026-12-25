import { Collection, ComponentType, MessageFlags } from 'discord.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeTestConfig } from '../../lib/config.testing.ts';
import { setConfigForTesting } from '../../lib/config.ts';

vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));
vi.mock('@sapphire/framework', () => ({ Command: class {}, UserError: class extends Error {}, container: {} }));

import { PingCommand } from './ping.ts';

afterEach(() => {
	setConfigForTesting(null);
});

async function replyWith(options: { ping?: number; shards?: number[]; dashboardUrl?: string }) {
	setConfigForTesting(makeTestConfig(options.dashboardUrl ? { DASHBOARD_URL: options.dashboardUrl } : {}));
	const reply = vi.fn();
	const command = new (PingCommand as unknown as new () => PingCommand)();
	const shards = new Collection((options.shards ?? [999]).map((ping, id) => [id, { ping }]));
	const guild = options.ping !== undefined ? { shard: { ping: options.ping } } : null;
	await command.chatInputRun({ guild, client: { ws: { shards } }, reply } as never);
	const { components, flags } = reply.mock.lastCall![0];
	expect(flags).toEqual([MessageFlags.IsComponentsV2]);
	return components[0].toJSON().components;
}

describe('/핑', () => {
	it('이 서버를 맡은 샤드의 핑과 상태 페이지 버튼만 보여줘요', async () => {
		expect(await replyWith({ ping: 41.6, dashboardUrl: 'https://siru.example' })).toMatchObject([
			{
				type: ComponentType.Section,
				components: [{ content: '핑 42ms' }],
				accessory: { label: '상태 페이지', url: 'https://siru.example/shards' }
			}
		]);
	});

	it('대시보드 주소가 없으면 핑만 보여줘요', async () => {
		expect(await replyWith({ ping: 41.6 })).toMatchObject([{ type: ComponentType.TextDisplay, content: '핑 42ms' }]);
	});

	it('봇이 막 켜져 핑을 모르면 -1을 보여주지 않아요', async () => {
		const [text] = await replyWith({ ping: -1 });
		expect(text.content).toContain('재고 있어요');
	});

	it('서버 정보가 없으면 준비된 샤드 핑의 평균으로 답해요', async () => {
		expect(await replyWith({ shards: [-1, 50, 70] })).toMatchObject([{ type: ComponentType.TextDisplay, content: '핑 60ms' }]);
		const [text] = await replyWith({ shards: [-1] });
		expect(text.content).toContain('재고 있어요');
	});
});
