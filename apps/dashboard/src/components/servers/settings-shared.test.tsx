// @vitest-environment happy-dom
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FeatureSwitcherProvider, useFeatureSwitcher } from "./feature-switcher";
import { getInstantSavesInFlight, hasUnsavedActiveSettings, hasUnsavedSettings, PanelHeader, saveActiveSettings, SaveBar, SettingsPanelActive, trackInstantSave } from "./settings-shared";

vi.mock("next/navigation", () => ({ usePathname: () => "/servers/fixture" }));

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("floating save actions", () => {
  it("deduplicates pending saves and restores heading focus when its actions disappear", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    let resolve!: () => void;
    const onSave = vi.fn(() => new Promise<void>((done) => { resolve = done; }));
    const render = (dirty: boolean) => <section><h2>설정 패널</h2><SaveBar dirty={dirty} saving={false} onSave={onSave} /></section>;
    await act(async () => { root.render(render(true)); });
    const save = document.querySelector<HTMLButtonElement>('[data-slot="settings-save-island"] button')!;
    save.focus();
    await act(async () => { save.click(); save.click(); });
    expect(onSave).toHaveBeenCalledOnce();
    expect(save.disabled).toBe(true);
    await act(async () => { resolve(); });
    await act(async () => { root.render(render(false)); });
    expect(document.activeElement?.textContent).toBe("설정 패널");
    expect(document.querySelector('[data-slot="settings-save-island"]')).toBeNull();
    await act(async () => { root.unmount(); });
    host.remove();
  });
  it("keeps the panel layout untouched when the island appears (no inline height reservation)", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      top: 0, left: 0, right: 760, bottom: 82, width: 760, height: 82, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const onSave = vi.fn();
    const render = (dirty: boolean) => <section><h2>설정 패널</h2><SaveBar dirty={dirty} saving={false} active onSave={onSave} /></section>;
    await act(async () => { root.render(render(false)); });
    const anchor = document.querySelector('[data-slot="settings-save-island-anchor"]');
    expect(anchor).not.toBeNull();
    expect(anchor!.getAttribute("style")).toBeNull();
    await act(async () => { root.render(render(true)); });
    expect(document.querySelector('[data-slot="settings-save-island"]')).not.toBeNull();
    expect(anchor!.getAttribute("style")).toBeNull();
    await act(async () => { root.unmount(); });
    host.remove();
  });
  it("hides clean forms and keeps inactive drafts registered without exposing their actions", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const onSave = vi.fn();
    await act(async () => { root.render(<SaveBar dirty={false} saving={false} onSave={onSave} />); });
    expect(document.querySelector('[data-slot="settings-save-island"]')).toBeNull();
    await act(async () => { root.render(<SaveBar dirty saving={false} active={false} onSave={onSave} />); });
    expect(hasUnsavedSettings()).toBe(true);
    expect(hasUnsavedActiveSettings()).toBe(false);
    expect(document.querySelector('[data-slot="settings-save-island"]')).toBeNull();
    await act(async () => { root.render(<SaveBar dirty saving={false} active onSave={onSave} />); });
    expect(hasUnsavedActiveSettings()).toBe(true);
    const bar = document.querySelector('[data-slot="settings-save-island"]')!;
    expect(host.contains(bar)).toBe(false);
    await act(async () => { bar.querySelector<HTMLButtonElement>("button")!.click(); });
    expect(onSave).toHaveBeenCalledOnce();
    await act(async () => { root.unmount(); });
    expect(hasUnsavedSettings()).toBe(false);
    host.remove();
  });

  it("saveActiveSettings reports success from the panel save result without waiting on dirty state", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const onSave = vi.fn(async () => false);
    await act(async () => { root.render(<SaveBar dirty saving={false} active onSave={onSave} />); });
    expect(await saveActiveSettings()).toBe(false);
    const okSave = vi.fn(async () => true);
    await act(async () => { root.render(<SaveBar dirty saving={false} active onSave={okSave} />); });
    expect(await saveActiveSettings()).toBe(true);
    await act(async () => { root.unmount(); });
    host.remove();
  });

  it("blockedReason replaces the message, locks the save button and makes saveActiveSettings fail", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const onSave = vi.fn(async () => true);
    await act(async () => { root.render(<SaveBar dirty saving={false} active blockedReason="켜려면 채널을 골라 주세요" onSave={onSave} />); });
    const island = document.querySelector('[data-slot="settings-save-island"]')!;
    expect(island.textContent).toContain("켜려면 채널을 골라 주세요");
    expect(island.textContent).not.toContain("저장하지 않은 변경 사항");
    expect(island.querySelector<HTMLButtonElement>("button:last-of-type")!.disabled).toBe(true);
    expect(await saveActiveSettings()).toBe(false);
    expect(onSave).not.toHaveBeenCalled();
    await act(async () => { root.render(<SaveBar dirty saving={false} active onSave={onSave} />); });
    expect(await saveActiveSettings()).toBe(true);
    expect(onSave).toHaveBeenCalledOnce();
    await act(async () => { root.unmount(); });
    host.remove();
  });

  it("disables saving and makes saveActiveSettings fail while an instant save is in flight", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const onSave = vi.fn(async () => true);
    await act(async () => { root.render(<SaveBar dirty saving={false} active onSave={onSave} />); });
    let resolveInstant!: () => void;
    const instant = new Promise<void>((done) => { resolveInstant = done; });
    await act(async () => { void trackInstantSave(instant); });
    const saveButton = document.querySelector<HTMLButtonElement>('[data-slot="settings-save-island"] button:last-of-type')!;
    expect(saveButton.disabled).toBe(true);
    expect(await saveActiveSettings()).toBe(false);
    expect(onSave).not.toHaveBeenCalled();
    await act(async () => { resolveInstant(); await instant; });
    expect(saveButton.disabled).toBe(false);
    expect(await saveActiveSettings()).toBe(true);
    expect(onSave).toHaveBeenCalledOnce();
    await act(async () => { root.unmount(); });
    host.remove();
  });
});

