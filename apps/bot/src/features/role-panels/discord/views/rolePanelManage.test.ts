import { ComponentType } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { rolePanelDetailView, type ManagedPanel } from './rolePanelManage.ts';

const panel = {
	id: 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e',
	name: '게임 역할',
	channelId: '30',
	clickCount: 312,
	buttons: [{}, {}]
} as unknown as ManagedPanel;

type Json = { type: number; content?: string; default_values?: unknown[]; components?: Json[] };
const render = (targetChannelId: string) =>
	rolePanelDetailView({ panel, targetChannelId, currentChannelId: '100000000000000010' }).toJSON().components as unknown as Json[];
const channelMenu = (rows: Json[]) => rows.flatMap((row) => row.components ?? []).find((item) => item.type === ComponentType.ChannelSelect);

describe('고른 역할 패널 화면', () => {
	it('패널 상태를 쉼표로 이어 한 줄로 보여줘요', () => {
		expect(render('100000000000000010')[0]?.content).toMatch(/게임 역할\n역할 2개, <#30>에 올림, 지금까지 312번 눌림$/);
	});

	it('올릴 채널을 따로 골랐을 때만 메뉴에 그 채널이 보여요', () => {
		expect(channelMenu(render('100000000000000010'))?.default_values).toBeUndefined();
		expect(channelMenu(render('100000000000000020'))?.default_values).toEqual([{ id: '100000000000000020', type: 'channel' }]);
	});
});
