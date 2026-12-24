import { defineCustomId, field } from '../lib/customId.ts';

export const evalId = defineCustomId({
	namespace: 'eval',
	version: 1,
	actions: { modal: {}, code: {} }
});

export const helpId = defineCustomId({
	namespace: 'help',
	version: 1,
	actions: { category: {} }
});

export const onboardingId = defineCustomId({
	namespace: 'onboarding',
	version: 1,
	actions: {
		settings: {},
		tour: {},
		// 지금은 목적을 버튼으로 골라요. 배포 전에 보낸 환영 메시지의 메뉴를 위해 남겨요.
		intent: { guildId: field.snowflake() },
		'intent-toggle': { guildId: field.snowflake(), picked: field.uint({ maxDigits: 2 }) },
		'intent-start': { guildId: field.snowflake(), picked: field.uint({ maxDigits: 2 }) },
		setup: { guildId: field.snowflake() },
		'music-panel': {},
		'welcome-channel': {},
		'welcome-disable': {},
		'ai-toggle': { enabled: field.oneOf(['on', 'off']) }
	}
});

export const weatherId = defineCustomId({
	namespace: 'weather',
	version: 1,
	actions: { scope: { scope: field.oneOf(['now', 'today', 'tomorrow', 'week']) }, refresh: {} }
});

export const deliveryId = defineCustomId({
	namespace: 'delivery',
	version: 1,
	actions: { refresh: {} }
});
