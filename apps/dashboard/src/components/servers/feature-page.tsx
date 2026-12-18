"use client";

import type { ReactNode } from "react";

import type { ApiError } from "@/lib/api-error";

import { FeatureOffNotice, FeatureScreen } from "./feature-layout";
import { FeaturePageHeader, type FeaturePageHeaderProps } from "./feature-page-header";
import { FeaturePageFrame, PanelError, PanelLoadingBody, SaveBar, type SaveBarProps } from "./settings-shared";

const DEFAULT_OFF_NOTICE = "꺼져 있어요.";

interface FeaturePageProps {
	header: FeaturePageHeaderProps;
	enabled?: boolean;
	offNotice?: ReactNode;
	loading?: boolean;
	error?: ApiError | null;
	onRetry?: () => void;
	saveBar?: SaveBarProps;
	bare?: boolean;
	children: ReactNode;
}

export function FeaturePage({ header, enabled, offNotice, loading, error, onRetry, saveBar, bare, children }: FeaturePageProps) {
	const ready = !loading && !error;

	return (
		<FeaturePageFrame bare={bare} header={<FeaturePageHeader {...header} {...(!ready && { action: undefined, toggle: undefined })} />}>
			<FeatureScreen>
				{loading && <PanelLoadingBody label={`${header.title} 불러오는 중...`} />}
				{!loading && error && <PanelError error={error} onRetry={onRetry ?? (() => {})} />}
				{ready && enabled === false && (
					<FeatureOffNotice>{offNotice ?? DEFAULT_OFF_NOTICE}</FeatureOffNotice>
				)}
				{ready && children}
				{ready && saveBar && <SaveBar {...saveBar} />}
			</FeatureScreen>
		</FeaturePageFrame>
	);
}
