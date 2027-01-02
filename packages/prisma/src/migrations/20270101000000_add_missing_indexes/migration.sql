-- CreateIndex
CREATE INDEX IF NOT EXISTS "Track_totalPlays_id_idx" ON "Track"("totalPlays" DESC, "id") WHERE ("isrc" IS NULL);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ScheduledJob_guildId_kind_status_idx" ON "ScheduledJob"("guildId", "kind", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ChannelChatHistory_updatedAt_idx" ON "ChannelChatHistory"("updatedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "UserMemory_tidiedAt_idx" ON "UserMemory"("tidiedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BirthdayRoleGrant_guildId_grantedOn_idx" ON "BirthdayRoleGrant"("guildId", "grantedOn");
