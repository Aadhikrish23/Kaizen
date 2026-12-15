import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

/**
 * The one Prisma client. Row ids default to kaizen.new_id() and workspace_id defaults to the owner's personal workspace
 * (same id as the user) in the database itself, see the init migration.
 */
// Production must set DATABASE_URL; in dev a missing value falls back to the local dev Postgres (scripts/dev-postgres.mjs).
const LOCAL_DEV_URL = 'postgresql://kaizen:kaizen_dev@localhost:54329/kaizen';

export const prisma = new PrismaClient({
  datasourceUrl: process.env.DATABASE_URL || (process.env.NODE_ENV === 'production' ? undefined : LOCAL_DEV_URL),
  log: process.env.PRISMA_LOG ? ['query', 'warn', 'error'] : ['warn', 'error'] });

export type Db = typeof prisma;
export type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];

/** Prisma unique-constraint violation (the PostgreSQL counterpart of Mongo's duplicate key error 11000). */
export const isUniqueViolation = (err: unknown): boolean => (err as { code?: string } | null)?.code === 'P2002';

export const disconnectDb = async (): Promise<void> => {
  await prisma.$disconnect();
};
