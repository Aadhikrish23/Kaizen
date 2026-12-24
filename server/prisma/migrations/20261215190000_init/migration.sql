-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "kaizen";


-- Row ids: 8 hex chars of unix time + 16 random hex (same shape as the old Mongo ObjectIds). The app generates them too
-- (src/utils/ids.ts); this default covers raw SQL and the importer.
CREATE OR REPLACE FUNCTION kaizen.new_id() RETURNS varchar(24) LANGUAGE sql VOLATILE AS $$
  SELECT lpad(to_hex(extract(epoch FROM clock_timestamp())::bigint), 8, '0') || substr(md5(random()::text || clock_timestamp()::text || txid_current()::text), 1, 16)
$$;

-- workspace_id is NOT NULL on user-owned tables. A user's personal workspace has the user's id, so when a row is
-- inserted without one it is filled from its owner column (user_id, or admin_id for the audit log).
CREATE OR REPLACE FUNCTION kaizen.fill_workspace_id() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner text;
BEGIN
  IF NEW.workspace_id IS NULL OR NEW.workspace_id = '' THEN
    owner := to_jsonb(NEW) ->> TG_ARGV[0];
    IF owner IS NOT NULL THEN NEW.workspace_id := owner; END IF;
  END IF;
  RETURN NEW;
