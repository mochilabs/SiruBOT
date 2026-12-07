"use client";

import { type ReactNode, useEffect, useRef } from "react";

import { useFeaturePendingEnable, useFeatureSwitcher } from "./feature-switcher";
import { InstantSwitch, type InstantToggleBinding } from "./instant-switch";
import { PanelHeader } from "./settings-shared";

export interface FeaturePageHeaderProps {
	icon: ReactNode;
	title: string;
	description: string;
	toggle?: InstantToggleBinding;
	action?: ReactNode;
}

export function FeaturePageHeader({ icon, title, description, toggle, action }: FeaturePageHeaderProps) {
	const switcher = useFeatureSwitcher();
	const pendingEnable = useFeaturePendingEnable();
	const toggleRef = useRef(toggle);

	useEffect(() => {
		toggleRef.current = toggle;
	});

	const consumePendingEnable = switcher?.consumePendingEnable;

	useEffect(() => {
		if (!pendingEnable) return;
		// Defer one tick so parent effects that sync server data into draft state flush first.
		const timer = window.setTimeout(() => {
			consumePendingEnable?.();
			const current = toggleRef.current;
			if (current && !current.checked && !current.locked && !current.pending) {
				current.onToggle(true);
			}
		}, 0);
		return () => window.clearTimeout(timer);
	}, [pendingEnable, consumePendingEnable]);

	const controls = (action || toggle) && (
		<>
			{action}
			{toggle && <InstantSwitch binding={toggle} aria-label={`${title} 켜기`} />}
		</>
	);
	return <PanelHeader icon={icon} title={title} description={description} action={controls || undefined} />;
}
