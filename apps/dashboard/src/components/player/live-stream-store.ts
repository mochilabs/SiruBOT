import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";

export interface LivePayload {
  player: LivePlayerState | null;
  hub: { guilds: number; subscribed: boolean; staleMs: number };
}

export type LiveMode = "stream" | "polling";

export interface LiveStreamSnapshot {
  payload: LivePayload | null;
  receivedAt: number;
  connected: boolean;
  mode: LiveMode;
}

const STREAM_RETRY_MS = 30_000;
const RESUME_RECONNECT_AFTER_HIDDEN_MS = 5_000;

const EMPTY: LiveStreamSnapshot = { payload: null, receivedAt: 0, connected: false, mode: "stream" };

interface Channel {
  snapshot: LiveStreamSnapshot;
  listeners: Set<() => void>;
  source: EventSource | null;
  retryTimer: ReturnType<typeof setTimeout> | null;
}

const channels = new Map<string, Channel>();

function update(channel: Channel, patch: Partial<LiveStreamSnapshot>) {
  channel.snapshot = { ...channel.snapshot, ...patch };
  channel.listeners.forEach((listener) => listener());
}

function closeSource(channel: Channel) {
  channel.source?.close();
  channel.source = null;
}

function clearRetry(channel: Channel) {
  if (channel.retryTimer) clearTimeout(channel.retryTimer);
  channel.retryTimer = null;
}

function openSource(guildId: string, channel: Channel) {
  closeSource(channel);
  clearRetry(channel);
  const source = new EventSource(`/api/servers/${guildId}/live/stream`);
  channel.source = source;
  let gotData = false;

  source.addEventListener("state", (event) => {
    if (channel.source !== source) return;
    try {
      const payload = JSON.parse((event as MessageEvent).data) as LivePayload;
      gotData = true;
      update(channel, { payload, receivedAt: Date.now(), connected: true, mode: "stream" });
    } catch (error) {
      console.error("live stream frame parse failed", error);
    }
  });

  source.onerror = () => {
    if (channel.source !== source) return;
    const closedState = typeof EventSource.CLOSED === "number" ? EventSource.CLOSED : 2;
    if (!gotData || source.readyState === closedState) {
      closeSource(channel);
      update(channel, { mode: "polling", connected: false });
      channel.retryTimer = setTimeout(() => openSource(guildId, channel), STREAM_RETRY_MS);
    } else {
      update(channel, { connected: false });
    }
  };
}

let hiddenAt: number | null = null;

function handleVisibility() {
  if (document.visibilityState === "hidden") {
    hiddenAt = Date.now();
    return;
  }
  const wasHiddenMs = hiddenAt === null ? 0 : Date.now() - hiddenAt;
  hiddenAt = null;
  if (wasHiddenMs >= RESUME_RECONNECT_AFTER_HIDDEN_MS) resumeAll();
}

function resumeAll() {
  channels.forEach((channel, guildId) => openSource(guildId, channel));
}

function attachGlobalListeners() {
  document.addEventListener("visibilitychange", handleVisibility);
  window.addEventListener("online", resumeAll);
}

function detachGlobalListeners() {
  document.removeEventListener("visibilitychange", handleVisibility);
  window.removeEventListener("online", resumeAll);
  hiddenAt = null;
}

/** Ref-counted per-guild SSE: every subscriber of a guild shares one connection, closed with the last one. */
export function subscribeLiveStream(guildId: string, listener: () => void): () => void {
  let channel = channels.get(guildId);
  if (!channel) {
    channel = { snapshot: EMPTY, listeners: new Set(), source: null, retryTimer: null };
    channels.set(guildId, channel);
    if (channels.size === 1) attachGlobalListeners();
    openSource(guildId, channel);
  }
  channel.listeners.add(listener);
  const joined = channel;

  return () => {
    joined.listeners.delete(listener);
    if (joined.listeners.size > 0) return;
    closeSource(joined);
    clearRetry(joined);
    channels.delete(guildId);
    if (channels.size === 0) detachGlobalListeners();
  };
}

export function getLiveStreamSnapshot(guildId: string): LiveStreamSnapshot {
  return channels.get(guildId)?.snapshot ?? EMPTY;
}
