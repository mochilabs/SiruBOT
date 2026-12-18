import { NextResponse } from "next/server";
import { EQ_BAND_COUNT, eqPresetNameSchema } from "@sirubot/utils/audioFilters";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import {
  deletePlayerFilterPreset,
  fetchPlayerFilterPresets,
  savePlayerFilterPreset,
} from "@/lib/data-api/player-web";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";

const savePresetSchema = z.object({
  presetId: z.string().uuid().optional(),
  name: eqPresetNameSchema,
  bands: z.array(z.number().finite()).length(EQ_BAND_COUNT),
});

const deletePresetSchema = z.object({
  presetId: z.string().uuid(),
});

export const GET = createGuildApiHandler({
  role: "member",
  rate: READ_RATE,
  key: "player-filter-presets-get",
  handler: async ({ guildId, authz }) => {
    const result = await fetchPlayerFilterPresets(guildId, authz.userId);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error ?? "프리셋 목록 불러오기 실패" },
        { status: result.status },
      );
    }

    return NextResponse.json({ presets: result.presets });
  },
});

export const POST = createGuildApiHandler({
  role: "member",
  rate: WRITE_RATE,
  key: "player-filter-presets-post",
  schema: savePresetSchema,
  invalidMessage: "올바르지 않은 프리셋 형식",
  handler: async ({ guildId, authz, data }) => {
    const result = await savePlayerFilterPreset(guildId, authz.userId, {
      presetId: data.presetId,
      name: data.name,
      bands: data.bands,
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error ?? "프리셋 저장 실패" },
        { status: result.status },
      );
    }

    return NextResponse.json({ preset: result.preset });
  },
});

export const DELETE = createGuildApiHandler({
  role: "member",
  rate: WRITE_RATE,
  key: "player-filter-presets-delete",
  schema: deletePresetSchema,
  invalidMessage: "올바르지 않은 프리셋 ID",
  handler: async ({ guildId, authz, data }) => {
    const result = await deletePlayerFilterPreset(
      guildId,
      authz.userId,
      data.presetId,
    );
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error ?? "프리셋 삭제 실패" },
        { status: result.status },
      );
    }

    return NextResponse.json({ ok: true });
  },
});
