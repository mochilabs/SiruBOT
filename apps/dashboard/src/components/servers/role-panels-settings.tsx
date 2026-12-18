"use client";

import { useCallback, useState } from "react";
import { Plus, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useGuildRoles } from "@/hooks/use-guild-settings";
import { toApiError, toError } from "@/lib/api-error";
import { notifyApiError, notifySaved } from "@/lib/notify";
import { createApiFetcher, useGuildResource } from "@/lib/swr";

import { RolePanelCard } from "./role-panels/role-panel-card";
import { type RolePanelWithButtons } from "./role-panels/role-panel-meta";
import { CollectionEmpty, CollectionList, CollectionSection } from "./feature-collection";
import { FeaturePage } from "./feature-page";

const listFetcher = createApiFetcher<RolePanelWithButtons[]>(
  "역할 패널 목록 불러오기 실패",
  { sessionRetry: true },
);

export function RolePanelsSettings({ guildId }: { guildId: string }) {
  const {
    data,
    error,
    isLoading,
    mutate,
    guildUrl: url,
  } = useGuildResource<RolePanelWithButtons[]>(guildId, "/role-panels", {
    fetcher: listFetcher,
  });

  const {
    roles,
    error: rolesError,
    reload: reloadRoles,
  } = useGuildRoles(guildId, true);

  const [busyId, setBusyId] = useState<string | null>(null);
  // One card open at a time: several open panels would stack their floating save bars on top of each other.
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const handleCreate = useCallback(async () => {
    setBusyId("__create__");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: `역할 패널 ${(data?.length ?? 0) + 1}` }),
      });
      if (!res.ok) throw await toApiError(res, "역할 패널 생성 실패");
      const next = await mutate();
      const created = next?.[next.length - 1];
      if (created) {
        setExpandedId(created.id);
      }
      notifySaved("역할 패널 생성됨");
    } catch (err) {
      notifyApiError(err, "생성 실패");
    } finally {
      setBusyId(null);
    }
  }, [url, data, mutate]);

  const handlePost = useCallback(
    async (panel: RolePanelWithButtons, channelId: string | null) => {
      setBusyId(panel.id);
      try {
        const res = await fetch(`${url}/${panel.id}/post`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(channelId ? { channelId } : {}),
        });
        if (!res.ok) throw await toApiError(res, "패널 게시 실패");
        await mutate();
        notifySaved("역할 패널 게시됨");
      } catch (err) {
        notifyApiError(err, "게시 실패");
      } finally {
        setBusyId(null);
      }
    },
    [url, mutate],
  );

  const handleDelete = useCallback(
    async (panel: RolePanelWithButtons) => {
      setBusyId(panel.id);
      try {
        const res = await fetch(`${url}/${panel.id}`, { method: "DELETE" });
        if (!res.ok) {
          throw await toApiError(res, "역할 패널 삭제 실패");
        }
        await mutate();
        notifySaved("역할 패널 삭제됨");
      } catch (err) {
        notifyApiError(err, "삭제 실패");
      } finally {
        setBusyId(null);
      }
    },
    [url, mutate],
  );

  const panels = data ?? [];
  const addButton = (size?: "sm") => (
    <Button variant="primary" size={size} icon={<Plus size={16} />} onClick={handleCreate} disabled={busyId === "__create__"}>
      패널 추가
    </Button>
  );

  return (
    <FeaturePage
      header={{
        title: "역할 패널",
        description: "버튼·선택 메뉴 기반 셀프 역할 부여",
        action: addButton("sm"),
      }}
      loading={isLoading}
      error={error ? toError(error, "역할 패널 목록 불러오기 실패") : null}
      onRetry={() => void mutate()}
    >
      <CollectionSection
        title="패널 목록"
        count={`${panels.length}개`}
        footer="게시된 패널은 저장 시 즉시 반영돼요."
      >
        {panels.length === 0 ? (
          <CollectionEmpty
            icon={ShieldCheck}
            title="역할 패널 없음"
            action={addButton()}
          />
        ) : (
          <CollectionList>
            {panels.map((panel) => (
              <li key={panel.id}>
                <RolePanelCard
                  open={expandedId === panel.id}
                  onToggle={() => setExpandedId((prev) => (prev === panel.id ? null : panel.id))}
                  guildId={guildId}
                  panel={panel}
                  roles={roles}
                  rolesError={rolesError}
                  reloadRoles={reloadRoles}
                  busy={busyId === panel.id}
                  onPost={(channelId) => handlePost(panel, channelId)}
                  onDelete={() => handleDelete(panel)}
                  onMutate={() => mutate()}
                />
              </li>
            ))}
          </CollectionList>
        )}
      </CollectionSection>
    </FeaturePage>
  );
}
