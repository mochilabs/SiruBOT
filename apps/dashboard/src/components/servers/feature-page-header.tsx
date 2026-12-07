"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { ChevronLeft } from "lucide-react";

import { Button } from "@/components/ui/button";

import { useFeaturePendingEnable, useFeatureSwitcher } from "./feature-switcher";
import { InstantSwitch, type InstantToggleBinding } from "./instant-switch";
import { PanelHeader } from "./settings-shared";

export interface FeaturePageHeaderProps {
	icon: ReactNode;
	title: string;
	description: string;
	toggle?: InstantToggleBinding;
	action?: ReactNode;
	backToList?: () => void;
}

export function FeaturePageHeader({ icon, title, description, toggle, action, backToList }: FeaturePageHeaderProps) {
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

	const handleBack = backToList ?? switcher?.backToList;
	const controls = (action || toggle) && (
		<>
			{action}
			{toggle && <InstantSwitch binding={toggle} aria-label={`${title} 켜기`} />}
		</>
	);
	const header = <PanelHeader icon={icon} title={title} description={description} action={controls || undefined} />;
	if (!handleBack) return header;

	return (
		<div className="flex flex-col gap-2">
			<Button variant="ghost" size="sm" icon={<ChevronLeft size={16} aria-hidden />} onClick={handleBack} className="-ml-2 w-fit pointer-coarse:min-h-11">
				기능 목록
			</Button>
			{header}
		</div>
	);
}
