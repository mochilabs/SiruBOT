-- CreateTable
CREATE TABLE "Checkin" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "streak" INTEGER NOT NULL,

    CONSTRAINT "Checkin_pkey" PRIMARY KEY ("guildId","userId","day")
);

-- CreateIndex
CREATE INDEX "Checkin_guildId_day_streak_idx" ON "Checkin"("guildId", "day", "streak" DESC);

-- CreateIndex
CREATE INDEX "Checkin_userId_day_idx" ON "Checkin"("userId", "day" DESC);

-- AddForeignKey
ALTER TABLE "Checkin" ADD CONSTRAINT "Checkin_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Checkin" ADD CONSTRAINT "Checkin_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

