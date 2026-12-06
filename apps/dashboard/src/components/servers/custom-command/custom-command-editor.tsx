"use client";

import { useMemo, useRef, useState } from "react";
import { ArrowRight, ArrowUp } from "lucide-react";

import { RoleSelect } from "@/components/discord/role-select";
import { ExpandChevron } from "@/components/motion/form-icons";
import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { Field } from "@/components/primitives/field";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useGuildChannels, useGuildRoles } from "@/hooks/use-guild-settings";
import type {
	CustomCommandsState,
	CustomCommandSummary,
} from "@/lib/custom-commands";

import {
	hasRoleAction,
	totalDelaySeconds,
} from "./custom-command-editor.utils";
import { PERMISSION_OPTIONS, StepsEditor } from "./custom-command-steps-editor";
import { useCommandAssistant } from "./use-command-assistant";
import { useCustomCommandEditor } from "./use-custom-command-editor";

function ChatPanelLabel() {
	return (
		<span className="space-y-0.5">
			<span className="block text-sm font-medium text-foreground">AI 도우미</span>
			<span className="block text-xs text-muted-foreground/70">말로 부탁하면 초안을 채워요</span>
		</span>
	);
}

interface CustomCommandEditorProps {
	guildId: string;
	command: CustomCommandSummary | null;
	prefix: string;
	onClose: () => void;
	onSaved: (state: CustomCommandsState) => void;
}

