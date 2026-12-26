import { notFound } from "next/navigation";

import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";

import { StubGate } from "../dashboard/stub-gate";

import { CustomCommandPreview } from "./custom-command-preview";

export default function CustomCommandPreviewPage() {
	if (process.env.NODE_ENV === "production") notFound();

	return (
		<Container>
			<PageHeader
				title="커스텀 명령어 에디터"
				description="현재 커스텀 명령어 생성과 수정 에디터 컴포넌트를 목업 데이터로 확인해요."
			/>
			<StubGate>
				<CustomCommandPreview />
			</StubGate>
		</Container>
	);
}
