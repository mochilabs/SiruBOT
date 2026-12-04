// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { domAnimation, LazyMotion } from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type SubmitIconState, SubmitStateIcon } from "./form-icons";

const reducedMotionState = vi.hoisted(() => ({ value: false }));

vi.mock("framer-motion", async () => {
  const actual = await vi.importActual<typeof import("framer-motion")>("framer-motion");
  return { ...actual, useReducedMotion: () => reducedMotionState.value };
});

describe("SubmitStateIcon", () => {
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

  const render = (state: SubmitIconState) => {
    act(() => {
      root.render(
        <LazyMotion features={domAnimation}>
          <SubmitStateIcon state={state} />
        </LazyMotion>,
      );
    });
  };

  const checkPath = () => container.querySelector('path[d="M20 6 9 17l-5-5"]');
  const spinner = () => container.querySelector('path[d^="M21 12a9"]')?.parentElement;
  const saveShape = () => container.querySelector('path[d^="M15.2 3"]')?.parentElement;

  it("renders a single decorative svg", () => {
    render("idle");
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("shows the save shape and hides the spinner on the first render of idle", () => {
    render("idle");
    expect(saveShape()?.getAttribute("opacity")).not.toBe("0");
    expect(spinner()?.getAttribute("opacity")).toBe("0");
    expect(checkPath()?.getAttribute("stroke-dasharray")).toBe("0 1");
  });

  it("shows the spinner while loading", () => {
    render("loading");
    expect(spinner()?.getAttribute("opacity")).not.toBe("0");
  });

  it("renders the settled success state without animating the first render", () => {
    render("success");
    expect(checkPath()?.getAttribute("stroke-dasharray")).toBe("1 1");
  });

  it("keeps the spinner still under reduced motion", () => {
    reducedMotionState.value = true;
    render("loading");
    expect(spinner()?.getAttribute("style")).not.toContain("rotate(360deg)");
  });
});