END $$;
-- CreateTable
CREATE TABLE "kaizen"."workspaces" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "name" TEXT NOT NULL,
    "owner_id" VARCHAR(24) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."users" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'user',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "dob" TIMESTAMPTZ(3),
    "gender" TEXT,
    "height_cm" DOUBLE PRECISION,
    "current_weight_kg" DOUBLE PRECISION,
    "activity_level" TEXT,
    "goal" TEXT,
    "target_weight_kg" DOUBLE PRECISION,
    "target_date" TIMESTAMPTZ(3),
    "calorie_daily_target" DOUBLE PRECISION DEFAULT 2000,
    "protein_daily_target_g" DOUBLE PRECISION DEFAULT 150,
    "water_daily_target_ml" DOUBLE PRECISION DEFAULT 2500,
    "is_private_profile" BOOLEAN NOT NULL DEFAULT true,
    "units" TEXT DEFAULT 'metric',
    "timezone" TEXT DEFAULT 'UTC',
    "onboarding_complete" BOOLEAN DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."refresh_tokens" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "token_hash" TEXT NOT NULL,
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "replaced_by_token" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."admin_audit_logs" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "admin_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."exercises" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24),
    "workspace_id" VARCHAR(24),
    "name" TEXT NOT NULL,
    "target_muscle" TEXT NOT NULL,
    "secondary_muscles" TEXT[],
    "equipment" TEXT NOT NULL DEFAULT 'dumbbell',
    "instructions" TEXT,
    "gif_url" TEXT,
    "image_url" TEXT,
    "video_url" TEXT,
    "form_tips" TEXT[],
    "difficulty" TEXT DEFAULT 'intermediate',
    "movement_pattern" TEXT,
    "movement_subtype" TEXT,
    "mechanic" TEXT,
    "laterality" TEXT,
    "axial_loading" TEXT,
    "stability_demand" TEXT,
    "fatigue_cost" DOUBLE PRECISION DEFAULT 2,
    "recovery_demand_hours" DOUBLE PRECISION DEFAULT 36,
    "is_time_based" BOOLEAN DEFAULT false,
    "default_time_seconds" DOUBLE PRECISION,
    "bench_required" BOOLEAN DEFAULT false,
    "pullup_bar_required" BOOLEAN DEFAULT false,
    "pushup_handles_compatible" BOOLEAN DEFAULT false,
    "progression_method" TEXT,
    "regressions" TEXT[],
    "progressions" TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "exercises_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."food_items" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24),
    "workspace_id" VARCHAR(24),
    "name" TEXT NOT NULL,
    "brand" TEXT,
    "serving_size" TEXT NOT NULL,
    "calories" DOUBLE PRECISION NOT NULL,
    "protein" DOUBLE PRECISION NOT NULL,
    "carbs" DOUBLE PRECISION NOT NULL,
    "fat" DOUBLE PRECISION NOT NULL,
    "is_custom" BOOLEAN NOT NULL DEFAULT false,
    "image_url" TEXT,
    "external_id" TEXT,
    "basis" TEXT,
    "serving_qty" DOUBLE PRECISION,
    "serving_unit" TEXT,
    "source" TEXT DEFAULT 'local',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."user_progress" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "xp" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "level" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "current_streak" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "longest_streak" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "last_active_date" TEXT,
    "achievements" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."xp_events" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "type" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "xp" DOUBLE PRECISION NOT NULL,
    "ref_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "xp_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."goal_history" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "goal" TEXT,
    "target_weight_kg" DOUBLE PRECISION,
    "target_date" TEXT,
    "start_weight_kg" DOUBLE PRECISION,
    "changed" TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "goal_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."user_inventories" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "equipment" JSONB NOT NULL DEFAULT '[]',
    "working_weights" JSONB NOT NULL DEFAULT '[]',
    "confirmed" BOOLEAN,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_inventories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."meal_logs" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "calories" DOUBLE PRECISION NOT NULL,
    "protein" DOUBLE PRECISION DEFAULT 0,
    "carbs" DOUBLE PRECISION DEFAULT 0,
    "fat" DOUBLE PRECISION DEFAULT 0,
    "meal_type" TEXT NOT NULL,
    "time" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "client_request_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "meal_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."measurement_logs" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "date" TEXT NOT NULL,
    "weight" DOUBLE PRECISION,
    "body_fat_percentage" DOUBLE PRECISION,
    "chest_cm" DOUBLE PRECISION,
    "waist_cm" DOUBLE PRECISION,
    "hips_cm" DOUBLE PRECISION,
    "arms_cm" DOUBLE PRECISION,
    "legs_cm" DOUBLE PRECISION,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "measurement_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."recipes" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "ingredients" JSONB NOT NULL DEFAULT '[]',
    "total_calories" DOUBLE PRECISION NOT NULL,
    "total_protein" DOUBLE PRECISION DEFAULT 0,
    "total_carbs" DOUBLE PRECISION DEFAULT 0,
    "total_fat" DOUBLE PRECISION DEFAULT 0,
    "image_url" TEXT,
    "source_url" TEXT,
    "instructions" TEXT[],
    "prep_time_minutes" DOUBLE PRECISION,
    "cook_time_minutes" DOUBLE PRECISION,
    "servings" DOUBLE PRECISION DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "recipes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."reminder_prefs" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "reminders" JSONB NOT NULL DEFAULT '[]',
    "quiet_hours" JSONB NOT NULL DEFAULT '{"enabled":false,"start":"22:30","end":"07:00"}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reminder_prefs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."workout_routines" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "exercises" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workout_routines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."sleep_logs" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "date" TEXT NOT NULL,
    "client_request_id" TEXT,
    "bedtime" TEXT NOT NULL,
    "wake_time" TEXT NOT NULL,
    "duration_minutes" DOUBLE PRECISION NOT NULL,
    "quality" DOUBLE PRECISION NOT NULL DEFAULT 3,
    "cycles_count" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "deep_sleep_minutes" DOUBLE PRECISION DEFAULT 0,
    "rem_sleep_minutes" DOUBLE PRECISION DEFAULT 0,
    "light_sleep_minutes" DOUBLE PRECISION DEFAULT 0,
    "awake_minutes" DOUBLE PRECISION DEFAULT 0,
    "recovery_score" DOUBLE PRECISION DEFAULT 70,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sleep_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."water_logs" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "amount" DOUBLE PRECISION NOT NULL,
    "time" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "client_request_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "water_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."weight_logs" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "weight" DOUBLE PRECISION NOT NULL,
    "date" TEXT NOT NULL,
    "client_request_id" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "weight_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."workout_logs" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "date" TEXT NOT NULL,
    "split_name" TEXT NOT NULL DEFAULT 'Custom Training',
    "muscle_groups" TEXT[],
    "exercises" JSONB NOT NULL DEFAULT '[]',
    "duration_minutes" DOUBLE PRECISION,
    "notes" TEXT,
    "total_volume_kg" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workout_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kaizen"."user_workout_plans" (
    "id" VARCHAR(24) NOT NULL DEFAULT kaizen.new_id(),
    "user_id" VARCHAR(24) NOT NULL,
    "workspace_id" VARCHAR(24) NOT NULL DEFAULT '',
    "program_name" TEXT DEFAULT 'Custom Split',
    "is_custom_plan" BOOLEAN DEFAULT false,
    "preferences" JSONB NOT NULL,
    "schedule" JSONB NOT NULL DEFAULT '[]',
    "daily_adaptations" JSONB NOT NULL DEFAULT '[]',
    "adherence_rate" DOUBLE PRECISION NOT NULL DEFAULT 100,
    "last_evaluated_date" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_workout_plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "kaizen"."users"("email");

-- CreateIndex
CREATE INDEX "refresh_tokens_token_hash_idx" ON "kaizen"."refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_idx" ON "kaizen"."refresh_tokens"("user_id");

-- CreateIndex
CREATE INDEX "admin_audit_logs_admin_id_idx" ON "kaizen"."admin_audit_logs"("admin_id");

-- CreateIndex
CREATE INDEX "admin_audit_logs_created_at_idx" ON "kaizen"."admin_audit_logs"("created_at" DESC);

-- CreateIndex
CREATE INDEX "exercises_user_id_idx" ON "kaizen"."exercises"("user_id");

-- CreateIndex
CREATE INDEX "exercises_name_idx" ON "kaizen"."exercises"("name");

-- CreateIndex
CREATE INDEX "exercises_name_user_id_idx" ON "kaizen"."exercises"("name", "user_id");

