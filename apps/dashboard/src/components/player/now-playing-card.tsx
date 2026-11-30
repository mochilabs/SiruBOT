"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatDuration } from "@sirubot/utils/time";
import { Check, ListMusic, Square, Volume2, X } from "lucide-react";

import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";
import type { PlayerFavoriteState } from "@/app/api/servers/[id]/player/favorite/route";
import { PlayPauseIcon, RepeatModeIcon, SkipDirectionIcon, VolumeMuteIcon } from "@/components/motion/player-icons";
import { Portal } from "@/components/overlay/portal";
import { StatusDot } from "@/components/primitives/status-dot";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/components/ui/toast";
import { useNow } from "@/hooks/use-now";
import { PLAYER_VOLUME_MAX } from "@/lib/player-constants";
import { createApiFetcher, useGuildResource } from "@/lib/swr";
import { cn } from "@/lib/utils";

import { FavoriteHeart } from "./favorite-heart";
import { interpolatedPositionMs, isPositionAdvancing, ProgressBar } from "./live-progress-bar";
import { CONTROL_BLOCKED_HINT, sendPlayerCommand, VOICE_CONTEXT_REFRESH_MS } from "./player-command";
import { useArtworkColor } from "./use-artwork-color";
import { useVoiceContext } from "./voice-context";

const VOLUME_SEND_DEBOUNCE_MS = 400;
const NAVBAR_HEIGHT_PX = 64;
const favoriteFetcher = createApiFetcher<PlayerFavoriteState>("즐겨찾기 상태를 불러오지 못했어요.");

interface NowPlayingProps {
  state: LivePlayerState;
  receivedAt: number;
  connected: boolean;
  mode: "stream" | "polling";
  guildId: string;
  flat?: boolean;
}

