// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DEFAULT_GREETINGS, type GreetingLayer } from "@sirubot/utils/memberGreeting";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GreetingMessageMockup } from "./greeting-message-mockup";
import { LayerProperties } from "./layer-properties";

let host: HTMLDivElement;
let root: Root;
const render = (node: ReactNode) => act(async () => root.render(node));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const text: GreetingLayer = { id: "t", type: "text", x: 50, y: 50, size: 40, color: "#ffffff", bold: false, align: "center", text: "안녕하세요" };
const shape: GreetingLayer = { id: "s", type: "shape", shape: "rect", x: 50, y: 50, width: 100, height: 100, color: "#ffffff", opacity: 1 };

describe("저장하는 동안 편집 잠그기", () => {
  it.each([["정렬", text], ["도형 종류", shape], ["움직임 종류", text]] as const)("%s 버튼을 잠가요", async (label, layer) => {
    const radios = () => [...host.querySelectorAll<HTMLButtonElement>(`[role="radiogroup"][aria-label="${label}"] [role="radio"]`)];
    const props = { layer, onPatchLayer: vi.fn(), onCommit: vi.fn() };
    await render(<LayerProperties {...props} saving={false} />);
    expect(radios().length).toBeGreaterThan(1);
    expect(radios().some((radio) => radio.disabled)).toBe(false);

    await render(<LayerProperties {...props} saving />);
    expect(radios().every((radio) => radio.disabled)).toBe(true);
  });

  it("미리보기에서 쓰던 문구 입력창을 잠가요", async () => {
    const mockup = (disabled: boolean) => (
      <GreetingMessageMockup
        kind="welcome"
        config={DEFAULT_GREETINGS.welcome}
        guildName="테스트"
        defaultAccent="#ffdaff"
        cardSrc={null}
        avatarSrc={null}
        disabled={disabled}
        onTemplateChange={vi.fn()}
        onEditCard={vi.fn()}
      />
    );
    await render(mockup(false));
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="인사 문구 바꾸기"]')!.click());
    expect(host.querySelector("textarea")!.disabled).toBe(false);
    await render(mockup(true));
    expect(host.querySelector("textarea")!.disabled).toBe(true);
  });
});
