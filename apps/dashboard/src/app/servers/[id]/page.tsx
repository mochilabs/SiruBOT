import { notFound, redirect } from "next/navigation";

import Container from "@/components/container";
import { GuildUnavailablePanel } from "@/components/servers/guild-unavailable-panel";
import { ServerDashboard } from "@/components/servers/server-dashboard";
import { ServerSwitcher } from "@/components/servers/server-switcher";
import { auth } from "@/lib/auth";
import { isPanelLyricsEnabled } from "@/lib/env";
import {
  resolveCanManage,
  resolveGuildMembership,
  resolveGuildMeta,
} from "@/lib/guild-permissions";
import { loginPath } from "@/lib/login-path";
import { getSessionAccessToken } from "@/lib/session-token";

export default async function ServerDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[]; from?: string | string[] }>;
}) {
  const [{ id }, { tab, from }] = await Promise.all([params, searchParams]);
  if (tab === "player-live") redirect(`/player/${id}`);
  const query = new URLSearchParams(Object.entries({ tab, from }).filter((entry): entry is [string, string] => typeof entry[1] === "string")).toString();
  const loginUrl = loginPath(`/servers/${id}${query ? `?${query}` : ""}`);
  const session = await auth();

  if (!session?.user?.id) {
    redirect(loginUrl);
  }

  const accessToken = await getSessionAccessToken();
  if (!accessToken) {
    redirect(loginUrl);
  }

  // 탭 전환마다 서버에서 재실행되므로 단일 캐시 호출로 Discord 429 방지
  const [membership, manageable, guildMeta] = await Promise.all([
    resolveGuildMembership(accessToken, session.user.id, id),
    resolveCanManage(accessToken, session.user.id, id),
    resolveGuildMeta(accessToken, session.user.id, id),
  ]);

  if (membership.status === "invalid-token") {
    redirect(loginUrl);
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

  const manageableResolved =
    manageable.status === "ok" && manageable.manageable;

  return (
    <Container appShell={manageableResolved}>
      <h1 className="sr-only">{guildMeta?.name || "서버 대시보드"}</h1>
      <ServerDashboard
        switcher={<ServerSwitcher variant="navbar" guildId={id} guildName={guildMeta?.name || "서버 대시보드"} icon={guildMeta?.icon ?? null} />}
        sidebarSwitcher={<ServerSwitcher variant="sidebar" guildId={id} guildName={guildMeta?.name || "서버 대시보드"} icon={guildMeta?.icon ?? null} />}
        key={id}
        guildId={id}
        manageable={manageableResolved}
        guildName={guildMeta?.name ?? null}
        panelLyricsEnabled={isPanelLyricsEnabled()}
      />
    </Container>
  );
}
