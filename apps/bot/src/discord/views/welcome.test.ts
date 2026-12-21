import {
	ComponentType,
	type APIActionRowComponent,
	type APIButtonComponent,
	type APIContainerComponent,
	type APIStringSelectComponent
} from 'discord.js';
import { describe, expect, it } from 'vitest';
import { onboardingId } from '../customIds.ts';
import { welcomeView, type WelcomeViewOptions } from './welcome.ts';

const base: WelcomeViewOptions = { kind: 'first', guildId: '123456789012345678', dashboardUrl: 'https://siru.example', supportServerUrl: null };

const labelOf = (b: APIButtonComponent) => ('label' in b ? b.label : undefined);

function buttonsOf(json: APIContainerComponent): APIButtonComponent[] {
	const rows = json.components.filter((c) => c.type === ComponentType.ActionRow) as APIActionRowComponent<APIButtonComponent>[];
	return rows.flatMap((row) => row.components).filter((c) => c.type === ComponentType.Button);
}

describe('welcomeView', () => {
	it('처음 들어오면 목적 선택 메뉴와 대시보드·둘러보기 버튼이에요', () => {
		const json = welcomeView(base).toJSON();
		const buttons = buttonsOf(json);
		expect(buttons.map(labelOf)).toEqual(['대시보드 열기', '기능 둘러보기']);
		expect((buttons[0] as { url?: string }).url).toBe('https://siru.example/servers/123456789012345678/onboarding');
		const select = json.components
			.filter((c) => c.type === ComponentType.ActionRow)
			.flatMap((row) => (row as APIActionRowComponent<APIStringSelectComponent>).components)
			.find((c) => c.type === ComponentType.StringSelect) as APIStringSelectComponent;
		expect(select.min_values).toBe(1);
		expect(select.max_values).toBe(4);
		expect(select.options).toHaveLength(4);
		expect(onboardingId.decode(select.custom_id)).toEqual({ action: 'intent', guildId: '123456789012345678' });
	});

	it('대시보드 주소가 없으면 링크 버튼을 숨겨요', () => {
		const buttons = buttonsOf(welcomeView({ ...base, dashboardUrl: null }).toJSON());
		expect(buttons.map(labelOf)).toEqual(['기능 둘러보기']);
	});

	it('다시 들어오면 짧은 안내와 설정 버튼만 보내요', () => {
		const json = welcomeView({ ...base, kind: 'rejoin' }).toJSON();
		expect(buttonsOf(json).map(labelOf)).toEqual(['서버 설정 시작']);
		expect(JSON.stringify(json)).toContain('다시 와 주셔서 고마워요');
	});

	it('지원 서버 주소가 있을 때만 안내해요', () => {
		expect(JSON.stringify(welcomeView(base).toJSON())).not.toContain('지원 서버');
		expect(JSON.stringify(welcomeView({ ...base, supportServerUrl: 'https://discord.gg/abc' }).toJSON())).toContain('https://discord.gg/abc');
	});
});