describe("trackInstantSave", () => {
  it("warns before unload only while an instant save is in flight, without touching the unsaved-draft state", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    let resolve!: (value: string) => void;
    const pending = new Promise<string>((done) => { resolve = done; });
    const tracked = trackInstantSave(pending);
    expect(tracked).toBe(pending);
    expect(getInstantSavesInFlight()).toBe(1);
    expect(hasUnsavedSettings()).toBe(false);
    expect(add).toHaveBeenCalledWith("beforeunload", expect.any(Function));
    const handler = add.mock.calls.find(([type]) => type === "beforeunload")![1] as (event: BeforeUnloadEvent) => void;
    const event = new Event("beforeunload", { cancelable: true });
    handler(event as BeforeUnloadEvent);
    expect(event.defaultPrevented).toBe(true);
    resolve("ok");
    await tracked;
    await Promise.resolve();
    expect(getInstantSavesInFlight()).toBe(0);
    expect(remove).toHaveBeenCalledWith("beforeunload", handler);
  });

  it("releases the counter when the save rejects", async () => {
    const failing = Promise.reject(new Error("실패"));
    await expect(trackInstantSave(failing)).rejects.toThrow("실패");
    await Promise.resolve();
    expect(getInstantSavesInFlight()).toBe(0);
  });
});

describe("PanelHeader sticky mobile title bar", () => {
  function setupObserverMock() {
    let callback: IntersectionObserverCallback | null = null;
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: IntersectionObserverCallback) {
          callback = cb;
        }
        observe = observe;
        disconnect = disconnect;
        unobserve() {}
      },
    );
    return {
      observe,
      disconnect,
      trigger(isIntersecting: boolean, top: number, height = 48) {
        callback?.(
          [{ isIntersecting, boundingClientRect: { top, width: 320, height } } as unknown as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
      },
    };
  }

  it("renders a compact Portal bar below lg when scrolled past on a feature screen, without server name", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const io = setupObserverMock();
    const backToList = vi.fn();
    let switcherOpen = false;
    function OpenObserver() {
      const switcher = useFeatureSwitcher();
      useEffect(() => {
        switcherOpen = Boolean(switcher?.open);
      });
      return null;
    }

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(
        <FeatureSwitcherProvider backToList={backToList} guild={{ id: "g1", name: "테스트 서버", icon: null }}>
          <OpenObserver />
          <SettingsPanelActive.Provider value={true}>
            <PanelHeader icon={<span data-testid="feature-icon" />} title="스타보드" description="반응이 모인 메시지를 올려요." />
          </SettingsPanelActive.Provider>
        </FeatureSwitcherProvider>,
      );
    });

    expect(io.observe).toHaveBeenCalledOnce();
    expect(document.querySelector('[data-slot="sticky-mobile-title-bar"]')).toBeNull();

    await act(async () => {
      io.trigger(false, -20);
    });

    const bar = document.querySelector('[data-slot="sticky-mobile-title-bar"]');
    expect(bar).not.toBeNull();
    expect(host.contains(bar)).toBe(false);
    expect(bar!.className).toContain("lg:hidden");
    expect(bar!.className).toContain("top-(--navbar-h)");
    expect(bar!.className).toContain("bg-background");
    expect(bar!.className).toContain("border-b");
    expect(bar!.textContent).toContain("스타보드");
    expect(bar!.textContent).not.toContain("테스트 서버");
    expect(bar!.querySelector('[data-testid="feature-icon"]')).not.toBeNull();

    const backButton = bar!.querySelector<HTMLButtonElement>('button[aria-label="기능 목록으로 돌아가기"]');
    const titleButton = bar!.querySelector<HTMLButtonElement>('button[aria-label="기능 바꾸기, 현재 스타보드"]');
    expect(backButton).not.toBeNull();
    expect(titleButton).not.toBeNull();

    await act(async () => { backButton!.click(); });
    expect(backToList).toHaveBeenCalledOnce();

    await act(async () => { titleButton!.click(); });
    expect(switcherOpen).toBe(true);

    await act(async () => {
      io.trigger(true, 80);
    });
    expect(document.querySelector('[data-slot="sticky-mobile-title-bar"]')).toBeNull();

    await act(async () => { root.unmount(); });
    host.remove();
  });

  it("does not observe or render on the home tab (no backToList) or when panel is inactive", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const io = setupObserverMock();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(
        <FeatureSwitcherProvider guild={{ id: "g1", name: "테스트 서버", icon: null }}>
          <SettingsPanelActive.Provider value={true}>
            <PanelHeader icon={<span />} title="기능 목록" description="설명" />
          </SettingsPanelActive.Provider>
        </FeatureSwitcherProvider>,
      );
    });
    expect(io.observe).not.toHaveBeenCalled();
    expect(document.querySelector('[data-slot="sticky-mobile-title-bar"]')).toBeNull();

    await act(async () => {
      root.render(
        <FeatureSwitcherProvider backToList={() => {}} guild={{ id: "g1", name: "테스트 서버", icon: null }}>
          <SettingsPanelActive.Provider value={false}>
            <PanelHeader icon={<span />} title="스타보드" description="설명" />
          </SettingsPanelActive.Provider>
        </FeatureSwitcherProvider>,
      );
    });
    expect(io.observe).not.toHaveBeenCalled();
    expect(document.querySelector('[data-slot="sticky-mobile-title-bar"]')).toBeNull();

    await act(async () => { root.unmount(); });
    host.remove();
  });
});
