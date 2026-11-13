CREATE TABLE "surveys" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "thank_you" TEXT NOT NULL DEFAULT '',
    "authenticated_only" BOOLEAN NOT NULL DEFAULT false,
    "questions" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "surveys_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "survey_responses" (
    "id" UUID NOT NULL,
    "survey_id" UUID NOT NULL,
    "browser_key" VARCHAR(64) NOT NULL,
    "user_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "survey_responses_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "surveys_active_created_at_idx" ON "surveys"("active", "created_at");
CREATE UNIQUE INDEX "survey_responses_survey_id_browser_key_key" ON "survey_responses"("survey_id", "browser_key");
CREATE UNIQUE INDEX "survey_responses_survey_id_user_id_key" ON "survey_responses"("survey_id", "user_id");
CREATE INDEX "survey_responses_survey_id_created_at_idx" ON "survey_responses"("survey_id", "created_at");
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_survey_id_fkey"
    FOREIGN KEY ("survey_id") REFERENCES "surveys"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE TABLE "survey_answers" (
    "id" UUID NOT NULL,
    "response_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "values" TEXT[] NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "survey_answers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "survey_answers_response_id_question_id_key" ON "survey_answers"("response_id", "question_id");
CREATE INDEX "survey_answers_question_id_idx" ON "survey_answers"("question_id");
ALTER TABLE "survey_answers" ADD CONSTRAINT "survey_answers_response_id_fkey"
    FOREIGN KEY ("response_id") REFERENCES "survey_responses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
