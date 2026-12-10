"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Music, X } from "lucide-react";

import { Portal } from "@/components/overlay/portal";
import { StatusDot } from "@/components/primitives/status-dot";
import { useMiniPlayerStore } from "@/store/use-mini-player-store";

import { useLivePlayer } from "./use-live-player";

function MiniPlayerBar({ guildId }: { guildId: string }) {
  const { player, unavailable } = useLivePlayer(guildId);
  const dismiss = useMiniPlayerStore((state) => state.dismiss);
  if (!player?.playing || !player.trackTitle) return null;

  return (
    <Portal>
      <div className="fixed inset-x-(--dock-inset) bottom-(--float-bottom) z-(--z-float) mx-auto flex max-w-(--dock-max-w) items-center gap-3 rounded-card p-2 pr-1 shadow-lg glass-chrome md:left-auto md:right-4 md:mx-0 md:w-md md:max-w-none">
        <Link href={`/player/${guildId}`} className="flex min-w-0 flex-1 items-center gap-3 pointer-coarse:min-h-11">
          {player.artworkUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={player.artworkUrl} alt="" className="h-10 w-10 shrink-0 rounded-control object-cover" />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-muted text-muted-foreground">
              <Music size={16} />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{player.trackTitle}</span>
            <span className="block truncate text-xs text-muted-foreground/70">{player.trackAuthor ?? "알 수 없는 아티스트"}</span>
          </span>
          <StatusDot status={unavailable || player.paused ? "idle" : "ready"} size="sm" label={player.paused ? "일시정지됨" : "재생 중"} />
        </Link>
        <button
          type="button"
          aria-label="미니 플레이어 닫기"
          onClick={dismiss}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-muted-foreground hover:bg-surface-2 pointer-coarse:h-11 pointer-coarse:w-11"
        >
          <X size={14} />
        </button>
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
