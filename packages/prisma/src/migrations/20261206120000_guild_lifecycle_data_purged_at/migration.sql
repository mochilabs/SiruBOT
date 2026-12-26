-- AlterTable
ALTER TABLE "GuildLifecycle" ADD COLUMN "dataPurgedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "GuildLifecycle_leftAt_idx" ON "GuildLifecycle"("leftAt");
