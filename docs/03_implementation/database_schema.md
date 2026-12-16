# Database Schema Implementation Guide

The schema is implemented with Prisma. This guide only says where things live; see [docs/database.md](../database.md) for the rest.

- Edit models in `server/prisma/schema.raw.prisma`, then run `node scripts/snake-map.mjs` (from `server/`) to regenerate `schema.prisma`.
- Create a migration with `npx prisma migrate dev --name what_changed`; apply migrations with `npm run db:migrate`.
- Import the client from `server/src/config/prisma.ts`. Scope every query on user-owned tables by `userId`.
- Validate input with the Zod schemas at the API edge; enum-like columns are plain text in the database.
- Run `npm run test:integration` for changes that touch constraints, transactions or raw SQL.

The original Mongoose schema guide is in git history.
