import { ComponentType, type APISectionComponent, type APITextDisplayComponent } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const container = vi.hoisted(() => ({ incidentNotice: { appendTo: vi.fn(async (message: string) => message) } }));
vi.mock('@sapphire/framework', () => ({ container, UserError: class UserError extends Error {} }));

import { makeTestConfig } from './config.testing.ts';
import { setConfigForTesting } from './config.ts';
import { unexpectedErrorView } from './unexpectedErrorView.ts';

const STAMP = { code: 'A1B2C3', time: '2026-12-24 10:12:00 KST' };

function useSupportServer(supportServerUrl: string | null) {
	const config = makeTestConfig();
	setConfigForTesting({ ...config, links: { ...config.links, supportServerUrl } } as never);
}

describe('unexpectedErrorView', () => {
	beforeEach(() => useSupportServer('https://discord.gg/abc'));

	it('제목, 할 일, 오류 코드를 보여주고 문의 링크를 옆에 붙여요', async () => {
		const [section] = (await unexpectedErrorView(undefined, STAMP)).toJSON().components as [APISectionComponent];
		expect(section.type).toBe(ComponentType.Section);
		expect(section.components[0]!.content.split('\n')).toEqual([
			'### ❌ 명령어를 실행하지 못했어요',
			'잠시 후 다시 시도해 주세요.',
			'-# 오류 코드 `A1B2C3`, 2026-12-24 10:12:00 KST'
		]);
		expect(section.accessory).toMatchObject({ label: '문의', url: 'https://discord.gg/abc' });
	});

	it('이유를 알면 제목 아래에 적고, 겹치는 이모지는 빼요', async () => {
		useSupportServer(null);
		for (const reason of ['⚠️ 곡을 넘기지 못했어요.', '<:warning:123456789012345678> 곡을 넘기지 못했어요.']) {
			const [text] = (await unexpectedErrorView(reason)).toJSON().components as [APITextDisplayComponent];
			expect(text.content).toBe('### ❌ 명령어를 실행하지 못했어요\n곡을 넘기지 못했어요.');
		}
	});
});
