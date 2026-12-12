import { NextResponse } from "next/server";
import { channelToggleColumns, defaultChannelToggle, mergeChannelTogglePatch, readChannelToggle } from "@sirubot/utils/guildSettingsContract";

import { createGuildApiHandler } from "@/lib/api-handler";
import { notifyGuildSettingsChanged } from "@/lib/data-api/client";
import { db } from "@/lib/db";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";
import { aiSettingsSchema, parseSettingBody } from "@/lib/schemas";

const ALLOWED_KEYS = ["enabled", "enabledChannelIds", "disabledChannelIds"] as const;

async function readPolicy(guildId: string) {
  const [guild, historyCount] = await Promise.all([
    db.guild.findUnique({ where: { id: guildId } }),
    db.channelChatHistory.count({ where: { guildId } }),
  ]);
  return {
    ...(guild ? readChannelToggle(guild, "ai") : defaultChannelToggle("ai")),
    historyCount,
  };
}

export const GET = createGuildApiHandler({
  role: "manage",
  rate: READ_RATE,
  key: "ai-get",
  handler: async ({ guildId }) => {
    try {
      return NextResponse.json(await readPolicy(guildId));
    } catch (error) {
      console.error("Failed to load AI settings:", error);
      return NextResponse.json(
        { error: "요청을 처리하지 못했어요." },
        { status: 500 },
      );
    }
  },
});

export const PUT = createGuildApiHandler({
  role: "manage",
  rate: WRITE_RATE,
  key: "ai-put",
  handler: async ({ guildId, request }) => {
    try {
      const body = await parseSettingBody(request, aiSettingsSchema, ALLOWED_KEYS);
      if (!body.ok) return body.response;

      const input = body.data;
      if (Object.values(input).some((value) => value !== undefined)) {
        // Merge over the stored values so a partial update never leaves a channel in both lists.
        const stored = await db.guild.findUnique({ where: { id: guildId } });
        const next = mergeChannelTogglePatch(stored ? readChannelToggle(stored, "ai") : defaultChannelToggle("ai"), input);
        const data = channelToggleColumns("ai", next);
        await db.guild.upsert({
          where: { id: guildId },
          create: { id: guildId, ...data },
          update: data,
        });

        notifyGuildSettingsChanged(guildId).catch((error) => {
          console.warn(`Failed to notify AI settings change (guild ${guildId}):`, error);
        });
      }

      return NextResponse.json(await readPolicy(guildId));
    } catch (error) {
      console.error("Failed to update AI settings:", error);
      return NextResponse.json(
        { error: "요청을 처리하지 못했어요." },
        { status: 500 },
      );
    }
  },
});
