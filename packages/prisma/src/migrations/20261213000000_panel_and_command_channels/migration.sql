-- Split the music text channel into a pinned panel channel and command-channel toggles.
-- Conversion:
--   textChannelId set                         -> music commands: default off, that channel on
--   textChannelId + input play + delete input -> that channel becomes the panel channel
-- Other guilds keep commands usable everywhere and get no panel channel.

ALTER TABLE "Guild" ADD COLUMN "panelChannelId" TEXT;
ALTER TABLE "Guild" ADD COLUMN "panelInputMode" TEXT NOT NULL DEFAULT 'play';
ALTER TABLE "Guild" ADD COLUMN "musicCommandsEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Guild" ADD COLUMN "musicCommandsEnabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Guild" ADD COLUMN "musicCommandsDisabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Guild" ADD COLUMN "commandsEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Guild" ADD COLUMN "commandsEnabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Guild" ADD COLUMN "commandsDisabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

UPDATE "Guild" SET
  "musicCommandsEnabled" = false,
  "musicCommandsEnabledChannelIds" = ARRAY["textChannelId"]
WHERE "textChannelId" IS NOT NULL;

UPDATE "Guild" SET
  "panelChannelId" = "textChannelId",
  "panelInputMode" = "textChannelMode"
WHERE "textChannelId" IS NOT NULL AND "textChannelInputPlay" AND "textChannelDeleteInput";

ALTER TABLE "Guild" RENAME COLUMN "textMessageId" TO "panelMessageId";
UPDATE "Guild" SET "panelMessageId" = NULL WHERE "panelChannelId" IS NULL;

ALTER TABLE "Guild" DROP COLUMN "textChannelId";
ALTER TABLE "Guild" DROP COLUMN "textChannelMode";
ALTER TABLE "Guild" DROP COLUMN "textChannelInputPlay";
ALTER TABLE "Guild" DROP COLUMN "textChannelDeleteInput";
