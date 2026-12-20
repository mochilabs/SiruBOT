"use client";

import { ErrorScreen } from "@/components/error-screen";

export default function RouteError({ error, retry }: { error: unknown; retry: () => void }) {
	return <ErrorScreen title="페이지를 불러오지 못했어요" error={error} onRetry={retry} />;
}
