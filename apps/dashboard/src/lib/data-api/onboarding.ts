import { postDataApiNoContent } from "./client";

export function notifyOnboardingIntents(guildId: string, intents: readonly string[]): Promise<boolean> {
  return postDataApiNoContent(`/v1/guilds/${encodeURIComponent(guildId)}/onboarding/intents`, { intents });
}
