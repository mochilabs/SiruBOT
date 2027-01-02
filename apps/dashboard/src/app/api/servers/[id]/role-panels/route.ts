import { NextResponse } from "next/server";
import { rolePanelCreateSchema } from "@sirubot/utils/rolePanel";

import { createGuildApiHandler } from "@/lib/api-handler";
import { notifyGuildSettingsChanged } from "@/lib/data-api/client";
import { rejectUnassignableRoles } from "@/lib/data-api/role-panel-validation";
import { db } from "@/lib/db";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";

import { rejectUnownedRolePanelImage } from "./asset-ownership";

export const GET = createGuildApiHandler({
  role: "manage",
  rate: READ_RATE,
  key: "role-panels-list",
  handler: async ({ guildId }) => {
    const panels = await db.rolePanel.findMany({
      where: { guildId },
      include: { buttons: { orderBy: { position: "asc" } } },
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json(panels);
  },
});

export const POST = createGuildApiHandler({
  role: "manage",
  rate: WRITE_RATE,
  key: "role-panels-create",
  schema: rolePanelCreateSchema,
  handler: async ({ guildId, data }) => {
    const rejected = await rejectUnassignableRoles(
      guildId,
      data.buttons.map((button) => button.roleId),
    );
    if (rejected) return rejected;

    const imageRejected = await rejectUnownedRolePanelImage(guildId, data.imageUrl);
    if (imageRejected) return imageRejected;

    await db.guild.upsert({
      where: { id: guildId },
      create: { id: guildId },
      update: {},
    });

    const panel = await db.rolePanel.create({
      data: {
        guildId,
        name: data.name,
        title: data.title ?? "역할 패널",
        description:
          data.description ??
          "아래 버튼을 눌러 원하는 역할을 받거나 해제해 주세요.",
        imageUrl: data.imageUrl ?? null,
        imageLayout: data.imageLayout,
        imagePosition: data.imagePosition,
        accentColor: data.accentColor,
        mode: data.mode,
        buttons: {
          create: data.buttons.map((button, index) => ({
            roleId: button.roleId,
            label: button.label,
            emoji: button.emoji ?? null,
            style: button.style ?? "secondary",
            position: button.position ?? index,
          })),
        },
      },
      include: { buttons: { orderBy: { position: "asc" } } },
    });

    notifyGuildSettingsChanged(guildId).catch((error) => {
      console.warn(
        `Failed to notify role panel create (guild ${guildId}):`,
        error,
      );
    });

    return NextResponse.json(panel);
  },
});
