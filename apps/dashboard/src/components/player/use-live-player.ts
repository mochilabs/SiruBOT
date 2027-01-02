"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { createApiFetcher, useGuildResource } from "@/lib/swr";

import { getLiveStreamSnapshot, type LivePayload, subscribeLiveStream } from "./live-stream-store";

export type { LivePayload } from "./live-stream-store";

const liveFetcher = createApiFetcher<LivePayload>("라이브 상태를 불러오지 못했어요.");

/** 분당 24회로 READ_RATE(30회) 경계에서 떨어뜨려 윈도우 지터로 429가 튀지 않게 해요. */
const FALLBACK_POLL_INTERVAL_MS = 2500;
const CONNECT_GRACE_MS = 4000;

export function useLivePlayer(guildId: string, enabled = true) {
  // A hidden tab unsubscribes (the store closes the shared EventSource with its last listener) and stops polling.
  const subscribe = useCallback(
    (listener: () => void) => (enabled ? subscribeLiveStream(guildId, listener) : () => {}),
    [guildId, enabled],
  );
  const getSnapshot = useCallback(() => getLiveStreamSnapshot(guildId), [guildId]);
  const stream = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const { mode, connected } = stream;

  const [connectGraceOver, setConnectGraceOver] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setConnectGraceOver(true), CONNECT_GRACE_MS);
    return () => clearTimeout(timer);
  }, []);

  const [snapshotReceivedAt, setSnapshotReceivedAt] = useState(() => Date.now());
  const { data: swrData, error, isLoading, mutate } = useGuildResource<LivePayload>(guildId, "/live", {
    fetcher: liveFetcher,
    enabled: enabled,
    refreshInterval: enabled && mode === "polling" ? FALLBACK_POLL_INTERVAL_MS : 0,
  });
  useEffect(() => {
    if (swrData) setSnapshotReceivedAt(Date.now());
  }, [swrData]);

  useEffect(() => {
    const revalidateOnReturn = () => {
      if (!enabled) return;
      if (document.visibilityState === "visible") void mutate();
    };
    document.addEventListener("visibilitychange", revalidateOnReturn);
    return () => document.removeEventListener("visibilitychange", revalidateOnReturn);
  }, [enabled, mutate]);

  const preferStream = mode === "stream" && stream.payload !== null;
  const data = preferStream ? stream.payload : swrData;
  const receivedAt = preferStream ? stream.receivedAt : snapshotReceivedAt;

  // data-api judges staleness only when it sends a frame, so a frame that stops being refreshed must age out here.
  const framePlayer = data?.player ?? null;
  const staleMs = data?.hub.staleMs;
  const [agedOutAt, setAgedOutAt] = useState<number | null>(null);
  useEffect(() => {
    if (!framePlayer || framePlayer.stale || staleMs === undefined) return;
    const frameAgeMs = (framePlayer.ageMs ?? 0) + Math.max(0, Date.now() - receivedAt);
    const timer = setTimeout(() => setAgedOutAt(receivedAt), Math.max(0, staleMs - frameAgeMs) + 1);
    return () => clearTimeout(timer);
  }, [framePlayer, staleMs, receivedAt]);
  const player = useMemo(
    () => (framePlayer && agedOutAt === receivedAt && !framePlayer.stale ? { ...framePlayer, stale: true } : framePlayer),
    [framePlayer, agedOutAt, receivedAt],
  );

  const reconnecting = mode === "stream" && !connected;
  const showReconnecting = reconnecting && (connectGraceOver || stream.payload !== null);

  return {
    data,
    player,
    receivedAt,
    mode,
    connected,
    unavailable: Boolean(player?.stale) || reconnecting,
    showStaleNotice: Boolean(player?.stale) || showReconnecting,
    streamHasData: stream.payload !== null,
    error,
    isLoading,
    mutate,
  };
}
