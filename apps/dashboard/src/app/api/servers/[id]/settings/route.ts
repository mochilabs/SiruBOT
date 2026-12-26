import { NextResponse } from "next/server";
import { CHANNEL_TOGGLE_FIELDS, mergeChannelToggleColumns } from "@sirubot/utils/guildSettingsContract";
import { sanitizeDisabledModules } from "@sirubot/utils/modules";

import { createGuildApiHandler } from "@/lib/api-handler";
import { rejectForeignChannel } from "@/lib/data-api/channel-ownership";
import { notifyGuildSettingsChanged } from "@/lib/data-api/client";
import { db } from "@/lib/db";
import { buildGuildSettingsInvalidation } from "@/lib/guild-settings-invalidation";
import { normalizeGuildSettings } from "@/lib/guild-settings-mapper";
import { normalizeMixerToggles } from "@/lib/mixer-settings";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";
import {
  GUILD_SETTING_KEYS,
  guildSettingsSchema,
  parseSettingBody,
} from "@/lib/schemas";

const CHANNEL_TOGGLE_KEYS = (["emojiEnlarge", "quote", "embedFix", "flight", "musicCommands", "commands"] as const).flatMap((feature) => Object.values(CHANNEL_TOGGLE_FIELDS[feature]));

export const GET = createGuildApiHandler({
  role: "manage",
  rate: READ_RATE,
  key: "settings-get",
  handler: async ({ guildId }) => {
    const guild = await db.guild.findUnique({ where: { id: guildId } });
    return NextResponse.json(normalizeGuildSettings(guild));
  },
});

export const PUT = createGuildApiHandler({
  role: "manage",
  rate: WRITE_RATE,
  key: "settings-put",
  handler: async ({ guildId, request }) => {
    const body = await parseSettingBody(request, guildSettingsSchema, GUILD_SETTING_KEYS);
    if (!body.ok) return body.response;

    const rejected = await rejectForeignChannel(guildId, body.data.panelChannelId);
    if (rejected) return rejected;

    let data = normalizeMixerToggles(body.data);
    if (data.disabledModules) data.disabledModules = sanitizeDisabledModules(data.disabledModules);
    const hasFields = Object.keys(data).length > 0;
    const stored = hasFields ? await db.guild.findUnique({ where: { id: guildId } }) : null;
    if (CHANNEL_TOGGLE_KEYS.some((key) => key in data)) {
      // Merge channel values over the stored row so a partial update never leaves a channel in both lists.
      data = mergeChannelToggleColumns(stored, data);
    }
    if (hasFields) {
      await db.guild.upsert({
        where: { id: guildId },
        create: { id: guildId, ...data },
        update: data,
      });
    }

    const guild = await db.guild.findUnique({ where: { id: guildId } });

    const invalidation = buildGuildSettingsInvalidation(stored, data);
    notifyGuildSettingsChanged(guildId, invalidation).catch((error) => {
      console.warn(`Failed to notify guild settings change (guild ${guildId}):`, error);
    });

    return NextResponse.json(normalizeGuildSettings(guild));
  },
});