export function CustomCommandEditor({
	guildId,
	command,
	prefix,
	onClose,
	onSaved,
}: CustomCommandEditorProps) {
	const { roles: rawRoles } = useGuildRoles(guildId);
	const { channels } = useGuildChannels(guildId);
	const roles = rawRoles ?? [];

	const {
		name,
		description,
		method,
		steps,
		access,
		setName,
		setDescription,
		setMethod,
		setSteps,
		setAccess,
		draft,
		applySpec,
		applyDraftMetadata,
		saving,
		handleSave,
	} = useCustomCommandEditor({ guildId, command, prefix, onSaved });
	const {
		prompt,
		setPrompt,
		busy,
		chat,
		chatOpen,
		setChatOpen,
		messagesRef,
		chatInputRef,
		sendPrompt,
		handleChatKeyDown,
	} = useCommandAssistant({
		guildId,
		isEditing: command !== null,
		draft,
		applySpec,
		applyDraftMetadata,
	});

	const totalDelay = totalDelaySeconds(steps);
	const roleAction = hasRoleAction(steps);

	const initialSnapshotRef = useRef<string | null>(null);
	const currentSnapshot = useMemo(
		() => JSON.stringify({ name, description, method, steps, access }),
		[name, description, method, steps, access],
	);
	if (initialSnapshotRef.current === null) {
		initialSnapshotRef.current = currentSnapshot;
	}
	const isDirty =
		currentSnapshot !== initialSnapshotRef.current ||
		chat.length > 0 ||
		prompt.trim().length > 0;
	const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

	const requestClose = () => {
		if (saving || busy) return;
		if (isDirty) {
			setConfirmDiscardOpen(true);
			return;
		}
		onClose();
	};

	return (
		<>
		<Dialog
			open
			onOpenChange={(isOpen: boolean) => {
				if (!isOpen) requestClose();
			}}
		>
			<DialogContent className="flex h-[calc(100dvh-1rem)] w-[calc(100%-2rem)] max-w-6xl flex-col gap-4 overflow-hidden sm:h-[90dvh] sm:max-w-6xl">
				<DialogHeader>
					<DialogTitle>{command ? "커스텀 명령어 수정" : "새 커스텀 명령어"}</DialogTitle>
					<DialogDescription className="sr-only">
						AI 도우미에게 부탁하거나 스텝을 직접 조립해 명령어를 만들어요.
					</DialogDescription>
				</DialogHeader>

				<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
					<div className="space-y-4 lg:col-start-1 lg:row-start-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
						<Field
							label="실행 방식"
							description={
								command ? "만든 뒤에는 바꿀 수 없어요." : undefined
							}
						>
							<div className="flex flex-wrap gap-2">
								<Button
									variant={method === "prefix" ? "primary" : "secondary"}
									size="sm"
									disabled={saving || busy || Boolean(command)}
									onClick={() => setMethod("prefix")}
								>
									{`메시지 트리거 (${prefix}이름)`}
								</Button>
								<Button
									variant={method === "slash" ? "primary" : "secondary"}
									size="sm"
									disabled={saving || busy || Boolean(command)}
									onClick={() => setMethod("slash")}
								>
									슬래시 명령어 (/이름)
								</Button>
							</div>
						</Field>

						<Field
							htmlFor="cc-name"
							label="이름"
							description={
								method === "slash"
									? "한글, 영문 소문자, 숫자, -, _로 20자 이하"
									: "공백 없이 20자 이하, '도움말'은 쓸 수 없어요"
							}
						>
							<Input
								id="cc-name"
								type="text"
								placeholder="예: 아침브리핑"
								value={name}
								onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
									setName(e.target.value)
								}
								maxLength={20}
								disabled={saving}
							/>
						</Field>

						<Field
							htmlFor="cc-desc"
							label={method === "slash" ? "설명 (필수)" : "설명 (선택사항)"}
							description={
								method === "slash"
									? "명령어 목록에 보여요"
									: undefined
							}
						>
							<Input
								id="cc-desc"
								type="text"
								placeholder="이 명령어가 뭘 하는지 한 줄로"
								value={description}
								onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
									setDescription(e.target.value)
								}
								maxLength={100}
								disabled={saving}
							/>
						</Field>

						<Field
							label="실행 제한"
							description={
								roleAction
									? "역할을 바꾸는 스텝이 있어서 제한이 꼭 필요해요."
									: undefined
							}
						>
							<div className="space-y-2">
								<Select
									value={access?.mode ?? "everyone"}
									onValueChange={(value: string | null) => {
										if (value === "everyone") setAccess(null);
										else if (value === "roles")
											setAccess({ mode: "roles", roleIds: [] });
										else if (value === "permissions")
											setAccess({ mode: "permissions", permissions: [] });
									}}
								>
									<SelectTrigger size="sm" aria-label="실행 제한 방식">
										<SelectValue>
											{(value: string) =>
												value === "roles"
													? "특정 역할만"
													: value === "permissions"
														? "특정 권한 보유자만"
														: "모든 멤버"
											}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="everyone">모든 멤버</SelectItem>
										<SelectItem value="roles">특정 역할만</SelectItem>
										<SelectItem value="permissions">특정 권한 보유자만</SelectItem>
									</SelectContent>
								</Select>
								{access?.mode === "roles" && (
									<RoleSelect
										multiple
										roles={roles}
										value={access.roleIds ?? []}
										onChange={(roleIds) =>
											setAccess({ mode: "roles", roleIds: roleIds.slice(0, 10) })
										}
										placeholder="실행을 허용할 역할을 선택해 주세요 (하나 이상)"
										disabled={saving}
									/>
								)}
								{access?.mode === "permissions" && (
									<div className="flex flex-wrap gap-3">
										{PERMISSION_OPTIONS.map((option) => {
											const selected = access.permissions?.includes(option.value) ?? false;
											return (
												<label
													key={option.value}
													className="flex items-center gap-1.5 text-sm text-foreground"
												>
													<input
														type="checkbox"
														checked={selected}
														disabled={saving}
														onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
															const next = new Set(access.permissions ?? []);
															if (e.target.checked) next.add(option.value);
															else next.delete(option.value);
															setAccess({
																mode: "permissions",
																permissions: [...next],
															});
														}}
													/>
													{option.label}
												</label>
											);
										})}
									</div>
								)}
							</div>
						</Field>

						<div className="space-y-2">
							<div className="flex items-center justify-between">
								<p className="text-sm font-bold text-foreground">
									스텝 ({steps.length}/20)
								</p>
								<p
									className={`text-xs ${
										totalDelay > 600 ? "text-destructive" : "text-muted-foreground"
									}`}
								>
									대기 합계 {totalDelay}/600초
								</p>
							</div>
							<StepsEditor
								guildId={guildId}
								steps={steps}
								roles={roles}
								channels={channels ?? []}
								saving={saving || busy}
								onChange={setSteps}
							/>
							<p className="flex items-center gap-1 text-xs text-muted-foreground">
								<ArrowRight size={12} />
								{"메시지에 {argv0}, {argv1} 등을 넣으면 실행자가 입력한 인수로 바뀌어요."}
							</p>
						</div>
					</div>

					<div className="order-first flex shrink-0 flex-col gap-2 p-0 lg:border-l lg:border-border-subtle lg:pl-4 lg:order-none lg:col-start-2 lg:row-start-1 lg:min-h-0">
						<Button
							variant="outline"
							size="sm"
							aria-expanded={chatOpen}
							className="h-auto w-full justify-between whitespace-normal p-3 text-left lg:hidden"
							onClick={() => setChatOpen((v) => !v)}
						>
							<ChatPanelLabel />
							<ExpandChevron open={chatOpen} size={16} className="mt-0.5 shrink-0 text-muted-foreground" />
						</Button>
						<div className="hidden lg:block">
							<ChatPanelLabel />
						</div>

						<div
							className={`flex min-h-0 flex-col gap-2 lg:flex-1 ${
								chatOpen ? "flex" : "hidden lg:flex"
							}`}
						>
							<div
								ref={messagesRef}
								role="log"
								aria-live="polite"
								aria-label="AI 도우미 대화"
								className="max-h-80 min-h-0 flex-1 space-y-2 overflow-y-auto lg:max-h-none"
							>
								{chat.length === 0 ? (
									<p className="px-1 py-6 text-center text-xs text-muted-foreground">
										만들고 싶은 동작을 적어 보세요.
									</p>
								) : (
									chat.map((turn, index) =>
										turn.role === "user" ? (
											<p
												key={index}
												className="ml-auto max-w-[85%] rounded-menu bg-primary/10 px-3 py-2 text-sm text-primary-text shadow-control-boundary"
											>
												{turn.content}
											</p>
										) : (
											<div key={index} className="mr-auto max-w-[90%] space-y-1">
												<p className="text-2xs text-muted-foreground">시루</p>
												<div className="rounded-menu bg-surface-1 px-3 py-2 text-sm text-foreground shadow-control-boundary">
													{turn.content}
												</div>
											</div>
										),
									)
								)}
							</div>

							<div className="flex shrink-0 items-end gap-2">
								<Textarea
									ref={chatInputRef}
									aria-label="AI 도우미에게 보내는 메시지"
									placeholder={
										chat.length === 0
											? "예: 인사말 보내고 3초 뒤에 서버 규칙 요약 알려줘"
											: "예: 두 번째 메시지를 더 친근하게 바꿔줘"
									}
									value={prompt}
									onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
										setPrompt(e.target.value)
									}
									onKeyDown={handleChatKeyDown}
									maxLength={500}
									className="max-h-40 min-h-9 resize-none"
								/>
								<Button
									variant="primary"
									size="icon"
									aria-label="보내기"
									loading={busy}
									disabled={!prompt.trim()}
									icon={<ArrowUp size={16} />}
									onClick={() => void sendPrompt()}
								/>
							</div>

							<p className="shrink-0 text-sm text-muted-foreground">
								완료 버튼을 눌러야 서버에 저장돼요.
							</p>
						</div>
					</div>
				</div>

				<DialogFooter>
					<Button variant="ghost" onClick={requestClose} disabled={saving || busy}>
						취소
					</Button>
					<Button variant="primary" loading={saving} onClick={handleSave}>
						{command ? "수정 완료" : "만들기"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>

		<ConfirmDialog
			open={confirmDiscardOpen}
			title="변경 사항을 버릴까요?"
			confirmLabel="닫기"
			onClose={() => setConfirmDiscardOpen(false)}
			onConfirm={() => {
				setConfirmDiscardOpen(false);
				onClose();
			}}
		>
			저장하지 않은 명령어 설정이나 AI 도우미 대화가 사라져요.
		</ConfirmDialog>
		</>
	);
}
