"use client";

import { ErrorScreen, userFacingErrorMessage } from "@/components/error-screen";

export default function PlaylistsError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	return (
		<ErrorScreen
			title="플레이리스트 불러오기 실패"
			message={userFacingErrorMessage(error)}
			onRetry={reset}
		/>
	);
}
