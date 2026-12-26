ALTER TABLE "Guild" RENAME COLUMN "gaplessEnabled" TO "silenceSkip";
ALTER TABLE "Guild" DROP COLUMN "automixMaxTempoChange";
ALTER TABLE "Guild" DROP COLUMN "automixMinConfidence";
