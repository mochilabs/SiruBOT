"use client";

import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
  BUILTIN_EQ_PRESETS,
  EQ_PRESET_MAX_PER_USER,
  EQ_PRESET_NAME_MAX_LENGTH,
  type EqPresetRef,
  type UserEqPreset,
} from "@sirubot/utils/audioFilters";

import { SubmitStateIcon } from "@/components/motion/form-icons";
import { Collapse } from "@/components/motion/primitives";
import { BookmarkPinIcon, TrashConfirmIcon } from "@/components/motion/ui-icons";
import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { Field } from "@/components/primitives/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { createApiFetcher, useGuildResource } from "@/lib/swr";
import { withPending } from "@/lib/with-pending";

const presetsFetcher = createApiFetcher<{ presets: UserEqPreset[] }>(
  "프리셋 목록을 불러오지 못했어요.",
);

interface FilterPresetManagerProps {
  guildId: string;
  currentBands: readonly number[];
  activePreset: EqPresetRef | null;
  isModified: boolean;
  disabled: boolean;
  onApplyBuiltin: (presetId: string) => Promise<void>;
  onApplyUser: (presetId: string) => Promise<void>;
  trailing?: ReactNode;
}

type PresetRequestResult = { ok: true } | { ok: false; error: string | null; network: boolean };

