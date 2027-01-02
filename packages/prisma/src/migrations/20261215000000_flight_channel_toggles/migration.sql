ALTER TABLE "Guild" ADD COLUMN "flightEnabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Guild" ADD COLUMN "flightDisabledChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
