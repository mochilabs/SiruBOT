import { beforeEach, describe, expect, it } from "vitest";

import { useNavPendingStore } from "./use-nav-pending-store";

beforeEach(() => {
	useNavPendingStore.setState({ pendingHref: null, pillHref: null });
});

describe("useNavPendingStore", () => {
	it("대기 중인 경로를 저장하고 지워요", () => {
		useNavPendingStore.getState().setPending("/track", true);
		expect(useNavPendingStore.getState().pendingHref).toBe("/track");
		useNavPendingStore.getState().setPending("/track", false);
		expect(useNavPendingStore.getState().pendingHref).toBeNull();
	});

	it("다른 경로의 늦은 해제는 무시해요", () => {
		useNavPendingStore.getState().setPending("/track", true);
		useNavPendingStore.getState().setPending("/shards", false);
		expect(useNavPendingStore.getState().pendingHref).toBe("/track");
	});

	it("새 이동이 시작되면 대기 경로를 덮어써요", () => {
		useNavPendingStore.getState().setPending("/track", true);
		useNavPendingStore.getState().setPending("/profile", true);
		useNavPendingStore.getState().setPending("/track", false);
		expect(useNavPendingStore.getState().pendingHref).toBe("/profile");
	});

	it("탭 알약 경로는 따로 저장해요", () => {
		useNavPendingStore.getState().setPill("/profile");
		expect(useNavPendingStore.getState().pillHref).toBe("/profile");
		expect(useNavPendingStore.getState().pendingHref).toBeNull();
		useNavPendingStore.getState().setPill(null);
		expect(useNavPendingStore.getState().pillHref).toBeNull();
	});
});
