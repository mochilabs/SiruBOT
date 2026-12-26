import { ONBOARDING_INTENT_IDS, type OnboardingIntentId } from '@sirubot/utils/onboarding';
import { describe, expect, it } from 'vitest';
import { onboardingId } from '../customIds.ts';
import { onboardingSetupView, type OnboardingSetupOptions } from './onboardingSetup.ts';
import { welcomeGuideView } from './welcomeGuide.ts';

const GUILD_ID = '123456789012345678';

function subsets(): OnboardingIntentId[][] {
	const result: OnboardingIntentId[][] = [];
	for (let mask = 1; mask < 1 << ONBOARDING_INTENT_IDS.length; mask++) {
		result.push(ONBOARDING_INTENT_IDS.filter((_, i) => mask & (1 << i)));
	}
	return result;
}

function walk(node: unknown, visit: (n: Record<string, unknown>) => void): void {
	if (!node || typeof node !== 'object') return;
	const record = node as Record<string, unknown>;
	if ('type' in record) visit(record);
	const children = record.components;
	if (Array.isArray(children)) children.forEach((c) => walk(c, visit));
}

function inspect(json: unknown) {
	const customIds: string[] = [];
	const urls: string[] = [];
	let total = 0;
	walk(json, (n) => {
		total++;
		if (typeof n.custom_id === 'string') customIds.push(n.custom_id);
		if (typeof n.url === 'string') urls.push(n.url);
	});
	return { total, customIds, urls };
}

const base = (intents: OnboardingIntentId[], extra: Partial<OnboardingSetupOptions> = {}): OnboardingSetupOptions => ({
	guildId: GUILD_ID,
	intents,
	index: new Map(),
	dashboardUrl: 'https://siru.example',
	interactive: true,
	state: { panelChannelId: '223456789012345678', welcomeChannelId: null, aiEnabled: false },
	...extra
});

describe('onboardingSetupView', () => {
	it('모든 목적 조합이 컴포넌트 40개 안이고 custom id가 되돌려져요', () => {
		for (const intents of subsets()) {
			const { total, customIds } = inspect(onboardingSetupView(base(intents)).toJSON());
			expect(total, intents.join(',')).toBeLessThanOrEqual(40);
			for (const id of customIds) {
				expect(id.length).toBeLessThanOrEqual(100);
				expect(onboardingId.decode(id), id).not.toBeNull();
			}
		}
	});

	const text = (options: OnboardingSetupOptions) => JSON.stringify(onboardingSetupView(options).toJSON());

	it('여러 목적을 골라도 대시보드 버튼은 하나고, 대시보드에서만 하는 알림 탭을 먼저 열어요', () => {
		const url = (tab: string) => `https://siru.example/servers/${GUILD_ID}?tab=${tab}&from=onboarding`;
		expect(inspect(onboardingSetupView(base(['music', 'alerts'])).toJSON()).urls).toEqual([url('social')]);
		expect(inspect(onboardingSetupView(base(['music', 'community'])).toJSON()).urls).toEqual([url('channels')]);
	});

	it('버튼은 한 줄에 모여 있고 켜짐과 꺼짐을 색으로 나누지 않아요', () => {
		const state = { panelChannelId: null, welcomeChannelId: '223456789012345678', aiEnabled: true };
		const json = onboardingSetupView(base([...ONBOARDING_INTENT_IDS], { state })).toJSON();
		const rows: { label: string; style: number }[][] = [];
		walk(json, (node) => {
			const children = node.components as { type: number; label: string; style: number }[] | undefined;
			if (children?.[0]?.type === 2) rows.push(children);
		});
		expect(rows.map((row) => row.map(({ label }) => label))).toEqual([['AI 대화 끄기', '환영 메시지 끄기', '대시보드에서 마저 하기']]);
		expect(rows[0]!.slice(0, 2).every(({ style }) => style === 2)).toBe(true);
	});

	it('DM에서는 지금 값과 링크만 있고 /설정으로 안내해요', () => {
		const dm = base([...ONBOARDING_INTENT_IDS], { interactive: false });
		const { customIds, urls } = inspect(onboardingSetupView(dm).toJSON());
		expect(customIds).toEqual([]);
		expect(urls).toHaveLength(1);
		expect(text(dm)).toContain('/settings');
		expect(text(base(['music']))).not.toContain('/settings');
	});

	it('AI가 없는 봇에서는 AI 줄과 버튼이 없어요', () => {
		const options = base(['ai'], { dashboardUrl: null, state: { panelChannelId: null, welcomeChannelId: null, aiEnabled: null } });
		expect(inspect(onboardingSetupView(options).toJSON()).customIds).toEqual([]);
		expect(text(options)).not.toContain('AI 대화');
	});

	it('AI 토글은 현재 값의 반대를 보내요', () => {
		const off = inspect(onboardingSetupView(base(['ai'])).toJSON()).customIds.map((id) => onboardingId.decode(id));
		expect(off).toEqual([{ action: 'ai-toggle', enabled: 'on' }]);
		const on = inspect(onboardingSetupView(base(['ai'], { state: { panelChannelId: null, welcomeChannelId: null, aiEnabled: true } })).toJSON());
		expect(on.customIds.map((id) => onboardingId.decode(id))).toEqual([{ action: 'ai-toggle', enabled: 'off' }]);
	});

	it('대시보드 주소가 없으면 빈 버튼 줄을 만들지 않아요', () => {
		expect(inspect(onboardingSetupView(base(['alerts'], { dashboardUrl: null })).toJSON()).urls).toEqual([]);
	});
});

describe('welcomeGuideView', () => {
	const backends = { aiChat: true, tts: true };

	it('고른 목적의 안내와 도움말을 보여주고 관리자 버튼은 옵션이에요', () => {
		const withButton = welcomeGuideView({ guildId: GUILD_ID, intents: ['music'], index: new Map(), backends, showSetupButton: true });
		const text = JSON.stringify(withButton.toJSON());
		expect(text).toContain('/play');
		expect(text).toContain('/help');
		expect(text).not.toContain('/checkin');
		expect(inspect(withButton.toJSON()).customIds.map((id) => onboardingId.decode(id))).toEqual([{ action: 'setup', guildId: GUILD_ID }]);
		const without = welcomeGuideView({ guildId: GUILD_ID, intents: [], index: new Map(), backends, showSetupButton: false });
		expect(inspect(without.toJSON()).customIds).toEqual([]);
	});

	it.each([
		{ aiChat: false, tts: true },
		{ aiChat: true, tts: false },
		{ aiChat: false, tts: false }
	])('봇에 연결된 AI 기능만 안내해요 %o', (connected) => {
		const view = welcomeGuideView({ guildId: GUILD_ID, intents: ['ai'], index: new Map(), backends: connected, showSetupButton: false });
		const text = JSON.stringify(view.toJSON());
		expect(text.includes('AI와 대화')).toBe(connected.aiChat);
		expect(text.includes('/tts')).toBe(connected.tts);
		expect(text).toContain('/help');
	});
});
