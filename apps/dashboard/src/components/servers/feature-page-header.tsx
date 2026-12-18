"use client";

import type { ReactNode } from "react";

import { InstantSwitch, type InstantToggleBinding } from "./instant-switch";
import { PanelHeader } from "./settings-shared";

export interface FeaturePageHeaderProps {
	title: string;
	description?: string;
	toggle?: InstantToggleBinding;
	/** Accessible name of the switch; defaults to "<title> 켜기". */
	toggleLabel?: string;
	/** Visible state next to the switch (e.g. "기본값 · 켜짐"); the text is part of the switch's touch area. */
	toggleState?: string;
	action?: ReactNode;
}

export function FeaturePageHeader({ title, description, toggle, toggleLabel, toggleState, action }: FeaturePageHeaderProps) {
	const switchControl = toggle && <InstantSwitch binding={toggle} aria-label={toggleLabel ?? `${title} 켜기`} />;
	const controls = (action || toggle) && (
		<>
			{action}
			{switchControl && toggleState ? (
				<label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-muted-foreground">
					<span aria-hidden>{toggleState}</span>
					{switchControl}
				</label>
			) : (
				switchControl
			)}
		</>
	);
	return <PanelHeader page title={title} description={description} action={controls || undefined} />;
}
