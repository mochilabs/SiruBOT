"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";

import { type PlayerCommandParams, sendPlayerCommand } from "./player-command";

export type RepeatMode = LivePlayerState["repeatMode"];
export type OneShotAction = "skip" | "previous" | "stop";

const CONFIRM_TIMEOUT_MS = 3000;
const SLOW_INDICATOR_MS = 300;

const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = { off: "track", track: "queue", queue: "off" };

interface Guess {
  paused: boolean | null;
  repeat: RepeatMode | null;
}

interface QueuedToggle {
  cancelled: boolean;
}

export function useOptimisticPlayer(
  guildId: string,
  state: Pick<LivePlayerState, "paused" | "repeatMode">,
  onError: (message: string) => void,
) {
  const [guess, setGuess] = useState<Guess>({ paused: null, repeat: null });
  const [slow, setSlow] = useState<ReadonlySet<OneShotAction>>(new Set());

  const chainRef = useRef<Promise<unknown>>(Promise.resolve());
  const queuedPauseRef = useRef<QueuedToggle | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const displayedPaused = guess.paused ?? state.paused;
  const displayedRepeat = guess.repeat ?? state.repeatMode;
  const displayedRef = useRef({ paused: displayedPaused, repeat: displayedRepeat });
  displayedRef.current = { paused: displayedPaused, repeat: displayedRepeat };

  useEffect(() => {
    setGuess((prev) => {
      const paused = prev.paused === state.paused ? null : prev.paused;
      const repeat = prev.repeat === state.repeatMode ? null : prev.repeat;
      return paused === prev.paused && repeat === prev.repeat ? prev : { paused, repeat };
    });
  }, [state.paused, state.repeatMode]);

  useEffect(() => {
    if (guess.paused === null && guess.repeat === null) return;
    const timer = setTimeout(() => setGuess({ paused: null, repeat: null }), CONFIRM_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [guess]);

  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = chainRef.current.then(task, task);
    chainRef.current = run.catch(() => undefined);
    return run;
  }, []);

  const send = useCallback(
    async (action: Parameters<typeof sendPlayerCommand>[1], params: number | PlayerCommandParams | undefined, failure: string) => {
      const result = await sendPlayerCommand(guildId, action, params);
      if (!result.ok) onErrorRef.current(result.message || failure);
      return result.ok;
    },
    [guildId],
  );

  const togglePause = useCallback(() => {
    const nextPaused = !displayedRef.current.paused;
    setGuess((prev) => ({ ...prev, paused: nextPaused }));

    const queued = queuedPauseRef.current;
    if (queued) {
      queued.cancelled = true;
      queuedPauseRef.current = null;
      return;
    }

    const entry: QueuedToggle = { cancelled: false };
    queuedPauseRef.current = entry;
    void enqueue(async () => {
      if (entry.cancelled) return;
      queuedPauseRef.current = null;
      const ok = await send(nextPaused ? "pause" : "resume", undefined, "명령을 전달하지 못했어요.");
      if (!ok) setGuess((prev) => ({ ...prev, paused: null }));
    });
  }, [enqueue, send]);

  const cycleRepeat = useCallback(() => {
    const nextRepeat = NEXT_REPEAT[displayedRef.current.repeat];
    setGuess((prev) => ({ ...prev, repeat: nextRepeat }));
    void enqueue(async () => {
      const ok = await send("repeat", undefined, "반복 설정을 바꾸지 못했어요.");
      if (!ok) setGuess((prev) => ({ ...prev, repeat: null }));
    });
  }, [enqueue, send]);

  const runOneShot = useCallback(
    (action: OneShotAction, failure: string) => {
      const timer = setTimeout(() => setSlow((prev) => new Set(prev).add(action)), SLOW_INDICATOR_MS);
      void enqueue(() => send(action, undefined, failure)).finally(() => {
        clearTimeout(timer);
        setSlow((prev) => {
          if (!prev.has(action)) return prev;
          const next = new Set(prev);
          next.delete(action);
          return next;
        });
      });
    },
    [enqueue, send],
  );

  const sendQueued = useCallback(
    (action: Parameters<typeof sendPlayerCommand>[1], params: number | PlayerCommandParams | undefined, failure: string) =>
      enqueue(() => send(action, params, failure)),
    [enqueue, send],
  );

  return { displayedPaused, displayedRepeat, slow, togglePause, cycleRepeat, runOneShot, sendQueued };
}
