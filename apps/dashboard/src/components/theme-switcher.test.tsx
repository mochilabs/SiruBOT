// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { domAnimation, LazyMotion } from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ThemeSwitcher } from "./theme-switcher";

const reducedMotionState = vi.hoisted(() => ({ value: false }));

vi.mock("framer-motion", async () => {
  const actual = await vi.importActual<typeof import("framer-motion")>("framer-motion");
  return {
    ...actual,
    useReducedMotion: () => reducedMotionState.value,
  };
});

describe("ThemeSwitcher", () => {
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

  const render = (theme: "light" | "dark") => {
    act(() => {
      root.render(
        <LazyMotion features={domAnimation}>
          <ThemeSwitcher theme={theme} />
        </LazyMotion>,
      );
    });
  };

  it("renders moon crescent mask, 8 sun rays, and 2 stars in SVG", () => {
    render("dark");
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelectorAll("line")).toHaveLength(8);
    expect(container.querySelectorAll("mask")).toHaveLength(1);
    expect(container.querySelectorAll("circle")).toHaveLength(4);
  });

  it("toggles cleanly between dark and light without remounting the svg", () => {
    render("dark");
    const svg = container.querySelector("svg");
    render("light");
    expect(container.querySelector("svg")).toBe(svg);
    render("dark");
    expect(container.querySelector("svg")).toBe(svg);
  });

  it("assigns distinct mask IDs when rendered multiple times", () => {
    act(() => {
      root.render(
        <LazyMotion features={domAnimation}>
          <ThemeSwitcher theme="dark" />
          <ThemeSwitcher theme="light" />
        </LazyMotion>,
      );
    });
    const masks = Array.from(container.querySelectorAll("mask"));
    expect(masks).toHaveLength(2);
    expect(masks[0]?.id).not.toBe(masks[1]?.id);
  });

  it("renders cleanly when reduced motion is preferred", () => {
    reducedMotionState.value = true;
    render("light");
    expect(container.querySelectorAll("svg")).toHaveLength(1);
  });
});
