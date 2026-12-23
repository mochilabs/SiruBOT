import { ComponentType, type APIActionRowComponent, type APIButtonComponent, type APIContainerComponent } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { onboardingId } from '../customIds.ts';
import { pickedIntents, welcomeView, type WelcomeViewOptions } from './welcome.ts';

const base: WelcomeViewOptions = { kind: 'first', guildId: '123456789012345678', dashboardUrl: 'https://siru.example', supportServerUrl: null };

const labelOf = (b: APIButtonComponent) => ('label' in b ? b.label : undefined);

function buttonsOf(json: APIContainerComponent): APIButtonComponent[] {
	const rows = json.components.filter((c) => c.type === ComponentType.ActionRow) as APIActionRowComponent<APIButtonComponent>[];
	return rows.flatMap((row) => row.components).filter((c) => c.type === ComponentType.Button);
}

describe('welcomeView', () => {
	it('처음 들어오면 목적 버튼과 시작, 대시보드·둘러보기 버튼이에요', () => {
		const json = welcomeView(base).toJSON();
		const buttons = buttonsOf(json);
		expect(buttons.slice(4).map(labelOf)).toEqual(['시작하기', '대시보드 열기', '기능 둘러보기']);
		expect(buttons[4]!.disabled).toBe(true);
		expect((buttons[5] as { url?: string }).url).toBe('https://siru.example/servers/123456789012345678/onboarding');
	});

	it('목적 버튼은 누를 때마다 고르거나 빼고, 고른 것만 시작 버튼에 담아요', () => {
		const idOf = (button: APIButtonComponent) => onboardingId.decode((button as { custom_id: string }).custom_id);
		const picked = (mask: number) => buttonsOf(welcomeView({ ...base, picked: mask }).toJSON());
		expect(idOf(picked(0)[2]!)).toEqual({ action: 'intent-toggle', guildId: base.guildId, picked: 4 });
		expect(idOf(picked(5)[2]!)).toEqual({ action: 'intent-toggle', guildId: base.guildId, picked: 1 });
		expect(idOf(picked(5)[4]!)).toEqual({ action: 'intent-start', guildId: base.guildId, picked: 5 });
		expect(picked(5)[4]!.disabled).toBe(false);
		expect(pickedIntents(5)).toEqual(['music', 'ai']);
	});

	it('대시보드 주소가 없으면 링크 버튼을 숨겨요', () => {
		const buttons = buttonsOf(welcomeView({ ...base, dashboardUrl: null }).toJSON());
		expect(buttons.slice(4).map(labelOf)).toEqual(['시작하기', '기능 둘러보기']);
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
