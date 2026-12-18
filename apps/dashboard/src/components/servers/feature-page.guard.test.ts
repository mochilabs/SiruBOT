import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Every feature screen goes through FeaturePage (directly or via SettingsPanel) so header, loading,
// error, card and save bar look the same everywhere. A hand-built Card + PanelHeader shell drifts.
const SERVERS_DIR = __dirname;
const SCREENS = readdirSync(SERVERS_DIR).filter(
	(name) => (name.endsWith("-settings.tsx") || name === "server-stats-tab.tsx") && !name.includes(".test."),
);

describe("feature screens use the shared page template", () => {
	it("finds the feature screens", () => {
		expect(SCREENS.length).toBeGreaterThan(10);
	});

	it.each(SCREENS)("%s renders through FeaturePage or SettingsPanel", (name) => {
		const source = readFileSync(join(SERVERS_DIR, name), "utf8");
		expect(/<(FeaturePage|SettingsPanel)\b/.test(source)).toBe(true);
		expect(source).not.toMatch(/<PanelHeader\b/);
		expect(source).not.toMatch(/FEATURE_CARD_CLASS/);
		expect(source).not.toMatch(/max-sm:(bg-transparent|p-0)/);
	});
});
