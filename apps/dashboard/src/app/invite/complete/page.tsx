import { redirect } from "next/navigation";
import { sanitizeIntents } from "@sirubot/utils/onboarding";

import { auth } from "@/lib/auth";
import { onboardingPath } from "@/lib/invite-popup";

interface InviteCompletePageProps {
  searchParams: Promise<{ for?: string | string[] }>;
}

export default async function InviteCompletePage({ searchParams }: InviteCompletePageProps) {
  const [{ for: forParam }, session] = await Promise.all([searchParams, auth()]);
  const intents = sanitizeIntents(Array.isArray(forParam) ? forParam[0] : forParam);
  const guildId = session?.invitedGuildId;
  redirect(guildId ? onboardingPath(guildId, intents) : "/servers");
}
