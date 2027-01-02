// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { hasUnsavedSettings,SaveBar, SettingsPanelActive, SettingsPanelKey, SettingsPanelName } from "./settings-shared";
import { requestGuardedNavigate, UnsavedNavigationGuard } from "./unsaved-navigation-guard";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/servers/fixture" }));
const warning = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ toast: { warning } }));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  push.mockReset();
  warning.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

interface TabFixture {
  name: string;
  active: boolean;
  onSave: () => Promise<boolean>;
  blockedReason?: string;
}

async function saveAndLeave(tabs: TabFixture[]) {
  await act(async () =>
    root.render(
      <>
        <UnsavedNavigationGuard />
        <a href="/profile">프로필</a>
        {tabs.map(({ name, active, onSave, blockedReason }) => (
          <SettingsPanelActive.Provider key={name} value={active}>
            <SettingsPanelName.Provider value={name}>
              <SaveBar dirty saving={false} onSave={onSave} blockedReason={blockedReason} />
            </SettingsPanelName.Provider>
          </SettingsPanelActive.Provider>
        ))}
      </>,
    ),
  );
  await act(async () => host.querySelector("a")!.click());
  const save = [...document.querySelectorAll("button")].find((button) => button.textContent === "저장하고 이동")!;
  await act(async () => save.click());
}

type NavigateListener = (event: { navigationType: string; destination: { url: string }; preventDefault: () => void }) => void;

function stubNavigation() {
  const listeners = new Set<NavigateListener>();
  vi.stubGlobal("navigation", {
    addEventListener: (type: string, listener: NavigateListener) => { if (type === "navigate") listeners.add(listener); },
    removeEventListener: (type: string, listener: NavigateListener) => { if (type === "navigate") listeners.delete(listener); },
  });
  return {
    fire: (url: string) => {
      const event = { navigationType: "traverse", destination: { url }, preventDefault: vi.fn() };
      listeners.forEach((listener) => listener(event));
      return event;
    },
  };
}

const dirtyPanels = (dirty: boolean, onDiscardDrafts: () => void) => (
  <>
    <UnsavedNavigationGuard onDiscardDrafts={onDiscardDrafts} />
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
    <a href="/servers/fixture?tab=channels">채널</a>
    <SettingsPanelActive.Provider value>
      <SettingsPanelKey.Provider value="music">
        <SaveBar dirty={dirty} saving={false} onSave={async () => true} />
      </SettingsPanelKey.Provider>
    </SettingsPanelActive.Provider>
    <SettingsPanelActive.Provider value={false}>
      <SettingsPanelKey.Provider value="channels">
        <SaveBar dirty={dirty} saving={false} onSave={async () => true} />
      </SettingsPanelKey.Provider>
    </SettingsPanelActive.Provider>
  </>
);

