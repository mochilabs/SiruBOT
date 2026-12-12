-- Channel-scoped features (AI chat, chat TTS, emoji enlarge, message quote, embed fix)
-- move from "mode all|channels|off + allow list" to "server default + explicit per-channel values".
-- Conversion:
--   mode = all             -> default on,  no channel values
--   mode = channels + list -> default off, listed channels on
--   mode = off             -> default off, no channel values
-- Unknown mode values follow the old normalizers: AI fell back to all, the others to off.

ALTER TABLE "Guild" ADD COLUMN "aiEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Guild" ADD COLUMN "aiEnabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Guild" ADD COLUMN "aiDisabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Guild" ADD COLUMN "ttsEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Guild" ADD COLUMN "ttsEnabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Guild" ADD COLUMN "ttsDisabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Guild" ADD COLUMN "emojiEnlargeEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Guild" ADD COLUMN "emojiEnlargeEnabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Guild" ADD COLUMN "emojiEnlargeDisabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Guild" ADD COLUMN "quoteEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Guild" ADD COLUMN "quoteEnabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Guild" ADD COLUMN "quoteDisabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Guild" ADD COLUMN "embedFixEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Guild" ADD COLUMN "embedFixEnabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Guild" ADD COLUMN "embedFixDisabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

UPDATE "Guild" SET
  "aiEnabled" = "aiMode" NOT IN ('channels', 'off'),
  "aiEnabledChannelIds" = CASE WHEN "aiMode" = 'channels' THEN "aiChannelIds" ELSE ARRAY[]::TEXT[] END,
  "ttsEnabled" = "ttsMode" = 'all',
  "ttsEnabledChannelIds" = CASE WHEN "ttsMode" = 'channels' THEN "ttsChannelIds" ELSE ARRAY[]::TEXT[] END,
  "emojiEnlargeEnabled" = "emojiEnlargeMode" = 'all',
  "emojiEnlargeEnabledChannelIds" = CASE WHEN "emojiEnlargeMode" = 'channels' THEN "emojiEnlargeChannelIds" ELSE ARRAY[]::TEXT[] END,
  "quoteEnabled" = "quoteMode" = 'all',
  "quoteEnabledChannelIds" = CASE WHEN "quoteMode" = 'channels' THEN "quoteChannelIds" ELSE ARRAY[]::TEXT[] END,
  "embedFixEnabled" = "embedFixMode" = 'all',
  "embedFixEnabledChannelIds" = CASE WHEN "embedFixMode" = 'channels' THEN "embedFixChannelIds" ELSE ARRAY[]::TEXT[] END;

ALTER TABLE "Guild" DROP COLUMN "aiMode";
ALTER TABLE "Guild" DROP COLUMN "aiChannelIds";
ALTER TABLE "Guild" DROP COLUMN "ttsMode";
ALTER TABLE "Guild" DROP COLUMN "ttsChannelIds";
ALTER TABLE "Guild" DROP COLUMN "emojiEnlargeMode";
ALTER TABLE "Guild" DROP COLUMN "emojiEnlargeChannelIds";
ALTER TABLE "Guild" DROP COLUMN "quoteMode";
ALTER TABLE "Guild" DROP COLUMN "quoteChannelIds";
ALTER TABLE "Guild" DROP COLUMN "embedFixMode";
ALTER TABLE "Guild" DROP COLUMN "embedFixChannelIds";
