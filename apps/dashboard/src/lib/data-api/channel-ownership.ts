import { NextResponse } from "next/server";
import { guildChannelItemSchema } from "@sirubot/utils/guildData";
import { z } from "zod";

import { forwardDataApiGet } from "./client";

const responseSchema = z.object({ channels: z.array(guildChannelItemSchema.pick({ id: true })) });

// Fail-open on bot/Redis errors; the bot checks channel ownership again before it posts.
export async function rejectForeignChannel(
  guildId: string,
  channelId: string | null | undefined,
): Promise<NextResponse | null> {
  if (!channelId) return null;
  const result = await forwardDataApiGet<unknown>(`/v1/guilds/${guildId}/channels`);
  if (!result.ok) return null;
  const parsed = responseSchema.safeParse(result.data);
  if (!parsed.success || parsed.data.channels.some((channel) => channel.id === channelId)) return null;
  return NextResponse.json({ error: "이 서버의 채널이 아니에요. 채널을 다시 골라 주세요." }, { status: 400 });
}
