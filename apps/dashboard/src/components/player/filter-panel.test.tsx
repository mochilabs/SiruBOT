// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  EQ_BAND_FREQUENCIES_HZ,
  EQ_DB_MAX,
  EQ_DB_MIN,
  EQ_PRESET_MAX_PER_USER,
  EQ_PRESET_NAME_MAX_LENGTH,
  type UserEqPreset,
} from "@sirubot/utils/audioFilters";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";

import { FilterPanel } from "./filter-panel";
import type { VoiceContextResponse } from "./voice-context";

const toastMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
}));
const presetsState = vi.hoisted(() => ({
  data: { presets: [] as UserEqPreset[] },
  mutate: vi.fn(async () => undefined),
}));
const voiceState = vi.hoisted(() => ({
  data: {
    voice: {
      inVoice: true,
      voiceChannelName: "음악",
      botVoiceChannelName: "음악",
      canControl: true,
      canPlay: true,
    },
  } as VoiceContextResponse,
  mutate: vi.fn(async () => undefined),
}));

vi.mock("@/components/ui/toast", () => ({ useToast: () => toastMock }));
vi.mock("@/lib/swr", () => ({
  createApiFetcher: () => vi.fn(),
  useGuildResource: (_guildId: string, path: string) => {
    if (path === "/player/filter-presets") {
      return {
        data: presetsState.data,
        error: null,
        isLoading: false,
        mutate: presetsState.mutate,
      };
    }
    return {
      data: voiceState.data,
      error: null,
      isLoading: false,
      mutate: voiceState.mutate,
    };
  },
}));

const USER_PRESET_1: UserEqPreset = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "내 베이스",
  bands: [4, 3, 2, 0, 0, 0, 0, 0, 0, 0],
};

function makeState(
  filters?: LivePlayerState["filters"],
): LivePlayerState {
  return {
    guildId: "guild-1",
    playing: true,
    paused: false,
    volume: 100,
    repeatMode: "off",
    trackTitle: "테스트 곡",
    trackAuthor: "아티스트",
    artworkUrl: null,
    durationMs: 180_000,
    positionMs: 10_000,
    isStream: false,
    sourceName: null,
    requesterName: null,
    queueLength: 0,
    queue: [],
    updatedAt: Date.now(),
    ageMs: 0,
    stale: false,
    filters,
  };
}

let root: Root;
let host: HTMLDivElement;

async function renderPanel(
  state: LivePlayerState = makeState(),
  unavailable = false,
) {
  await act(async () => {
    root.render(
      <FilterPanel state={state} guildId="guild-1" unavailable={unavailable} />,
    );
  });
  if (!document.querySelector('[role="dialog"]')) {
    await act(async () => {
      host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click();
    });
  }
}

function findButton(label: string): HTMLButtonElement | undefined {
  return [...document.body.querySelectorAll("button")].find(
    (btn) => btn.textContent?.trim() === label,
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  toastMock.success.mockReset();
  toastMock.error.mockReset();
  presetsState.data = { presets: [USER_PRESET_1] };
  presetsState.mutate.mockReset();
  voiceState.data = {
    voice: {
      inVoice: true,
      voiceChannelName: "음악",
      botVoiceChannelName: "음악",
      canControl: true,
      canPlay: true,
    },
  };
  voiceState.mutate.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  host.remove();
  vi.unstubAllGlobals();
});

