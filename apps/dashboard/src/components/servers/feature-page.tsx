"use client";

import type { ReactNode } from "react";

import type { ApiError } from "@/lib/api-error";

import { FeatureScreen } from "./feature-layout";
import { FeaturePageHeader, type FeaturePageHeaderProps } from "./feature-page-header";
import { FeaturePageFrame, PanelError, PanelLoadingBody, SaveBar, type SaveBarProps } from "./settings-shared";

interface FeaturePageProps {
	header: FeaturePageHeaderProps;
	loading?: boolean;
	error?: ApiError | null;
	onRetry?: () => void;
	saveBar?: SaveBarProps;
	bare?: boolean;
	children: ReactNode;
}

export function FeaturePage({ header, loading, error, onRetry, saveBar, bare, children }: FeaturePageProps) {
	const ready = !loading && !error;

	return (
		<FeaturePageFrame bare={bare} header={<FeaturePageHeader {...header} {...(!ready && { action: undefined, toggle: undefined })} />}>
			<FeatureScreen>
				{loading && <PanelLoadingBody label={`${header.title} 설정을 불러오고 있어요...`} />}
				{!loading && error && <PanelError error={error} onRetry={onRetry ?? (() => {})} />}
				{ready && children}
				{ready && saveBar && <SaveBar {...saveBar} />}
			</FeatureScreen>
		</FeaturePageFrame>
	);
}
