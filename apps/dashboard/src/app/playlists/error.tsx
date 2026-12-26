"use client";

import { ErrorScreen } from "@/components/error-screen";

export default function PlaylistsError({ error, retry }: { error: unknown; retry: () => void }) {
	return <ErrorScreen title="플레이리스트를 불러오지 못했어요" error={error} onRetry={retry} />;
}
