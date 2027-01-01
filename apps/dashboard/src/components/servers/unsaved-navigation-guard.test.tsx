// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SaveBar, SettingsPanelActive, SettingsPanelName } from "./settings-shared";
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
    await act(async () =>
      root.render(
        <>
          <UnsavedNavigationGuard />
          <SaveBar dirty saving={false} active onSave={async () => true} />
        </>,
      ),
    );

    await act(async () => requestGuardedNavigate("/playlists", fallback));
    expect(fallback).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("저장하지 않은 변경 사항");

    const discard = [...document.querySelectorAll("button")].find((button) => button.textContent === "저장하지 않고 이동")!;
    await act(async () => discard.click());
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
