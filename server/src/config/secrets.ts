import crypto from 'crypto';
import dotenv from 'dotenv';

// Imports are evaluated before server.ts calls dotenv.config(), so load here too.
dotenv.config();

const isDevLike = (): boolean => {
  const env = process.env.NODE_ENV;
  return !env || env === 'development' || env === 'test';
};

const DEV_FALLBACKS: Record<string, string> = {
  JWT_SECRET: 'dev_only_jwt_secret_not_for_production',
  JWT_REFRESH_SECRET: 'dev_only_refresh_secret_not_for_production',
};

// With no NODE_ENV at all this may well be a real server that was set up incompletely. It still starts, but with a secret made up for
// this process (people are signed out at a restart) instead of the one everybody can read above.
const random = () => crypto.randomBytes(32).toString('hex');
const ownFallbacks: Record<string, string> = { JWT_SECRET: `dev_only_${random()}`, JWT_REFRESH_SECRET: `dev_only_${random()}` };

const warned = new Set<string>();

const readSecret = (name: 'JWT_SECRET' | 'JWT_REFRESH_SECRET'): string => {
  const value = process.env[name];
  if (value && value.trim().length >= 16) return value;
  if (!isDevLike()) {
    throw new Error(`${name} must be set (min 16 chars) when NODE_ENV is not development/test`);
  }
  if (!warned.has(name)) {
    warned.add(name);
    console.warn(`[Kaizen Config] ${name} not set; using a dev-only fallback`);
  }
  return process.env.NODE_ENV ? DEV_FALLBACKS[name] : ownFallbacks[name];
};

export const getJwtSecret = (): string => readSecret('JWT_SECRET');
export const getJwtRefreshSecret = (): string => readSecret('JWT_REFRESH_SECRET');

/** Fail fast at startup instead of on the first login request. */
export const assertSecretsConfigured = (): void => {
  getJwtSecret();
  getJwtRefreshSecret();
};
