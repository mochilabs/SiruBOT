"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PlayerWebControlAction } from "@sirubot/utils/playerWeb";
import { formatDuration, formatTime } from "@sirubot/utils/time";
import { ChevronDown, ChevronUp, ListMusic, MoreVertical, Play, Trash2, X } from "lucide-react";

import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";
import { ShuffleIcon } from "@/components/motion/player-icons";
import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { EmptyState } from "@/components/primitives/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/components/ui/toast";

import {
  CONTROL_BLOCKED_HINT,
  type PlayerCommandParams,
  sendPlayerCommand,
  VOICE_CONTEXT_REFRESH_MS,
} from "./player-command";
import { useVoiceContext } from "./voice-context";

interface QueueListProps {
  state: LivePlayerState;
  guildId: string;
  unavailable?: boolean;
}

const ENTRY_ANIMATION_MS = 700;

function uidParam(track: LivePlayerState["queue"][number]): { uid?: string } {
  return track.uid ? { uid: track.uid } : {};
}

export function QueueList({ state, guildId, unavailable = false }: QueueListProps) {
  const toast = useToast();
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [shuffleBurst, setShuffleBurst] = useState(0);
  const pendingShuffleRef = useRef(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const { data: voiceData, mutate: refreshVoiceContext } = useVoiceContext(guildId, {
    refreshInterval: VOICE_CONTEXT_REFRESH_MS,
  });
  const controlBlocked = voiceData?.voice ? !voiceData.voice.canControl : false;
  const [awaitingState, setAwaitingState] = useState(false);
  const controlsDisabled = unavailable || controlBlocked || pendingKey !== null || awaitingState;

  type QueueRow = LivePlayerState["queue"][number];
  const serverSignature = `${state.queueLength}|${state.queue.map((track) => track.uri || track.title).join("|")}`;
  const [optimistic, setOptimistic] = useState<{ queue: QueueRow[]; signature: string } | null>(null);
  const optimisticRef = useRef(optimistic);
  optimisticRef.current = optimistic;
  const chainRef = useRef<Promise<unknown>>(Promise.resolve());
  const queue = optimistic ? optimistic.queue : state.queue;
  const queueLength = optimistic ? state.queueLength - (state.queue.length - optimistic.queue.length) : state.queueLength;

  useEffect(() => {
    if (optimistic && optimistic.signature === serverSignature) setOptimistic(null);
  }, [optimistic, serverSignature]);
  useEffect(() => {
    if (!optimistic) return;
    const timer = setTimeout(() => setOptimistic(null), 4000);
    return () => clearTimeout(timer);
  }, [optimistic]);

  const rowKeys = useMemo(() => {
    const seen = new Map<string, number>();
    return queue.map((track) => {
      const base = track.uid || track.uri || track.title;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      return `${base}#${n}`;
    });
  }, [queue]);
  const queueSignature = serverSignature;

  // Rows stagger in on mount only; the flag clears once the last staggered row (9 × 40ms + 220ms) has landed.
  const [animateEntry, setAnimateEntry] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setAnimateEntry(false), ENTRY_ANIMATION_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!awaitingState) return;
    const timer = setTimeout(() => setAwaitingState(false), 4000);
    return () => clearTimeout(timer);
  }, [awaitingState]);
  useEffect(() => {
    setAwaitingState(false);
  }, [queueSignature]);

  useEffect(() => {
    if (!controlsDisabled && pendingShuffleRef.current) {
      pendingShuffleRef.current = false;
      setShuffleBurst((n) => n + 1);
    }
  }, [controlsDisabled]);

  const totalMs = queue.reduce((sum, track) => sum + (track.isStream ? 0 : track.durationMs), 0);
  const hiddenCount = Math.max(0, queueLength - queue.length);

  async function runQueueAction(
    key: string,
    action: PlayerWebControlAction,
    params?: PlayerCommandParams,
    successMessage?: string,
  ): Promise<boolean> {
    if (controlsDisabled) return false;
    setPendingKey(key);
    const result = await sendPlayerCommand(guildId, action, params).finally(() => setPendingKey(null));
    if (!result.ok) {
      toast.error(result.message ?? "명령을 전달하지 못했어요.");
      void refreshVoiceContext();
      return false;
    }
    if (successMessage) toast.success(successMessage);
    setAwaitingState(true);
    return true;
  }

  function runOptimisticQueueAction(
    next: QueueRow[],
    action: PlayerWebControlAction,
    params: PlayerCommandParams,
  ) {
    if (unavailable || controlBlocked || pendingKey !== null || awaitingState) return;
    const length = queueLength - (queue.length - next.length);
    setOptimistic({ queue: next, signature: `${length}|${next.map((track) => track.uri || track.title).join("|")}` });
    const task = async () => {
      const result = await sendPlayerCommand(guildId, action, params);
      if (!result.ok) {
        toast.error(result.message ?? "명령을 전달하지 못했어요.");
        setOptimistic(null);
        void refreshVoiceContext();
      }
    };
    chainRef.current = chainRef.current.then(task, task);
  }

  function moveRow(from: number, to: number) {
    const next = [...queue];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    const toUid = queue[to].uid;
    runOptimisticQueueAction(next, "queue-move", { from, to, ...uidParam(moved), ...(toUid ? { toUid } : {}) });
  }

  function removeRow(index: number) {
    runOptimisticQueueAction(
      queue.filter((_, i) => i !== index),
      "queue-remove",
      { index, ...uidParam(queue[index]) },
    );
  }

  function jumpTo(index: number) {
    void runQueueAction(`jump-${index}`, "queue-jump", { index, ...uidParam(queue[index]) });
  }

  return (
    <section className="flex flex-col gap-3 border-t border-border-subtle pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-baseline gap-2 text-sm font-semibold text-foreground">
          대기열
          <span className="text-xs font-medium tabular-nums text-muted-foreground">
            {queueLength}곡{totalMs > 0 ? `, ${formatTime(totalMs / 1000)}` : ""}
          </span>
        </h3>

        {queue.length > 0 && (
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              icon={<ShuffleIcon burstKey={shuffleBurst} size={14} />}
              disabled={controlsDisabled || queueLength < 2}
              title={controlBlocked ? CONTROL_BLOCKED_HINT : "대기열 섞기"}
              onClick={() => {
                pendingShuffleRef.current = true;
                void runQueueAction("shuffle", "queue-shuffle", undefined, "대기열을 섞었어요.").then((ok) => {
                  if (!ok) pendingShuffleRef.current = false;
                });
              }}
            >
              셔플
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={<Trash2 size={14} />}
              disabled={controlsDisabled}
              title={controlBlocked ? CONTROL_BLOCKED_HINT : "대기열 비우기"}
              onClick={() => setConfirmClear(true)}
            >
              비우기
            </Button>
          </div>
        )}
      </div>

      {queue.length === 0 ? (
        <EmptyState
          icon={ListMusic}
          size="sm"
          title="대기열이 비어 있어요"
          className="bg-transparent p-6"
        />
      ) : (
        <ol className="max-h-[26rem] space-y-0.5 overflow-y-auto scrollbar-none">
          {queue.map((track, index) => (
            <li
              key={rowKeys[index]}
              className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-row p-2 transition-colors duration-fast hover:bg-surface-2 pointer-coarse:active:bg-surface-2 [contain-intrinsic-size:auto_4rem] [content-visibility:auto] ${animateEntry ? "animate-page-in opacity-0" : ""}`}
              style={
                animateEntry
                  ? { animationDelay: `${Math.min(index, 9) * 40}ms`, animationFillMode: "forwards" }
                  : undefined
              }
            >
              <span className="w-5 shrink-0 text-center text-sm font-medium tabular-nums text-muted-foreground">
                {index + 1}
              </span>
              {track.artworkUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={track.artworkUrl} alt="" className="h-11 w-11 shrink-0 rounded-control-inner object-cover" />
              ) : (
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control-inner bg-surface-1 text-muted-foreground">
                  <ListMusic size={16} aria-hidden />
                </div>
              )}
              <div className="min-w-0 flex-1 basis-32">
                <div className="flex min-w-0 items-center gap-2">
                  {/^https?:\/\//i.test(track.uri ?? "") ? (
                    <a
                      href={track.uri!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate text-base font-semibold text-foreground hover:text-primary-text hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors duration-fast"
                    >
                      {track.title}
                    </a>
                  ) : (
                    <p className="truncate text-base font-semibold text-foreground">
                      {track.title}
                    </p>
                  )}
                  {index === 0 && (
                    <Badge variant="primary" size="sm" className="shrink-0">
                      다음
                    </Badge>
                  )}
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {track.author}
                  {track.requesterName ? `, 신청: ${track.requesterName}` : ""}
                </p>
              </div>
              <span className="hidden shrink-0 text-xs tabular-nums text-muted-foreground sm:inline">
                {track.isStream ? "스트림" : formatDuration(track.durationMs)}
              </span>
              <div className="ml-auto hidden shrink-0 items-center gap-0.5 sm:flex">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  icon={<Play size={14} />}
                  loading={pendingKey === `jump-${index}`}
                  disabled={controlsDisabled}
                  title={controlBlocked ? CONTROL_BLOCKED_HINT : "이 곡 바로 재생"}
                  aria-label={`${track.title} 바로 재생`}
                  onClick={() => jumpTo(index)}
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  icon={<ChevronUp size={14} />}
                  disabled={controlsDisabled || index === 0}
                  title={controlBlocked ? CONTROL_BLOCKED_HINT : "위로 이동"}
                  aria-label={`${track.title} 위로 이동`}
                  onClick={() => moveRow(index, index - 1)}
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  icon={<ChevronDown size={14} />}
                  disabled={controlsDisabled || index === queue.length - 1}
                  title={controlBlocked ? CONTROL_BLOCKED_HINT : "아래로 이동"}
                  aria-label={`${track.title} 아래로 이동`}
                  onClick={() => moveRow(index, index + 1)}
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  icon={<X size={14} />}
                  disabled={controlsDisabled}
                  title={controlBlocked ? CONTROL_BLOCKED_HINT : "대기열에서 제거"}
                  aria-label={`${track.title} 대기열에서 제거`}
                  onClick={() => removeRow(index)}
                />
              </div>
              <div className="ml-auto shrink-0 sm:hidden">
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="text-muted-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                        icon={<MoreVertical size={16} />}
                        disabled={controlsDisabled}
                        title={controlBlocked ? CONTROL_BLOCKED_HINT : undefined}
                        aria-label={`${track.title} 메뉴`}
                      />
                    }
                  />
                  <DropdownMenuContent align="end">
                    <DropdownMenuGroup>
                      <DropdownMenuItem onClick={() => jumpTo(index)}>
                        <Play size={14} />
                        바로 재생
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={index === 0}
                        onClick={() => moveRow(index, index - 1)}
                      >
                        <ChevronUp size={14} />
                        위로 이동
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={index === queue.length - 1}
                        onClick={() => moveRow(index, index + 1)}
                      >
                        <ChevronDown size={14} />
                        아래로 이동
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => removeRow(index)}
                      >
                        <X size={14} />
                        대기열에서 제거
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          ))}
          {hiddenCount > 0 && (
            <li className="px-3 py-2 text-center text-xs text-muted-foreground">{hiddenCount}곡이 더 기다리고 있어요</li>
          )}
        </ol>
      )}
      <ConfirmDialog
        open={confirmClear}
        title="대기열 비우기"
        confirmLabel="비우기"
        loading={pendingKey === "clear"}
        onClose={() => setConfirmClear(false)}
        onConfirm={() =>
          void runQueueAction("clear", "queue-clear", undefined, "대기열을 비웠어요.").then(() => setConfirmClear(false))
        }
      >
        대기 중인 {queueLength}곡을 모두 삭제해요.
      </ConfirmDialog>
    </section>
  );
}
