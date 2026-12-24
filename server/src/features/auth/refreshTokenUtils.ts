import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { prisma } from '../../config/prisma';

// Only this hash is persisted; the raw refresh token never touches the database.
export const hashToken = (token: string): string =>
  crypto.createHash('sha256').update(token).digest('hex');

export interface ConsumedRefreshToken {
  user: { toString(): string };
  expiresAt: Date;
  revokedAt?: Date | null;
}

export interface RefreshTokenStore {
  findOneAndDelete(filter: { tokenHash: string }): PromiseLike<ConsumedRefreshToken | null>;
}

/**
 * Atomically consume a refresh token: a single findOneAndDelete means that of
 * any number of concurrent or replayed requests, only one receives the document.
 * Returns the owning user id, or null if the token is unknown, already used,
 * revoked or expired.
 */
export const consumeRefreshToken = async (
  store: RefreshTokenStore,
  token: string
): Promise<string | null> => {
  const doc = await store.findOneAndDelete({ tokenHash: hashToken(token) });
  if (!doc || doc.revokedAt || Date.now() >= doc.expiresAt.getTime()) return null;
  return doc.user.toString();
};

// A unique jti makes every refresh JWT distinct even when minted for the same
// user in the same second; otherwise rotation could re-save an identical token
// (same hash) and a replay of the old token would succeed.
export const signRefreshToken = (userId: string, secret: string): string =>
  jwt.sign({ id: userId }, secret, { expiresIn: '7d', jwtid: crypto.randomUUID() });

/**
 * PostgreSQL store for consumeRefreshToken: one DELETE ... RETURNING statement, so of any number of concurrent or
 * replayed requests exactly one gets the row back.
 */
export const refreshTokenStore: RefreshTokenStore = {
  async findOneAndDelete({ tokenHash }) {
    const rows = await prisma.$queryRaw<Array<{ user_id: string; expires_at: Date; revoked_at: Date | null }>>`
      DELETE FROM kaizen.refresh_tokens WHERE token_hash = ${tokenHash} RETURNING user_id, expires_at, revoked_at`;
    const row = rows[0];
    return row ? { user: row.user_id, expiresAt: row.expires_at, revokedAt: row.revoked_at } : null;
  },
};