export function NowPlaying({
  state,
  receivedAt,
  connected,
  mode,
  guildId,
  flat = false,
}: NowPlayingProps) {
  const toast = useToast();
  const sectionRef = useRef<HTMLElement>(null);
  const [scrolledPast, setScrolledPast] = useState(false);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => setScrolledPast(!entry.isIntersecting && entry.boundingClientRect.top < NAVBAR_HEIGHT_PX),
      { threshold: 1, rootMargin: `-${NAVBAR_HEIGHT_PX}px 0px 0px 0px` },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const artworkColor = useArtworkColor(state.artworkUrl ?? null);
  const unavailable = state.stale || (mode === "stream" && !connected);
  const displayState = useMemo(() => (unavailable && !state.stale ? { ...state, stale: true } : state), [state, unavailable]);
  const now = useNow(1000, isPositionAdvancing(displayState));
  const positionMs = interpolatedPositionMs(displayState, receivedAt, now);
  const [pendingAction, setPendingAction] = useState<
    "pause" | "resume" | "skip" | "previous" | "stop" | "repeat" | null
  >(null);
  const [volumeOverride, setVolumeOverride] = useState<number | null>(null);
  const volumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commandPendingRef = useRef(false);
  const volumePendingRef = useRef(false);
  const volumeHoldRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [volumePending, setVolumePending] = useState(false);
  const { data: voiceData, mutate: refreshVoiceContext } = useVoiceContext(guildId, {
    refreshInterval: VOICE_CONTEXT_REFRESH_MS,
  });
  const controlBlocked = voiceData?.voice ? !voiceData.voice.canControl : false;
  const botChannelName = voiceData?.voice?.botVoiceChannelName ?? null;
  const stateSignature = `${state.paused}|${state.repeatMode}|${Math.round(state.volume)}|${state.trackUri ?? ""}|${state.playing}`;
  const [settlingSignature, setSettlingSignature] = useState<string | null>(null);
  const settling = settlingSignature !== null && settlingSignature === stateSignature;
  useEffect(() => {
    if (settlingSignature === null) return;
    const timer = setTimeout(() => setSettlingSignature(null), 3000);
    return () => clearTimeout(timer);
  }, [settlingSignature]);
  useEffect(() => {
    if (settlingSignature !== null && settlingSignature !== stateSignature) setSettlingSignature(null);
  }, [settlingSignature, stateSignature]);
  const controlsDisabled = unavailable || volumePending || volumeOverride !== null || controlBlocked || settling;

  useEffect(() => {
    void refreshVoiceContext();
  }, [refreshVoiceContext, state.trackUri]);

  useEffect(() => {
    if (unavailable) {
      if (volumeTimerRef.current) clearTimeout(volumeTimerRef.current);
      setVolumeOverride(null);
    }
  }, [unavailable]);
  useEffect(() => {
    return () => {
      if (volumeTimerRef.current) clearTimeout(volumeTimerRef.current);
      if (volumeHoldRef.current) clearTimeout(volumeHoldRef.current);
    };
  }, []);
  useEffect(() => {
    if (volumeOverride !== null && !volumePending && Math.round(state.volume) === volumeOverride) {
      if (volumeHoldRef.current) clearTimeout(volumeHoldRef.current);
      setVolumeOverride(null);
    }
  }, [state.volume, volumeOverride, volumePending]);

  const stateSignatureRef = useRef(stateSignature);
  stateSignatureRef.current = stateSignature;
  const displayedPaused = state.paused;
  const displayedRepeat = state.repeatMode;
  const displayedVolume = volumeOverride ?? Math.round(state.volume);
  const hasCurrentTrack =
    state.playing || state.paused || state.trackTitle !== null;

  const failCommand = useCallback(
    (result: { ok: boolean; message?: string }, fallbackMessage: string) => {
      toast.error(
        result.ok ? fallbackMessage : result.message || fallbackMessage,
      );
    },
    [toast],
  );

  const handleTogglePause = useCallback(async () => {
    if (commandPendingRef.current || controlsDisabled) return;
    commandPendingRef.current = true;
    const action = displayedPaused ? "resume" : "pause";
    setPendingAction(action);
    const result = await sendPlayerCommand(guildId, action);
    if (!result.ok) failCommand(result, "명령을 전달하지 못했어요.");
    if (result.ok) setSettlingSignature(stateSignatureRef.current);
    setPendingAction(null);
    commandPendingRef.current = false;
  }, [controlsDisabled, displayedPaused, failCommand, guildId]);

  const handleSkip = useCallback(async () => {
    if (commandPendingRef.current || controlsDisabled) return;
    commandPendingRef.current = true;
    setPendingAction("skip");
    const result = await sendPlayerCommand(guildId, "skip");
    if (!result.ok) failCommand(result, "명령을 전달하지 못했어요.");
    if (result.ok) setSettlingSignature(stateSignatureRef.current);
    setPendingAction(null);
    commandPendingRef.current = false;
  }, [controlsDisabled, failCommand, guildId]);

  const handlePrevious = useCallback(async () => {
    if (commandPendingRef.current || controlsDisabled) return;
    commandPendingRef.current = true;
    setPendingAction("previous");
    const result = await sendPlayerCommand(guildId, "previous");
    if (!result.ok) failCommand(result, "이전 곡을 재생하지 못했어요.");
    if (result.ok) setSettlingSignature(stateSignatureRef.current);
    setPendingAction(null);
    commandPendingRef.current = false;
  }, [controlsDisabled, failCommand, guildId]);

  const handleStop = useCallback(async () => {
    if (commandPendingRef.current || controlsDisabled) return;
    commandPendingRef.current = true;
    setPendingAction("stop");
    const result = await sendPlayerCommand(guildId, "stop");
    if (!result.ok) failCommand(result, "정지하지 못했어요.");
    if (result.ok) setSettlingSignature(stateSignatureRef.current);
    setPendingAction(null);
    commandPendingRef.current = false;
  }, [controlsDisabled, failCommand, guildId]);

  const handleRepeat = useCallback(async () => {
    if (commandPendingRef.current || controlsDisabled) return;
    commandPendingRef.current = true;
    setPendingAction("repeat");
    const result = await sendPlayerCommand(guildId, "repeat");
    if (!result.ok) failCommand(result, "반복 설정을 바꾸지 못했어요.");
    if (result.ok) setSettlingSignature(stateSignatureRef.current);
    setPendingAction(null);
    commandPendingRef.current = false;
  }, [controlsDisabled, failCommand, guildId]);

  const handleVolumeChange = useCallback(
    (volume: number) => {
      if (unavailable || controlBlocked || volumePendingRef.current || commandPendingRef.current) return;
      setVolumeOverride(volume);
      if (volumeTimerRef.current) clearTimeout(volumeTimerRef.current);
      if (volumeHoldRef.current) clearTimeout(volumeHoldRef.current);
      volumeTimerRef.current = setTimeout(async () => {
        volumePendingRef.current = true;
        setVolumePending(true);
        const result = await sendPlayerCommand(guildId, "volume", volume);
        if (!result.ok) failCommand(result, "볼륨을 적용하지 못했어요.");
        if (!result.ok) {
          setVolumeOverride(null);
        } else {
          volumeHoldRef.current = setTimeout(() => setVolumeOverride(null), 3000);
        }
        volumePendingRef.current = false;
        setVolumePending(false);
      }, VOLUME_SEND_DEBOUNCE_MS);
    },
    [controlBlocked, failCommand, guildId, unavailable],
  );

  const statusLabel =
    unavailable ? "연결 확인 중" : state.paused ? "일시정지" : state.playing ? "재생 중" : "대기 중";
  const repeatLabel =
    displayedRepeat === "off" ? "반복 안 함" : displayedRepeat === "track" ? "한 곡 반복" : "대기열 반복";
  const busy = (own: NonNullable<typeof pendingAction>[]) =>
    pendingAction !== null && !own.includes(pendingAction);
  const commandsOff = controlsDisabled || !hasCurrentTrack;

  const [seekTargetMs, setSeekTargetMs] = useState<number | null>(null);
  const [seekPending, setSeekPending] = useState(false);
  const canSeek = !state.isStream && state.durationMs > 0 && !commandsOff;
  useEffect(() => {
    setSeekTargetMs(null);
  }, [state.trackUri]);
  useEffect(() => {
    if (!canSeek) setSeekTargetMs(null);
  }, [canSeek]);

  const handleSeekConfirm = useCallback(async () => {
    if (seekTargetMs === null || commandPendingRef.current || controlsDisabled) return;
    commandPendingRef.current = true;
    setSeekPending(true);
    const result = await sendPlayerCommand(guildId, "seek", { positionMs: seekTargetMs });
    if (!result.ok) {
      failCommand(result, "재생 위치를 옮기지 못했어요.");
    } else {
      setSeekTargetMs(null);
    }
    setSeekPending(false);
    commandPendingRef.current = false;
  }, [controlsDisabled, failCommand, guildId, seekTargetMs]);

  const favoriteUri = hasCurrentTrack && /^https?:\/\//i.test(state.trackUri ?? "") ? state.trackUri : null;
  const { data: favoriteState, mutate: mutateFavorite } = useGuildResource(
    guildId,
    `/player/favorite?uri=${encodeURIComponent(favoriteUri ?? "")}`,
    { fetcher: favoriteFetcher, enabled: favoriteUri !== null },
  );
  const isFavorite = favoriteState?.favorite ?? false;
  const [favoritePending, setFavoritePending] = useState(false);
  const [heartBurst, setHeartBurst] = useState(0);
  const [prevBurst, setPrevBurst] = useState(0);
  const [nextBurst, setNextBurst] = useState(0);
  const handleFavorite = useCallback(async () => {
    if (favoritePending || !favoriteUri) return;
    const removeTrackId = isFavorite ? (favoriteState?.trackId ?? null) : null;
    const removing = removeTrackId !== null;
    setFavoritePending(true);
    try {
      const res = removing
        ? await fetch(`/api/favorites?trackId=${encodeURIComponent(removeTrackId)}`, { method: "DELETE" })
        : await fetch(`/api/servers/${guildId}/player/favorite`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ uri: favoriteUri }),
          });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        alreadyAdded?: boolean;
        alreadyRemoved?: boolean;
      } | null;
      if (removing) {
        if (res.ok || body?.alreadyRemoved) toast.success("즐겨찾기에서 뺐어요.");
        else toast.error(body?.error ?? "즐겨찾기에서 빼지 못했어요.");
      } else if (res.ok) setHeartBurst((n) => n + 1);
      else if (body?.alreadyAdded) toast.info("이미 즐겨찾기에 있는 곡이에요.");
      else toast.error(body?.error ?? "즐겨찾기에 추가하지 못했어요.");
    } catch {
      toast.error(removing ? "즐겨찾기에서 빼지 못했어요." : "즐겨찾기에 추가하지 못했어요.");
    } finally {
      await mutateFavorite();
      setFavoritePending(false);
    }
  }, [favoritePending, favoriteState?.trackId, favoriteUri, guildId, isFavorite, mutateFavorite, toast]);
  const favoriteLabel = isFavorite ? "즐겨찾기에서 빼기" : "즐겨찾기에 추가";

  return (
    <>
    <section
      ref={sectionRef}
      className={flat
        ? "relative isolate flex flex-col gap-4 overflow-visible sm:gap-5"
        : "relative isolate flex flex-col gap-4 overflow-hidden rounded-row bg-surface-2 p-4 sm:gap-5 sm:p-5"}
    >
      {/* 앨범 색을 옅게만 비춰요. 박스가 없는 flat일 땐 앨범아트에만 glow를 줘요 */}
      {!flat && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 transition-opacity duration-slow"
          style={{
            opacity: artworkColor ? 1 : 0,
            background: artworkColor
              ? `linear-gradient(135deg, rgb(${artworkColor} / 0.12) 0%, rgb(${artworkColor} / 0.04) 55%, transparent 100%)`
              : undefined,
          }}
        />
      )}
      <div className="flex min-w-0 items-center gap-4 sm:gap-5">
        {state.artworkUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={state.artworkUrl}
            alt=""
            className="h-24 w-24 shrink-0 rounded-control object-cover transition-shadow duration-slow"
            style={flat && artworkColor ? { boxShadow: `0 0 40px 4px rgb(${artworkColor} / 0.45)` } : undefined}
          />
        ) : (
          <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-control bg-surface-1 text-muted-foreground">
            <ListMusic size={24} />
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex min-w-0 items-center justify-between gap-2 text-sm">
            <div className="flex min-w-0 items-center gap-2">
              <StatusDot
                size="sm"
                status={unavailable ? "disconnected" : state.paused ? "idle" : state.playing ? "ready" : "disconnected"}
                label={statusLabel}
              />
            </div>
            {(botChannelName || state.requesterName) && (
              <div className="flex min-w-0 max-w-[65%] items-center justify-end gap-2 text-xs font-medium text-muted-foreground">
                {botChannelName && (
                  <span className="flex min-w-0 max-w-full items-center gap-1" title={`${botChannelName} 채널에서 재생 중`}>
                    <Volume2 size={12} className="shrink-0" aria-hidden />
                    <span className="truncate">{botChannelName}</span>
                  </span>
                )}
                {botChannelName && state.requesterName && (
                  <span aria-hidden className="shrink-0 text-muted-foreground/50">·</span>
                )}
                {state.requesterName && (
                  <span className="flex min-w-0 shrink-0 items-center gap-1.5 max-w-[60%]" title={`${state.requesterName} 님이 신청했어요`}>
                    {state.requesterAvatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={state.requesterAvatarUrl} alt="" className="size-4 shrink-0 rounded-full bg-surface-1 object-cover" />
                    ) : null}
                    <span className={cn("truncate text-foreground/80", state.requesterAvatarUrl && "sr-only sm:not-sr-only")}>{state.requesterName}</span>
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="flex min-w-0 items-center gap-1">
            <div className="min-w-0 flex-1">
            {state.trackTitle && /^https?:\/\//i.test(state.trackUri ?? "") ? (
              <a
                href={state.trackUri!}
                target="_blank"
                rel="noopener noreferrer"
                className="line-clamp-1 break-words text-xl font-extrabold tracking-tight text-foreground hover:text-primary-text hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm transition-colors duration-fast"
              >
                {state.trackTitle}
              </a>
            ) : (
              <p className="line-clamp-1 break-words text-xl font-extrabold tracking-tight text-foreground">
                {state.trackTitle ?? "재생 중인 곡이 없어요"}
              </p>
            )}
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              className={`shrink-0 hover:text-primary-text pointer-coarse:min-h-11 pointer-coarse:min-w-11 ${isFavorite ? "text-primary-text" : "text-muted-foreground"}`}
              icon={<FavoriteHeart filled={isFavorite} burstKey={heartBurst} />}
              onClick={handleFavorite}
              disabled={!favoriteUri}
              aria-pressed={isFavorite}
              aria-label={favoriteLabel}
              title={favoriteLabel}
            />
          </div>
          <p className="truncate text-sm text-muted-foreground">
            {state.trackAuthor ?? "아티스트 정보 없음"}
          </p>
        </div>
      </div>

      <div className="space-y-1">
        <div className="relative">
          <ProgressBar state={displayState} receivedAt={receivedAt} now={now} />
          {canSeek && seekTargetMs !== null && (
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-2">
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-primary-control/30"
                style={{ width: `${(seekTargetMs / state.durationMs) * 100}%` }}
              />
              <div
                className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface-2 bg-primary-control shadow-md"
                style={{ left: `${(seekTargetMs / state.durationMs) * 100}%` }}
              />
            </div>
          )}
          {canSeek && (
            <input
              type="range"
              aria-label="재생 위치 선택"
              min={0}
              max={state.durationMs}
              step={1000}
              value={seekTargetMs ?? Math.min(positionMs, state.durationMs)}
              onChange={(event) => setSeekTargetMs(Number(event.target.value))}
              disabled={seekPending}
              className="absolute -top-2 left-0 h-5 w-full cursor-pointer opacity-0 pointer-coarse:-top-3 pointer-coarse:h-8"
            />
          )}
        </div>
        {seekTargetMs !== null && (
          <div role="group" aria-label="재생 위치 이동 확인" className="flex items-center justify-between gap-2 rounded-control bg-surface-1 py-1 pl-3 pr-1">
            <p className="min-w-0 truncate text-sm font-medium text-foreground">
              <span className="font-bold tabular-nums">{formatDuration(seekTargetMs)}</span> 위치로 이동할까요?
            </p>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                variant="primary"
                size="icon-sm"
                className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                icon={<Check size={16} />}
                onClick={handleSeekConfirm}
                loading={seekPending}
                disabled={seekPending}
                aria-label="이 위치로 이동"
                title="이동"
              />
              <Button
                variant="secondary"
                size="icon-sm"
                className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                icon={<X size={16} />}
                onClick={() => setSeekTargetMs(null)}
                disabled={seekPending}
                aria-label="이동 취소"
                title="취소"
              />
            </div>
          </div>
        )}
        <div className="flex items-center justify-between text-xs font-medium tabular-nums text-muted-foreground">
          <span>{state.isStream ? "스트리밍" : hasCurrentTrack ? formatDuration(positionMs) : "0:00"}</span>
          <span>{state.isStream ? "" : formatDuration(state.durationMs)}</span>
        </div>
      </div>

      <div
        className="flex flex-wrap items-center justify-center gap-x-3 gap-y-4 py-1 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:gap-4"
        title={controlBlocked ? CONTROL_BLOCKED_HINT : undefined}
      >
        <div className="flex items-center justify-center gap-3 max-sm:contents sm:order-2">
          <Button
            variant="ghost"
            size="icon-lg"
            className="text-foreground max-sm:order-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            icon={<SkipDirectionIcon direction="prev" burstKey={prevBurst} />}
            onClick={() => {
              setPrevBurst((n) => n + 1);
              void handlePrevious();
            }}
            loading={pendingAction === "previous"}
            disabled={commandsOff || busy(["previous"])}
            aria-label="이전 곡"
          />
          <Button
            variant="primary"
            size="icon-lg"
            className="max-sm:order-3 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            icon={<PlayPauseIcon playing={!displayedPaused} size={18} />}
            onClick={handleTogglePause}
            loading={pendingAction === "pause" || pendingAction === "resume"}
            disabled={commandsOff || busy(["pause", "resume"])}
            aria-label={displayedPaused ? "재생" : "일시정지"}
          />
          <Button
            variant="ghost"
            size="icon-lg"
            className="text-foreground max-sm:order-4 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            icon={<SkipDirectionIcon direction="next" burstKey={nextBurst} />}
            onClick={() => {
              setNextBurst((n) => n + 1);
              void handleSkip();
            }}
            loading={pendingAction === "skip"}
            disabled={commandsOff || busy(["skip"])}
            aria-label="다음 곡"
          />
        </div>
        <div className="flex items-center justify-center gap-2 max-sm:contents sm:order-1 sm:justify-start">
          <Button
            variant={displayedRepeat === "off" ? "ghost" : "primary"}
            size="icon-lg"
            className={cn(displayedRepeat === "off" && "text-foreground", "max-sm:order-1 pointer-coarse:min-h-11 pointer-coarse:min-w-11")}
            icon={<RepeatModeIcon mode={displayedRepeat} />}
            onClick={handleRepeat}
            loading={pendingAction === "repeat"}
            disabled={commandsOff || busy(["repeat"])}
            aria-label={repeatLabel}
            title={repeatLabel}
          />
          <Button
            variant="ghost"
            size="icon-lg"
            className="text-foreground max-sm:order-5 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            icon={<Square size={16} />}
            onClick={handleStop}
            loading={pendingAction === "stop"}
            disabled={commandsOff || busy(["stop"])}
            aria-label="정지"
          />
        </div>
        <div className="flex w-full min-w-0 items-center gap-2 max-sm:order-last sm:order-3 sm:max-w-60 sm:justify-self-end">
          <VolumeMuteIcon level={displayedVolume <= 0 ? "muted" : displayedVolume < 50 ? "low" : "high"} className="shrink-0 text-muted-foreground" />
          <Slider
            className="min-w-0 flex-1"
            value={displayedVolume}
            min={0}
            max={PLAYER_VOLUME_MAX}
            step={1}
            onChange={handleVolumeChange}
            disabled={unavailable || controlBlocked || volumePending || pendingAction !== null || !hasCurrentTrack}
            showValue={false}
            label="볼륨"
            hideLabel
          />
          <span className="w-9 shrink-0 text-right text-xs font-bold tabular-nums text-muted-foreground">
            {displayedVolume}%
          </span>
        </div>
      </div>
      {controlBlocked && (
        <p role="status" className="text-xs text-muted-foreground">
          {CONTROL_BLOCKED_HINT}
        </p>
      )}
    </section>
    {scrolledPast && hasCurrentTrack && (
      <Portal>
        <div
          role="region"
          aria-label="미니 플레이어"
          className="fixed bottom-[calc(var(--tabbar-h)+0.75rem+env(safe-area-inset-bottom))] left-3 right-3 z-(--z-float) mx-auto flex max-w-xl animate-in items-center gap-3 overflow-hidden rounded-card bg-surface-3 py-2 pl-2 pr-1 text-foreground shadow-lg fade-in-0 slide-in-from-bottom-2 duration-fast"
        >
          <button
            type="button"
            onClick={() => sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-control text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="플레이어로 이동"
          >
            {state.artworkUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={state.artworkUrl} alt="" className="h-10 w-10 shrink-0 rounded-control object-cover" />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-surface-1 text-muted-foreground">
                <ListMusic size={16} />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">{state.trackTitle}</span>
              <span className="block truncate text-xs text-muted-foreground">{state.trackAuthor ?? "아티스트 정보 없음"}</span>
            </span>
          </button>
          <Button
            variant="primary"
            size="icon"
            icon={<PlayPauseIcon playing={!displayedPaused} />}
            onClick={handleTogglePause}
            loading={pendingAction === "pause" || pendingAction === "resume"}
            disabled={commandsOff || busy(["pause", "resume"])}
            aria-label={displayedPaused ? "재생" : "일시정지"}
          />
          <Button
            variant="ghost"
            size="icon"
            className="text-foreground"
            icon={<SkipDirectionIcon direction="next" burstKey={nextBurst} />}
            onClick={() => {
              setNextBurst((n) => n + 1);
              void handleSkip();
            }}
            loading={pendingAction === "skip"}
            disabled={commandsOff || busy(["skip"])}
            aria-label="다음 곡"
          />
          {!state.isStream && state.durationMs > 0 && (
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-surface-1">
              <span
                className="block h-full bg-primary-control"
                style={{ width: `${Math.min(100, (positionMs / state.durationMs) * 100)}%` }}
              />
            </span>
          )}
        </div>
      </Portal>
    )}
    </>
  );
}
