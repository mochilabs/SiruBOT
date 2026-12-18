import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Settings2 } from "lucide-react";

import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import WebPlayerSection from "@/components/player/web-player-section";
import { buttonVariants } from "@/components/ui/button-variants";
import { auth } from "@/lib/auth";
import { resolveGuildMembership } from "@/lib/guild-permissions";
import { getSessionAccessToken } from "@/lib/session-token";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "음악 플레이어",
  description: "실시간 음악 재생 및 대기열 제어",
  robots: { index: false },
};

export default async function PlayerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth();

  if (!session?.user?.id) {
    redirect(`/api/auth/signin?callbackUrl=/player/${id}`);
  }

  // 제어 권한(DJ)은 봇이 요청자 멤버로 판정하므로 페이지는 길드 멤버면 진입해요.
  const accessToken = await getSessionAccessToken();
  const membership = accessToken
    ? await resolveGuildMembership(accessToken, session.user.id, id)
    : { status: "unavailable" as const };

  if (membership.status === "invalid-token") {
    redirect(`/api/auth/signin?callbackUrl=/player/${id}`);
  }

  if (membership.status !== "ok" || !membership.isMember) {
    return (
      <Container>
        <PageHeader title="음악 플레이어" />
        <p className="rounded-card border border-warning/30 bg-warning/5 px-4 py-3 text-sm text-warning">
          {membership.status === "unavailable"
            ? "Discord 응답이 지연되고 있어요. 잠시 후 다시 시도해 주세요."
            : "서버 멤버만 접근할 수 있어요."}
        </p>
      </Container>
    );
  }

  return (
    <Container>
      <PageHeader title="음악 플레이어">
        {membership.manageable && (
          <Link
            href={`/servers/${id}`}
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-2 pointer-coarse:min-h-11")}
          >
            <Settings2 size={14} aria-hidden />
            서버 설정
          </Link>
        )}
      </PageHeader>
      <WebPlayerSection key={id} guildId={id} />
    </Container>
  );
}
