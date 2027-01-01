-- Custom habits and the water bottle
ALTER TABLE "kaizen"."users" ADD COLUMN "bottle_size_ml" INTEGER, ADD COLUMN "bottle_left_ml" INTEGER;

CREATE TABLE "kaizen"."habits" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "per_week" INTEGER NOT NULL,
    "remind_at" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "habits_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "habits_user_id_idx" ON "kaizen"."habits"("user_id");

CREATE TABLE "kaizen"."habit_logs" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "habit_id" VARCHAR(24) NOT NULL,
    "date" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "habit_logs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "habit_logs_habit_id_date_key" ON "kaizen"."habit_logs"("habit_id", "date");
CREATE INDEX "habit_logs_user_id_date_idx" ON "kaizen"."habit_logs"("user_id", "date");

ALTER TABLE "kaizen"."habits" ADD CONSTRAINT "habits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "kaizen"."habit_logs" ADD CONSTRAINT "habit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "kaizen"."habit_logs" ADD CONSTRAINT "habit_logs_habit_id_fkey" FOREIGN KEY ("habit_id") REFERENCES "kaizen"."habits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TRIGGER habits_fill_workspace BEFORE INSERT ON "kaizen"."habits" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER habit_logs_fill_workspace BEFORE INSERT ON "kaizen"."habit_logs" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
