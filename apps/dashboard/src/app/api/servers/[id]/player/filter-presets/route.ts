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
        { error: result.error ?? "프리셋 목록을 불러오지 못했어요." },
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
  invalidMessage: "프리셋 형식이 올바르지 않아요.",
  handler: async ({ guildId, authz, data }) => {
    const result = await savePlayerFilterPreset(guildId, authz.userId, {
      presetId: data.presetId,
      name: data.name,
      bands: data.bands,
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error ?? "프리셋을 저장하지 못했어요." },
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
  invalidMessage: "삭제할 프리셋 ID가 올바르지 않아요.",
  handler: async ({ guildId, authz, data }) => {
    const result = await deletePlayerFilterPreset(
      guildId,
      authz.userId,
      data.presetId,
    );
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error ?? "프리셋을 삭제하지 못했어요." },
        { status: result.status },
      );
    }

    return NextResponse.json({ ok: true });
  },
});
