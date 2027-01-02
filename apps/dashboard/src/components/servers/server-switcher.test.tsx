// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ServerSwitcher } from "./server-switcher";
import { SaveBar } from "./settings-shared";

const mocks = vi.hoisted(() => ({ push: vi.fn(), search: "tab=music" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
  useSearchParams: () => new URLSearchParams(mocks.search),
  usePathname: () => "/servers/a",
}));
vi.mock("next-auth/react", () => ({ useSession: () => ({ status: "authenticated" }) }));
vi.mock("@/hooks/use-session-redirect", () => ({ useSessionExpiredRedirect: () => vi.fn() }));
vi.mock("swr", () => ({ default: () => ({ data: { guilds: [
  { id: "a", name: "현재 서버", icon: null, isManageable: true, isInstalled: true },
  { id: "b", name: "다음 서버", icon: null, isManageable: true, isInstalled: true },
] }, isLoading: false }) }));

afterEach(() => { vi.unstubAllGlobals(); mocks.push.mockReset(); mocks.search = "tab=music"; });

describe("server switch confirmation", () => {
  it("requires an explicit discard and preserves the current tab destination", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => { root.render(<><ServerSwitcher guildId="a" guildName="현재 서버" icon={null} /><SaveBar dirty saving={false} active={false} onSave={() => {}} /></>); });
    const open = async () => {
      await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="현재 서버 서버 선택"]')!.click(); });
      await act(async () => { [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.endsWith("다음 서버"))!.click(); });
    };
    await open();
    expect(document.body.textContent).toContain("저장하지 않은 변경 사항");
    expect(document.body.textContent).toContain("서버를 바꾸기 전에 변경 사항을 저장할까요?");
    expect(mocks.push).not.toHaveBeenCalled();
    await act(async () => { [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "계속 편집")!.click(); });
    expect(mocks.push).not.toHaveBeenCalled();
    await open();
    const discard = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "저장하지 않고 이동")!;
    expect(discard.className).toContain("text-destructive");
    await act(async () => { discard.click(); });
    expect(mocks.push).toHaveBeenCalledWith("/servers/b?tab=music");
    await act(async () => { root.unmount(); });
    host.remove();
  });

  it("defaults to the home tab when no tab query param is present", async () => {
    mocks.search = "";
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => { root.render(<ServerSwitcher guildId="a" guildName="현재 서버" icon={null} />); });
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="현재 서버 서버 선택"]')!.click(); });
    expect(document.querySelector('[role="region"][aria-label="관리할 서버 목록"]')).not.toBeNull();
    await act(async () => { [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.endsWith("다음 서버"))!.click(); });
    expect(mocks.push).toHaveBeenCalledWith("/servers/b?tab=home");
    await act(async () => { root.unmount(); });
    host.remove();
  });

  it("supports Korean chosung search and saves before switching when requested", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const onSave = vi.fn(async () => true);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(
        <>
          <ServerSwitcher guildId="a" guildName="현재 서버" icon={null} />
          <SaveBar dirty saving={false} active={false} onSave={onSave} />
        </>,
      );
    });
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="현재 서버 서버 선택"]')!.click(); });
    const search = document.querySelector<HTMLInputElement>('input[aria-label="서버 검색"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(search, "ㄷㅇ");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const list = document.querySelector('[role="region"][aria-label="관리할 서버 목록"]')!;
    expect(list.textContent).toContain("다음 서버");
    expect(list.textContent).not.toContain("현재 서버");
    await act(async () => { [...list.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.endsWith("다음 서버"))!.click(); });
    const saveAndMove = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "저장하고 이동")!;
    await act(async () => { saveAndMove.click(); });
    expect(onSave).toHaveBeenCalledOnce();
    expect(mocks.push).toHaveBeenCalledWith("/servers/b?tab=music");
    await act(async () => { root.unmount(); });
    host.remove();
  });

  it("closes desktop popover when viewport shrinks below sm breakpoint", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    let isDesktop = true;
    vi.stubGlobal("matchMedia", () => ({ matches: isDesktop, addEventListener() {}, removeEventListener() {} }));
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => { root.render(<ServerSwitcher guildId="a" guildName="현재 서버" icon={null} />); });
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="현재 서버 서버 선택"]')!.click(); });
    expect(document.querySelector('[role="region"][aria-label="관리할 서버 목록"]')).not.toBeNull();
    isDesktop = false;
    await act(async () => { window.dispatchEvent(new Event("resize")); });
    expect(document.querySelector('[role="region"][aria-label="관리할 서버 목록"]')).toBeNull();
    await act(async () => { root.unmount(); });
    host.remove();
  });
});
