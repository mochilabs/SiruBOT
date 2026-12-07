// @vitest-environment happy-dom
import { act, type ReactNode, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FeaturePageHeader } from "./feature-page-header";
import { FeaturePendingEnableProvider, FeatureSwitcherProvider, useFeatureSwitcher } from "./feature-switcher";
import type { InstantToggleBinding } from "./instant-switch";

let latest: ReturnType<typeof useFeatureSwitcher> = null;
let host: Root | null = null;
let container: HTMLDivElement | null = null;

async function render(node: ReactNode) {
	container = document.createElement("div");
	document.body.appendChild(container);
	host = createRoot(container);
	await act(async () => {
		host!.render(node);
	});
}

function Probe() {
	const switcher = useFeatureSwitcher();
	useEffect(() => {
		latest = switcher;
	});
	return null;
}

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});

afterEach(async () => {
	await act(async () => host?.unmount());
	container?.remove();
	container = null;
	host = null;
	latest = null;
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe("FeatureSwitcherProvider", () => {
	it("헤더가 하나도 등록되지 않으면 상단 기능 버튼을 숨기지 않아요", async () => {
		await render(
			<FeatureSwitcherProvider>
				<Probe />
			</FeatureSwitcherProvider>,
		);
		expect(latest?.headerPresent).toBe(false);
	});

	it("헤더 등록 개수를 세어서 모두 해제되어야 다시 상단 버튼을 보여줘요", async () => {
		await render(
			<FeatureSwitcherProvider>
				<Probe />
			</FeatureSwitcherProvider>,
		);
		let releaseA = () => {};
		let releaseB = () => {};
		await act(async () => {
			releaseA = latest!.registerHeader();
			releaseB = latest!.registerHeader();
		});
		expect(latest?.headerPresent).toBe(true);
		await act(async () => releaseA());
		expect(latest?.headerPresent).toBe(true);
		await act(async () => releaseB());
		expect(latest?.headerPresent).toBe(false);
	});

	it("대시보드 셸 밖에서는 null이라 PanelHeader가 평범한 제목으로 그려져요", async () => {
		await render(<Probe />);
		expect(latest).toBeNull();
	});

	it("backToList를 FeaturePageHeader의 기능 목록 버튼으로 전달해요", async () => {
		const backToList = vi.fn();
		await render(
			<FeatureSwitcherProvider backToList={backToList}>
				<FeaturePageHeader icon={<span aria-hidden />} title="스타보드" description="설명" />
			</FeatureSwitcherProvider>,
		);

		const backButton = Array.from(container!.querySelectorAll("button")).find((btn) => btn.textContent?.includes("기능 목록"));
		expect(backButton).toBeDefined();
		await act(async () => backButton!.click());
		expect(backToList).toHaveBeenCalledOnce();
	});

	it("활성 패널에서 pendingEnable이 있으면 소비하고 꺼진 토글을 켜요", async () => {
		vi.useFakeTimers();
		const consumePendingEnable = vi.fn();
		const onToggle = vi.fn();
		const toggle: InstantToggleBinding = { checked: false, pending: false, locked: false, onToggle };

		await render(
			<FeatureSwitcherProvider consumePendingEnable={consumePendingEnable}>
				<FeaturePendingEnableProvider active>
					<FeaturePageHeader icon={<span aria-hidden />} title="스타보드" description="설명" toggle={toggle} />
				</FeaturePendingEnableProvider>
			</FeatureSwitcherProvider>,
		);

		await act(async () => {
			vi.runAllTimers();
		});
		expect(consumePendingEnable).toHaveBeenCalledOnce();
		expect(onToggle).toHaveBeenCalledWith(true);
	});

	it("이미 켜진 토글이면 pendingEnable로 토글을 다시 켜지 않아요", async () => {
		vi.useFakeTimers();
		const consumePendingEnable = vi.fn();
		const onToggle = vi.fn();
		const toggle: InstantToggleBinding = { checked: true, pending: false, locked: false, onToggle };

		await render(
			<FeatureSwitcherProvider consumePendingEnable={consumePendingEnable}>
				<FeaturePendingEnableProvider active>
					<FeaturePageHeader icon={<span aria-hidden />} title="스타보드" description="설명" toggle={toggle} />
				</FeaturePendingEnableProvider>
			</FeatureSwitcherProvider>,
		);

		await act(async () => {
			vi.runAllTimers();
		});
		expect(consumePendingEnable).toHaveBeenCalledOnce();
		expect(onToggle).not.toHaveBeenCalled();
	});
});
