import { NextResponse } from "next/server";
import { spatialAudioChangeSchema } from "@sirubot/utils/audioFilters";
import {
  PLAYER_WEB_SEEK_MAX_MS,
  playerWebControlActionSchema,
} from "@sirubot/utils/playerWeb";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { requestPlayerControl } from "@/lib/data-api/player-web";
import { PLAYER_CONTROL_RATE } from "@/lib/rate-limit";

const commandSchema = z
  .object({
    action: playerWebControlActionSchema,
    value: z.number().int().min(0).max(150).optional(),
    index: z.number().int().min(0).max(999).optional(),
    from: z.number().int().min(0).max(999).optional(),
    to: z.number().int().min(0).max(999).optional(),
    uid: z.string().min(1).max(64).optional(),
    toUid: z.string().min(1).max(64).optional(),
    positionMs: z.number().int().min(0).max(PLAYER_WEB_SEEK_MAX_MS).optional(),
    toggles: z.array(z.string()).max(10).optional(),
    bands: z.array(z.number().finite()).length(10).optional(),
    presetId: z.string().trim().min(1).max(64).optional(),
    spatial: spatialAudioChangeSchema.optional(),
  })
  .superRefine((body, ctx) => {
    if (body.action === "volume" && typeof body.value !== "number") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "음량 조절 값(0~150)을 입력해 주세요.",
      });
    }
    if (
      (body.action === "queue-remove" || body.action === "queue-jump") &&
      typeof body.index !== "number"
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "대상 대기열 항목을 지정해 주세요.",
      });
    }
    if (body.action === "seek" && typeof body.positionMs !== "number") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "이동할 재생 위치를 입력해 주세요.",
      });
    }
    if (body.action === "queue-move") {
      if (typeof body.from !== "number" || typeof body.to !== "number") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "이동할 곡의 시작 위치와 목표 위치를 입력해 주세요.",
        });
      } else if (body.from === body.to) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "같은 위치로는 이동할 수 없어요.",
        });
      }
    }
    if (body.action === "filter-toggles" && !body.toggles) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "적용할 오디오 필터 목록을 지정해 주세요.",
      });
    }
    if (body.action === "filter-eq" && !body.bands) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "이퀄라이저 10개 대역 값을 모두 입력해 주세요.",
      });
    }
    if (body.action === "filter-spatial" && !body.spatial) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "바꿀 공간 음향 값을 지정해 주세요.",
      });
    }
    if (
      body.action === "filter-preset-builtin" &&
      (typeof body.presetId !== "string" ||
        body.presetId.length === 0 ||
        body.presetId.length > 32)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "기본 오디오 프리셋을 선택해 주세요.",
      });
    }
    if (
      body.action === "filter-preset-user" &&
      !z.string().uuid().safeParse(body.presetId).success
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "사용자 오디오 프리셋 형식이 올바르지 않아요.",
      });
    }
  });

export const POST = createGuildApiHandler({
  role: "member",
  rate: PLAYER_CONTROL_RATE,
  key: "player-command",
  schema: commandSchema,
  invalidMessage: "명령 형식이 올바르지 않아요.",
  handler: async ({ guildId, authz, data }) => {
    const result = await requestPlayerControl(guildId, authz.userId, data.action, {
      value: data.value,
      index: data.index,
      from: data.from,
      to: data.to,
      uid: data.uid,
      toUid: data.toUid,
      positionMs: data.positionMs,
      toggles: data.toggles,
      bands: data.bands,
      presetId: data.presetId,
      spatial: data.spatial,
    });
    if (!result.ok) {
      return NextResponse.json(
        {
          error:
            result.error ??
            "재생을 제어하지 못했어요. 잠시 후 다시 시도해 주세요.",
        },
        { status: result.status },
      );
    }

    return NextResponse.json({ ok: true });
  },
});
