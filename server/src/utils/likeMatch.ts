/**
 * Literal, case-insensitive substring matching for PostgreSQL. Prisma's `contains` passes `%` and `_` through as LIKE
 * wildcards, so user input is escaped first: a search for "%" or "_" matches only those characters, never every row.
 */
export const escapeLike = (input: string): string => input.replace(/[\\%_]/g, '\\$&');

export const containsLiteral = (literal: string) => ({ contains: escapeLike(literal), mode: 'insensitive' as const });

