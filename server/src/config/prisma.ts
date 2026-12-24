import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { trimWriteArgs } from '../utils/trimWrites';

/**
 * The one Prisma client. Row ids default to kaizen.new_id() and workspace_id defaults to the owner's personal workspace
 * (same id as the user) in the database itself, see the init migration.
 */
// Production must set DATABASE_URL; in dev a missing value falls back to the local dev Postgres (scripts/dev-postgres.mjs).
const LOCAL_DEV_URL = 'postgresql://kaizen:kaizen_dev@localhost:54329/kaizen';

/** Pins the session time zone to UTC, whatever the server or database default is. A time zone already in the URL wins. */
export const withUtcSession = (url: string | undefined): string | undefined => {
  if (!url) return url;
  try {
    const u = new URL(url);
    const options = u.searchParams.get('options');
    if (options && /timezone/i.test(options)) return url;
    u.searchParams.set('options', [options, '-c TimeZone=UTC'].filter(Boolean).join(' '));
    u.search = u.search.replace(/\+/g, '%20'); // URLSearchParams writes spaces as +, libpq-style parsing wants %20
    return u.toString();
  } catch {
    return url; // not parseable here: let Prisma report it
  }
};

const client = new PrismaClient({
  datasourceUrl: withUtcSession(process.env.DATABASE_URL || (process.env.NODE_ENV === 'production' ? undefined : LOCAL_DEV_URL)),
  log: process.env.PRISMA_LOG ? ['query', 'warn', 'error'] : ['warn', 'error'] });

// The extension only rewrites write arguments, so the client keeps its plain type
export const prisma = client.$extends({
  query: { $allModels: { $allOperations: ({ model, args, query }) => query(trimWriteArgs(model, args)) } },
}) as unknown as PrismaClient;

export type Db = typeof prisma;
export type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];

/** Prisma unique-constraint violation (the PostgreSQL counterpart of Mongo's duplicate key error 11000). */
export const isUniqueViolation = (err: unknown): boolean => (err as { code?: string } | null)?.code === 'P2002';

export const disconnectDb = async (): Promise<void> => {
  await prisma.$disconnect();
};
