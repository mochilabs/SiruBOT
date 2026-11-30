import { describe, expect, it } from "vitest";

import { feelFor } from "./filter-eq-graph";

const flat = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const withBand = (db: number, index = 0) => flat.map((v, i) => (i === index ? db : v));

describe("feelFor", () => {
  it("is silent when nothing changed", () => {
    expect(feelFor(flat, flat)).toBeNull();
  });

  it("ticks on a small step", () => {
    expect(feelFor(withBand(1), withBand(1.5))).toBe("tick");
  });

  it("detents when crossing a gridline", () => {
    expect(feelFor(withBand(5.5), withBand(6))).toBe("detent");
    expect(feelFor(withBand(-0.5), withBand(0))).toBe("detent");
  });

  it("double-pulses when reaching a limit", () => {
    expect(feelFor(withBand(11.5), withBand(12))).toBe("limit");
    expect(feelFor(withBand(-11.5), withBand(-12))).toBe("limit");
  });
});
