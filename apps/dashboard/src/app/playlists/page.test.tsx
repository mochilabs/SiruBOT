// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PlaylistsPage from "./page";

const mocks = vi.hoisted(() => ({ selectedValid: false, setActive: vi.fn() }));

vi.mock("@/hooks/use-playlists", () => ({
  usePlaylists: () => ({
    status: "authenticated",
    playlists: [{ id: "p1", name: "하나" }],
    activePlaylistId: "p1",
    selectedValid: mocks.selectedValid,
    setActivePlaylistId: mocks.setActive,
    listLoading: false,
    stats: { count: 0, duration: 0 },
    mutateList: vi.fn(),
    mutateDetail: vi.fn(),
  }),
}));
vi.mock("./loading", () => ({ default: () => <p>로딩</p> }));
vi.mock("@/components/playlists/playlist-sidebar", () => ({ PlaylistSidebar: () => <p>사이드바</p> }));
vi.mock("@/components/playlists/playlist-detail", () => ({ PlaylistDetail: () => <p>상세</p> }));
vi.mock("@/components/playlists/playlist-form-modal", () => ({ PlaylistFormModal: () => null }));
vi.mock("@/components/playlists/import-playlist-modal", () => ({ ImportPlaylistModal: () => null }));
vi.mock("@/components/playlists/add-track-modal", () => ({ AddTrackModal: () => null }));
vi.mock("@/components/playlists/confirm-delete-modal", () => ({ ConfirmDeleteModal: () => null }));

let root: Root;
let element: HTMLDivElement;
const render = async () => { await act(async () => { root.render(<PlaylistsPage />); }); };
const panes = () => ({
  list: element.querySelector('aside[aria-label="플레이리스트 목록"]'),
  detail: element.querySelector('aside[aria-label="플레이리스트 목록"] + div'),
});

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mocks.setActive.mockReset();
  element = document.createElement("div");
  document.body.append(element);
  root = createRoot(element);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  element.remove();
  vi.unstubAllGlobals();
});

describe("playlists page compact view", () => {
  it("shows only the list below expanded when ?id is absent", async () => {
    mocks.selectedValid = false;
    await render();
    const { list, detail } = panes();
    expect(detail?.className).toContain("max-expanded:hidden");
    expect(list?.className).not.toContain("max-expanded:hidden");
  });

  it("shows only the detail below expanded when ?id selects a playlist", async () => {
    mocks.selectedValid = true;
    await render();
    const { list, detail } = panes();
    expect(list?.className).toContain("max-expanded:hidden");
    expect(detail?.className).not.toContain("max-expanded:hidden");
  });

  it("clears the selection with the back button", async () => {
    mocks.selectedValid = true;
    await render();
    const back = element.querySelector<HTMLButtonElement>('button[aria-label="플레이리스트 목록으로"]');
    expect(back?.className).toContain("expanded:hidden");
    await act(async () => { back?.click(); });
    expect(mocks.setActive).toHaveBeenCalledWith(null);
  });
});
