import type { GreetingTextLayer } from "@sirubot/utils/memberGreeting";
import { describe, expect, it } from "vitest";

import { layerBounds } from "./greeting-draw";

const ctx = { save() {}, restore() {}, font: "", measureText: () => ({ width: 5000 }) } as unknown as CanvasRenderingContext2D;

function textLayer(x: number, align: GreetingTextLayer["align"]): GreetingTextLayer {
	return { type: "text", text: "긴 글자", x, y: 50, size: 40, color: "#ffffff", align } as GreetingTextLayer;
}

describe("layerBounds", () => {
	it("matches the width the card gives a long text", () => {
		expect(layerBounds(ctx, textLayer(8, "left")).w).toBe(1040 + 16);
		expect(layerBounds(ctx, textLayer(62, "left")).w).toBe(392 + 16);
		expect(layerBounds(ctx, textLayer(92, "right")).w).toBe(1040 + 16);
		expect(layerBounds(ctx, textLayer(50, "center")).w).toBe(1136 + 16);
	});
});
