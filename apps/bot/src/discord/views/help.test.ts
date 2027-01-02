import { BOT_MODULES } from '@sirubot/utils/modules';
import { ComponentType, type APICollapsibleComponent } from 'discord.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeTestConfig } from '../../lib/config.testing.ts';
import { setConfigForTesting } from '../../lib/config.ts';
import type { HelpContext, HelpPage } from '../help/helpCatalog.ts';
import { helpView } from './help.ts';

const listed = BOT_MODULES.flatMap((m) => m.commands);

const makeCtx = (overrides: Partial<HelpContext> = {}): HelpContext => ({
	index: new Map(),
	available: new Set(listed),
	guildId: '200000000000000001',
	canManageGuild: true,
	answersMentions: true,
	...overrides
});

function countComponents(node: unknown): number {
	if (!node || typeof node !== 'object') return 0;
	const record = node as { components?: unknown[]; items?: { components?: unknown[] }[]; accessory?: unknown };
	let total = 1;
	if (Array.isArray(record.components)) {
		for (const child of record.components) total += countComponents(child);
	}
	if (Array.isArray(record.items)) {
		for (const item of record.items) {
			total += 1;
			if (Array.isArray(item.components)) {
				for (const child of item.components) total += countComponents(child);
			}
		}
	}
	if (record.accessory) total += countComponents(record.accessory);
	return total;
}

function totalTextDisplayChars(node: unknown): number {
	if (!node || typeof node !== 'object') return 0;
	const record = node as { type?: number; content?: string; components?: unknown[]; items?: { components?: unknown[] }[] };
	let total = record.type === ComponentType.TextDisplay && typeof record.content === 'string' ? record.content.length : 0;
	if (Array.isArray(record.components)) {
		for (const child of record.components) total += totalTextDisplayChars(child);
	}
	if (Array.isArray(record.items)) {
		for (const item of record.items) {
			if (Array.isArray(item.components)) {
				for (const child of item.components) total += totalTextDisplayChars(child);
			}
		}
	}
	return total;
}

beforeEach(() => setConfigForTesting(makeTestConfig({ DASHBOARD_URL: 'https://siru.example' })));

describe('helpView CollapsibleBuilder invariants', () => {
	it('처음 화면은 모든 보이는 카테고리를 접이식 아코디언으로 담아요', () => {
		const json = helpView('home', makeCtx()).toJSON();
		const collapsibles = json.components.filter((c) => c.type === ComponentType.Collapsible) as APICollapsibleComponent[];
		expect(collapsibles).toHaveLength(1);
		const items = collapsibles[0]!.items;
		expect(items.length).toBeGreaterThan(0);
		expect(items.length).toBeLessThanOrEqual(10);
		for (const item of items) {
			expect(item.label.length).toBeGreaterThanOrEqual(1);
			expect(item.label.length).toBeLessThanOrEqual(100);
			if (item.description !== undefined) expect(item.description.length).toBeLessThanOrEqual(100);
			expect(item.expanded).toBe(false);
		}
	});

	it.each(['home', 'music', 'voice', 'profile', 'daily', 'admin'] as const satisfies readonly HelpPage[])(
		'%s 페이지는 Discord Components V2 한도(컴포넌트 40개, 텍스트 4000자)를 지켜요',
		(page) => {
			const json = helpView(page, makeCtx()).toJSON();
			expect(countComponents(json)).toBeLessThanOrEqual(40);
			expect(totalTextDisplayChars(json)).toBeLessThanOrEqual(4000);
			for (const c of json.components) {
				if (c.type === ComponentType.Collapsible) {
					const collapsible = c as APICollapsibleComponent;
					expect(collapsible.items.length).toBeGreaterThanOrEqual(1);
					expect(collapsible.items.length).toBeLessThanOrEqual(10);
					for (const item of collapsible.items) {
						expect(item.label.length).toBeGreaterThanOrEqual(1);
						expect(item.label.length).toBeLessThanOrEqual(100);
						if (item.description !== undefined) expect(item.description.length).toBeLessThanOrEqual(100);
					}
				}
			}
		}
	);
});
