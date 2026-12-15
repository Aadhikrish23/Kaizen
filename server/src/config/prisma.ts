import { PrismaClient } from '@prisma/client';

/**
 * The one Prisma client. Row ids default to kaizen.new_id() and workspace_id defaults to the owner's personal workspace
 * (same id as the user) in the database itself, see the init migration.
 */
export const prisma = new PrismaClient({ log: process.env.PRISMA_LOG ? ['query', 'warn', 'error'] : ['warn', 'error'] });

export type Db = typeof prisma;
export type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];

/** Prisma unique-constraint violation (the PostgreSQL counterpart of Mongo's duplicate key error 11000). */
export const isUniqueViolation = (err: unknown): boolean => (err as { code?: string } | null)?.code === 'P2002';

export const disconnectDb = async (): Promise<void> => {
  await prisma.$disconnect();
};
