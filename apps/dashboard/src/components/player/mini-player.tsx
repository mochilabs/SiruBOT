"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Music, X } from "lucide-react";

import { Portal } from "@/components/overlay/portal";
import { StatusDot } from "@/components/primitives/status-dot";
import { Button } from "@/components/ui/button";
import { SafeArtwork } from "@/components/ui/safe-artwork";
import { useMiniPlayerStore } from "@/store/use-mini-player-store";

import { useLivePlayer } from "./use-live-player";

function MiniPlayerBar({ guildId }: { guildId: string }) {
  // 탭이 숨겨진 동안 재생을 못 보니 SSE도 같이 멈추고, 돌아오면 다시 이어요.
  const [tabVisible, setTabVisible] = useState(() => document.visibilityState === "visible");
  useEffect(() => {
    const update = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  const { player, unavailable } = useLivePlayer(guildId, tabVisible);
  const dismiss = useMiniPlayerStore((state) => state.dismiss);
  // 일시정지에도 바가 남아야 "일시정지됨"이 보여요. 멈춘 세션은 트랙이 없어 그대로 숨겨요.
  if (!player?.trackTitle || (!player.playing && !player.paused)) return null;

  return (
    <Portal>
      <div className="fixed inset-x-(--dock-inset) bottom-(--float-bottom) z-(--z-float) mx-auto flex max-w-(--dock-max-w) items-center gap-3 rounded-card p-2 pr-1 shadow-lg glass-chrome md:left-auto md:right-4 md:mx-0 md:w-md md:max-w-none">
        <Link href={`/player/${guildId}`} className="flex min-w-0 flex-1 items-center gap-3 pointer-coarse:min-h-11">
          <SafeArtwork
            src={player.artworkUrl}
            alt=""
            className="h-10 w-10 shrink-0 rounded-control"
            fallback={<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-muted text-muted-foreground"><Music size={16} aria-hidden /></span>}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{player.trackTitle}</span>
            <span className="block truncate text-xs text-muted-foreground">{player.trackAuthor ?? "알 수 없는 아티스트"}</span>
          </span>
          <StatusDot status={unavailable || player.paused ? "idle" : "ready"} size="sm" label={player.paused ? "일시정지됨" : "재생 중"} />
        </Link>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="미니 플레이어 닫기"
          onClick={dismiss}
          className="text-muted-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          icon={<X size={14} aria-hidden />}
        />
      </div>
    </Portal>
  );
}

export function MiniPlayer() {
  const { status } = useSession();
  const pathname = usePathname();
  const guildId = useMiniPlayerStore((state) => state.guildId);
  const dismissed = useMiniPlayerStore((state) => state.dismissedFor === state.guildId);

  if (status !== "authenticated" || !guildId || dismissed) return null;
  if (pathname === `/servers/${guildId}` || pathname === `/player/${guildId}`) return null;
  return <MiniPlayerBar guildId={guildId} />;
}
