-- Runs before the migration that creates "Guild", so on an empty database it does nothing; 20261222000000 adds the column there.
ALTER TABLE IF EXISTS "Guild" ADD COLUMN IF NOT EXISTS "ttsDuckLevel" DOUBLE PRECISION NOT NULL DEFAULT 0.2;
