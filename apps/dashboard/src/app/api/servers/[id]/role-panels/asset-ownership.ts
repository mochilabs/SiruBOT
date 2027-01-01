import { NextResponse } from "next/server";

import { db } from "@/lib/db";

export async function rejectUnownedRolePanelImage(
  guildId: string,
  imageUrl: string | null | undefined,
  existingImageUrl?: string | null,
): Promise<NextResponse | null> {
  if (!imageUrl || imageUrl === existingImageUrl) return null;
  const owned = await db.guildAsset.findFirst({
    where: { guildId, url: imageUrl },
    select: { id: true },
  });
  if (!owned) {
    return NextResponse.json(
      { error: "이 서버의 에셋 보관함에 있는 이미지만 쓸 수 있어요." },
      { status: 400 },
    );
  }
  return null;
}
