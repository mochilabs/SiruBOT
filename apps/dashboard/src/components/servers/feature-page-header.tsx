"use client";

import { type ReactNode, useContext } from "react";

import { InstantSwitch, type InstantToggleBinding } from "./instant-switch";
import { PanelDescription, PanelHeader } from "./settings-shared";

export interface FeaturePageHeaderProps {
	title: string;
	toggle?: InstantToggleBinding;
	/** Accessible name of the switch; defaults to "<title> 켜기". */
	toggleLabel?: string;
	/** Visible state next to the switch (e.g. "기본값 · 켜짐"); defaults to 켜짐/꺼짐. */
	toggleState?: string;
	description?: string;
	action?: ReactNode;
}

export function FeaturePageHeader({ title, toggle, toggleLabel, toggleState, description, action }: FeaturePageHeaderProps) {
	const tabDescription = useContext(PanelDescription);
	const stateText = toggleState ?? (toggle?.checked ? "켜짐" : "꺼짐");
	const switchControl = toggle && <InstantSwitch binding={toggle} aria-label={toggleLabel ?? `${title} 켜기`} />;
	const controls = (action || toggle) && (
		<>
			{action}
			{switchControl && (
				<div className="flex min-h-11 items-center gap-2.5 text-sm font-medium text-muted-foreground">
					<span aria-hidden>{stateText}</span>
					{switchControl}
				</div>
			)}
		</>
	);
	return <PanelHeader page title={title} description={description ?? tabDescription} action={controls || undefined} />;
}
