"use client";

import { ErrorScreen, userFacingErrorMessage } from "@/components/error-screen";

export default function ServerDashboardError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	return (
		<ErrorScreen
			title="서버 대시보드를 불러오지 못했어요"
			message={userFacingErrorMessage(error)}
			onRetry={reset}
		/>
	);
}
