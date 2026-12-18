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
			title="대시보드 불러오기 실패"
			message={userFacingErrorMessage(error)}
			onRetry={reset}
		/>
	);
}
