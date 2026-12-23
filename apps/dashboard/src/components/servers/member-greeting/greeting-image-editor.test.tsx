// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DEFAULT_GREETINGS, type GreetingConfig } from "@sirubot/utils/memberGreeting";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GreetingImageEditor } from "./greeting-image-editor";

vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null, status: "unauthenticated" }) }));
vi.mock("./use-greeting-svg", () => ({
  useGreetingSvg: () => ({ src: null, error: false, animated: false, playing: false, autoPaused: false, timeMs: 0, durationMs: 0, setPlaying: vi.fn(), seek: vi.fn() }),
}));
vi.mock("./greeting-draw", async (importOriginal) => ({ ...(await importOriginal<object>()), loadImage: async () => null }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => toast }));

const UPLOADED = "data:image/png;base64,AAAA";
const INITIAL: GreetingConfig = { ...DEFAULT_GREETINGS.welcome, image: { background: { presetId: "rose", dataUri: null }, layers: [] } };

let host: HTMLDivElement;
let root: Root;
let current: GreetingConfig;
let finishUpload: () => Promise<void>;

function Harness() {
  const [config, setConfig] = useState(INITIAL);
  return (
    <GreetingImageEditor
      guildId="g"
      guildName="테스트"
      config={config}
      image={config.image!}
      saving={false}
      active
      onPatch={(next) => {
        current = next;
        setConfig(next);
      }}
    />
  );
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  toast.success.mockReset();
  toast.error.mockReset();
  current = INITIAL;
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => {
    finishUpload = async () => resolve(new Response(JSON.stringify({ dataUri: UPLOADED }), { status: 200 }));
  })));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<Harness />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function pickFile(kind: "background" | "layer") {
  if (kind === "background") await act(async () => [...host.querySelectorAll("button")].find((button) => button.textContent?.startsWith("배경"))!.click());
  const input = [...host.querySelectorAll<HTMLInputElement>('input[type="file"]')].find((item) => item.accept.includes("gif") === (kind === "background"))!;
  Object.defineProperty(input, "files", { value: [new File(["x"], "a.png", { type: "image/png" })], configurable: true });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
}

const addText = () => act(async () => [...host.querySelectorAll("button")].find((button) => button.textContent === "텍스트")!.click());

describe("이미지를 올리는 동안 편집하기", () => {
  it.each(["background", "layer"] as const)("%s 업로드가 끝나도 그사이 추가한 레이어를 지키고 결과를 넣어요", async (kind) => {
    await pickFile(kind);
    await addText();
    await act(async () => finishUpload());

    expect(current.image!.layers.map((layer) => layer.type)).toEqual(kind === "background" ? ["text"] : ["text", "image"]);
    expect(current.image!.background.dataUri).toBe(kind === "background" ? UPLOADED : null);
  });

  it("편집기를 닫으면 늦게 끝난 업로드를 적용하지 않아요", async () => {
    await pickFile("background");
    const { signal } = vi.mocked(fetch).mock.calls[0]![1]!;
    await act(async () => root.render(null));
    await act(async () => finishUpload());

    expect(signal?.aborted).toBe(true);
    expect(current).toBe(INITIAL);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });
});
