CREATE TABLE "OhaasaRank" (
    "date" DATE NOT NULL,
    "zodiacCode" VARCHAR(2) NOT NULL,
    "rank" SMALLINT NOT NULL,
    "source" VARCHAR(16) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OhaasaRank_pkey" PRIMARY KEY ("date", "zodiacCode")
);
