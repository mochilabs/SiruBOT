import { NextResponse } from "next/server";
import { normalizeAiMode } from "@sirubot/utils/guildSettingsContract";

import { createGuildApiHandler } from "@/lib/api-handler";
import { notifyGuildSettingsChanged } from "@/lib/data-api/client";
import { db } from "@/lib/db";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";
import { aiSettingsSchema, parseSettingBody } from "@/lib/schemas";

const ALLOWED_KEYS = ["mode", "channelIds"] as const;

async function readPolicy(guildId: string) {
  const [guild, historyCount] = await Promise.all([
    db.guild.findUnique({ where: { id: guildId } }),
    db.channelChatHistory.count({ where: { guildId } }),
  ]);
  return {
    mode: normalizeAiMode(guild?.aiMode),
    channelIds: guild?.aiChannelIds ?? [],
    historyCount,
  };
}

export const GET = createGuildApiHandler({
  role: "manage",
  rate: READ_RATE,
  key: "ai-get",
  handler: async ({ guildId }) => {
    return NextResponse.json(await readPolicy(guildId));
  },
});

export const PUT = createGuildApiHandler({
  role: "manage",
  rate: WRITE_RATE,
  key: "ai-put",
  handler: async ({ guildId, request }) => {
    const body = await parseSettingBody(request, aiSettingsSchema, ALLOWED_KEYS);
    if (!body.ok) return body.response;

    const data: {
      aiMode?: string;
      aiChannelIds?: string[];
    } = {};
    const input = body.data;

    if (input.mode !== undefined) data.aiMode = input.mode;

    if (input.channelIds !== undefined) {
      data.aiChannelIds = [...new Set(input.channelIds)];
    }

    if (Object.keys(data).length > 0) {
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
  },
});
