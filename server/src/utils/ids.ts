import { randomBytes } from 'node:crypto';

/**
 * New row id: 24 lowercase hex chars (4-byte timestamp + 8 random bytes), the same shape as the old Mongo ObjectIds.
 * Keeps API JSON identical, sorts roughly by creation time and lets imported rows keep their original ids.
 */
export const newId = (): string => {
  const ts = Math.floor(Date.now() / 1000).toString(16).padStart(8, '0');
  return ts + randomBytes(8).toString('hex');
};

const ID_RE = /^[0-9a-f]{24}$/i;
export const isValidId = (v: unknown): v is string => typeof v === 'string' && ID_RE.test(v);
