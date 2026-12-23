import { describe, expect, it, vi } from 'vitest';

vi.mock('@sirubot/utils', async () => {
	const actual = await vi.importActual<typeof import('@sirubot/utils')>('@sirubot/utils');
	return { ...actual, emoji: (name: string) => `:${name}:` };
});

import { panelIdleView, type PanelIdleOptions } from './panelIdle.ts';

const base: PanelIdleOptions = {
	inputMode: 'play',
	recent: [],
	dashboardUrl: null,
	guildId: '123'
};

const json = (options: Partial<PanelIdleOptions>) => JSON.stringify(panelIdleView({ ...base, ...options }).toJSON());

describe('panelIdleView', () => {
	it('최근 곡이 없으면 셀렉트 없이 버튼만 보여요', () => {
		const out = json({});
		expect(out).not.toContain('다시 들을 곡을 골라요');
		expect(out).toContain('내 플레이리스트');
	});

	it('최근 곡이 있으면 셀렉트 값에 Track id를 담아요', () => {
		const out = json({ recent: [{ id: 'track-1', title: '곡', artist: '가수', url: 'https://x' }] });
		expect(out).toContain('다시 들을 곡을 골라요');
		expect(out).toContain('track-1');
	});

	it('대시보드 URL이 있을 때만 링크 버튼을 보여요', () => {
		expect(json({})).not.toContain('대시보드 열기');
		expect(json({ dashboardUrl: 'https://d.example' })).toContain('https://d.example/servers/123');
	});

	it('고정 패널에서만 채널에 글을 쓰는 방법을 입력 모드에 맞게 알려요', () => {
		expect(json({ inputMode: 'play' })).toContain('곡 제목이나 링크만 써도 재생돼요');
		expect(json({ inputMode: 'select' })).toContain('검색 결과 5개에서');
		expect(json({ inputMode: null })).not.toContain('이 채널에');
	});
});
