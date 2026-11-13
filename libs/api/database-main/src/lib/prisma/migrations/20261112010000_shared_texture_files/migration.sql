BEGIN;

-- Preserve texture IDs, storage keys and the original publication owner.
CREATE TABLE "texture_files" (
  "id" TEXT NOT NULL,
  "object_key" TEXT NOT NULL,
  "sha256" TEXT,
  "deleted_at" TIMESTAMP(3),
  "publication_owner_id" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "texture_files_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "texture_files_object_key_key" ON "texture_files"("object_key");
CREATE INDEX "texture_files_sha256_idx" ON "texture_files"("sha256");
CREATE INDEX "texture_files_publication_owner_id_idx" ON "texture_files"("publication_owner_id");
ALTER TABLE "texture_files" ADD CONSTRAINT "texture_files_publication_owner_id_fkey"
  FOREIGN KEY ("publication_owner_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "texture_files" ("id", "object_key", "publication_owner_id", "created_at")
SELECT "id", "object_key", "account_id", "created_at" FROM "textures";

ALTER TABLE "textures" ADD COLUMN "file_id" TEXT;
ALTER TABLE "textures" ADD COLUMN "is_copy" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "textures" ADD COLUMN "source_texture_id" TEXT;
UPDATE "textures" SET "file_id" = "id";
ALTER TABLE "textures" ALTER COLUMN "file_id" SET NOT NULL;
DROP INDEX "textures_object_key_key";
CREATE INDEX "textures_file_id_idx" ON "textures"("file_id");
CREATE INDEX "textures_source_texture_id_idx" ON "textures"("source_texture_id");
ALTER TABLE "textures" ADD CONSTRAINT "textures_file_id_fkey"
  FOREIGN KEY ("file_id") REFERENCES "texture_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "textures" ADD CONSTRAINT "textures_source_texture_id_fkey"
  FOREIGN KEY ("source_texture_id") REFERENCES "textures"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A separate queue prevents an old API worker from deleting newly shared files.
ALTER TABLE "texture_blob_cleanup" RENAME TO "texture_file_cleanup";
ALTER TABLE "texture_file_cleanup" RENAME CONSTRAINT "texture_blob_cleanup_pkey" TO "texture_file_cleanup_pkey";
ALTER INDEX "texture_blob_cleanup_not_before_idx" RENAME TO "texture_file_cleanup_not_before_idx";

COMMIT;
