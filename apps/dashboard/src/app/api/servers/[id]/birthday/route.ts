import { NextResponse } from "next/server";
import { birthdaySettingsInputSchema } from "@sirubot/utils/birthdayCelebration";
import { GREETING_RENDER_BODY_BYTES } from "@sirubot/utils/memberGreeting";

import { createGuildApiHandler } from "@/lib/api-handler";
import { BirthdayRejected, getBirthdaySettings, saveBirthdaySettings } from "@/lib/birthday-celebration";
import { rejectUnassignableRoles } from "@/lib/data-api/role-panel-validation";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";

export const GET = createGuildApiHandler({
  role: "manage",
  rate: READ_RATE,
  key: "birthday-get",
  handler: async ({ guildId }) => {
    return NextResponse.json(await getBirthdaySettings(guildId));
  },
});

export const PUT = createGuildApiHandler({
  role: "manage",
  rate: WRITE_RATE,
  key: "birthday-put",
  schema: birthdaySettingsInputSchema,
  maxBodyBytes: GREETING_RENDER_BODY_BYTES,
  handler: async ({ guildId, data }) => {
    if (data.roleId) {
      const rejected = await rejectUnassignableRoles(guildId, [data.roleId]);
      if (rejected) return rejected;
    }
    try {
      return NextResponse.json(await saveBirthdaySettings(guildId, data));
    } catch (error) {
      if (error instanceof BirthdayRejected) return NextResponse.json({ error: error.message }, { status: 400 });
      throw error;
    }
  },
});
