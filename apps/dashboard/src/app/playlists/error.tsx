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
			title="플레이리스트를 불러오지 못했어요"
			message={userFacingErrorMessage(error)}
			onRetry={reset}
		/>
	);
}
