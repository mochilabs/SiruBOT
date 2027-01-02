import { db } from "@/lib/db";

// The bot writes the row on join and backfills it at startup. A Guild row proves nothing: any settings write creates one.
export async function findInstalledGuildIds(guildIds: readonly string[]): Promise<Set<string>> {
  if (guildIds.length === 0) return new Set();
  const rows = await db.guildLifecycle.findMany({
    where: { guildId: { in: [...guildIds] }, leftAt: null },
    select: { guildId: true },
  });
  return new Set(rows.map((row) => row.guildId));
}

export async function isGuildInstalled(guildId: string): Promise<boolean> {
  return (await findInstalledGuildIds([guildId])).has(guildId);
}
