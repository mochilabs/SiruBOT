"use client";

import { createContext, type ReactNode, useContext, useLayoutEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { SectionLabel } from "@/components/primitives/section-label";
import { useMinWidth } from "@/hooks/use-window-class";

import { SettingsPanelActive } from "./settings-shared";

export const FEATURE_PREVIEW_SLOT_ID = "feature-preview-slot";

interface PreviewRegistry {
	register: () => () => void;
}

const PreviewRegistryContext = createContext<PreviewRegistry | null>(null);

export function useFeaturePreviewRegistry(): { count: number; registry: PreviewRegistry } {
	const [count, setCount] = useState(0);
	const registry = useMemo<PreviewRegistry>(
		() => ({
			register: () => {
				setCount((prev) => prev + 1);
				return () => setCount((prev) => prev - 1);
			},
		}),
		[],
	);
	return { count, registry };
}

export const FeaturePreviewRegistryProvider = PreviewRegistryContext.Provider;

export function FeaturePreviewPane() {
	return (
		<div className="flex flex-col gap-2 xlarge:pt-8 xlarge:pr-12 xlarge:pb-16">
			<SectionLabel>미리보기</SectionLabel>
			<div id={FEATURE_PREVIEW_SLOT_ID} className="flex flex-col gap-4" />
		</div>
	);
}

export function FeaturePreview({ children, label }: { children: ReactNode; label?: string }) {
	const registry = useContext(PreviewRegistryContext);
	const panelActive = useContext(SettingsPanelActive);
	const xlarge = useMinWidth("xlarge");
	const [target, setTarget] = useState<HTMLElement | null>(null);
	const wantsSlot = xlarge && panelActive;

	useLayoutEffect(() => {
		const slot = wantsSlot ? document.getElementById(FEATURE_PREVIEW_SLOT_ID) : null;
		setTarget(slot);
		return slot ? registry?.register() : undefined;
	}, [wantsSlot, registry]);

	if (!target) return <>{children}</>;
	return createPortal(<div role="group" aria-label={label}>{children}</div>, target);
}
