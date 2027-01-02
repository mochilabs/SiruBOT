import { NextResponse } from "next/server";

import { createGuildApiHandler } from "@/lib/api-handler";
import { listMyBirthdayGuildIds } from "@/lib/birthday-celebration";
import { READ_RATE } from "@/lib/rate-limit";

export const GET = createGuildApiHandler({
  role: "user",
  rate: READ_RATE,
  key: "profile-birthday-guilds-get",
  handler: async ({ authz }) => {
    return NextResponse.json({ guildIds: await listMyBirthdayGuildIds(authz.userId) });
  },
});
