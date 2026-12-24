import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { getJwtSecret } from '../config/secrets';
import { rateLimitedResponse } from './aiRateLimit';

/**
 * Max requests per window for the global /api limiter. Defaults: 100 in production, 5000 otherwise. Override with
 * API_RATE_LIMIT_MAX (positive integer); invalid values fall back to the default. Only test environments such as the
 * post-merge smoke job should raise it; it is deliberately not set in compose or .env.example.
 */
export const apiRateLimitMax = (env: NodeJS.ProcessEnv = process.env): number => {
  const fallback = env.NODE_ENV === 'production' ? 100 : 5000;
  const raw = env.API_RATE_LIMIT_MAX;
  if (raw === undefined || !/^\d+$/.test(raw.trim())) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
};

/**
 * Signed-in people have their own budget (USER_RATE_LIMIT_MAX, default 1500 per window), so normal use of the app, with several
 * requests per screen, is never stopped and people behind one address do not share it. The strict per-address limit above stays for
 * everything without a valid access token.
 */
export const userRateLimitMax = (env: NodeJS.ProcessEnv = process.env): number => {
  const raw = (env.USER_RATE_LIMIT_MAX ?? '').trim();
  const own = /^\d+$/.test(raw) && Number(raw) > 0 ? Number(raw) : 1500;
  return Math.max(own, apiRateLimitMax(env));
};

/** The user id of a valid access token, or null. Only the signature and expiry are checked here; `protect` does the rest. */
export const tokenUserId = (req: Pick<Request, 'headers'>): string | null => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  try {
    const payload = jwt.verify(header.slice(7), getJwtSecret()) as { id?: unknown };
    return typeof payload.id === 'string' ? payload.id : null;
  } catch {
    return null;
  }
};

export const createApiLimiter = (skip: (req: Request) => boolean, env: NodeJS.ProcessEnv = process.env) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    keyGenerator: (req: Request) => {
      const id = tokenUserId(req);
      return id ? `user:${id}` : `ip:${ipKeyGenerator(req.ip || '')}`;
    },
    limit: (req: Request) => (tokenUserId(req) ? userRateLimitMax(env) : apiRateLimitMax(env)),
    standardHeaders: true,
    legacyHeaders: false,
    skip,
    handler: (_req: Request, res: Response) => { res.status(429).json(rateLimitedResponse()); },
  });

/**
 * How many proxies in front of the server may be believed about the client's address (TRUST_PROXY, a number, or addresses such as
 * "loopback"). Unset means none. "true" is not accepted: it would let any client choose its own address.
 */
export const trustProxySetting = (env: NodeJS.ProcessEnv = process.env): number | string | false => {
  const raw = (env.TRUST_PROXY ?? '').trim();
  if (!raw || raw.toLowerCase() === 'false' || raw === '0') return false;
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw.toLowerCase() === 'true') {
    console.warn('[Kaizen Config] TRUST_PROXY=true is not supported; set the number of proxies (usually 1)');
    return false;
  }
  return raw;
};
