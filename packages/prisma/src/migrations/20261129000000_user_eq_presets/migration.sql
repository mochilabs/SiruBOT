CREATE TABLE "UserEqPreset" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" VARCHAR(32) NOT NULL,
    "bands" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UserEqPreset_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "UserEqPreset_userId_createdAt_idx" ON "UserEqPreset"("userId", "createdAt");
ALTER TABLE "UserEqPreset" ADD CONSTRAINT "UserEqPreset_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
