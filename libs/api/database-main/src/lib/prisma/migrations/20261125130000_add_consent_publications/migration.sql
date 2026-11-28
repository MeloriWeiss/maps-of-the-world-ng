CREATE TABLE "consent_publications" (
    "document_key" VARCHAR(100) NOT NULL,
    "document_version_id" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "consent_publications_pkey" PRIMARY KEY ("document_key")
);
CREATE UNIQUE INDEX "consent_publications_document_version_id_key"
    ON "consent_publications"("document_version_id");
ALTER TABLE "consent_publications" ADD CONSTRAINT "consent_publications_document_version_id_fkey"
    FOREIGN KEY ("document_version_id") REFERENCES "consent_document_versions"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "user_consent_dismissals" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "document_version_id" INTEGER NOT NULL,
    "dismissed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_consent_dismissals_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "user_consent_dismissals_user_id_document_version_id_key"
    ON "user_consent_dismissals"("user_id", "document_version_id");
CREATE INDEX "user_consent_dismissals_document_version_id_idx"
    ON "user_consent_dismissals"("document_version_id");
ALTER TABLE "user_consent_dismissals" ADD CONSTRAINT "user_consent_dismissals_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_consent_dismissals" ADD CONSTRAINT "user_consent_dismissals_document_version_id_fkey"
    FOREIGN KEY ("document_version_id") REFERENCES "consent_document_versions"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
