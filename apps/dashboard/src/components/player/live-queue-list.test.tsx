// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";

import { QueueList } from "./live-queue-list";

const { sendCommand } = vi.hoisted(() => ({ sendCommand: vi.fn() }));
vi.mock("./player-command", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./player-command")>()),
  sendPlayerCommand: sendCommand,
}));
vi.mock("./voice-context", () => ({ useVoiceContext: () => ({ data: undefined, mutate: vi.fn() }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn() }) }));

const row = (id: string, uid?: string) => ({
  ...(uid ? { uid } : {}),
  title: `곡 ${id}`,
  author: "아티스트",
  durationMs: 180_000,
  artworkUrl: null,
  uri: `https://example.com/${id}`,
  isStream: false,
  requesterName: null,
});

function stateWith(queue: LivePlayerState["queue"]): LivePlayerState {
  return { queue, queueLength: queue.length } as LivePlayerState;
}

let root: Root;
let element: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  sendCommand.mockReset().mockResolvedValue({ ok: true });
  element = document.createElement("div");
  document.body.append(element);
  root = createRoot(element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  element.remove();
  vi.unstubAllGlobals();
});

async function press(label: string) {
  await act(async () => {
    element.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click();
  });
}

describe("QueueList", () => {
  it("사용자가 고른 곡의 uid를 함께 보내요", async () => {
    await act(async () => root.render(<QueueList guildId="g" state={stateWith([row("a", "uid-a"), row("b", "uid-b"), row("c", "uid-c")])} />));

    await press("곡 b 대기열에서 제거");
    expect(sendCommand).toHaveBeenLastCalledWith("g", "queue-remove", { index: 1, uid: "uid-b" });

    await press("곡 c 위로 이동");
    expect(sendCommand).toHaveBeenLastCalledWith("g", "queue-move", { from: 1, to: 0, uid: "uid-c", toUid: "uid-a" });
  });

  it("바로 재생도 uid를 보내요", async () => {
    await act(async () => root.render(<QueueList guildId="g" state={stateWith([row("a", "uid-a"), row("b", "uid-b")])} />));
    await press("곡 b 바로 재생");
    expect(sendCommand).toHaveBeenLastCalledWith("g", "queue-jump", { index: 1, uid: "uid-b" });
  });

  it("uid가 없는 옛 상태에서는 번호만 보내요", async () => {
    await act(async () => root.render(<QueueList guildId="g" state={stateWith([row("a"), row("b")])} />));
    await press("곡 a 대기열에서 제거");
    expect(sendCommand).toHaveBeenLastCalledWith("g", "queue-remove", { index: 0 });
  });
});
