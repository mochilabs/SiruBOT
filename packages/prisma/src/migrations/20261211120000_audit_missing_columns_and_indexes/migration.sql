-- Add schema columns missing from prior migrations and drop redundant leading-column indexes.
ALTER TABLE "Guild" ADD COLUMN IF NOT EXISTS "ttsAnnounceMode" TEXT NOT NULL DEFAULT 'sequential';
ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "transcriptKey" TEXT;
ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "transcribedAt" TIMESTAMP(3);

DROP INDEX IF EXISTS "CustomCommand_guildId_idx";
DROP INDEX IF EXISTS "FeatureDailyUse_day_idx";
