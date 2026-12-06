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
  description: "실시간 재생 상태를 확인하고 곡을 검색해 바로 재생해요.",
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
        <PageHeader
          title="음악 플레이어"
          description="이 페이지는 서버 멤버만 사용할 수 있어요."
        />
        <p className="rounded-card border border-warning/30 bg-warning/5 px-4 py-3 text-sm text-warning">
          {membership.status === "unavailable"
            ? "Discord 상태가 좋지 않아 멤버십을 확인하지 못했어요. 잠시 후 다시 시도해 주세요."
            : "이 서버의 멤버만 실시간 플레이어를 사용할 수 있어요. 서버에 접속한 뒤 다시 시도해 주세요."}
        </p>
      </Container>
    );
  }

  return (
    <Container>
      <PageHeader
        className="mb-5 sm:mb-6"
        title="음악 플레이어"
        description="실시간으로 보고 바로 재생해요."
      >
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
