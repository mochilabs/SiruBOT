"use client";

import { useRouter } from "next/navigation";

import { ErrorPanel } from "@/components/error-panel";

export function GuildUnavailablePanel() {
	const router = useRouter();

	return (
		<ErrorPanel
				title="서버 정보 확인 실패"
				message="Discord 응답이 지연되고 있어요. 잠시 후 다시 시도해 주세요."
				onRetry={() => router.refresh()}
			/>
	);
}