"use client";

import type { ReactNode } from "react";
import { PowerOff } from "lucide-react";

import { Card } from "@/components/ui/card";
import type { ApiError } from "@/lib/api-error";

import { FeatureScreen } from "./feature-layout";
import { FeaturePageHeader, type FeaturePageHeaderProps } from "./feature-page-header";
import { PanelError, PanelLoading, SaveBar, type SaveBarProps } from "./settings-shared";

const DEFAULT_OFF_NOTICE = "꺼져 있어요. 설정은 미리 바꿔둘 수 있고, 켜면 바로 적용돼요.";

interface FeaturePageProps {
	header: FeaturePageHeaderProps;
	enabled?: boolean;
	offNotice?: ReactNode;
	loading?: boolean;
	error?: ApiError | null;
	onRetry?: () => void;
	saveBar?: SaveBarProps;
	children: ReactNode;
}

export function FeaturePage({ header, enabled, offNotice, loading, error, onRetry, saveBar, children }: FeaturePageProps) {
	if (loading) return <PanelLoading label={`${header.title} 불러오는 중...`} />;
	if (error) return <PanelError error={error} onRetry={onRetry ?? (() => {})} />;

	return (
		<Card padding="lg" className="gap-6 overflow-visible max-sm:overflow-visible max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none">
			<FeatureScreen>
				<FeaturePageHeader {...header} />
				{enabled === false && (
					<div role="status" className="flex items-start gap-2 rounded-control bg-surface-2 px-3 py-2.5 text-sm text-muted-foreground">
						<PowerOff size={16} aria-hidden className="mt-0.5 shrink-0" />
						<span className="min-w-0 flex-1">{offNotice ?? DEFAULT_OFF_NOTICE}</span>
					</div>
				)}
				{children}
				{saveBar && <SaveBar {...saveBar} />}
			</FeatureScreen>
		</Card>
	);
}