describe("동일 페이지 탭 전환의 초안 폐기", () => {
  it("'저장하지 않고 이동'이 같은 페이지(?tab=) 링크에서는 폐기 핸들러를 올려 탭 초안을 실제로 없애요", async () => {
    window.history.replaceState(null, "", "/servers/fixture?tab=music");
    const discardedPanels = vi.fn();
    await act(async () => root.render(dirtyPanels(true, discardedPanels)));
    expect(hasUnsavedSettings()).toBe(true);

    await act(async () => host.querySelector<HTMLAnchorElement>('a[href="/servers/fixture?tab=channels"]')!.click());
    expect(document.body.textContent).toContain("저장하지 않은 변경 사항");

    const discard = [...document.querySelectorAll("button")].find((button) => button.textContent === "저장하지 않고 이동")!;
    await act(async () => discard.click());
    expect(discardedPanels).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledWith("/servers/fixture?tab=channels");

    await act(async () => root.render(dirtyPanels(false, discardedPanels)));
    expect(hasUnsavedSettings()).toBe(false);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("같은 페이지 탭으로의 popstate 돌아가기도 '저장하지 않고 이동'으로 초안을 없애요", async () => {
    window.history.replaceState(null, "", "/servers/fixture?tab=music");
    const discardedPanels = vi.fn();
    await act(async () => root.render(dirtyPanels(true, discardedPanels)));

    window.history.pushState(null, "", "/servers/fixture?tab=channels");
    await act(async () => { window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(`${window.location.pathname}${window.location.search}`).toBe("/servers/fixture?tab=music");

    const discard = [...document.querySelectorAll("button")].find((button) => button.textContent === "저장하지 않고 이동")!;
    await act(async () => discard.click());
    expect(discardedPanels).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledWith("/servers/fixture?tab=channels");
    await act(async () => root.render(dirtyPanels(false, discardedPanels)));
    expect(hasUnsavedSettings()).toBe(false);
  });
});

describe("Navigation API 뒤로·앞으로 탐사 차단", () => {
  it("dirty 상태의 traverse는 popstate 없이 가드에서 막고, 같은 주소와 해시 탐사는 통과시켜요", async () => {
    window.history.replaceState(null, "", "/servers/fixture?tab=music");
    const { fire } = stubNavigation();
    await act(async () =>
      root.render(
        <>
          <UnsavedNavigationGuard />
          <SaveBar dirty saving={false} active onSave={async () => true} />
        </>,
      ),
    );

    const sameUrl = await act(async () => fire(`${window.location.origin}/servers/fixture?tab=music`));
    expect(sameUrl.preventDefault).not.toHaveBeenCalled();
    const hashOnly = await act(async () => fire(`${window.location.origin}/servers/fixture?tab=music#section`));
    expect(hashOnly.preventDefault).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    const blocked = await act(async () => fire(`${window.location.origin}/servers/fixture?tab=channels`));
    expect(blocked.preventDefault).toHaveBeenCalledTimes(1);
    expect(`${window.location.pathname}${window.location.search}`).toBe("/servers/fixture?tab=music");
    expect(push).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("저장하지 않은 변경 사항");

    const discard = [...document.querySelectorAll("button")].find((button) => button.textContent === "저장하지 않고 이동")!;
    await act(async () => discard.click());
    expect(push).toHaveBeenCalledWith("/servers/fixture?tab=channels");
  });

  it("clean 상태의 traverse는 막지 않아요", async () => {
    const { fire } = stubNavigation();
    await act(async () => root.render(<UnsavedNavigationGuard />));

    const event = await act(async () => fire(`${window.location.origin}/profile`));
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe("저장하고 이동", () => {
  it("보이지 않는 탭의 변경 사항도 모두 저장한 뒤 이동해요", async () => {
    const visible = vi.fn(async () => true);
    const hidden = vi.fn(async () => true);
    await saveAndLeave([
      { name: "음악", active: true, onSave: visible },
      { name: "환영 메시지", active: false, onSave: hidden },
    ]);
    expect(visible).toHaveBeenCalledOnce();
    expect(hidden).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledWith("/profile");
  });

  it("하나라도 저장하지 못하면 이동하지 않아요", async () => {
    await saveAndLeave([
      { name: "음악", active: true, onSave: async () => true },
      { name: "환영 메시지", active: false, onSave: async () => false },
    ]);
    expect(push).not.toHaveBeenCalled();
  });

  it("저장할 수 없는 탭이 있으면 아무것도 저장하지 않고 탭 이름과 이유를 알려줘요", async () => {
    const other = vi.fn(async () => true);
    const blocked = vi.fn(async () => true);
    await saveAndLeave([
      { name: "음악", active: true, onSave: other },
      { name: "환영 메시지", active: false, onSave: blocked, blockedReason: "켜려면 채널을 골라 주세요." },
    ]);
    expect(other).not.toHaveBeenCalled();
    expect(blocked).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith("아직 저장할 수 없어요.", "환영 메시지: 켜려면 채널을 골라 주세요.");
  });
});

describe("SaveBar 노출", () => {
  it("탭이 가려지면 active를 직접 넘긴 저장 바도 숨겨요", async () => {
    await act(async () =>
      root.render(
        <SettingsPanelActive.Provider value={false}>
          <SaveBar dirty saving={false} active onSave={vi.fn()} />
        </SettingsPanelActive.Provider>,
      ),
    );
    expect(document.querySelector('[data-slot="settings-save-island"]')).toBeNull();
  });
});

describe("requestGuardedNavigate & popstate", () => {
  it("dirty 상태일 때 명령 팔레트 이동을 가드로 가로채요", async () => {
    const fallback = vi.fn();
    const discardedPanels = vi.fn();
    await act(async () =>
      root.render(
        <>
          <UnsavedNavigationGuard onDiscardDrafts={discardedPanels} />
          <SaveBar dirty saving={false} active onSave={async () => true} />
        </>,
      ),
    );

    await act(async () => requestGuardedNavigate("/playlists", fallback));
    expect(fallback).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("저장하지 않은 변경 사항");

    const discard = [...document.querySelectorAll("button")].find((button) => button.textContent === "저장하지 않고 이동")!;
    await act(async () => discard.click());
    expect(discardedPanels).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/playlists");
  });

  it("clean 상태일 때 requestGuardedNavigate는 바로 fallback을 호출해요", async () => {
    const fallback = vi.fn();
    await act(async () => root.render(<UnsavedNavigationGuard />));

    await act(async () => requestGuardedNavigate("/playlists", fallback));
    expect(fallback).toHaveBeenCalledWith("/playlists");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("dirty 상태에서 뒤로 가기(popstate) 시 주소를 복원하고 확인 창을 열어요", async () => {
    window.history.replaceState(null, "", "/servers/fixture?tab=music");
    await act(async () =>
      root.render(
        <>
          <UnsavedNavigationGuard />
          <SaveBar dirty saving={false} active onSave={async () => true} />
        </>,
      ),
    );

    window.history.pushState(null, "", "/servers/fixture?tab=home");
    await act(async () => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(`${window.location.pathname}${window.location.search}`).toBe("/servers/fixture?tab=music");
    expect(document.body.textContent).toContain("저장하지 않은 변경 사항");

    const discard = [...document.querySelectorAll("button")].find((button) => button.textContent === "저장하지 않고 이동")!;
    await act(async () => discard.click());
    expect(push).toHaveBeenCalledWith("/servers/fixture?tab=home");
  });
});
