-- CreateTable
CREATE TABLE "SecuritySettings" (
    "guildId" TEXT NOT NULL,
    "alertChannelId" TEXT,
    "spamLevel" TEXT NOT NULL DEFAULT 'off',
    "spamAction" TEXT NOT NULL DEFAULT 'timeout',
    "inviteFilter" BOOLEAN NOT NULL DEFAULT false,
    "trapChannelId" TEXT,
    "trapMessageId" TEXT,
    "trapAction" TEXT NOT NULL DEFAULT 'kick',
    "messages" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SecuritySettings_pkey" PRIMARY KEY ("guildId")
);

-- CreateTable
CREATE TABLE "SecurityIncident" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "alertChannelId" TEXT,
    "alertMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SecurityIncident_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SecurityIncident_guildId_idx" ON "SecurityIncident"("guildId");

-- CreateIndex
CREATE INDEX "SecurityIncident_userId_idx" ON "SecurityIncident"("userId");

-- CreateIndex
CREATE INDEX "SecurityIncident_createdAt_idx" ON "SecurityIncident"("createdAt");

-- AddForeignKey
ALTER TABLE "SecuritySettings" ADD CONSTRAINT "SecuritySettings_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecurityIncident" ADD CONSTRAINT "SecurityIncident_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;
