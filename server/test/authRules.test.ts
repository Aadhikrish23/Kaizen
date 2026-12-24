import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import http from 'http';
import express from 'express';
import jwt from 'jsonwebtoken';
import { registerSchema, changePasswordSchema } from '../src/features/auth/auth.schema';
import { FORGOT_PASSWORD_HELP } from '../src/features/auth/auth.service';
import { LOGIN_LIMITS, loginLimiters } from '../src/middleware/loginRateLimit';
import { apiRateLimitMax, createApiLimiter, tokenUserId, trustProxySetting, userRateLimitMax } from '../src/middleware/globalRateLimit';
import { clientErrorToResponse, errorHandler } from '../src/middleware/errorHandler';
import { getJwtSecret } from '../src/config/secrets';

const register = (password: string, over: object = {}) => registerSchema.safeParse({ body: { name: 'Asha Rao', email: 'asha.rao@example.com', password, ...over } }).success;

const withServer = async (app: express.Express, run: (base: string) => Promise<void>) => {
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  try { await run(`http://127.0.0.1:${(server.address() as any).port}`); } finally { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
};

test('new passwords: common ones, ones that would be cut, and the own address or name are refused', () => {
  for (const good of ['Password123!', 'correct horse battery', 'smoke-pass-123', 'x'.repeat(71) + 'y']) assert.equal(register(good), true, good);
  for (const bad of ['short', 'password123', 'Password1', '12345678', 'aaaaaaaaaa', 'x'.repeat(72) + 'y', 'é'.repeat(37), 'asha.rao@example.com', 'asha.rao', 'Asha Rao']) assert.equal(register(bad), false, bad);
  assert.equal(changePasswordSchema.safeParse({ body: { currentPassword: 'a', newPassword: 'qwerty123' } }).success, false);
  assert.equal(changePasswordSchema.safeParse({ body: { currentPassword: 'a', newPassword: 'three odd words' } }).success, true);
});

test('forgotten password: honest text, and no token is made or logged', () => {
  assert.match(FORGOT_PASSWORD_HELP, /cannot send e-mails/);
  const source = fs.readFileSync(path.resolve(__dirname, '../src/features/auth/auth.service.ts'), 'utf8');
  assert.doesNotMatch(source, /console\.(log|info|warn)/);
});

test('repeated wrong passwords are slowed down per account and address; correct sign-ins are not counted', async () => {
  const app = express();
  app.use(express.json());
  app.post('/login', ...loginLimiters(), (req, res) => { res.status(req.body.password === 'right' ? 200 : 401).json({}); });
  await withServer(app, async (base) => {
    const login = async (email: string, password: string) => (await fetch(`${base}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).status;
    for (let i = 0; i < 15; i++) assert.equal(await login('a@example.com', 'right'), 200);
    for (let i = 0; i < LOGIN_LIMITS.perAccount; i++) assert.equal(await login('a@example.com', 'wrong'), 401);
    assert.equal(await login('A@example.com ', 'wrong'), 429);
    assert.equal(await login('b@example.com', 'right'), 200);
  });
});

test('signed-in people have their own request budget; a made-up token does not', async () => {
  const token = jwt.sign({ id: 'u1' }, getJwtSecret());
  assert.equal(tokenUserId({ headers: { authorization: `Bearer ${token}` } }), 'u1');
  assert.equal(tokenUserId({ headers: { authorization: 'Bearer nope' } }), null);
  const env: any = { NODE_ENV: 'production', API_RATE_LIMIT_MAX: '2', USER_RATE_LIMIT_MAX: '5' };
  assert.equal(userRateLimitMax({ NODE_ENV: 'production' } as any), 1500);
  assert.equal(apiRateLimitMax(env), 2);
  const app = express();
  app.use(createApiLimiter(() => false, env));
  app.get('/', (_req, res) => { res.json({}); });
  await withServer(app, async (base) => {
    const get = async (t?: string) => (await fetch(base, { headers: t ? { Authorization: `Bearer ${t}` } : {} })).status;
    assert.deepEqual([await get(), await get(), await get()], [200, 200, 429]);
    const mine: number[] = [];
    for (let i = 0; i < 6; i++) mine.push(await get(token));
    assert.deepEqual(mine, [200, 200, 200, 200, 200, 429]);
    assert.equal(await get('nope'), 429);
  });
});

test('TRUST_PROXY: off by default, a number of proxies, never "everyone"', () => {
  assert.equal(trustProxySetting({} as any), false);
  assert.equal(trustProxySetting({ TRUST_PROXY: '1' } as any), 1);
  assert.equal(trustProxySetting({ TRUST_PROXY: 'loopback' } as any), 'loopback');
  assert.equal(trustProxySetting({ TRUST_PROXY: 'true' } as any), false);
});

test('unreadable requests are answered as the mistake of the sender, not as a server error', async () => {
  const app = express();
  app.use(express.json({ limit: '1kb' }));
  app.post('/x/:id', (_req, res) => { res.json({}); });
  app.use(errorHandler);
  await withServer(app, async (base) => {
    const post = async (url: string, body: string) => {
      const r = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      return [r.status, ((await r.json()) as any).error?.code];
    };
    assert.deepEqual(await post('/x/1', '{"a":'), [400, 'INVALID_JSON']);
    assert.deepEqual(await post('/x/1', JSON.stringify({ a: 'x'.repeat(3000) })), [413, 'TOO_LARGE']);
    assert.deepEqual(await post('/x/%E0%A4%A', '{}'), [400, 'BAD_REQUEST']);
  });
  assert.equal(clientErrorToResponse(new Error('boom')), null);
});
