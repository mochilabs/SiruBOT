-- AlterTable
ALTER TABLE "SecuritySettings" ADD COLUMN     "gateChannelId" TEXT,
ADD COLUMN     "gateMessageId" TEXT,
ADD COLUMN     "gateMethod" TEXT NOT NULL DEFAULT 'turnstile',
ADD COLUMN     "gateMinDays" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "gatePage" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "gateRoleId" TEXT;

-- CreateTable
CREATE TABLE "VerifySession" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "guildName" TEXT NOT NULL,
    "guildIcon" TEXT,
    "guildBanner" TEXT,
    "guildSplash" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerifySession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VerifySession_guildId_userId_idx" ON "VerifySession"("guildId", "userId");

-- CreateIndex
CREATE INDEX "VerifySession_userId_idx" ON "VerifySession"("userId");

-- CreateIndex
CREATE INDEX "VerifySession_expiresAt_idx" ON "VerifySession"("expiresAt");

-- AddForeignKey
ALTER TABLE "VerifySession" ADD CONSTRAINT "VerifySession_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;
