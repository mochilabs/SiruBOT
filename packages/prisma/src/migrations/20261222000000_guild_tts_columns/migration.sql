-- Databases built from an empty state skip these columns in the two 20251025 migrations.
ALTER TABLE "Guild" ADD COLUMN IF NOT EXISTS "ttsDuckLevel" DOUBLE PRECISION NOT NULL DEFAULT 0.2;
ALTER TABLE "Guild" ADD COLUMN IF NOT EXISTS "ttsVolume" INTEGER NOT NULL DEFAULT 100;
