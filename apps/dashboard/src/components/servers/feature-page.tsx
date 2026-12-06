"use client";

import type { ReactNode } from "react";

import { Card } from "@/components/ui/card";
import type { ApiError } from "@/lib/api-error";

import { FeatureScreen } from "./feature-layout";
import { FeaturePageHeader, type FeaturePageHeaderProps } from "./feature-page-header";
import { PanelError, PanelLoading, SaveBar, type SaveBarProps } from "./settings-shared";

interface FeaturePageProps {
	header: FeaturePageHeaderProps;
	enabled?: boolean;
	loading?: boolean;
	error?: ApiError | null;
	onRetry?: () => void;
	saveBar?: SaveBarProps;
	children: ReactNode;
}

export function FeaturePage({ header, enabled, loading, error, onRetry, saveBar, children }: FeaturePageProps) {
	if (loading) return <PanelLoading label={`${header.title} 불러오는 중...`} />;
	if (error) return <PanelError error={error} onRetry={onRetry ?? (() => {})} />;

	return (
		<Card padding="lg" className="gap-6 overflow-visible max-sm:overflow-visible max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none">
			<FeatureScreen>
				<FeaturePageHeader {...header} />
				{enabled !== false && children}
				{saveBar && <SaveBar {...saveBar} />}
			</FeatureScreen>
		</Card>
	);
}
