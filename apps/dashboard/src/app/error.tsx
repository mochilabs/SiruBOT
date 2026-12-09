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
			title="페이지를 불러오지 못했어요"
			message={userFacingErrorMessage(error)}
			onRetry={reset}
		/>
	);
}
