-- A playlist name is unique per user. Rename existing duplicates instead of deleting data.
WITH ranked AS (
  SELECT "id", "name", ROW_NUMBER() OVER (PARTITION BY "userId", "name" ORDER BY "createdAt", "id") AS rn
  FROM "Playlist"
)
UPDATE "Playlist" p
SET "name" = left(r."name", 69) || ' (' || left(p."id", 8) || ')'
FROM ranked r
WHERE p."id" = r."id" AND r.rn > 1;

DROP INDEX IF EXISTS "Playlist_userId_idx";

CREATE UNIQUE INDEX "Playlist_userId_name_key" ON "Playlist"("userId", "name");
