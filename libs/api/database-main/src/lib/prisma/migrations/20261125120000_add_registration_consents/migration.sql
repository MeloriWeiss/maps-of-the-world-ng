-- Новые таблицы не изменяют существующие аккаунты и не подставляют им согласия.
CREATE TABLE "consent_document_versions" (
    "id" SERIAL NOT NULL,
    "document_key" VARCHAR(100) NOT NULL,
    "version" VARCHAR(64) NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "body_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "consent_document_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_consents" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "document_version_id" INTEGER NOT NULL,
    "accepted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_consents_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "consent_document_versions_document_key_version_key"
    ON "consent_document_versions"("document_key", "version");
CREATE UNIQUE INDEX "user_consents_user_id_document_version_id_key"
    ON "user_consents"("user_id", "document_version_id");
CREATE INDEX "user_consents_document_version_id_idx"
    ON "user_consents"("document_version_id");

ALTER TABLE "user_consents" ADD CONSTRAINT "user_consents_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_consents" ADD CONSTRAINT "user_consents_document_version_id_fkey"
    FOREIGN KEY ("document_version_id") REFERENCES "consent_document_versions"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- Защита архивного текста от случайной перезаписи при повторном использовании версии.
CREATE FUNCTION prevent_consent_document_version_update() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Consent document versions are immutable; publish a new version';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "consent_document_versions_immutable"
    BEFORE UPDATE ON "consent_document_versions"
    FOR EACH ROW EXECUTE FUNCTION prevent_consent_document_version_update();
