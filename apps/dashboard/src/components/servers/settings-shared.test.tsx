// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { registerDirtySaveBar, type SaveOutcome } from "./settings-dirty-store";
import { getInstantSavesInFlight, hasUnsavedActiveSettings, hasUnsavedSettings, registerSettingsDiscardHandler, SaveBar, saveDirtySettings, trackInstantSave } from "./settings-shared";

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
    expect(anchor!.children.length).toBe(0);
    await act(async () => { root.unmount(); });
    host.remove();
  });
  it("reactively shows the discard button when a discard handler registers after mount", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => { root.render(<SaveBar dirty saving={false} active onSave={vi.fn()} />); });
    expect(document.querySelector('[data-slot="settings-save-island"]')?.textContent).not.toContain("취소");
    const discard = vi.fn();
    let unregister!: () => void;
    await act(async () => { unregister = registerSettingsDiscardHandler(discard); });
    const cancel = [...document.querySelectorAll<HTMLButtonElement>('[data-slot="settings-save-island"] button')].find((button) => button.textContent === "취소");
    expect(cancel).toBeDefined();
    await act(async () => { cancel!.click(); });
    expect(discard).toHaveBeenCalledOnce();
    await act(async () => { unregister(); });
    expect(document.querySelector('[data-slot="settings-save-island"]')?.textContent).not.toContain("취소");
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

  it("saveDirtySettings reports success from the panel save result without waiting on dirty state", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const onSave = vi.fn(async () => false);
    await act(async () => { root.render(<SaveBar dirty saving={false} active onSave={onSave} />); });
    expect((await saveDirtySettings("active")).saved).toBe(false);
    const okSave = vi.fn(async () => true);
    await act(async () => { root.render(<SaveBar dirty saving={false} active onSave={okSave} />); });
    expect((await saveDirtySettings("active")).saved).toBe(true);
    await act(async () => { root.unmount(); });
    host.remove();
  });

  it("blockedReason keeps the bar message, explains itself in a dialog on save and makes saveDirtySettings fail", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const onSave = vi.fn(async () => true);
    await act(async () => { root.render(<SaveBar dirty saving={false} active blockedReason="켜려면 채널을 골라 주세요" onSave={onSave} />); });
    const island = document.querySelector('[data-slot="settings-save-island"]')!;
    expect(island.textContent).toContain("저장하지 않은 변경 사항이 있어요.");
    expect(island.textContent).not.toContain("켜려면 채널을 골라 주세요");
    await act(async () => { island.querySelector<HTMLButtonElement>("button:last-of-type")!.click(); });
    expect(onSave).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("켜려면 채널을 골라 주세요");
    expect((await saveDirtySettings("active")).saved).toBe(false);
    expect(onSave).not.toHaveBeenCalled();
    await act(async () => { root.render(<SaveBar dirty saving={false} active onSave={onSave} />); });
    expect((await saveDirtySettings("active")).saved).toBe(true);
    expect(onSave).toHaveBeenCalledOnce();
    await act(async () => { root.unmount(); });
    host.remove();
  });

  it("disables saving and makes saveDirtySettings fail while an instant save is in flight", async () => {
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
    expect((await saveDirtySettings("active")).saved).toBe(false);
    expect(onSave).not.toHaveBeenCalled();
    await act(async () => { resolveInstant(); await instant; });
    expect(saveButton.disabled).toBe(false);
    expect((await saveDirtySettings("active")).saved).toBe(true);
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

  it("on mobile renders the save row inside the dock slot with 44px buttons", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 767px)",
      addEventListener() {},
      removeEventListener() {},
    }));
    const slot = document.createElement("div");
    slot.id = "dock-save-slot";
    document.body.append(slot);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => { root.render(<SaveBar dirty saving={false} active onSave={vi.fn()} onDiscard={vi.fn()} />); });
    const row = document.querySelector('[data-slot="settings-save-island"]')!;
    expect(slot.contains(row)).toBe(true);
    expect(row.hasAttribute("data-docked")).toBe(true);
    expect(row.querySelector("p")!.className).toContain("text-sm");
    for (const button of row.querySelectorAll("button")) expect(button.className).toContain("h-11");
    await act(async () => { root.unmount(); });
    host.remove();
    slot.remove();
  });
});

describe("saveDirtySettings dirty-clear subscription", () => {
  it("finishes without the fallback timeout when the save clears its dirty entry", async () => {
    let release!: () => void;
    const save = () => new Promise<void>((done) => { release = done; });
    const register = (dirty: boolean) => registerDirtySaveBar("dirty-clear-watch", { dirty, active: true, save });
    let unregister = register(true);
    expect(hasUnsavedActiveSettings()).toBe(true);

    vi.useFakeTimers();
    try {
      let outcome: SaveOutcome | undefined;
      void saveDirtySettings("active").then((value) => { outcome = value; });
      release();
      await Promise.resolve();
      await Promise.resolve();
      unregister();
      unregister = register(false);
      for (let step = 0; step < 20 && !outcome; step += 1) await Promise.resolve();
      expect(outcome?.saved).toBe(true);
      expect(hasUnsavedActiveSettings()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
    unregister();
    expect(hasUnsavedActiveSettings()).toBe(false);
  });
});
