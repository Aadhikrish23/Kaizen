import { Request, Response } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { ErrorResponse } from '../types/api';
import { userKey } from './aiRateLimit';

const WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LIMITS = { perAccount: 10, perAddress: 50 };

const ip = (req: Request) => ipKeyGenerator(req.ip || '');
const emailOf = (req: Request) => String(req.body?.email ?? '').trim().toLowerCase().slice(0, 254);

const tooMany = (_req: Request, res: Response) => {
  const body: ErrorResponse = { success: false, error: { code: 'TOO_MANY_ATTEMPTS', message: 'Too many wrong passwords. Please wait 15 minutes and try again.' } };
  res.status(429).json(body);
};

/** Counts failed attempts only, so signing in correctly never uses up the budget. */
const failedAttempts = (limit: number, keyGenerator: (req: Request) => string) =>
  rateLimit({ windowMs: WINDOW_MS, limit, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false, keyGenerator, handler: tooMany });

/** One address guessing at one account, and one address going through many accounts. The key includes the address, so nobody can lock somebody else out. */
export const loginLimiters = () => [
  failedAttempts(LOGIN_LIMITS.perAddress, (req) => `login:${ip(req)}`),
  failedAttempts(LOGIN_LIMITS.perAccount, (req) => `login:${ip(req)}:${emailOf(req)}`),
];

/** The current password asked for while signed in. */
export const passwordChangeLimiter = () => failedAttempts(LOGIN_LIMITS.perAccount, (req) => `password:${userKey(req)}`);