describe("FilterPanel", () => {
  it("renders 10 EQ sliders with a ±12 dB range and formatted labels", async () => {
    await renderPanel(
      makeState({
        toggles: [],
        eq: [3.5, -6, 0, 0, 0, 0, 0, 0, 0, 6],
        eqPreset: null,
      }),
    );

    const sliders = document.body.querySelectorAll<HTMLElement>('[role="slider"]');
    expect(sliders).toHaveLength(EQ_BAND_FREQUENCIES_HZ.length);
    expect(sliders[0].getAttribute("aria-valuemin")).toBe(String(EQ_DB_MIN));
    expect(sliders[0].getAttribute("aria-valuemax")).toBe(String(EQ_DB_MAX));
    expect(sliders[0].getAttribute("aria-label")).toBe("31 Hz");
    expect(sliders[9].getAttribute("aria-label")).toBe("16k Hz");

    expect(sliders[0].getAttribute("aria-valuetext")).toBe("+3.5 dB");
    expect(sliders[1].getAttribute("aria-valuetext")).toBe("-6.0 dB");
    expect(sliders[2].getAttribute("aria-valuetext")).toBe("0 dB");
    expect(sliders[9].getAttribute("aria-valuetext")).toBe("+6.0 dB");
  });

  it("sends only the last toggle state when toggles change in quick succession", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await renderPanel(
      makeState({ toggles: [], eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], eqPreset: null }),
    );

    for (const label of ["나이트코어", "베이퍼웨이브", "나이트코어"]) {
      await act(async () => {
        findButton(label)!.click();
      });
    }
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    const toggleCalls = fetchMock.mock.calls.filter(([, init]) => String(init?.body).includes("filter-toggles"));
    expect(toggleCalls).toHaveLength(1);
    expect(JSON.parse(String(toggleCalls[0][1].body))).toEqual({ action: "filter-toggles", toggles: ["nightcore"] });
  });

  it("sends normalized toggles and reset commands", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await renderPanel(
      makeState({
        toggles: ["nightcore"],
        eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        eqPreset: null,
      }),
    );

    const nightcoreBtn = findButton("나이트코어")!;
    const vaporwaveBtn = findButton("베이퍼웨이브")!;
    expect(nightcoreBtn.getAttribute("aria-pressed")).toBe("true");
    expect(vaporwaveBtn.getAttribute("aria-pressed")).toBe("false");

    await act(async () => {
      vaporwaveBtn.click();
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/servers/guild-1/player/command",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          action: "filter-toggles",
          toggles: ["vaporwave"],
        }),
      }),
    );

    const resetBtn = findButton("초기화")!;
    await act(async () => {
      resetBtn.click();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/servers/guild-1/player/command",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ action: "filter-reset" }),
      }),
    );
  });

  it("공간 음향 소리를 고르면 바로 켜고, 실패하면 이유를 보여 주고 되돌려요", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const off = { toggles: [], eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], eqPreset: null };
    await renderPanel(makeState(off));
    expect(findButton("아우라")!.getAttribute("aria-pressed")).toBe("false");

    await act(async () => findButton("아우라")!.click());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({
      action: "filter-spatial",
      spatial: { enabled: true, sound: "aura" },
    });
    expect(findButton("아우라")!.getAttribute("aria-pressed")).toBe("true");

    await renderPanel(makeState({ ...off, spatial: { enabled: true, sound: "aura", level: "normal" } }));
    expect(host.textContent).toContain("공간 음향 아우라");
    expect(findButton("초기화")!.disabled).toBe(false);

    fetchMock.mockResolvedValueOnce(Response.json({ error: "지금은 공간 음향을 쓸 수 없어요." }, { status: 503 }));
    await act(async () => findButton("강하게")!.click());
    expect(toastMock.error).toHaveBeenCalled();
    expect(findButton("강하게")!.getAttribute("aria-checked")).toBe("false");
    expect(findButton("보통")!.getAttribute("aria-checked")).toBe("true");
  });

  it("shows 수정됨 badge when a preset is edited via keyboard slider change", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await renderPanel(
      makeState({
        toggles: [],
        eq: [6, 6, 4.5, 2.5, 0, 0, 0, 0, 0, 0],
        eqPreset: { kind: "builtin", id: "bass", name: "베이스", modified: false },
      }),
    );

    expect(document.body.textContent).not.toContain("수정됨");

    vi.useFakeTimers();
    const firstSlider = document.body.querySelector<HTMLElement>('[role="slider"]')!;
    const press = (key: string) =>
      firstSlider.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    await act(async () => {
      firstSlider.focus();
      press("ArrowLeft");
      press("ArrowLeft");
      press("ArrowUp");
    });

    expect(document.body.textContent).toContain("수정됨");
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    vi.useRealTimers();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/servers/guild-1/player/command",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          action: "filter-eq",
          bands: [5.5, 6, 4.5, 2.5, 0, 0, 0, 0, 0, 0],
        }),
      }),
    );
  });

  it("paints every band a swipe passes over and sends once after release", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    await renderPanel(makeState({ toggles: [], eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], eqPreset: null }));

    const plot = document.body.querySelector<HTMLElement>('[data-band-index="0"]')!.parentElement!;
    const surface = plot.parentElement!;
    vi.spyOn(plot, "getBoundingClientRect").mockReturnValue(
      { left: 0, top: 0, width: 1000, height: 180, right: 1000, bottom: 180, x: 0, y: 0, toJSON() {} } as DOMRect,
    );
    surface.setPointerCapture = () => {};
    const pointer = (type: string, x: number, y: number) =>
      surface.dispatchEvent(
        new PointerEvent(type, { clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: "touch", bubbles: true }),
      );

    vi.useFakeTimers();
    await act(async () => {
      pointer("pointerdown", 50, 0);
      pointer("pointermove", 450, 0);
    });
    const sliders = document.body.querySelectorAll<HTMLElement>('[role="slider"]');
    expect([...sliders].slice(0, 6).map((s) => s.getAttribute("aria-valuenow"))).toEqual(["12", "12", "12", "12", "12", "0"]);
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => {
      pointer("pointerup", 450, 0);
      await vi.advanceTimersByTimeAsync(600);
    });
    vi.useRealTimers();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/servers/guild-1/player/command",
      expect.objectContaining({
        body: JSON.stringify({ action: "filter-eq", bands: [12, 12, 12, 12, 12, 0, 0, 0, 0, 0] }),
      }),
    );
  });

  it("summarizes the active filters on the trigger and opens the modal", async () => {
    await act(async () => {
      root.render(
        <FilterPanel
          state={makeState({
            toggles: ["nightcore"],
            eq: [6, 6, 4.5, 2.5, 0, 0, 0, 0, 0, 0],
            eqPreset: { kind: "builtin", id: "bass", name: "베이스", modified: false },
          })}
          guildId="guild-1"
        />,
      );
    });

    const trigger = host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
    expect(trigger.textContent).toContain("나이트코어, EQ 베이스");
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    await act(async () => {
      trigger.click();
    });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(document.querySelectorAll('[role="slider"]')).toHaveLength(EQ_BAND_FREQUENCIES_HZ.length);
  });

  it("hides overwrite and delete for builtin presets and allows saving as new", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        preset: {
          id: "22222222-2222-4222-8222-222222222222",
          name: "내 커스텀",
          bands: [6, 6, 4.5, 2.5, 0, 0, 0, 0, 0, 0],
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await renderPanel(
      makeState({
        toggles: [],
        eq: [6, 6, 4.5, 2.5, 0, 0, 0, 0, 0, 0],
        eqPreset: { kind: "builtin", id: "bass", name: "베이스", modified: false },
      }),
    );

    expect(findButton("덮어쓰기")).toBeUndefined();
    expect(findButton("지우기")).toBeUndefined();

    await act(async () => {
      findButton("새로 저장")?.click();
    });

    const input = document.body.querySelector<HTMLInputElement>('input[placeholder="예: 나만의 베이스"]')!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      setter?.call(input, "내 커스텀");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const form = document.body.querySelector("form")!;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/servers/guild-1/player/filter-presets",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          name: "내 커스텀",
          bands: [6, 6, 4.5, 2.5, 0, 0, 0, 0, 0, 0],
        }),
      }),
    );
    expect(presetsState.mutate).toHaveBeenCalledOnce();
  });

  it("supports overwriting and deleting a user preset", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await renderPanel(
      makeState({
        toggles: [],
        eq: [4, 3, 2, 0, 0, 0, 0, 0, 0, 0],
        eqPreset: {
          kind: "user",
          id: USER_PRESET_1.id,
          name: USER_PRESET_1.name,
          modified: true,
        },
      }),
    );

    await act(async () => {
      findButton("덮어쓰기")?.click();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/servers/guild-1/player/filter-presets",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          presetId: USER_PRESET_1.id,
          name: USER_PRESET_1.name,
          bands: [4, 3, 2, 0, 0, 0, 0, 0, 0, 0],
        }),
      }),
    );

    await act(async () => {
      findButton("지우기")?.click();
    });
    const confirmDelete = [...document.body.querySelectorAll("button")].filter(
      (btn) => btn.textContent?.trim() === "지우기",
    );
    await act(async () => {
      confirmDelete[confirmDelete.length - 1]?.click();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/servers/guild-1/player/filter-presets",
      expect.objectContaining({
        method: "DELETE",
        body: JSON.stringify({ presetId: USER_PRESET_1.id }),
      }),
    );
  });

  it("enforces 32-char name validation and 20-preset max limit", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await renderPanel(makeState());
    await act(async () => {
      findButton("새로 저장")?.click();
    });

    const input = document.body.querySelector<HTMLInputElement>('input[placeholder="예: 나만의 베이스"]')!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      setter?.call(input, "가".repeat(EQ_PRESET_NAME_MAX_LENGTH + 1));
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      host
        .querySelector("form")
        ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(document.body.textContent).toContain(`최대 ${EQ_PRESET_NAME_MAX_LENGTH}자`);
    expect(fetchMock).not.toHaveBeenCalled();

    presetsState.data = {
      presets: Array.from({ length: EQ_PRESET_MAX_PER_USER }, (_, i) => ({
        id: `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`,
        name: `프리셋 ${i + 1}`,
        bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      })),
    };
    await renderPanel(
      makeState({
        toggles: [],
        eq: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        eqPreset: {
          kind: "user",
          id: "11111111-1111-4111-8111-000000000000",
          name: "프리셋 1",
          modified: true,
        },
      }),
    );

    expect(findButton("새로 저장")?.disabled).toBe(true);
    expect(findButton("덮어쓰기")?.disabled).toBe(false);
    expect(document.body.textContent).toContain(`최대 ${EQ_PRESET_MAX_PER_USER}개`);
  });

  it("disables controls when user cannot control voice playback", async () => {
    voiceState.data = {
      voice: {
        inVoice: false,
        voiceChannelName: null,
        botVoiceChannelName: "음악",
        canControl: false,
        canPlay: false,
      },
    };
    await renderPanel(makeState());
    expect(findButton("나이트코어")?.disabled).toBe(true);
    expect(document.body.textContent).toContain("DJ 역할");
  });

  it("refreshes displayed bands, toggles, and preset from SSE updates", async () => {
    await renderPanel(
      makeState({
        toggles: [],
        eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        eqPreset: null,
      }),
    );
    expect(findButton("노래방")?.getAttribute("aria-pressed")).toBe("false");

    await renderPanel(
      makeState({
        toggles: ["karaoke"],
        eq: [2.5, 0, 0, 0, 0, 0, 0, 0, 0, -3],
        eqPreset: { kind: "builtin", id: "vocal", name: "보컬", modified: true },
      }),
    );
    expect(findButton("노래방")?.getAttribute("aria-pressed")).toBe("true");
    expect(document.body.textContent).toContain("+2.5 dB");
    expect(document.body.textContent).toContain("-3.0 dB");
    expect(document.body.textContent).toContain("수정됨");
  });
});
