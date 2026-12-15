-- AlterTable
ALTER TABLE "kaizen"."admin_audit_logs" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."exercises" ALTER COLUMN "id" SET DEFAULT kaizen.new_id();

-- AlterTable
ALTER TABLE "kaizen"."food_items" ALTER COLUMN "id" SET DEFAULT kaizen.new_id();

-- AlterTable
ALTER TABLE "kaizen"."goal_history" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."meal_logs" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."measurement_logs" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."recipes" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."refresh_tokens" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."reminder_prefs" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."sleep_logs" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."user_inventories" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."user_progress" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."user_workout_plans" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."users" ALTER COLUMN "id" SET DEFAULT kaizen.new_id();

-- AlterTable
ALTER TABLE "kaizen"."water_logs" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."weight_logs" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."workout_logs" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."workout_routines" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AlterTable
ALTER TABLE "kaizen"."workspaces" ALTER COLUMN "id" SET DEFAULT kaizen.new_id();

-- AlterTable
ALTER TABLE "kaizen"."xp_events" ALTER COLUMN "id" SET DEFAULT kaizen.new_id(),
ALTER COLUMN "workspace_id" SET DEFAULT '';

-- AddForeignKey
ALTER TABLE "kaizen"."exercises" ADD CONSTRAINT "exercises_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."food_items" ADD CONSTRAINT "food_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."user_progress" ADD CONSTRAINT "user_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."xp_events" ADD CONSTRAINT "xp_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."goal_history" ADD CONSTRAINT "goal_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."user_inventories" ADD CONSTRAINT "user_inventories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."meal_logs" ADD CONSTRAINT "meal_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."measurement_logs" ADD CONSTRAINT "measurement_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."recipes" ADD CONSTRAINT "recipes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."reminder_prefs" ADD CONSTRAINT "reminder_prefs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."workout_routines" ADD CONSTRAINT "workout_routines_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."sleep_logs" ADD CONSTRAINT "sleep_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."water_logs" ADD CONSTRAINT "water_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."weight_logs" ADD CONSTRAINT "weight_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."workout_logs" ADD CONSTRAINT "workout_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kaizen"."user_workout_plans" ADD CONSTRAINT "user_workout_plans_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "kaizen"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
