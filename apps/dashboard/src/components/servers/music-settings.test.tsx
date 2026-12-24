// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GUILD_SETTINGS_DEFAULTS, type GuildSettings } from "@/lib/schemas";

const mocks = vi.hoisted(() => ({ patch: vi.fn(), commitExternal: vi.fn(), restoreExternal: vi.fn(), save: vi.fn(), panelChannelId: null as string | null }));
vi.mock("@/hooks/use-guild-settings", () => ({
  useSettingsForm: (_guildId: string, map: (settings: GuildSettings) => unknown) => {
    const mapped = map({ ...GUILD_SETTINGS_DEFAULTS, crossfadeEnabled: false, related: false });
    return {
      form: mapped, baseline: mapped,
      isLoading: false, error: null, saving: false, dirty: false,
      patch: mocks.patch, commitExternal: mocks.commitExternal, restoreExternal: mocks.restoreExternal, submit: vi.fn(), reload: vi.fn(),
    };
  },
  useGuildSettings: () => ({ save: mocks.save, settings: { panelChannelId: mocks.panelChannelId } }),
}));
vi.mock("@/lib/notify", () => ({ notifyUndoable: vi.fn(), notifySaved: vi.fn(), notifyApiError: vi.fn() }));
vi.mock("./mixer-info", () => ({ MixerInfoTip: () => null }));
vi.mock("./settings-shared", async () => ({
  FeaturePageFrame: ({ header, children }: { header: React.ReactNode; children: React.ReactNode }) => <div>{header}{children}</div>,
  InfoBox: () => null,
  PanelError: () => null, PanelLoading: () => null, SaveBar: () => null,
  PanelHeader: ({ title }: { title: string }) => <h2>{title}</h2>,
  PanelDescription: (await import("react")).createContext<string | undefined>(undefined),
  trackInstantSave: <T,>(promise: Promise<T>) => promise,
  getInstantSavesInFlight: () => 0,
  useInstantSavesInFlight: () => 0,
}));

import { MusicSettings } from "./music-settings";

afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); mocks.panelChannelId = null; });

async function mount(panelLyricsEnabled = true) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => { root.render(<MusicSettings guildId="fixture" panelLyricsEnabled={panelLyricsEnabled} />); });
  return { host, cleanup: async () => { await act(async () => { root.unmount(); }); host.remove(); } };
}

describe("음악 설정 화면", () => {
  it("꺼짐 상태에서는 조절기를 숨기고 자동 믹스를 고르면 크로스페이드와 함께 초안에 담아요", async () => {
    const { host, cleanup } = await mount();
    try {
      expect(host.querySelector('[aria-label="겹치기 길이"]')).toBeNull();
      const auto = Array.from(host.querySelectorAll<HTMLElement>('[aria-label="곡 전환 방식"] [role="radio"]')).find((el) => el.textContent === "자동 믹스");
      expect(auto).toBeDefined();
      await act(async () => { auto?.click(); });
      expect(mocks.patch).toHaveBeenCalledWith({ automixEnabled: true, crossfadeEnabled: true });
    } finally { await cleanup(); }
  });

  it("추천곡 스위치는 초안이 아니라 바로 저장해요", async () => {
    mocks.save.mockResolvedValue({});
    const { host, cleanup } = await mount();
    try {
      const toggle = host.querySelector<HTMLElement>('[role="switch"][aria-label="추천곡 자동 재생"]');
      await act(async () => { toggle?.click(); });
      expect(mocks.commitExternal).toHaveBeenCalledWith({ related: true });
      expect(mocks.save).toHaveBeenCalledWith({ related: true });
      expect(mocks.patch).not.toHaveBeenCalled();
    } finally { await cleanup(); }
  });

  it("고정 패널 가사는 봇에서 켰고 고정 패널이 있을 때만 보이고 바로 저장해요", async () => {
    const find = (host: HTMLElement) => host.querySelector<HTMLElement>('[role="switch"][aria-label="고정 패널 실시간 가사"]');
    const without = await mount();
    expect(find(without.host)).toBeNull();
    await without.cleanup();

    mocks.panelChannelId = "123456789012345678";
    const off = await mount(false);
    expect(find(off.host)).toBeNull();
    await off.cleanup();

    mocks.save.mockResolvedValue({});
    const { host, cleanup } = await mount();
    try {
      await act(async () => { find(host)?.click(); });
      expect(mocks.save).toHaveBeenCalledWith({ panelLyrics: false });
    } finally { await cleanup(); }
  });
});
