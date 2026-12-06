"use client";

import type { GreetingLayer } from "@sirubot/utils/memberGreeting";
import { ChevronDown, ChevronUp, Copy, Image as ImageIcon, Shapes, Trash2, Type, UserRound } from "lucide-react";

import { EyeToggleIcon } from "@/components/motion/form-icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { layerLabel } from "./greeting-draw";

function layerTypeIcon(layer: GreetingLayer): React.ReactNode {
	switch (layer.type) {
		case "text":
			return <Type size={14} aria-hidden />;
		case "avatar":
			return <UserRound size={14} aria-hidden />;
		case "image":
			return <ImageIcon size={14} aria-hidden />;
		case "shape":
			return <Shapes size={14} aria-hidden />;
	}
}

interface LayerPanelProps {
	layers: GreetingLayer[];
	selectedIds: readonly string[];
	saving: boolean;
	onSelect: (id: string, additive: boolean) => void;
	onToggleHidden: (id: string) => void;
	onRemove: (id: string) => void;
	onDuplicate: (id: string) => void;
	onMove: (id: string, dir: 1 | -1) => void;
}

export function LayerPanel({ layers, selectedIds, saving, onSelect, onToggleHidden, onRemove, onDuplicate, onMove }: LayerPanelProps) {
	if (layers.length === 0) {
		return <p className="text-sm text-muted-foreground">아직 레이어가 없어요. 요소 추가에서 텍스트, 아바타, 이미지, 도형을 넣을 수 있어요.</p>;
	}
	const display = [...layers].map((layer, index) => ({ layer, arrayIndex: index })).reverse();

	return (
		<ul className="space-y-1.5" role="list">
			{display.map(({ layer, arrayIndex }) => {
				const selected = selectedIds.includes(layer.id);
				const hidden = layer.hidden === true;
				return (
					<li
						key={layer.id}
						className={cn(
							"flex flex-wrap items-center gap-1 rounded-control p-1 hover:bg-surface-2",
							selected && "bg-surface-2 ring-2 ring-ring"
						)}
					>
						<button
							type="button"
							onClick={(event) => onSelect(layer.id, event.shiftKey || event.ctrlKey || event.metaKey)}
							aria-pressed={selected}
							className="flex min-w-0 flex-1 items-center gap-2 rounded-control px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
						>
							<span className={cn("text-muted-foreground", hidden && "opacity-40")} aria-hidden>
								{layerTypeIcon(layer)}
							</span>
							<span className={cn("min-w-0 flex-1 truncate text-xs font-semibold", hidden ? "text-muted-foreground" : "text-foreground")}>
								{layerLabel(layer)}
							</span>
						</button>
						<Button
							variant="ghost"
							size="icon-sm"
							icon={<EyeToggleIcon visible={!hidden} size={14} />}
							aria-label={hidden ? "레이어 보이기" : "레이어 숨기기"}
							title={hidden ? "보이기" : "숨기기"}
							onClick={() => onToggleHidden(layer.id)}
							disabled={saving}
						/>
						{selected && (
							<div className="flex w-full justify-end gap-1">
						<Button
							variant="ghost"
							size="icon-sm"
							icon={<ChevronUp size={14} />}
							aria-label="레이어 앞으로"
							title="앞으로"
							onClick={() => onMove(layer.id, 1)}
							disabled={saving || arrayIndex === layers.length - 1}
						/>
						<Button
							variant="ghost"
							size="icon-sm"
							icon={<ChevronDown size={14} />}
							aria-label="레이어 뒤로"
							title="뒤로"
							onClick={() => onMove(layer.id, -1)}
							disabled={saving || arrayIndex === 0}
						/>
						<Button
							variant="ghost"
							size="icon-sm"
							icon={<Copy size={14} />}
							aria-label="레이어 복제"
							title="복제"
							onClick={() => onDuplicate(layer.id)}
							disabled={saving}
						/>
						<Button
							variant="ghost"
							size="icon-sm"
							icon={<Trash2 size={14} />}
							aria-label="레이어 삭제"
							title="삭제"
							onClick={() => onRemove(layer.id)}
							disabled={saving}
						/>
							</div>
						)}
					</li>
				);
			})}
		</ul>
	);
}
