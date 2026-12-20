import type { OnboardingIntentId } from "@sirubot/utils/onboarding";
import { Bell, Bot, type LucideIcon,Music, Users } from "lucide-react";

export const INTENT_ICONS: Record<OnboardingIntentId, LucideIcon> = {
	music: Music,
	community: Users,
	ai: Bot,
	alerts: Bell,
};
