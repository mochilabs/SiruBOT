// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { domAnimation, LazyMotion } from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FavoriteHeart } from "./favorite-heart";

const reducedMotionState = vi.hoisted(() => ({ value: false }));

vi.mock("framer-motion", async () => {
  const actual = await vi.importActual<typeof import("framer-motion")>("framer-motion");
  return {
    ...actual,
    useReducedMotion: () => reducedMotionState.value,
  };
});

describe("FavoriteHeart", () => {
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
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
  });

  const render = (filled: boolean, burstKey: number) => {
    act(() => {
      root.render(
        <LazyMotion features={domAnimation}>
          <FavoriteHeart filled={filled} burstKey={burstKey} />
        </LazyMotion>,
      );
    });
  };

  it("renders only the heart when idle", () => {
    render(false, 0);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelector("path")?.getAttribute("fill")).toBe("none");
    expect(container.querySelectorAll("span > span")).toHaveLength(0);

    render(true, 0);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelector("path")?.getAttribute("fill")).toBe("currentColor");
    expect(container.querySelectorAll("span > span")).toHaveLength(0);
  });

  it("renders the morphing path and burst particles when triggered", () => {
    render(true, 1);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelector("path")?.getAttribute("fill")).toBe("currentColor");
    expect(container.querySelectorAll("span > span")).toHaveLength(6);
  });

  it("cancels the note burst when unfavorited mid-flight", () => {
    render(true, 1);
    expect(container.querySelectorAll("span > span")).toHaveLength(6);

    render(false, 1);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelector("path")?.getAttribute("fill")).toBe("none");
    expect(container.querySelectorAll("span > span")).toHaveLength(0);
  });

  it("still plays when burstKey increments before filled settles", () => {
    render(false, 0);
    render(false, 1);
    expect(container.querySelectorAll("span > span")).toHaveLength(6);
    expect(container.querySelector("path")?.getAttribute("fill")).toBe("currentColor");

    render(true, 1);
    expect(container.querySelectorAll("span > span")).toHaveLength(6);
  });

  it("skips burst animation when reduced motion is preferred", () => {
    reducedMotionState.value = true;
    render(true, 1);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelectorAll("span > span")).toHaveLength(0);
  });
});
