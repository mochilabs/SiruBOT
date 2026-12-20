import { notFound, redirect } from "next/navigation";
import { sanitizeIntents } from "@sirubot/utils/onboarding";

import Container from "@/components/container";
import { GuildUnavailablePanel } from "@/components/servers/guild-unavailable-panel";
import { OnboardingFlow } from "@/components/servers/onboarding/onboarding-flow";
import { NotManageable } from "@/components/servers/server-dashboard";
import { ServerSwitcher } from "@/components/servers/server-switcher";
import { auth } from "@/lib/auth";
import { resolveCanManage, resolveGuildMembership, resolveGuildMeta } from "@/lib/guild-permissions";
import { getSessionAccessToken } from "@/lib/session-token";

export default async function ServerOnboardingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ for?: string | string[] }>;
}) {
  const [{ id }, { for: forParam }] = await Promise.all([params, searchParams]);
  const preselected = sanitizeIntents(Array.isArray(forParam) ? forParam[0] : forParam);
  const callbackUrl = encodeURIComponent(`/servers/${id}/onboarding${preselected.length ? `?for=${preselected.join(",")}` : ""}`);
  const session = await auth();

  if (!session?.user?.id) {
    redirect(`/api/auth/signin?callbackUrl=${callbackUrl}`);
  }

  const accessToken = await getSessionAccessToken();
  if (!accessToken) {
    redirect(`/api/auth/signin?callbackUrl=${callbackUrl}`);
  }

  const [membership, manageable, guildMeta] = await Promise.all([
    resolveGuildMembership(accessToken, session.user.id, id),
    resolveCanManage(accessToken, session.user.id, id),
    resolveGuildMeta(accessToken, session.user.id, id),
  ]);

  if (membership.status === "invalid-token") {
    redirect(`/api/auth/signin?callbackUrl=${callbackUrl}`);
  }

  if (membership.status === "unavailable") {
    return (
      <Container>
        <GuildUnavailablePanel />
      </Container>
    );
  }

  if (!membership.isMember) {
    notFound();
  }

  if (manageable.status !== "ok" || !manageable.manageable) {
    return (
      <Container>
        <NotManageable />
      </Container>
    );
  }

  const guildName = guildMeta?.name || "서버 대시보드";

  return (
    <Container>
      <h1 className="sr-only">{guildName} 시작하기</h1>
      <OnboardingFlow
        key={id}
        guildId={id}
        initialFor={Array.isArray(forParam) ? (forParam[0] ?? null) : (forParam ?? null)}
        switcher={<ServerSwitcher variant="navbar" guildId={id} guildName={guildName} icon={guildMeta?.icon ?? null} />}
      />
    </Container>
  );
}
