import type { BotModuleId } from './modules.ts';

export type OnboardingIntentId = 'music' | 'community' | 'ai' | 'alerts';

export interface OnboardingIntent {
	readonly id: OnboardingIntentId;
	readonly label: string;
	readonly description: string;
	readonly emoji: string;
	readonly appEmoji: string;
	readonly modules: readonly BotModuleId[];
	/** Dashboard server tab the "set up the rest" link opens. */
	readonly dashboardTab: string;
}

export const ONBOARDING_INTENTS: readonly OnboardingIntent[] = [
	{
		id: 'music',
		label: '음악 듣기',
		description: '음성 채널에서 같이 노래를 들어요',
		emoji: '🎵',
		appEmoji: 'music_note',
		modules: ['music'],
		dashboardTab: 'channels'
	},
	{
		id: 'community',
		label: '커뮤니티 운영',
		description: '환영 메시지, 역할 패널, 티켓, 임시 음성 채널',
		emoji: '🏡',
		appEmoji: 'people',
		modules: ['community'],
		dashboardTab: 'welcome'
	},
	{
		id: 'ai',
		label: 'AI 채팅과 TTS',
		description: '멘션으로 AI와 대화하고, 채팅을 음성으로 읽어줘요',
		emoji: '🤖',
		appEmoji: 'robot',
		modules: ['ai'],
		dashboardTab: 'ai'
	},
	{
		id: 'alerts',
		label: '방송과 영상 알림',
		description: 'YouTube, Twitch, 치지직 새 영상과 방송 시작을 알려요',
		emoji: '📣',
		appEmoji: 'bell',
		modules: [],
		dashboardTab: 'social'
	}
];

export const ONBOARDING_INTENT_IDS: readonly OnboardingIntentId[] = ONBOARDING_INTENTS.map((i) => i.id);

const INTENT_BY_ID = new Map(ONBOARDING_INTENTS.map((i) => [i.id, i]));

export function getOnboardingIntent(id: OnboardingIntentId): OnboardingIntent {
	const found = INTENT_BY_ID.get(id);
	if (!found) throw new Error(`unknown onboarding intent: ${id}`);
	return found;
}

export function isOnboardingIntentId(value: unknown): value is OnboardingIntentId {
	return typeof value === 'string' && INTENT_BY_ID.has(value as OnboardingIntentId);
}

/** Keeps known ids once, in table order. Accepts an array or a comma-separated string (invite `state`, `?for=`). */
export function sanitizeIntents(input: readonly unknown[] | string | null | undefined): OnboardingIntentId[] {
	const raw = typeof input === 'string' ? input.split(',') : (input ?? []);
	const wanted = new Set(raw.map((v) => (typeof v === 'string' ? v.trim() : v)));
	return ONBOARDING_INTENT_IDS.filter((id) => wanted.has(id));
}
