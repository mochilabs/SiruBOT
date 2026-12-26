ALTER TABLE "GuildLifecycle" ADD COLUMN "intents" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "GuildLifecycle" ADD COLUMN "intentsSetAt" TIMESTAMP(3);
ALTER TABLE "GuildLifecycle" ADD COLUMN "checklistDismissedAt" TIMESTAMP(3);
ALTER TABLE "GuildLifecycle" ADD COLUMN "welcomeChannelId" TEXT;
ALTER TABLE "GuildLifecycle" ADD COLUMN "welcomeMessageId" TEXT;
