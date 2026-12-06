"use client";

import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";

import { Button } from "@/components/ui/button";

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
	const controls = (action || toggle) && (
		<>
			{action}
			{toggle && <InstantSwitch binding={toggle} aria-label={`${title} 켜기`} />}
		</>
	);
	const header = <PanelHeader icon={icon} title={title} description={description} action={controls || undefined} />;
	if (!backToList) return header;

	return (
		<div className="flex flex-col gap-2">
			<Button variant="ghost" size="sm" icon={<ChevronLeft size={16} aria-hidden />} onClick={backToList} className="-ml-2 w-fit pointer-coarse:min-h-11">
				기능 목록
			</Button>
			{header}
		</div>
	);
}
