import { describe, expect, it } from 'vitest';
import { BOT_MODULES } from './modules.ts';
import { getOnboardingIntent, isOnboardingIntentId, ONBOARDING_INTENTS, sanitizeIntents } from './onboardingIntents.ts';

describe('ONBOARDING_INTENTS', () => {
	it('id가 겹치지 않고 모듈은 실제 모듈이에요', () => {
		const ids = ONBOARDING_INTENTS.map((i) => i.id);
		expect(new Set(ids).size).toBe(ids.length);
		const moduleIds = new Set(BOT_MODULES.map((m) => m.id));
		for (const intent of ONBOARDING_INTENTS) for (const m of intent.modules) expect(moduleIds.has(m)).toBe(true);
	});

	it('셀렉트 라벨·설명은 디스코드 한도 안이에요', () => {
		for (const intent of ONBOARDING_INTENTS) {
			expect(intent.label.length).toBeLessThanOrEqual(100);
			expect(intent.description.length).toBeLessThanOrEqual(100);
		}
	});
});

describe('sanitizeIntents', () => {
	it('모르는 값과 중복을 버리고 표 순서로 돌려줘요', () => {
		expect(sanitizeIntents(['ai', 'nope', 'music', 'ai'])).toEqual(['music', 'ai']);
		expect(sanitizeIntents(' alerts,community ,x')).toEqual(['community', 'alerts']);
		expect(sanitizeIntents(null)).toEqual([]);
		expect(sanitizeIntents([1, null])).toEqual([]);
	});

	it('id를 확인하고 찾아요', () => {
		expect(isOnboardingIntentId('music')).toBe(true);
		expect(isOnboardingIntentId('admin')).toBe(false);
		expect(getOnboardingIntent('alerts').dashboardTab).toBe('social');
	});
});
