import { describe, expect, it } from "vitest";

import { orderGroupsByIntents } from "./feature-list";
import { FEATURE_GROUPS } from "./feature-registry";

const ids = (intents: Parameters<typeof orderGroupsByIntents>[1]) => orderGroupsByIntents(FEATURE_GROUPS, intents).map((group) => group.id);

describe("orderGroupsByIntents", () => {
	it("keeps the registry order without intents", () => {
		expect(ids([])).toEqual(FEATURE_GROUPS.map((group) => group.id));
	});

	it("moves groups of the chosen intents to the front and keeps the rest in order", () => {
		const order = ids(["ai", "music"]);
		expect(order.slice(0, 2)).toEqual(["music", "ai"]);
		expect(order.slice(2)).toEqual(FEATURE_GROUPS.map((group) => group.id).filter((id) => id !== "music" && id !== "ai"));
	});

	it("leaves the order alone for an intent without modules", () => {
		expect(ids(["alerts"])).toEqual(FEATURE_GROUPS.map((group) => group.id));
	});
});
