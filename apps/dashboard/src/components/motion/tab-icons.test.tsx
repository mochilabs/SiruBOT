// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { domAnimation, LazyMotion } from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ActivityPulseIcon, GridTilesIcon } from "./tab-icons";

const reducedMotionState = vi.hoisted(() => ({ value: false }));

vi.mock("framer-motion", async () => {
  const actual = await vi.importActual<typeof import("framer-motion")>("framer-motion");
  return { ...actual, useReducedMotion: () => reducedMotionState.value };
});

describe("tab icons", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    reducedMotionState.value = false;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  const render = (active: boolean, Icon = ActivityPulseIcon) => {
    act(() => {
      root.render(
        <LazyMotion features={domAnimation}>
          <Icon active={active} />
        </LazyMotion>,
      );
    });
  };

  const dash = () => container.querySelector("path")?.getAttribute("stroke-dasharray");

  it("renders a decorative svg with a heavier stroke only when active", () => {
    render(false);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("stroke-width")).toBe("2");

    render(true);
    expect(container.querySelector("svg")?.getAttribute("stroke-width")).toBe("2.4");
  });

  it("does not restart the draw on first render, even when already active", () => {
    render(true);
    expect(dash()).toBe("1 1");
  });

  it("starts the draw from zero when the tab turns active", () => {
    render(false);
    render(true);
    expect(dash()).toBe("0 1");
  });

  it("does not replay when an active tab stays active", () => {
    render(true);
    render(true);
    expect(dash()).toBe("1 1");
  });

  it("jumps to the final state under reduced motion", () => {
    reducedMotionState.value = true;
    render(false);
    render(true);
    expect(dash()).toBe("1 1");
  });

  it("renders every tile of the grid icon", () => {
    render(true, GridTilesIcon);
    expect(container.querySelectorAll("rect")).toHaveLength(4);
  });
});
