"use client";

import type { ReactNode } from "react";

import { InstantSwitch, type InstantToggleBinding } from "./instant-switch";
import { PanelHeader } from "./settings-shared";

export interface FeaturePageHeaderProps {
	title: string;
	description: string;
	toggle?: InstantToggleBinding;
	action?: ReactNode;
}

export function FeaturePageHeader({ title, description, toggle, action }: FeaturePageHeaderProps) {
	const controls = (action || toggle) && (
		<>
			{action}
			{toggle && <InstantSwitch binding={toggle} aria-label={`${title} 켜기`} />}
		</>
	);
	return <PanelHeader page title={title} description={description} action={controls || undefined} />;
}
