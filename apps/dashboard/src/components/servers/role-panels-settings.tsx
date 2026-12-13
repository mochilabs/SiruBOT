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
  "역할 패널 목록을 불러오지 못했어요.",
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
      if (!res.ok) throw await toApiError(res, "역할 패널을 만들지 못했어요.");
      const next = await mutate();
      const created = next?.[next.length - 1];
      if (created) {
        setExpandedId(created.id);
      }
      notifySaved("역할 패널을 만들었어요.");
    } catch (err) {
      notifyApiError(err, "생성에 실패했어요.");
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
        if (!res.ok) throw await toApiError(res, "패널을 게시하지 못했어요.");
        await mutate();
        notifySaved("역할 패널을 게시했어요.");
      } catch (err) {
        notifyApiError(err, "게시에 실패했어요.");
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
          throw await toApiError(res, "역할 패널을 삭제하지 못했어요.");
        }
        await mutate();
        notifySaved("역할 패널을 삭제했어요.");
      } catch (err) {
        notifyApiError(err, "삭제에 실패했어요.");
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
        description: "유저가 버튼을 눌러 스스로 역할을 받거나 해제할 수 있는 패널이에요. 여러 개를 만들 수 있어요.",
        action: addButton("sm"),
      }}
      loading={isLoading}
      error={error ? toError(error, "역할 패널 목록을 불러오지 못했어요.") : null}
      onRetry={() => void mutate()}
    >
      <CollectionSection
        title="패널 목록"
        count={`${panels.length}개`}
        footer="패널을 열어 역할 버튼을 추가하고 저장한 뒤 게시하세요. 디스코드 /역할패널 게시 명령어로도 게시할 수 있고, 이미 게시된 패널은 저장하면 메시지에 바로 반영돼요."
      >
        {panels.length === 0 ? (
          <CollectionEmpty
            icon={ShieldCheck}
            title="아직 역할 패널이 없어요"
            description="새 패널을 만들면 멤버가 버튼으로 직접 역할을 받거나 해제할 수 있어요."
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
