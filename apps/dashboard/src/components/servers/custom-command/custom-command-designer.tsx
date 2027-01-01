"use client";

import { useRef, useState } from "react";
import type {
	CustomCommandAccentColor,
	CustomCommandDesign,
	CustomCommandDesignItem,
} from "@sirubot/utils/customCommand";
import {
	CUSTOM_COMMAND_ACCENT_COLOR_VALUES,
	CUSTOM_COMMAND_ACCENT_COLORS,
} from "@sirubot/utils/customCommand";
import { ArrowDown, ArrowUp, ChevronDown, Images, Plus, Trash2, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";

import { AssetPicker } from "../asset-picker";
import { PREVIEW_BOX_CLASS } from "../feature-layout";

import { useDesignUpload } from "./use-design-upload";
import { useListEditor } from "./use-list-editor";

const ACCENT_LABELS: Record<CustomCommandAccentColor, string> = {
	blue: "파랑",
	green: "초록",
	red: "빨강",
	purple: "보라",
	gray: "회색",
};

const KIND_OPTIONS: Array<{ value: CustomCommandDesignItem["kind"]; label: string }> = [
	{ value: "text", label: "텍스트" },
	{ value: "separator", label: "구분선" },
	{ value: "section", label: "섹션 (썸네일)" },
	{ value: "media", label: "이미지 갤러리" },
	{ value: "collapsible", label: "접기 목록" },
];

function accentHex(color: CustomCommandAccentColor): string {
	return `#${CUSTOM_COMMAND_ACCENT_COLOR_VALUES[color].toString(16).padStart(6, "0")}`;
}

function createDesignItem(kind: CustomCommandDesignItem["kind"]): CustomCommandDesignItem {
	switch (kind) {
		case "text":
			return { kind: "text", content: "" };
		case "separator":
			return { kind: "separator" };
		case "section":
			return { kind: "section", content: "", thumbnailUrl: "https://" };
		case "media":
			return { kind: "media", urls: ["https://"] };
		case "collapsible":
			return { kind: "collapsible", items: [{ title: "", content: "" }] };
	}
}

interface CustomCommandDesignerProps {
	guildId: string;
	design: CustomCommandDesign;
	saving: boolean;
	onChange: (design: CustomCommandDesign) => void;
}

const MEDIA_URL_LIMIT = 10;
const COLLAPSIBLE_ITEM_LIMIT = 10;

export function CustomCommandDesigner({
	guildId,
	design,
	saving,
	onChange,
}: CustomCommandDesignerProps) {
	const toast = useToast();
	const [pickerTarget, setPickerTarget] = useState<{ index: number; multiple: boolean } | null>(null);

	const designRef = useRef(design);
	designRef.current = design;

	const { keys: itemKeys, updateItem, moveItem, removeItem } = useListEditor(design.items, (items) =>
		onChange({ ...designRef.current, items }),
	);

	const changeKind = (index: number, kind: CustomCommandDesignItem["kind"]) => {
		updateItem(index, createDesignItem(kind));
	};

	const applyUrls = (index: number, kind: "section" | "media", urls: string[]) => {
		const item = designRef.current.items[index];
		if (!item) return;
		if (kind === "section" && item.kind === "section") {
			updateItem(index, {
				kind: "section",
				content: item.content,
				thumbnailUrl: urls[0] ?? item.thumbnailUrl,
			});
			return;
		}
		if (item.kind !== "media") return;
		const merged = [...item.urls, ...urls];
		updateItem(index, {
			kind: "media",
			urls: merged.slice(0, MEDIA_URL_LIMIT),
		});
		if (merged.length > MEDIA_URL_LIMIT) {
			toast.warning(`이미지는 ${MEDIA_URL_LIMIT}개까지만 넣을 수 있어요.`);
		}
	};

	const { uploading, singleFileInputRef, multiFileInputRef, requestUpload, handleUpload } = useDesignUpload(guildId, applyUrls);

	return (
		<div className="space-y-3 rounded-menu bg-muted/20 p-3">
			<div className="flex items-center justify-between gap-2">
				<p className="text-xs font-medium text-muted-foreground">
					{`디자인 메시지 (${design.items.length}/10)`}
				</p>
				<div className="flex items-center gap-1">
					{CUSTOM_COMMAND_ACCENT_COLORS.map((color) => (
						<button
							key={color}
							type="button"
							aria-label={`강조색 ${ACCENT_LABELS[color]}`}
							disabled={saving}
							className={`relative h-5 w-5 rounded-full border-2 after:absolute after:inset-y-[min(0px,calc((100%-44px)/2))] after:inset-x-[min(0px,calc((100%-24px)/2))] ${
								design.accentColor === color
									? "border-foreground"
									: "border-transparent"
							}`}
							style={{ backgroundColor: accentHex(color) }}
							onClick={() => onChange({ ...design, accentColor: color })}
						/>
					))}
				</div>
			</div>

			{design.items.map((item, index) => (
				<div
					key={itemKeys[index] ?? index}
					className="space-y-2 border-t border-border-subtle pt-3 first:border-t-0 first:pt-0"
				>
					<div className="flex items-center gap-2">
						<Select
							value={item.kind}
							onValueChange={(value: string | null) => {
								if (
									value === "text" ||
									value === "separator" ||
									value === "section" ||
									value === "media" ||
									value === "collapsible"
								) {
									changeKind(index, value);
								}
							}}
						>
							<SelectTrigger size="sm" aria-label="구성 요소 종류">
								<SelectValue>
									{(value: string) =>
										KIND_OPTIONS.find((option) => option.value === value)
											?.label ?? value
									}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{KIND_OPTIONS.map((option) => (
									<SelectItem key={option.value} value={option.value}>
										{option.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<div className="ml-auto flex items-center gap-1">
							<Button
								variant="icon"
								size="icon-xs"
								aria-label="위로 이동"
								disabled={index === 0 || saving}
								icon={<ArrowUp size={14} />}
								onClick={() => moveItem(index, -1)}
							/>
							<Button
								variant="icon"
								size="icon-xs"
								aria-label="아래로 이동"
								disabled={index === design.items.length - 1 || saving}
								icon={<ArrowDown size={14} />}
								onClick={() => moveItem(index, 1)}
							/>
							<Button
								variant="icon"
								size="icon-xs"
								aria-label="구성 요소 지우기"
								disabled={saving}
								icon={<Trash2 size={14} />}
								onClick={() => removeItem(index)}
							/>
						</div>
					</div>

					{item.kind === "text" && (
						<Textarea
							placeholder="마크다운 및 {argv0} 지원"
							value={item.content}
							onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
								updateItem(index, { kind: "text", content: e.target.value })
							}
							maxLength={2000}
							disabled={saving}
							className="min-h-12"
						/>
					)}
					{item.kind === "section" && (
						<div className="space-y-2">
							<Textarea
								placeholder="본문 ({argv0} 지원)"
								value={item.content}
								onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
									updateItem(index, {
										kind: "section",
										content: e.target.value,
										thumbnailUrl: item.thumbnailUrl,
									})
								}
								maxLength={2000}
								disabled={saving}
								className="min-h-12"
							/>
							<Input
								type="text"
								placeholder="썸네일 이미지 주소 (https://...)"
								value={item.thumbnailUrl}
								onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
									updateItem(index, {
										kind: "section",
										content: item.content,
										thumbnailUrl: e.target.value,
									})
								}
								disabled={saving}
							/>
							<div className="flex flex-wrap gap-2">
								<Button
									variant="secondary"
									size="sm"
									icon={<Upload size={16} />}
									loading={uploading}
									disabled={saving}
									onClick={() => requestUpload({ index, kind: "section" })}
								>
									업로드
								</Button>
								<Button
									variant="secondary"
									size="sm"
									icon={<Images size={16} />}
									disabled={saving}
									onClick={() => setPickerTarget({ index, multiple: false })}
								>
									에셋에서 선택
								</Button>
							</div>
						</div>
					)}
					{item.kind === "media" && (
						<div className="space-y-2">
							<Textarea
								placeholder="이미지 주소를 한 줄에 하나씩 (https://, 최대 10개)"
								value={item.urls.join("\n")}
								onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
									updateItem(index, {
										kind: "media",
										urls: e.target.value
											.split("\n")
											.map((url) => url.trim())
											.filter(Boolean),
									})
								}
								disabled={saving}
								className="min-h-12"
							/>
							<div className="flex flex-wrap gap-2">
								<Button
									variant="secondary"
									size="sm"
									icon={<Upload size={16} />}
									loading={uploading}
									disabled={saving}
									onClick={() => requestUpload({ index, kind: "media" })}
								>
									업로드
								</Button>
								<Button
									variant="secondary"
									size="sm"
									icon={<Images size={16} />}
									disabled={saving}
									onClick={() => setPickerTarget({ index, multiple: true })}
								>
									에셋에서 선택
								</Button>
							</div>
						</div>
					)}
					{item.kind === "collapsible" && (
						<div className="space-y-3">
							<p className="text-xs font-medium text-muted-foreground">
								{`접기 항목 (${item.items.length}/${COLLAPSIBLE_ITEM_LIMIT})`}
							</p>
							{item.items.map((entry, entryIndex) => {
								const updateEntry = (patch: Partial<typeof entry>) => {
									const nextItems = item.items.map((current, currentIndex) => {
										if (currentIndex !== entryIndex) return current;
										const merged = { ...current, ...patch };
										if (!merged.description) delete merged.description;
										return merged;
									});
									updateItem(index, { kind: "collapsible", items: nextItems });
								};
								const moveEntry = (delta: -1 | 1) => {
									const targetIndex = entryIndex + delta;
									if (targetIndex < 0 || targetIndex >= item.items.length) return;
									const nextItems = [...item.items];
									const [moved] = nextItems.splice(entryIndex, 1);
									if (!moved) return;
									nextItems.splice(targetIndex, 0, moved);
									updateItem(index, { kind: "collapsible", items: nextItems });
								};
								const removeEntry = () => {
									if (item.items.length <= 1) return;
									updateItem(index, {
										kind: "collapsible",
										items: item.items.filter((_, currentIndex) => currentIndex !== entryIndex),
									});
								};

								return (
									<div
										key={entryIndex}
										className="space-y-2 border-t border-border-subtle pt-2.5 first:border-t-0 first:pt-0"
									>
										<div className="flex items-center gap-2">
											<span className="text-xs font-medium text-muted-foreground">
												{`항목 ${entryIndex + 1}`}
											</span>
											<div className="ml-auto flex items-center gap-1">
												<Button
													variant="ghost"
													size="icon-xs"
													aria-label={`접기 항목 ${entryIndex + 1} 위로 이동`}
													disabled={entryIndex === 0 || saving}
													icon={<ArrowUp size={14} />}
													onClick={() => moveEntry(-1)}
												/>
												<Button
													variant="ghost"
													size="icon-xs"
													aria-label={`접기 항목 ${entryIndex + 1} 아래로 이동`}
													disabled={entryIndex === item.items.length - 1 || saving}
													icon={<ArrowDown size={14} />}
													onClick={() => moveEntry(1)}
												/>
												<Button
													variant="ghost"
													size="icon-xs"
													aria-label={`접기 항목 ${entryIndex + 1} 지우기`}
													disabled={item.items.length <= 1 || saving}
													icon={<Trash2 size={14} />}
													onClick={removeEntry}
												/>
											</div>
										</div>
										<Input
											type="text"
											aria-label={`접기 항목 ${entryIndex + 1} 제목`}
											placeholder="제목 (필수, 최대 100자)"
											value={entry.title}
											maxLength={100}
											disabled={saving}
											onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
												updateEntry({ title: e.target.value })
											}
										/>
										<Input
											type="text"
											aria-label={`접기 항목 ${entryIndex + 1} 설명`}
											placeholder="설명 (선택, 최대 100자)"
											value={entry.description ?? ""}
											maxLength={100}
											disabled={saving}
											onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
												updateEntry({ description: e.target.value || undefined })
											}
										/>
										<Textarea
											aria-label={`접기 항목 ${entryIndex + 1} 내용`}
											placeholder="펼쳤을 때 표시할 내용 ({argv0} 지원)"
											value={entry.content}
											maxLength={2000}
											disabled={saving}
											className="min-h-12"
											onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
												updateEntry({ content: e.target.value })
											}
										/>
									</div>
								);
							})}
							<Button
								variant="ghost"
								size="sm"
								disabled={item.items.length >= COLLAPSIBLE_ITEM_LIMIT || saving}
								icon={<Plus size={16} />}
								onClick={() =>
									updateItem(index, {
										kind: "collapsible",
										items: [...item.items, { title: "", content: "" }],
									})
								}
							>
								접기 항목 추가
							</Button>
						</div>
					)}
				</div>
			))}

			<Button
				variant="secondary"
				size="sm"
				disabled={design.items.length >= 10 || saving}
				icon={<Plus size={16} />}
				onClick={() =>
					onChange({ ...design, items: [...design.items, createDesignItem("text")] })
				}
			>
				구성 요소 추가
			</Button>

			<input
				ref={singleFileInputRef}
				type="file"
				accept="image/png,image/jpeg,image/webp,image/gif"
				className="hidden"
				onChange={(event) => {
					void handleUpload(event.target.files);
					event.target.value = "";
				}}
			/>
			<input
				ref={multiFileInputRef}
				type="file"
				multiple
				accept="image/png,image/jpeg,image/webp,image/gif"
				className="hidden"
				onChange={(event) => {
					void handleUpload(event.target.files);
					event.target.value = "";
				}}
			/>

			<AssetPicker
				guildId={guildId}
				multiple={pickerTarget?.multiple ?? false}
				open={pickerTarget !== null}
				onClose={() => setPickerTarget(null)}
				onSelect={(urls) => {
					if (!pickerTarget) return;
					const item = designRef.current.items[pickerTarget.index];
					if (item) applyUrls(pickerTarget.index, item.kind === "media" ? "media" : "section", urls);
					setPickerTarget(null);
				}}
			/>

			<DesignPreview design={design} />
		</div>
	);
}

