import type { SpatialAudioState, UserEqPreset } from "@sirubot/utils/audioFilters";
import type { MusicChartId } from "@sirubot/utils/charts";
import type { PlayerWebControlAction, PlayerWebPlayOutcome } from "@sirubot/utils/playerWeb";

import { forwardDataApiDelete, forwardDataApiGet, forwardDataApiPost } from "./client";
import type {
  DataApiForwardFail,
  PlayerFilterPresetDeleteResult,
  PlayerFilterPresetSaveResult,
  PlayerFilterPresetsResult,
  PlayerVoiceContextData,
  PlayerWebApiResult,
  PlayerWebTrackSummary,
} from "./types";

async function requestPlayerWeb(
  path: string,
  body: unknown,
  options?: { timeoutMs?: number },
): Promise<PlayerWebApiResult> {
  const result = await forwardDataApiPost<{
    ok: true;
    tracks: PlayerWebTrackSummary[] | null;
    voice: PlayerVoiceContextData | null;
    play?: PlayerWebPlayOutcome | null;
  }>(path, body, ...(options ? [options] : []));
  if (!result.ok) {
    return {
      ok: false,
      tracks: null,
      voice: null,
      play: null,
      error: result.message ?? null,
      ...(result.code ? { code: result.code } : {}),
      status: result.status,
    };
  }
  return {
    ok: true,
    tracks: result.data.tracks ?? null,
    voice: result.data.voice ?? null,
    play: result.data.play ?? null,
    error: null,
    status: 200,
  };
}

export function requestPlayerSearch(
  guildId: string,
  userId: string,
  query: string,
): Promise<PlayerWebApiResult> {
  return requestPlayerWeb("/v1/internal/player/search", {
    guildId,
    userId,
    query,
  });
}

export function requestPlayerPlay(
  guildId: string,
  userId: string,
  uri: string,
): Promise<PlayerWebApiResult> {
  return requestPlayerWeb("/v1/internal/player/play", { guildId, userId, uri });
}

export function requestPlayerPlayPlaylist(
  guildId: string,
  userId: string,
  playlistId: string,
  trackIds?: string[],
): Promise<PlayerWebApiResult> {
  return requestPlayerWeb(
    "/v1/internal/player/play-playlist",
    { guildId, userId, playlistId, ...(trackIds ? { trackIds } : {}) },
    { timeoutMs: 25_000 },
  );
}

export function requestPlayerPlayChart(
  guildId: string,
  userId: string,
  chartId: MusicChartId,
  count: number,
): Promise<PlayerWebApiResult> {
  return requestPlayerWeb("/v1/internal/player/play-chart", { guildId, userId, chartId, count }, { timeoutMs: 25_000 });
}

export interface PlayerControlParams {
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

export function requestPlayerControl(
  guildId: string,
  userId: string,
  action: PlayerWebControlAction,
  params?: number | PlayerControlParams,
): Promise<PlayerWebApiResult> {
  const extra: PlayerControlParams =
    typeof params === "number" ? { value: params } : (params ?? {});
  return requestPlayerWeb("/v1/internal/player/control", {
    guildId,
    userId,
    action,
    ...(extra.value !== undefined ? { value: extra.value } : {}),
    ...(extra.index !== undefined ? { index: extra.index } : {}),
    ...(extra.from !== undefined ? { from: extra.from } : {}),
    ...(extra.to !== undefined ? { to: extra.to } : {}),
    ...(extra.uid !== undefined ? { uid: extra.uid } : {}),
    ...(extra.toUid !== undefined ? { toUid: extra.toUid } : {}),
    ...(extra.positionMs !== undefined ? { positionMs: extra.positionMs } : {}),
    ...(extra.toggles !== undefined ? { toggles: extra.toggles } : {}),
    ...(extra.bands !== undefined ? { bands: extra.bands } : {}),
    ...(extra.presetId !== undefined ? { presetId: extra.presetId } : {}),
    ...(extra.spatial !== undefined ? { spatial: extra.spatial } : {}),
  });
}

export async function fetchPlayerVoiceContext(
  guildId: string,
  userId: string,
): Promise<PlayerWebApiResult> {
  const result = await forwardDataApiGet<{
    ok: true;
    voice: PlayerVoiceContextData | null;
  }>(
    `/v1/player/${guildId}/voice-context?userId=${encodeURIComponent(userId)}`,
  );
  if (!result.ok) {
    return {
      ok: false,
      tracks: null,
      voice: null,
      play: null,
      error: result.message ?? null,
      status: result.status,
    };
  }
  return {
    ok: true,
    tracks: null,
    voice: result.data.voice ?? null,
    play: null,
    error: null,
    status: 200,
  };
}

export async function fetchActivePlayerGuilds(guildIds: string[]): Promise<string[] | null> {
  const result = await forwardDataApiPost<{ ok: true; guildIds: string[] }>("/v1/internal/player/active", { guildIds });
  return result.ok ? result.data.guildIds : null;
}

function toFilterPresetFail(fail: DataApiForwardFail) {
  return {
    ok: false as const,
    error: fail.message ?? null,
    ...(fail.code ? { code: fail.code } : {}),
    status: fail.status,
  };
}

export async function fetchPlayerFilterPresets(
  guildId: string,
  userId: string,
): Promise<PlayerFilterPresetsResult> {
  const result = await forwardDataApiGet<{
    ok: true;
    filterPresets?: UserEqPreset[] | null;
  }>(
    `/v1/internal/player/${guildId}/filter-presets?userId=${encodeURIComponent(userId)}`,
  );
  if (!result.ok) return toFilterPresetFail(result);
  return {
    ok: true,
    presets: result.data.filterPresets ?? [],
    status: 200,
  };
}

export async function savePlayerFilterPreset(
  guildId: string,
  userId: string,
  input: { presetId?: string; name: string; bands: number[] },
): Promise<PlayerFilterPresetSaveResult> {
  const result = await forwardDataApiPost<{
    ok: true;
    filterPreset?: UserEqPreset | null;
  }>("/v1/internal/player/filter-presets", {
    guildId,
    userId,
    ...(input.presetId !== undefined ? { presetId: input.presetId } : {}),
    name: input.name,
    bands: input.bands,
  });
  if (!result.ok) return toFilterPresetFail(result);
  if (!result.data.filterPreset) {
    return { ok: false, error: null, status: 502 };
  }
  return {
    ok: true,
    preset: result.data.filterPreset,
    status: 200,
  };
}

export async function deletePlayerFilterPreset(
  guildId: string,
  userId: string,
  presetId: string,
): Promise<PlayerFilterPresetDeleteResult> {
  const result = await forwardDataApiDelete<{ ok: true }>(
    "/v1/internal/player/filter-presets",
    { guildId, userId, presetId },
  );
  if (!result.ok) return toFilterPresetFail(result);
  return { ok: true, status: 200 };
}
