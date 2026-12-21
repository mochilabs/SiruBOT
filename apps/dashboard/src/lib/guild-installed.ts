import { db } from "@/lib/db";

// The join row is written the moment the bot joins; the Guild row appears on first settings read and outlives the bot.
export async function findInstalledGuildIds(guildIds: readonly string[]): Promise<Set<string>> {
  if (guildIds.length === 0) return new Set();
  const ids = [...guildIds];
  const [lifecycles, guilds] = await Promise.all([
    db.guildLifecycle.findMany({
      where: { guildId: { in: ids } },
      select: { guildId: true, leftAt: true },
    }),
    db.guild.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  ]);
  const tracked = new Map(lifecycles.map((row) => [row.guildId, row.leftAt === null]));
  const installed = new Set<string>();
  for (const guild of guilds) {
    if (!tracked.has(guild.id)) installed.add(guild.id);
  }
  for (const [guildId, present] of tracked) {
    if (present) installed.add(guildId);
  }
  return installed;
}

export async function isGuildInstalled(guildId: string): Promise<boolean> {
  return (await findInstalledGuildIds([guildId])).has(guildId);
}
