"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";

import { CustomCommandEditor } from "@/components/servers/custom-command/custom-command-editor";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import type { CustomCommandSummary } from "@/lib/custom-commands";
import { STUB_GUILD_ID } from "@/lib/stub/guild-stub";

const SAMPLE_COMMAND: CustomCommandSummary = {
	id: "cc-stub-1",
	name: "아침브리핑",
	description: "인사와 함께 오늘 공지 요약을 보내요",
	method: "slash",
	spec: {
		version: 2,
		steps: [
			{ type: "send_message", text: "좋은 아침이에요, {user}님! 오늘도 화이팅해요." },
			{ type: "delay", seconds: 3 },
			{
				type: "send_message",
				design: {
					accentColor: "purple",
					items: [
						{ kind: "text", content: "### 오늘의 안내\n공지 채널을 확인해 주세요." },
					],
				},
			},
		],
	},
	createdAt: "2026-11-20T09:00:00.000Z",
	updatedAt: "2026-11-28T09:00:00.000Z",
};

type EditorMode = "closed" | "create" | "edit";

export function CustomCommandPreview() {
	const toast = useToast();
	const [mode, setMode] = useState<EditorMode>("create");

	return (
		<div className="space-y-4 pb-12">
			<Card>
				<CardHeader>
					<CardTitle>에디터 모달 실행</CardTitle>
					<CardDescription>
						커스텀 명령어 에디터는 다이얼로그 형태로 열려요. 아래 버튼으로 새 명령어 생성 또는 기존 명령어 수정 화면을 다시 열 수 있어요.
					</CardDescription>
				</CardHeader>
				<CardContent className="flex flex-wrap gap-2">
					<Button
						variant="primary"
						size="sm"
						icon={<Plus size={14} />}
						onClick={() => setMode("create")}
					>
						새 커스텀 명령어 열기
					</Button>
					<Button
						variant="secondary"
						size="sm"
						icon={<Pencil size={14} />}
						onClick={() => setMode("edit")}
					>
						샘플 명령어 수정 열기
					</Button>
				</CardContent>
			</Card>

			{mode !== "closed" && (
				<CustomCommandEditor
					key={mode}
					guildId={STUB_GUILD_ID}
					command={mode === "edit" ? SAMPLE_COMMAND : null}
					prefix="!"
					onClose={() => setMode("closed")}
					onSaved={() => {
						toast.success("목업 저장 완료");
						setMode("closed");
					}}
				/>
			)}
		</div>
	);
}
