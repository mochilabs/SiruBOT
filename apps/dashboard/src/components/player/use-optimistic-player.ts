"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";

import { type PlayerCommandParams, sendPlayerCommand } from "./player-command";

export type RepeatMode = LivePlayerState["repeatMode"];
export type OneShotAction = "skip" | "previous" | "stop";

const CONFIRM_TIMEOUT_MS = 3000;
const SLOW_INDICATOR_MS = 300;
const REPEAT_SEND_DEBOUNCE_MS = 250;
const PAUSE_SEND_DEBOUNCE_MS = 150;
const REPEAT_MODES = 3;

const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = { off: "track", track: "queue", queue: "off" };

interface Guess {
  paused: boolean | null;
  repeat: RepeatMode | null;
}

export function useOptimisticPlayer(
  guildId: string,
  state: Pick<LivePlayerState, "paused" | "repeatMode">,
  onError: (message: string) => void,
) {
  const [guess, setGuess] = useState<Guess>({ paused: null, repeat: null });
  const [slow, setSlow] = useState<ReadonlySet<OneShotAction>>(new Set());

  const chainRef = useRef<Promise<unknown>>(Promise.resolve());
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

  const pauseBaseRef = useRef<boolean | null>(null);
  const pauseTargetRef = useRef(false);
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushPause = useCallback(() => {
    pauseTimerRef.current = null;
    const base = pauseBaseRef.current;
    const target = pauseTargetRef.current;
    pauseBaseRef.current = null;
    if (base === null || base === target) {
      if (base !== null) setGuess((prev) => ({ ...prev, paused: null }));
      return;
    }
    void enqueue(async () => {
      const ok = await send(target ? "pause" : "resume", undefined, "명령을 전달하지 못했어요.");
      if (!ok) setGuess((prev) => ({ ...prev, paused: null }));
    });
  }, [enqueue, send]);

  useEffect(() => {
    return () => {
      if (pauseTimerRef.current) {
        clearTimeout(pauseTimerRef.current);
        flushPause();
      }
    };
  }, [flushPause]);

  const togglePause = useCallback(() => {
    const nextPaused = !displayedRef.current.paused;
    setGuess((prev) => ({ ...prev, paused: nextPaused }));
    if (pauseBaseRef.current === null) pauseBaseRef.current = displayedRef.current.paused;
    pauseTargetRef.current = nextPaused;
    if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
    pauseTimerRef.current = setTimeout(flushPause, PAUSE_SEND_DEBOUNCE_MS);
  }, [flushPause]);

  const repeatClicksRef = useRef(0);
  const repeatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushRepeat = useCallback(() => {
    repeatTimerRef.current = null;
    const steps = repeatClicksRef.current % REPEAT_MODES;
    repeatClicksRef.current = 0;
    if (steps === 0) {
      setGuess((prev) => ({ ...prev, repeat: null }));
      return;
    }
    void enqueue(async () => {
      for (let i = 0; i < steps; i += 1) {
        const ok = await send("repeat", undefined, "반복 설정을 바꾸지 못했어요.");
        if (!ok) {
          setGuess((prev) => ({ ...prev, repeat: null }));
          return;
        }
      }
    });
  }, [enqueue, send]);

  useEffect(() => {
    return () => {
      if (repeatTimerRef.current) {
        clearTimeout(repeatTimerRef.current);
        flushRepeat();
      }
    };
  }, [flushRepeat]);

  const cycleRepeat = useCallback(() => {
    const nextRepeat = NEXT_REPEAT[displayedRef.current.repeat];
    setGuess((prev) => ({ ...prev, repeat: nextRepeat }));
    repeatClicksRef.current += 1;
    if (repeatTimerRef.current) clearTimeout(repeatTimerRef.current);
    repeatTimerRef.current = setTimeout(flushRepeat, REPEAT_SEND_DEBOUNCE_MS);
  }, [flushRepeat]);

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
