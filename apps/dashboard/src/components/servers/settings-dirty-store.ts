"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

export type SaveResult = boolean | void;

export interface DirtySaveBarEntry {
  dirty: boolean;
  active: boolean;
  save: () => Promise<SaveResult>;
  panelKey?: string | null;
  /** Why this panel cannot be saved yet. */
  blockedReason?: string;
}

/** "active" is the open tab; "all" also covers tabs that keep their edits while hidden. */
export type SaveScope = "active" | "all";

export interface SaveOutcome {
  saved: boolean;
  /** Set when nothing was tried. A failed save reports its own error. */
  reason?: string;
}

const dirtySaveBars = new Map<string, DirtySaveBarEntry>();
const saveBarListeners = new Set<() => void>();
const instantSaveListeners = new Set<() => void>();
const discardHandlerListeners = new Set<() => void>();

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

function dirtyEntries(scope: SaveScope): DirtySaveBarEntry[] {
  return [...dirtySaveBars.values()].filter((entry) => entry.dirty && (scope === "all" || entry.active));
}

export function hasUnsavedSettings(): boolean {
  return dirtyEntries("all").length > 0;
}

export function hasUnsavedActiveSettings(): boolean {
  return dirtyEntries("active").length > 0;
}

export function getDirtySaveBarPanelKeys(): Set<string> {
  const keys = new Set<string>();
  for (const entry of dirtySaveBars.values()) {
    if (entry.dirty && entry.panelKey) keys.add(entry.panelKey);
  }
  return keys;
}

function waitForDirtyClear(scope: SaveScope, timeoutMs = 250): Promise<boolean> {
  if (dirtyEntries(scope).length === 0) return Promise.resolve(true);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (clean: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      saveBarListeners.delete(listener);
      resolve(clean);
    };
    const listener = () => {
      if (dirtyEntries(scope).length === 0) finish(true);
    };
    const timer = setTimeout(() => finish(dirtyEntries(scope).length === 0), timeoutMs);
    saveBarListeners.add(listener);
  });
}

export async function saveDirtySettings(scope: SaveScope): Promise<SaveOutcome> {
  const entries = dirtyEntries(scope);
  const blocked = entries.find((entry) => entry.blockedReason);
  if (blocked) return { saved: false, reason: blocked.blockedReason };
  if (instantSavesInFlight > 0) return { saved: false, reason: "다른 설정을 저장하고 있어요. 잠시 후 다시 시도해 주세요." };

  const results: SaveResult[] = [];
  // One at a time: panels that share a resource would overwrite each other's cached copy.
  for (const entry of entries) results.push(await entry.save());
  if (results.includes(false)) return { saved: false };
  if (results.every((result) => result === true)) return { saved: true };
  return { saved: await waitForDirtyClear(scope) };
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

function subscribeDiscardHandler(listener: () => void): () => void {
  discardHandlerListeners.add(listener);
  return () => {
    discardHandlerListeners.delete(listener);
  };
}

function notifyDiscardHandlerListeners() {
  discardHandlerListeners.forEach((fn) => fn());
}

export function subscribeDirtySaveBars(listener: () => void): () => void {
  saveBarListeners.add(listener);
  return () => {
    saveBarListeners.delete(listener);
  };
}

export function registerSettingsDiscardHandler(handler: () => void): () => void {
  discardHandler = handler;
  notifyDiscardHandlerListeners();
  return () => {
    if (discardHandler === handler) {
      discardHandler = null;
      notifyDiscardHandlerListeners();
    }
  };
}

export function getRegisteredDiscardHandler(): (() => void) | null {
  return discardHandler;
}

export function useRegisteredDiscardHandler(): (() => void) | null {
  return useSyncExternalStore(subscribeDiscardHandler, getRegisteredDiscardHandler, () => null);
}
