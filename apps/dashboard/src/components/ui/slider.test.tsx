// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RangeSlider, Slider } from "./slider";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
  vi.unstubAllGlobals();
});

const render = (node: ReactNode) => act(async () => { root.render(node); });
const key = (el: Element, type: "keydown" | "keyup", init: KeyboardEventInit) =>
  act(async () => { el.dispatchEvent(new KeyboardEvent(type, { bubbles: true, ...init })); });
const rangeInputs = () => [...host.querySelectorAll<HTMLInputElement>('input[type="range"]')];

describe("Slider", () => {
  it("commits keyboard changes once, when the key is released", async () => {
    const onChange = vi.fn();
    const onCommit = vi.fn();
    await render(<Slider value={50} label="볼륨" onChange={onChange} onCommit={onCommit} />);
    const input = rangeInputs()[0];
    expect(input.getAttribute("aria-label")).toBe("볼륨");

    await act(async () => { input.focus(); });
    await key(input, "keydown", { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith(51);
    expect(onCommit).not.toHaveBeenCalled();

    await key(input, "keyup", { key: "ArrowRight" });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(51);
  });

  it("moves ten steps with Shift", async () => {
    const onChange = vi.fn();
    await render(<Slider value={500} min={500} max={15000} step={100} label="겹치기" onChange={onChange} />);
    const input = rangeInputs()[0];
    await act(async () => { input.focus(); });
    await key(input, "keydown", { key: "ArrowRight", shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith(1500);
  });

  it("snaps and clamps a typed value, and Escape cancels", async () => {
    const onChange = vi.fn();
    const onCommit = vi.fn();
    await render(<Slider value={30} max={60} step={5} label="쿨다운" formatValue={(v) => `${v}초`} onChange={onChange} onCommit={onCommit} />);

    const open = async () => {
      const button = host.querySelector<HTMLButtonElement>('[data-slot="slider-value"]')!;
      expect(button.textContent).toBe("30초");
      await act(async () => { button.click(); });
      return host.querySelector<HTMLInputElement>('[data-slot="slider-input"]')!;
    };
    const type = (input: HTMLInputElement, text: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });

    let input = await open();
    await type(input, "999");
    await key(input, "keydown", { key: "Escape" });
    expect(onChange).not.toHaveBeenCalled();
    expect(document.activeElement?.getAttribute("data-slot")).toBe("slider-value");

    input = await open();
    await type(input, "42");
    await key(input, "keydown", { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith(40);
    expect(onCommit).toHaveBeenLastCalledWith(40);

    input = await open();
    await type(input, "999");
    await key(input, "keydown", { key: "Enter" });
    expect(onCommit).toHaveBeenLastCalledWith(60);
  });

  it("keeps a full circle around the handle at the minimum", async () => {
    await render(<Slider value={0} label="볼륨" />);
    const fill = host.querySelector<HTMLElement>('[data-slot="slider-fill"]')!;
    expect(fill.className).toContain("rounded-full");
    expect(fill.style.getPropertyValue("--fill-left")).toBe("0px");
    expect(fill.style.getPropertyValue("--fill-right")).toBe("calc(100% - (10px + (100% - 20px) * 0) - 10px)");
  });

  it("puts the value beside the pill when the label is hidden, and can hide it", async () => {
    await render(<Slider value={5} max={10} label="기준 수" hideLabel formatValue={(v) => `${v}개`} />);
    const root = host.querySelector('[data-slot="slider"]')!;
    const value = host.querySelector('[data-slot="slider-value"]')!;
    expect(root.parentElement).toBe(value.closest("div")?.parentElement);
    expect(rangeInputs()[0].getAttribute("aria-label")).toBe("기준 수");

    await render(<Slider value={5} max={10} label="기준 수" showValue={false} />);
    expect(host.querySelector('[data-slot="slider-value"]')).toBeNull();
  });

  it("takes typed values in the unit the label shows", async () => {
    const onCommit = vi.fn();
    await render(<Slider value={0.35} max={1} step={0.05} label="투명도" formatValue={(v) => `${Math.round(v * 100)}%`} onCommit={onCommit} />);
    await act(async () => { host.querySelector<HTMLButtonElement>('[data-slot="slider-value"]')!.click(); });
    let input = host.querySelector<HTMLInputElement>('[data-slot="slider-input"]')!;
    expect(input.value).toBe("35");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "62");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await key(input, "keydown", { key: "Enter" });
    expect(onCommit).toHaveBeenLastCalledWith(0.6);

    await render(<Slider value={3000} min={500} max={15000} step={100} label="겹치기" formatValue={(v) => `${(v / 1000).toFixed(1)}초`} onCommit={onCommit} />);
    await act(async () => { host.querySelector<HTMLButtonElement>('[data-slot="slider-value"]')!.click(); });
    input = host.querySelector<HTMLInputElement>('[data-slot="slider-input"]')!;
    expect(input.value).toBe("3");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "4.25");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await key(input, "keydown", { key: "Enter" });
    expect(onCommit).toHaveBeenLastCalledWith(4300);
  });

  it("marks the reference, shades the part above it, and resets on double click", async () => {
    const onChange = vi.fn();
    const onCommit = vi.fn();
    await render(<Slider value={120} max={150} reference={100} resetValue={10} label="볼륨" description="설명" onChange={onChange} onCommit={onCommit} />);
    expect(host.querySelectorAll('[data-slot="slider-mark"]')).toHaveLength(2);
    expect(host.querySelector('[data-slot="slider-boost"]')).not.toBeNull();
    const root = host.querySelector('[data-slot="slider"]')!;
    const description = host.querySelector("p")!;
    expect(root.getAttribute("aria-describedby")).toBe(description.id);

    const control = host.querySelector('[data-slot="slider-control"]')!;
    await act(async () => { control.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    expect(onChange).toHaveBeenLastCalledWith(10);
    expect(onCommit).toHaveBeenLastCalledWith(10);

    await render(<Slider value={80} max={150} reference={100} label="볼륨" />);
    expect(host.querySelector('[data-slot="slider-boost"]')).toBeNull();
  });

  it("fills from zero when the range crosses it", async () => {
    await render(<Slider value={-20} min={-40} max={40} label="가로 위치" />);
    const fill = host.querySelector<HTMLElement>('[data-slot="slider-fill"]')!;
    expect(host.querySelector('[data-slot="slider-origin"]')).not.toBeNull();
    expect(fill.className).toContain("rounded-l-full");
    expect(fill.style.getPropertyValue("--fill-right")).toBe("calc(100% - (10px + (100% - 20px) * 0.5))");
  });

  it("draws stops only for twelve steps or fewer, skipping the current value", async () => {
    await render(<Slider value={3} max={10} label="줄 수" />);
    expect(host.querySelectorAll('[data-slot="slider-stop"]')).toHaveLength(10);
    await render(<Slider value={3} max={20} label="줄 수" />);
    expect(host.querySelectorAll('[data-slot="slider-stop"]')).toHaveLength(0);
  });

  it("puts the icon and value inside the pill in two clipped layers", async () => {
    await render(<Slider value={70} max={150} label="볼륨" icon={<span>i</span>} formatValue={(v) => `${v}%`} />);
    expect(host.querySelector('[data-slot="slider-value"]')).toBeNull();
    const fillLayer = host.querySelector<HTMLElement>('[data-slot="slider-inline-fill"]')!;
    expect(fillLayer.textContent).toBe("i70%");
    expect(fillLayer.style.clipPath).toContain("inset(");
    expect(rangeInputs()[0].getAttribute("aria-valuetext")).toBe("70%");
  });
});

describe("RangeSlider", () => {
  it("labels both thumbs and keeps a typed minimum below the maximum", async () => {
    const onChange = vi.fn();
    await render(<RangeSlider value={[20, 60]} label="범위" onChange={onChange} />);
    expect(rangeInputs().map((input) => input.getAttribute("aria-label"))).toEqual(["범위 최솟값", "범위 최댓값"]);

    const [minButton] = host.querySelectorAll<HTMLButtonElement>('[data-slot="slider-value"]');
    await act(async () => { minButton.click(); });
    const input = host.querySelector<HTMLInputElement>('[data-slot="slider-input"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "90");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await key(input, "keydown", { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith([60, 60]);
  });
});
