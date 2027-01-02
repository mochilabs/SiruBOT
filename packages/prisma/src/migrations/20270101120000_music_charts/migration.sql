-- CreateTable
CREATE TABLE "MusicChart" (
    "id" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,
    "entries" JSONB NOT NULL,

    CONSTRAINT "MusicChart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChartTrack" (
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "artist" TEXT NOT NULL,
    "encoded" TEXT,
    "searchedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChartTrack_pkey" PRIMARY KEY ("key")
);

