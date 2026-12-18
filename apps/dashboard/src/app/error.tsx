"use client";

import { ErrorScreen, userFacingErrorMessage } from "@/components/error-screen";

export default function GlobalError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	return (
		<ErrorScreen
			title="페이지 로드 실패"
			message={userFacingErrorMessage(error)}
			onRetry={reset}
		/>
	);
}
