-- Runs before the migration that creates "Guild", so on an empty database it does nothing; 20261222000000 adds the column there.
ALTER TABLE IF EXISTS "Guild" ADD COLUMN IF NOT EXISTS "ttsVolume" INTEGER NOT NULL DEFAULT 100;
