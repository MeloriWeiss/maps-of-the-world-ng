CREATE TABLE "news" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "news_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "news_views" (
    "id" UUID NOT NULL,
    "news_id" UUID NOT NULL,
    "viewer_key" VARCHAR(64) NOT NULL,
    "authenticated" BOOLEAN NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "news_views_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "news_slug_key" ON "news"("slug");
CREATE INDEX "news_active_published_at_idx" ON "news"("active", "published_at");
CREATE UNIQUE INDEX "news_views_news_id_viewer_key_key" ON "news_views"("news_id", "viewer_key");
CREATE INDEX "news_views_news_id_authenticated_idx" ON "news_views"("news_id", "authenticated");
CREATE INDEX "news_views_viewer_key_news_id_idx" ON "news_views"("viewer_key", "news_id");
ALTER TABLE "news_views" ADD CONSTRAINT "news_views_news_id_fkey" FOREIGN KEY ("news_id") REFERENCES "news"("id") ON DELETE CASCADE ON UPDATE CASCADE;
