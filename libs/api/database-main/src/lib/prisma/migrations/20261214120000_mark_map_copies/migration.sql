ALTER TABLE "maps" ADD COLUMN "is_copy" BOOLEAN NOT NULL DEFAULT false;

-- Завершённый коммит с источником подтверждает происхождение копии.
UPDATE "maps" AS map
SET "is_copy" = true
WHERE EXISTS (
    SELECT 1
    FROM "map_scene_commits" AS commit
    WHERE commit."map_id" = map."id"
      AND commit."source_map_id" IS NOT NULL
      AND commit."status" = 'committed'
);
