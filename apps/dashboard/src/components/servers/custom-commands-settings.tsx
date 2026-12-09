"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CUSTOM_COMMAND_MAX_PER_GUILD,
  CUSTOM_COMMAND_MAX_SLASH_PER_GUILD,
  CUSTOM_COMMAND_PREFIX_DEFAULT,
  validateCustomCommandPrefix,
} from "@sirubot/utils/customCommand";
import { Pencil, Plus, SquareSlash } from "lucide-react";

import { RefreshSpinIcon, TrashConfirmIcon } from "@/components/motion/ui-icons";
import { Field } from "@/components/primitives/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useConfirmDelete } from "@/hooks/use-confirm-delete";
import { type ApiError,toApiError, toError } from "@/lib/api-error";
import type {
  CustomCommandsState,
  CustomCommandSummary,
} from "@/lib/custom-commands";
import { notifyApiError } from "@/lib/notify";
import { withPending } from "@/lib/with-pending";

import { CustomCommandEditor } from "./custom-command/custom-command-editor";
import { CollectionEmpty, CollectionList, CollectionRow, CollectionSection } from "./feature-collection";
import { FeatureSection } from "./feature-layout";
import { FeaturePage } from "./feature-page";

function CustomCommandsPanel({ guildId }: { guildId: string }) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<CustomCommandsState | null>(null);
  const [prefixInput, setPrefixInput] = useState(CUSTOM_COMMAND_PREFIX_DEFAULT);
  const [savingPrefix, setSavingPrefix] = useState(false);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [editor, setEditor] = useState<
    { open: true; command: CustomCommandSummary | null } | { open: false }
  >({ open: false });
  const { armedId: confirmDeleteId, request: requestDelete } = useConfirmDelete();

  const applyState = useCallback((next: CustomCommandsState) => {
    setState(next);
    setPrefixInput(next.prefix);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    (async () => {
      try {
        const res = await fetch(`/api/servers/${guildId}/custom-commands`, {
          cache: "no-store",
        });
        if (!res.ok)
          throw await toApiError(res, "커스텀 명령어를 불러오지 못했어요.");
        const data: CustomCommandsState = await res.json();
        if (!cancelled) applyState(data);
      } catch (error) {
        if (!cancelled)
          setLoadError(toError(error, "커스텀 명령어를 불러오지 못했어요."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [guildId, applyState, retryToken]);

  const prefixDirty = state !== null && prefixInput !== state.prefix;

  const handleSavePrefix = async () => {
    const prefixError = validateCustomCommandPrefix(prefixInput);
    if (prefixError) {
      toast.error(prefixError);
      return;
    }
    await withPending(setSavingPrefix, async () => {
      try {
        const res = await fetch(`/api/servers/${guildId}/custom-commands`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prefix: prefixInput }),
        });
        if (!res.ok) throw await toApiError(res, "접두사 저장에 실패했어요.");
        applyState((await res.json()) as CustomCommandsState);
        toast.success("접두사를 저장했어요.", "봇이 곧 새 접두사를 적용해요.");
      } catch (error) {
        notifyApiError(error, "접두사 저장에 실패했어요.");
      }
    });
  };

  const handleDelete = async (command: CustomCommandSummary) => {
    if (!requestDelete(command.id)) return;
    try {
      const res = await fetch(
        `/api/servers/${guildId}/custom-commands/${command.id}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw await toApiError(res, "삭제에 실패했어요.");
      applyState((await res.json()) as CustomCommandsState);
      toast.success(`\`${command.name}\` 커스텀 명령어를 삭제했어요.`);
    } catch (error) {
      notifyApiError(error, "삭제에 실패했어요.");
    }
  };

  const commands = state?.commands ?? [];
  const prefix = state?.prefix ?? CUSTOM_COMMAND_PREFIX_DEFAULT;
  const openNew = () => setEditor({ open: true, command: null });
  const retry = () => {
    setLoading(true);
    setRetryToken((t) => t + 1);
  };

  return (
    <FeaturePage
      header={{
        title: "커스텀 명령어",
        description: "메시지 트리거와 슬래시 명령어를 만들고 관리해요. 예: !아침브리핑 또는 /아침브리핑",
        action: (
          <Button variant="primary" size="sm" icon={<Plus size={16} />} onClick={openNew}>
            명령어 추가
          </Button>
        ),
      }}
      loading={loading}
      error={loadError}
      onRetry={retry}
      saveBar={{ dirty: prefixDirty, saving: savingPrefix, onSave: handleSavePrefix }}
    >
      <FeatureSection title="접두사">
        <Field
          htmlFor="cc-prefix"
          label="접두사"
          description={`채팅에 \`${prefixInput}아침브리핑\`처럼 입력하면 실행돼요. 길이 1~3자, 공백 불가. \`${prefixInput}도움말\`은 목록을 보여주는 예약어예요.`}
        >
          <Input
            id="cc-prefix"
            type="text"
            value={prefixInput}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPrefixInput(e.target.value)}
            maxLength={3}
            disabled={savingPrefix}
            className="max-w-24"
          />
        </Field>
      </FeatureSection>

      <CollectionSection
        title="명령어 목록"
        count={`${commands.length}/${CUSTOM_COMMAND_MAX_PER_GUILD}`}
        action={
          <Button
            variant="icon"
            size="sm"
            aria-label="목록 새로고침"
            disabled={prefixDirty || savingPrefix}
            icon={<RefreshSpinIcon spinning={loading} burstKey={retryToken} />}
            onClick={retry}
          />
        }
        footer={`슬래시 슬롯 ${state?.slashCount ?? 0}/${CUSTOM_COMMAND_MAX_SLASH_PER_GUILD}개. 채팅에 ${prefix}도움말을 입력하면 멤버가 목록을 볼 수 있어요.`}
      >
        {commands.length === 0 ? (
          <CollectionEmpty
            icon={SquareSlash}
            title="커스텀 명령어가 없어요"
            description="AI로 초안을 만들거나 스텝을 직접 조합할 수 있어요."
            action={
              <Button variant="primary" icon={<Plus size={16} />} onClick={openNew}>
                명령어 추가
              </Button>
            }
          />
        ) : (
          <CollectionList>
            {commands.map((command) => (
              <CollectionRow
                key={command.id}
                title={command.method === "slash" ? `/${command.name}` : `${prefix}${command.name}`}
                badges={
                  <Badge variant="secondary" size="sm">
                    {command.method === "slash" ? "슬래시" : "메시지"}
                  </Badge>
                }
                meta={`${command.description || "설명 없음"} · 스텝 ${command.spec.steps.length}개`}
                actions={
                  <>
                    <Button
                      variant="icon"
                      size="sm"
                      aria-label={`${command.name} 수정`}
                      icon={<Pencil size={14} />}
                      onClick={() => setEditor({ open: true, command })}
                    />
                    <Button
                      variant="icon"
                      size="sm"
                      aria-label={`${command.name} 삭제`}
                      className={confirmDeleteId === command.id ? "ring-2 ring-destructive/50" : ""}
                      icon={<TrashConfirmIcon armed={confirmDeleteId === command.id} size={14} className={confirmDeleteId === command.id ? "text-destructive" : undefined} />}
                      onClick={() => handleDelete(command)}
                    />
                  </>
                }
              />
            ))}
          </CollectionList>
        )}
      </CollectionSection>

      {editor.open && (
        <CustomCommandEditor
          guildId={guildId}
          command={editor.command}
          prefix={state?.prefix ?? CUSTOM_COMMAND_PREFIX_DEFAULT}
          onClose={() => setEditor({ open: false })}
          onSaved={(next) => {
            applyState(next);
            setEditor({ open: false });
          }}
        />
      )}
    </FeaturePage>
  );
}

export function CustomCommandsSettings({ guildId }: { guildId: string }) {
  return <CustomCommandsPanel guildId={guildId} />;
}