-- CreateIndex
CREATE INDEX "food_items_name_idx" ON "kaizen"."food_items"("name");

-- CreateIndex
CREATE INDEX "food_items_user_id_idx" ON "kaizen"."food_items"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_progress_user_id_key" ON "kaizen"."user_progress"("user_id");

-- CreateIndex
CREATE INDEX "xp_events_user_id_type_idx" ON "kaizen"."xp_events"("user_id", "type");

-- CreateIndex
CREATE UNIQUE INDEX "xp_events_user_id_dedupe_key_key" ON "kaizen"."xp_events"("user_id", "dedupe_key");

-- CreateIndex
CREATE INDEX "goal_history_user_id_created_at_idx" ON "kaizen"."goal_history"("user_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "user_inventories_user_id_key" ON "kaizen"."user_inventories"("user_id");

-- CreateIndex
CREATE INDEX "meal_logs_date_idx" ON "kaizen"."meal_logs"("date");

-- CreateIndex
CREATE INDEX "meal_logs_user_id_date_idx" ON "kaizen"."meal_logs"("user_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "meal_logs_user_id_client_request_id_key" ON "kaizen"."meal_logs"("user_id", "client_request_id");

-- CreateIndex
CREATE UNIQUE INDEX "measurement_logs_user_id_date_key" ON "kaizen"."measurement_logs"("user_id", "date");

-- CreateIndex
CREATE INDEX "recipes_user_id_idx" ON "kaizen"."recipes"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "reminder_prefs_user_id_key" ON "kaizen"."reminder_prefs"("user_id");

-- CreateIndex
CREATE INDEX "workout_routines_user_id_idx" ON "kaizen"."workout_routines"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "sleep_logs_user_id_date_key" ON "kaizen"."sleep_logs"("user_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "sleep_logs_user_id_client_request_id_key" ON "kaizen"."sleep_logs"("user_id", "client_request_id");

-- CreateIndex
CREATE INDEX "water_logs_date_idx" ON "kaizen"."water_logs"("date");

-- CreateIndex
CREATE INDEX "water_logs_user_id_date_idx" ON "kaizen"."water_logs"("user_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "water_logs_user_id_client_request_id_key" ON "kaizen"."water_logs"("user_id", "client_request_id");

-- CreateIndex
CREATE UNIQUE INDEX "weight_logs_user_id_date_key" ON "kaizen"."weight_logs"("user_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "weight_logs_user_id_client_request_id_key" ON "kaizen"."weight_logs"("user_id", "client_request_id");

-- CreateIndex
CREATE INDEX "workout_logs_date_idx" ON "kaizen"."workout_logs"("date");

-- CreateIndex
CREATE INDEX "workout_logs_user_id_date_idx" ON "kaizen"."workout_logs"("user_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "user_workout_plans_user_id_key" ON "kaizen"."user_workout_plans"("user_id");

-- AddForeignKey
ALTER TABLE "kaizen"."refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Personal-workspace defaults
CREATE TRIGGER refresh_tokens_fill_workspace BEFORE INSERT ON "kaizen"."refresh_tokens" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER admin_audit_logs_fill_workspace BEFORE INSERT ON "kaizen"."admin_audit_logs" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('admin_id');
CREATE TRIGGER exercises_fill_workspace BEFORE INSERT ON "kaizen"."exercises" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER food_items_fill_workspace BEFORE INSERT ON "kaizen"."food_items" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER user_progress_fill_workspace BEFORE INSERT ON "kaizen"."user_progress" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER xp_events_fill_workspace BEFORE INSERT ON "kaizen"."xp_events" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER goal_history_fill_workspace BEFORE INSERT ON "kaizen"."goal_history" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER user_inventories_fill_workspace BEFORE INSERT ON "kaizen"."user_inventories" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER meal_logs_fill_workspace BEFORE INSERT ON "kaizen"."meal_logs" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER measurement_logs_fill_workspace BEFORE INSERT ON "kaizen"."measurement_logs" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER recipes_fill_workspace BEFORE INSERT ON "kaizen"."recipes" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER reminder_prefs_fill_workspace BEFORE INSERT ON "kaizen"."reminder_prefs" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER workout_routines_fill_workspace BEFORE INSERT ON "kaizen"."workout_routines" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER sleep_logs_fill_workspace BEFORE INSERT ON "kaizen"."sleep_logs" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER water_logs_fill_workspace BEFORE INSERT ON "kaizen"."water_logs" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER weight_logs_fill_workspace BEFORE INSERT ON "kaizen"."weight_logs" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER workout_logs_fill_workspace BEFORE INSERT ON "kaizen"."workout_logs" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
CREATE TRIGGER user_workout_plans_fill_workspace BEFORE INSERT ON "kaizen"."user_workout_plans" FOR EACH ROW EXECUTE FUNCTION kaizen.fill_workspace_id('user_id');
