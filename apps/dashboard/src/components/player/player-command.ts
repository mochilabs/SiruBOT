import type { SpatialAudioState } from "@sirubot/utils/audioFilters";
import type { PlayerWebControlAction } from "@sirubot/utils/playerWeb";

import { playerErrorMessage } from "@/lib/player-error";

export const CONTROL_BLOCKED_HINT =
  "시루와 같은 음성 채널에 들어가거나 DJ 역할이 있으면 제어할 수 있어요.";

export const VOICE_CONTEXT_REFRESH_MS = 15_000;

export interface PlayerCommandParams {
  value?: number;
  index?: number;
  from?: number;
  to?: number;
  uid?: string;
  toUid?: string;
  positionMs?: number;
  toggles?: string[];
  bands?: number[];
  presetId?: string;
  spatial?: Partial<SpatialAudioState>;
}

export async function sendPlayerCommand(
  guildId: string,
  action: PlayerWebControlAction,
  params?: number | PlayerCommandParams,
): Promise<{ ok: boolean; message?: string }> {
  const extra: PlayerCommandParams =
    typeof params === "number" ? { value: params } : (params ?? {});

  try {
    const res = await fetch(`/api/servers/${guildId}/player/command`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        ...(extra.value !== undefined ? { value: extra.value } : {}),
        ...(extra.index !== undefined ? { index: extra.index } : {}),
        ...(extra.from !== undefined ? { from: extra.from } : {}),
        ...(extra.to !== undefined ? { to: extra.to } : {}),
        ...(extra.uid !== undefined ? { uid: extra.uid } : {}),
        ...(extra.toUid !== undefined ? { toUid: extra.toUid } : {}),
        ...(extra.positionMs !== undefined
          ? { positionMs: extra.positionMs }
          : {}),
        ...(extra.toggles !== undefined ? { toggles: extra.toggles } : {}),
        ...(extra.bands !== undefined ? { bands: extra.bands } : {}),
        ...(extra.presetId !== undefined ? { presetId: extra.presetId } : {}),
        ...(extra.spatial !== undefined ? { spatial: extra.spatial } : {}),
      }),
    });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    return {
      ok: false,
      message: playerErrorMessage(body?.error, "명령을 전달하지 못했어요."),
    };
  } catch {
    return {
      ok: false,
      message: "명령을 전달하지 못했어요.",
    };
  }
}
