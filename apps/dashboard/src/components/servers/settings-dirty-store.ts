"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

export type SaveResult = boolean | void;

export interface DirtySaveBarEntry {
  dirty: boolean;
  active: boolean;
  save: () => Promise<SaveResult>;
}

const dirtySaveBars = new Map<string, DirtySaveBarEntry>();
const saveBarListeners = new Set<() => void>();
const instantSaveListeners = new Set<() => void>();

let beforeUnloadBound = false;
let instantSavesInFlight = 0;
let discardHandler: (() => void) | null = null;

function shouldWarnBeforeUnload(): boolean {
  return hasUnsavedSettings() || instantSavesInFlight > 0;
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (shouldWarnBeforeUnload()) {
    event.preventDefault();
  }
}

function syncBeforeUnloadListener() {
  if (typeof window === "undefined") return;
  const shouldBind = shouldWarnBeforeUnload();
  if (shouldBind && !beforeUnloadBound) {
    window.addEventListener("beforeunload", handleBeforeUnload);
    beforeUnloadBound = true;
  } else if (!shouldBind && beforeUnloadBound) {
    window.removeEventListener("beforeunload", handleBeforeUnload);
    beforeUnloadBound = false;
  }
}

function subscribeInstantSaves(listener: () => void): () => void {
  instantSaveListeners.add(listener);
  return () => {
    instantSaveListeners.delete(listener);
  };
}

function notifyInstantSaveListeners() {
  instantSaveListeners.forEach((fn) => fn());
}

function notifySaveBarListeners() {
  syncBeforeUnloadListener();
  saveBarListeners.forEach((fn) => fn());
}

export function getInstantSavesInFlight(): number {
  return instantSavesInFlight;
}

export function useInstantSavesInFlight(): number {
  return useSyncExternalStore(subscribeInstantSaves, getInstantSavesInFlight, () => 0);
}

export function trackInstantSave<T>(promise: Promise<T>): Promise<T> {
  instantSavesInFlight += 1;
  syncBeforeUnloadListener();
  notifyInstantSaveListeners();
  const release = () => {
    instantSavesInFlight -= 1;
    syncBeforeUnloadListener();
    notifyInstantSaveListeners();
  };
  promise.then(release, release);
  return promise;
}

export function registerDirtySaveBar(id: string, entry: DirtySaveBarEntry): () => void {
  dirtySaveBars.set(id, entry);
  notifySaveBarListeners();
  return () => {
    dirtySaveBars.delete(id);
    notifySaveBarListeners();
  };
}

export function hasUnsavedSettings(): boolean {
  return [...dirtySaveBars.values()].some((entry) => entry.dirty);
}

export function hasUnsavedActiveSettings(): boolean {
  return [...dirtySaveBars.values()].some((entry) => entry.dirty && entry.active);
}

export async function saveActiveSettings(): Promise<boolean> {
  const entries = [...dirtySaveBars.values()].filter((entry) => entry.dirty && entry.active);
  const results = await Promise.all(entries.map((entry) => entry.save()));
  if (results.some((result) => result === false)) return false;
  if (results.every((result) => result === true)) return true;
  await new Promise((resolve) => setTimeout(resolve, 60));
  return !hasUnsavedActiveSettings();
}

export function useHasUnsavedActiveSettings(): boolean {
  const [hasUnsaved, setHasUnsaved] = useState(() => hasUnsavedActiveSettings());

  useEffect(() => {
    const listener = () => setHasUnsaved(hasUnsavedActiveSettings());
    saveBarListeners.add(listener);
    listener();
    return () => {
      saveBarListeners.delete(listener);
    };
  }, []);

  return hasUnsaved;
}

export function registerSettingsDiscardHandler(handler: () => void): () => void {
  discardHandler = handler;
  return () => {
    if (discardHandler === handler) discardHandler = null;
  };
}

export function getRegisteredDiscardHandler(): (() => void) | null {
  return discardHandler;
}
