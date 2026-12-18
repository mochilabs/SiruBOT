import { NextResponse } from "next/server";
import { birthdayInputSchema } from "@sirubot/utils/birthday";

import { createGuildApiHandler } from "@/lib/api-handler";
import { db } from "@/lib/db";
import { WRITE_RATE } from "@/lib/rate-limit";
import { getZodiac } from "@/lib/zodiac";

export const PUT = createGuildApiHandler({
  role: "user",
  rate: WRITE_RATE,
  key: "profile-birthday-put",
  schema: birthdayInputSchema,
  invalidMessage: "올바르지 않은 생일 날짜",
  handler: async ({ data, authz }) => {
    const { month, day } = data;
    await db.user.upsert({
      where: { id: authz.userId },
      create: { id: authz.userId, birthMonth: month, birthDay: day },
      update: { birthMonth: month, birthDay: day },
    });
    return NextResponse.json({ month, day, zodiac: getZodiac(month, day) });
  },
});

export const DELETE = createGuildApiHandler({
  role: "user",
  rate: WRITE_RATE,
  key: "profile-birthday-delete",
  handler: async ({ authz }) => {
    await db.user.updateMany({ where: { id: authz.userId }, data: { birthMonth: null, birthDay: null } });
    return NextResponse.json({ month: null, day: null, zodiac: null });
  },
});
