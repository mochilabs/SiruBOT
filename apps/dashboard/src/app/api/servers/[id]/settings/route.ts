import { NextResponse } from "next/server";
import { CHANNEL_TOGGLE_FIELDS, mergeChannelToggleColumns } from "@sirubot/utils/guildSettingsContract";
import { sanitizeDisabledModules } from "@sirubot/utils/modules";

import { createGuildApiHandler } from "@/lib/api-handler";
import { notifyGuildSettingsChanged } from "@/lib/data-api/client";
import { db } from "@/lib/db";
import { normalizeGuildSettings } from "@/lib/guild-settings-mapper";
import { MIXER_SETTING_KEYS, normalizeMixerToggles } from "@/lib/mixer-settings";
import { PANEL_SETTING_KEYS } from "@/lib/panel-settings";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";
import {
  GUILD_SETTING_KEYS,
  guildSettingsSchema,
  parseSettingBody,
} from "@/lib/schemas";

const CHANNEL_TOGGLE_KEYS = (["emojiEnlarge", "quote", "embedFix", "flight"] as const).flatMap((feature) => Object.values(CHANNEL_TOGGLE_FIELDS[feature]));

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

    let data = normalizeMixerToggles(body.data);
    if (data.disabledModules) data.disabledModules = sanitizeDisabledModules(data.disabledModules);
    if (CHANNEL_TOGGLE_KEYS.some((key) => key in data)) {
      // Merge channel values over the stored row so a partial update never leaves a channel in both lists.
      const stored = await db.guild.findUnique({ where: { id: guildId } });
      data = mergeChannelToggleColumns(stored, data);
    }
    if (Object.keys(data).length > 0) {
      await db.guild.upsert({
        where: { id: guildId },
        create: { id: guildId, ...data },
        update: data,
      });
    }

    const guild = await db.guild.findUnique({ where: { id: guildId } });

    const touchesMixer = MIXER_SETTING_KEYS.some((key) => key in data);
    const touchesPanel = PANEL_SETTING_KEYS.some((key) => key in data);
    notifyGuildSettingsChanged(guildId, touchesMixer ? "mixer" : touchesPanel ? "panel" : undefined).catch((error) => {
      console.warn(`Failed to notify guild settings change (guild ${guildId}):`, error);
    });

    return NextResponse.json(normalizeGuildSettings(guild));
  },
});
