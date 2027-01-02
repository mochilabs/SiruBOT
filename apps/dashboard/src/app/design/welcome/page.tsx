import { notFound } from "next/navigation";

import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";

import { StubGate } from "../dashboard/stub-gate";

import { WelcomePreview } from "./welcome-preview";

export default function WelcomeEditorPreviewPage() {
	if (process.env.NODE_ENV === "production") notFound();

	return (
		<Container>
			<PageHeader
				title="환영 카드 이미지 에디터"
				description="현재 멤버 인사 카드 이미지 에디터 컴포넌트를 목업 데이터로 확인해요."
			/>
			<StubGate>
				<WelcomePreview />
			</StubGate>
		</Container>
	);
}
