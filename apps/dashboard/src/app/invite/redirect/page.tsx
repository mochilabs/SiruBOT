import Link from "next/link";
import { ChevronRight, Home, Settings2 } from "lucide-react";

import { RetryCtaIcon } from "@/components/home/cta-icons";
import { StatusScreen, statusSecondaryActionClass } from "@/components/status-screen";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

interface InviteRedirectPageProps {
  searchParams: Promise<{ error?: string; guild_id?: string }>;
}

export default async function InviteRedirectPage({ searchParams }: InviteRedirectPageProps) {
  const { error, guild_id: guildId } = await searchParams;

  if (error) {
    return (
      <StatusScreen
        title="초대를 취소했어요"
        description={
          error === "access_denied"
            ? "Discord에서 권한 승인을 취소해서 봇을 초대하지 못했어요."
            : "Discord와 연결하지 못해서 봇을 초대하지 못했어요. 다시 시도해 주세요."
        }
        actions={
          <>
            <Link href="/invite" className={cn(buttonVariants({ variant: "cta" }), "group/cta h-11 gap-2.5 px-8 text-base font-bold")}>
              <RetryCtaIcon direction="ccw" />
              다시 초대하기
            </Link>
            <Link href="/" className={statusSecondaryActionClass}>
              <Home className="h-4 w-4" />
              홈으로 가기
            </Link>
          </>
        }
      />
    );
  }

  const validGuildId = guildId && /^\d{17,20}$/.test(guildId) ? guildId : null;
  const targetHref = validGuildId ? `/servers/${validGuildId}` : "/servers";

  return (
    <StatusScreen
      title="초대 완료"
      actions={
        <>
          <Link href={targetHref} className={cn(buttonVariants({ variant: "cta" }), "h-11 gap-2.5 px-8 text-base font-bold")}>
            <Settings2 className="h-5 w-5" />
            설정하러 가기
            <ChevronRight className="h-4 w-4 opacity-70" />
          </Link>
          <Link href="/" className={statusSecondaryActionClass}>
            <Home className="h-4 w-4" />
            홈으로 가기
          </Link>
        </>
      }
    />
  );
}
