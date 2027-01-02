"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Home, Settings2 } from "lucide-react";

import { RetryCtaIcon } from "@/components/home/cta-icons";
import { StatusScreen, statusSecondaryActionClass } from "@/components/status-screen";
import { buttonVariants } from "@/components/ui/button-variants";
import { clearInviteNonce, GUILD_ID_PATTERN, INVITE_MESSAGE_TYPE, onboardingPath, readInviteNonce } from "@/lib/invite-popup";
import { cn } from "@/lib/utils";
import { parseInviteState } from "@/utils";

interface InviteRedirectClientProps {
  error: string | null;
  guildId: string | null;
  state: string | null;
}

function sameOriginOpener(): Window | null {
  try {
    const opener = window.opener as Window | null;
    return opener && !opener.closed && opener.location.origin === window.location.origin ? opener : null;
  } catch {
    return null;
  }
}

export function InviteRedirectClient({ error, guildId, state }: InviteRedirectClientProps) {
  const router = useRouter();
  const validGuildId = guildId && GUILD_ID_PATTERN.test(guildId) ? guildId : null;

  useEffect(() => {
    const parsed = parseInviteState(state);
    if (!parsed) return;
    const opener = sameOriginOpener();
    if (opener) {
      opener.postMessage({ type: INVITE_MESSAGE_TYPE, nonce: parsed.nonce, guildId: validGuildId, intents: parsed.intents, error }, window.location.origin);
      window.close();
      return;
    }
    if (!error && validGuildId && readInviteNonce() === parsed.nonce) {
      clearInviteNonce();
      router.replace(onboardingPath(validGuildId, parsed.intents));
    }
  }, [state, validGuildId, error, router]);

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
