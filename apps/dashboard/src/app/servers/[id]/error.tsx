"use client";

import { ErrorScreen } from "@/components/error-screen";

export default function ServerDashboardError({ error, retry }: { error: unknown; retry: () => void }) {
	return <ErrorScreen title="서버 대시보드를 불러오지 못했어요" error={error} onRetry={retry} />;
}
