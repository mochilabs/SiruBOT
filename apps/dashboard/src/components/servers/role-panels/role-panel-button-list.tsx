"use client";

import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from "react";
import type { RolePanelButton, RolePanelMode } from "@sirubot/utils/rolePanel";
import { GripVertical, Plus, Trash2 } from "lucide-react";

import { RoleSelect } from "@/components/discord/role-select";
import { Button } from "@/components/ui/button";
import { EmojiPicker } from "@/components/ui/emoji-picker";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { useGuildRoles } from "@/hooks/use-guild-settings";
import { cn } from "@/lib/utils";

import { BUTTON_STYLE_META, BUTTON_STYLES } from "./role-panel-meta";

/** Editable role rows (drag or arrow-key reordering on the grip, role, emoji, label, style) and the add button. */
export function RolePanelButtonList({
  buttons,
  onButtonsChange: setButtons,
  roles,
  mode,
  maxItems,
  saving,
}: {
  buttons: RolePanelButton[];
  onButtonsChange: Dispatch<SetStateAction<RolePanelButton[]>>;
  roles: ReturnType<typeof useGuildRoles>["roles"];
  mode: RolePanelMode;
  maxItems: number;
  saving: boolean;
}) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const rowRefs = useRef<(HTMLLIElement | null)[]>([]);
  const gripRefs = useRef(new Map<string, HTMLButtonElement>());
  const focusAfterMove = useRef<string | null>(null);

  useEffect(() => {
    const id = focusAfterMove.current;
    if (!id) return;
    focusAfterMove.current = null;
    gripRefs.current.get(id)?.focus();
  }, [buttons]);

  const rowIndexAt = (clientY: number) => {
    const rects = rowRefs.current
      .slice(0, buttons.length)
      .map((node) => node?.getBoundingClientRect());
    const first = rects[0];
    if (!first || clientY < first.top) return 0;
    const found = rects.findIndex((rect) => rect && clientY >= rect.top && clientY <= rect.bottom);
    return found === -1 ? buttons.length - 1 : found;
  };

  const addButton = () => {
    if (buttons.length >= maxItems) return;
    setButtons((prev) => [
      ...prev,
      {
        id: `temp-${Date.now()}`,
        roleId: "",
        label: "",
        emoji: null,
        style: "secondary",
        position: prev.length,
      },
    ]);
  };

  const updateButton = (id: string, partial: Partial<RolePanelButton>) => {
    setButtons((prev) =>
      prev.map((b) => (b.id === id ? { ...b, ...partial } : b)),
    );
  };

  const moveButton = (from: number, to: number) => {
    if (from === to || to < 0 || to >= buttons.length) return;
    setButtons((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      if (item) next.splice(to, 0, item);
      return next;
    });
  };

  const removeButton = (id: string) => {
    setButtons((prev) => prev.filter((b) => b.id !== id));
  };

  const moveByKey = (index: number, delta: number) => {
    const to = index + delta;
    if (to < 0 || to >= buttons.length) return;
    focusAfterMove.current = buttons[index]?.id ?? null;
    moveButton(index, to);
  };

  const styleDot = (style: RolePanelButton["style"]) => {
    const meta = BUTTON_STYLE_META[style] ?? BUTTON_STYLE_META.secondary;
    return (
      <span className="flex min-w-0 items-center gap-2">
        <span className={cn("size-2.5 shrink-0 rounded-full", meta.dotClass)} aria-hidden />
        <span className="truncate">{meta.label}</span>
      </span>
    );
  };

  const canReorder = buttons.length > 1 && !saving;

  return (
    <div className="space-y-3">
      {buttons.length === 0 ? (
        <p className="py-2 text-center text-xs text-muted-foreground">
          아직 추가된 역할이 없어요. 아래 버튼으로 역할을 추가해 주세요.
        </p>
      ) : (
        <ol className="divide-y divide-border-subtle">
          {buttons.map((button, index) => {
            const name = button.label.trim() || "역할";
            return (
              <li
                key={button.id}
                ref={(node) => {
                  rowRefs.current[index] = node;
                }}
                className={cn(
                  "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 py-3 transition-opacity duration-fast",
                  dragIndex === index && "opacity-50",
                  overIndex === index &&
                    dragIndex !== null &&
                    dragIndex !== index &&
                    "rounded-row ring-2 ring-ring",
                )}
              >
                <Button
                  ref={(node: HTMLButtonElement | null) => {
                    if (node) gripRefs.current.set(button.id, node);
                    else gripRefs.current.delete(button.id);
                  }}
                  variant="ghost"
                  size="icon-sm"
                  disabled={!canReorder}
                  aria-label={`${index + 1}번째 ${name} 순서 바꾸기 (위·아래 화살표 키)`}
                  className="touch-none cursor-grab text-muted-foreground active:cursor-grabbing"
                  onKeyDown={(event) => {
                    if (event.key === "ArrowUp") {
                      event.preventDefault();
                      moveByKey(index, -1);
                    } else if (event.key === "ArrowDown") {
                      event.preventDefault();
                      moveByKey(index, 1);
                    }
                  }}
                  onPointerDown={(event) => {
                    if (!canReorder) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setDragIndex(index);
                    setOverIndex(index);
                  }}
                  onPointerMove={(event) => {
                    if (dragIndex !== index) return;
                    setOverIndex(rowIndexAt(event.clientY));
                  }}
                  onPointerUp={(event) => {
                    if (dragIndex !== index) return;
                    event.currentTarget.releasePointerCapture(event.pointerId);
                    const target = rowIndexAt(event.clientY);
                    setDragIndex(null);
                    setOverIndex(null);
                    moveButton(index, target);
                  }}
                  onPointerCancel={() => {
                    setDragIndex(null);
                    setOverIndex(null);
                  }}
                >
                  <GripVertical size={16} />
                </Button>

                <RoleSelect
                  roles={roles}
                  value={button.roleId || ""}
                  onChange={(roleId) => {
                    const matchedRole = roles?.find((r) => r.id === roleId);
                    updateButton(button.id, {
                      roleId,
                      ...(!button.label.trim() && matchedRole
                        ? { label: matchedRole.name }
                        : {}),
                    });
                  }}
                  disabled={saving}
                  placeholder="역할을 선택해 주세요"
                />

                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => removeButton(button.id)}
                  disabled={saving}
                  aria-label={`${name} 버튼 제거`}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 size={14} />
                </Button>

                <div className="col-start-2 flex min-w-0 flex-wrap items-center gap-2">
                  <EmojiPicker
                    value={button.emoji}
                    onChange={(emoji) => updateButton(button.id, { emoji })}
                    required={mode === "reaction"}
                    disabled={saving}
                    placeholder="이모지"
                  />

                  <Input
                    value={button.label}
                    onChange={(e) => updateButton(button.id, { label: e.target.value })}
                    maxLength={80}
                    disabled={saving}
                    placeholder="버튼 라벨"
                    aria-label={`${index + 1}번째 버튼 라벨`}
                    className="h-9 min-w-[8rem] flex-1 max-sm:h-9"
                  />

                  {mode === "button" ? (
                    <Select
                      value={button.style}
                      onValueChange={(value) =>
                        value &&
                        updateButton(button.id, {
                          style: value as RolePanelButton["style"],
                        })
                      }
                      disabled={saving}
                    >
                      <SelectTrigger className="w-36 shrink-0" aria-label="버튼 색상">
                        <SelectValue>
                          {(value: RolePanelButton["style"]) => styleDot(value)}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {BUTTON_STYLES.map((style) => (
                          <SelectItem key={style} value={style}>
                            {styleDot(style)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <div className="flex items-center justify-between pt-1">
        <Button
          variant="outline"
          size="sm"
          onClick={addButton}
          disabled={saving || buttons.length >= maxItems}
        >
          <Plus size={14} /> 역할 추가
        </Button>
        <span className="text-xs text-muted-foreground">
          최대 {maxItems}개
        </span>
      </div>

    </div>
  );
}
