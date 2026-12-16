# Kaizen Database Architecture

Kaizen uses PostgreSQL 16 through Prisma 6, in its own schema `kaizen`. Operational details (setup, conventions, concurrency,
the MongoDB importer, tests) are in [docs/database.md](../database.md). The original MongoDB design is in git history.

## Sources of truth

- Tables, columns, indexes: `server/prisma/schema.raw.prisma` (generates `schema.prisma`)
- Applied DDL, triggers, functions: `server/prisma/migrations/`

## Tables

| Area | Tables |
| --- | --- |
| Accounts | `users`, `workspaces`, `refresh_tokens`, `admin_audit_logs` |
| Nutrition | `food_items`, `meal_logs`, `recipes`, `water_logs` |
| Training | `exercises`, `workout_logs`, `workout_routines`, `user_workout_plans`, `user_inventories` |
| Body and recovery | `weight_logs`, `measurement_logs`, `sleep_logs` |
| Goals and engagement | `goal_histories`, `user_progresses`, `xp_events`, `reminder_prefs` |

## Design rules

- Ids are 24-character hex text.
- User-owned rows carry `user_id` and `workspace_id`; deleting a user cascades to their data (audit logs are kept).
- Data that is always read and written with its owner row (plan schedule, recipe ingredients, routine exercises) is JSONB.
- Uniqueness and idempotency are enforced by unique constraints; multi-row changes use transactions.
- Timestamps are `timestamptz` and the session time zone is pinned to UTC.
