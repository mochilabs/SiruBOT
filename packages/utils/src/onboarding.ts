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
	/** What members of the server can try, shown once an admin picked this intent. */
	readonly memberHints: readonly string[];
}

export const ONBOARDING_INTENTS: readonly OnboardingIntent[] = [
	{
		id: 'music',
		label: '음악 듣기',
		description: '음성 채널에서 같이 노래를 들어요',
		emoji: '🎵',
		appEmoji: 'music_note',
		modules: ['music'],
		dashboardTab: 'channels',
		memberHints: ['음성 채널에 들어가서 `/재생`에 곡 이름을 넣어 보세요.', '음악 채널이 있으면 곡 이름이나 링크만 써도 틀어요.']
	},
	{
		id: 'community',
		label: '커뮤니티 운영',
		description: '환영 메시지, 역할 패널, 티켓, 임시 음성 채널',
		emoji: '🏡',
		appEmoji: 'people',
		modules: ['community'],
		dashboardTab: 'welcome',
		memberHints: ['`/프로필`로 내 프로필 카드를 볼 수 있어요.', '`/출석`으로 매일 출석 체크를 해요.']
	},
	{
		id: 'ai',
		label: 'AI 채팅·TTS',
		description: '멘션으로 AI와 대화하고, 채팅을 음성으로 읽어줘요',
		emoji: '🤖',
		appEmoji: 'robot',
		modules: ['ai'],
		dashboardTab: 'ai',
		memberHints: ['채팅에서 저를 멘션해서 말을 걸어 보세요.', '`/tts`로 채팅을 음성 채널에서 읽어줘요.']
	},
	{
		id: 'alerts',
		label: '방송·영상 알림',
		description: 'YouTube, Twitch, 치지직 새 영상과 방송 시작을 알려요',
		emoji: '📣',
		appEmoji: 'bell',
		modules: [],
		dashboardTab: 'social',
		memberHints: []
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