export function DesignPreview({ design }: { design: CustomCommandDesign }) {
	return (
		<div className={PREVIEW_BOX_CLASS}>
			<p className="mb-2 text-xs text-muted-foreground">미리보기</p>
			<div
				className="space-y-1 rounded-menu border-l-4 bg-surface-1 p-3"
				style={{ borderLeftColor: accentHex(design.accentColor) }}
			>
				{design.items.map((item, index) => {
					switch (item.kind) {
						case "text":
							return (
								<div key={index} className="space-y-0.5">
									{item.content.split("\n").map((line, lineIndex) =>
										line.startsWith("## ") ? (
											<p
												key={lineIndex}
												className="text-sm font-bold text-foreground"
											>
												{line.slice(3)}
											</p>
										) : (
											<p
												key={lineIndex}
												className="whitespace-pre-wrap text-sm text-foreground"
											>
												{line}
											</p>
										),
									)}
								</div>
							);
						case "separator":
							return <div key={index} className="my-2 h-px bg-border" />;
						case "section":
							return (
								<div key={index} className="flex items-start gap-2">
									<p className="flex-1 whitespace-pre-wrap text-sm text-foreground">
										{item.content}
									</p>
									{/* eslint-disable-next-line @next/next/no-img-element */}
									<img
										src={item.thumbnailUrl}
										alt=""
										referrerPolicy="no-referrer"
										className="h-14 w-14 shrink-0 rounded object-cover"
									/>
								</div>
							);
						case "media":
							return (
								<div key={index} className="flex flex-wrap gap-1">
									{item.urls.slice(0, 10).map((url, urlIndex) => (
										// eslint-disable-next-line @next/next/no-img-element
										<img
											key={urlIndex}
											src={url}
											alt=""
											referrerPolicy="no-referrer"
											className="h-20 rounded object-cover"
										/>
									))}
								</div>
							);
						case "collapsible":
							return (
								<div key={index} className="space-y-1">
									{item.items.map((entry, entryIndex) => (
										<details
											key={entryIndex}
											className="group rounded-control border border-border-subtle bg-surface-2 px-3 py-2"
										>
											<summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-foreground">
												<span className="min-w-0 flex-1 truncate">
													{entry.title || `접기 항목 ${entryIndex + 1}`}
													{entry.description && (
														<span className="ml-2 text-xs font-normal text-muted-foreground">
															{entry.description}
														</span>
													)}
												</span>
												<ChevronDown
													size={14}
													aria-hidden
													className="shrink-0 text-muted-foreground transition-transform duration-fast group-open:rotate-180"
												/>
											</summary>
											<p className="mt-2 border-t border-border-subtle pt-2 whitespace-pre-wrap text-sm text-foreground">
												{entry.content}
											</p>
										</details>
									))}
								</div>
							);
					}
				})}
			</div>
		</div>
	);
}