async function requestPresetChange(
  guildId: string,
  method: "POST" | "DELETE",
  payload: Record<string, unknown>,
): Promise<PresetRequestResult> {
  try {
    const res = await fetch(`/api/servers/${guildId}/player/filter-presets`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    return { ok: false, error: body?.error ?? null, network: false };
  } catch {
    return { ok: false, error: null, network: true };
  }
}

function presetErrorMessage(result: { error: string | null; network: boolean }, fallback: string): string {
  if (result.network) return `${fallback} 연결 상태를 확인해 주세요.`;
  return result.error ?? fallback;
}

export function FilterPresetManager({
  guildId,
  currentBands,
  activePreset,
  isModified,
  disabled,
  onApplyBuiltin,
  onApplyUser,
  trailing,
}: FilterPresetManagerProps) {
  const toast = useToast();
  const {
    data: presetsData,
    mutate: mutatePresets,
  } = useGuildResource<{ presets: UserEqPreset[] }>(
    guildId,
    "/player/filter-presets",
    { fetcher: presetsFetcher },
  );

  const userPresets = useMemo(() => presetsData?.presets ?? [], [presetsData]);
  const atMaxPresets = userPresets.length >= EQ_PRESET_MAX_PER_USER;

  const [saveOpen, setSaveOpen] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [overwritten, setOverwritten] = useState(false);
  useEffect(() => {
    if (!overwritten) return;
    const timer = setTimeout(() => setOverwritten(false), 1200);
    return () => clearTimeout(timer);
  }, [overwritten]);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const selectedValue = activePreset
    ? `${activePreset.kind}:${activePreset.id}`
    : "";

  const activeUserPreset = useMemo(() => {
    if (activePreset?.kind !== "user") return null;
    return userPresets.find((preset) => preset.id === activePreset.id) ?? null;
  }, [activePreset, userPresets]);

  const selectItems = useMemo(() => {
    const items: Record<string, string> = {};
    for (const preset of BUILTIN_EQ_PRESETS) {
      items[`builtin:${preset.id}`] = preset.label;
    }
    for (const preset of userPresets) {
      items[`user:${preset.id}`] = preset.name;
    }
    if (activePreset && !(selectedValue in items)) {
      items[selectedValue] = activePreset.name;
    }
    return items;
  }, [activePreset, selectedValue, userPresets]);

  const handleSelectChange = (value: string | null) => {
    if (!value || disabled) return;
    const separator = value.indexOf(":");
    if (separator === -1) return;
    const kind = value.slice(0, separator);
    const id = value.slice(separator + 1);
    if (kind === "builtin") {
      void onApplyBuiltin(id);
    } else if (kind === "user") {
      void onApplyUser(id);
    }
  };

  const handleOpenSaveForm = () => {
    setNameError(null);
    setPresetName("");
    setSaveOpen(true);
  };

  const handleSaveNew = async (event: React.FormEvent) => {
    event.preventDefault();
    if (disabled || saving) return;

    const trimmed = presetName.trim();
    if (!trimmed) {
      setNameError("프리셋 이름을 입력해 주세요.");
      return;
    }
    if (trimmed.length > EQ_PRESET_NAME_MAX_LENGTH) {
      setNameError(
        `프리셋 이름은 최대 ${EQ_PRESET_NAME_MAX_LENGTH}자까지 입력할 수 있어요.`,
      );
      return;
    }
    if (atMaxPresets) {
      setNameError(
        `사용자 프리셋은 최대 ${EQ_PRESET_MAX_PER_USER}개까지 저장할 수 있어요.`,
      );
      return;
    }

    await withPending(setSaving, async () => {
      setNameError(null);
      const result = await requestPresetChange(guildId, "POST", { name: trimmed, bands: [...currentBands] });
      if (!result.ok) {
        const message = presetErrorMessage(result, "프리셋을 저장하지 못했어요.");
        setNameError(message);
        toast.error(message);
        return;
      }
      await mutatePresets();
      toast.success(`"${trimmed}" 프리셋을 저장했어요.`);
      setSaveOpen(false);
      setPresetName("");
    });
  };

  const handleOverwrite = async () => {
    if (disabled || saving || activePreset?.kind !== "user") return;
    const targetName = activeUserPreset?.name ?? activePreset.name;

    await withPending(setSaving, async () => {
      const result = await requestPresetChange(guildId, "POST", {
        presetId: activePreset.id,
        name: targetName,
        bands: [...currentBands],
      });
      if (!result.ok) {
        toast.error(presetErrorMessage(result, "프리셋을 덮어쓰지 못했어요."));
        return;
      }
      await mutatePresets();
      toast.success(`"${targetName}" 프리셋을 덮어썼어요.`);
      setOverwritten(true);
    });
  };

  const handleDelete = async () => {
    if (disabled || deleting || activePreset?.kind !== "user") return;
    const targetName = activeUserPreset?.name ?? activePreset.name;

    await withPending(setDeleting, async () => {
      const result = await requestPresetChange(guildId, "DELETE", { presetId: activePreset.id });
      if (!result.ok) {
        toast.error(presetErrorMessage(result, "프리셋을 삭제하지 못했어요."));
        return;
      }
      await mutatePresets();
      toast.success(`"${targetName}" 프리셋을 삭제했어요.`);
      setConfirmDeleteOpen(false);
    });
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <Select
          value={selectedValue}
          items={selectItems}
          onValueChange={handleSelectChange}
          disabled={disabled}
        >
          <SelectTrigger
            size="sm"
            className="h-8 min-w-0 flex-1 sm:min-w-44 sm:flex-none"
            aria-label="EQ 프리셋 선택"
          >
            <SelectValue placeholder="프리셋 선택" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>기본 프리셋</SelectLabel>
              {BUILTIN_EQ_PRESETS.map((preset) => (
                <SelectItem key={preset.id} value={`builtin:${preset.id}`}>
                  {preset.label}
                </SelectItem>
              ))}
            </SelectGroup>
            {userPresets.length > 0 && (
              <SelectGroup>
                <SelectLabel>
                  내 프리셋 ({userPresets.length}/{EQ_PRESET_MAX_PER_USER})
                </SelectLabel>
                {userPresets.map((preset) => (
                  <SelectItem key={preset.id} value={`user:${preset.id}`}>
                    {preset.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
          </SelectContent>
        </Select>

        {activePreset && isModified && (
          <>
            <Badge variant="warning" size="sm" className="hidden shrink-0 sm:inline-flex">
              수정됨
            </Badge>
            <Badge variant="warning" size="sm" dot className="shrink-0 sm:hidden">
              <span className="sr-only">수정됨</span>
            </Badge>
          </>
        )}

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            icon={<BookmarkPinIcon saved={saveOpen} size={14} />}
            className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            aria-label="새 프리셋으로 저장"
            disabled={disabled || saving || atMaxPresets}
            onClick={handleOpenSaveForm}
          >
            <span className="sr-only sm:not-sr-only">새로 저장</span>
          </Button>

          {activePreset?.kind === "user" && (
            <>
              <Button
                variant="ghost"
                size="sm"
                icon={<SubmitStateIcon state={saving ? "loading" : overwritten ? "success" : "idle"} size={14} />}
                className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                aria-label="현재 프리셋 덮어쓰기"
                disabled={disabled}
                onClick={() => void handleOverwrite()}
                title="덮어쓰기"
              >
                <span className="sr-only sm:not-sr-only">덮어쓰기</span>
              </Button>
              <Button
                variant="danger"
                size="sm"
                icon={<TrashConfirmIcon armed={confirmDeleteOpen} size={14} />}
                className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                aria-label="현재 프리셋 삭제"
                disabled={disabled || deleting}
                onClick={() => setConfirmDeleteOpen(true)}
                title="삭제"
              >
                <span className="sr-only sm:not-sr-only">삭제</span>
              </Button>
            </>
          )}
          {trailing}
        </div>
      </div>

      <Collapse open={atMaxPresets}>
        <p role="status" className="text-xs text-warning">
          사용자 프리셋은 최대 {EQ_PRESET_MAX_PER_USER}개까지 저장할 수 있어요. 기존
          프리셋을 덮어쓰거나 삭제해 주세요.
        </p>
      </Collapse>

      {saveOpen && (
        <form
          onSubmit={(event) => void handleSaveNew(event)}
          className="flex flex-col gap-2 rounded-control bg-surface-1 p-3 sm:flex-row sm:items-end"
        >
          <div className="min-w-0 flex-1">
            <Field
              label="새 프리셋 이름"
              description={`최대 ${EQ_PRESET_NAME_MAX_LENGTH}자 (${presetName.trim().length}/${EQ_PRESET_NAME_MAX_LENGTH})`}
              error={nameError ?? undefined}
            >
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  value={presetName}
                  onChange={(event) => {
                    setPresetName(event.target.value);
                    if (nameError) setNameError(null);
                  }}
                  placeholder="예: 나만의 베이스"
                  disabled={disabled || saving}
                />
              )}
            </Field>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={saving}
              disabled={disabled || atMaxPresets}
            >
              저장
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => {
                setSaveOpen(false);
                setNameError(null);
              }}
            >
              취소
            </Button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="프리셋 삭제"
        confirmLabel="삭제"
        loading={deleting}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void handleDelete()}
      >
        <p>
          &ldquo;{activeUserPreset?.name ?? activePreset?.name}&rdquo; 프리셋을
          삭제할까요? 삭제한 프리셋은 되돌릴 수 없어요.
        </p>
      </ConfirmDialog>
    </div>
  );
}
