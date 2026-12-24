# Production checklist

Status legend: **Done in code** = implemented and covered by tests or CI in this repository. **Operator** = must be done when
deploying; the repository cannot do it. **Open** = a known gap in the code. "Verified" means exercised by an automated check
named here; nothing below has been verified on a real production environment.

## Security

| Item | Status | Notes |
| --- | --- | --- |
| Server refuses to start without JWT secrets in production | Done in code | `config/secrets.ts` (min 16 chars); covered by `server/test/secrets.test.ts` (fail-fast, length, unset/dev fallbacks) |
| Generate strong, distinct `JWT_SECRET` / `JWT_REFRESH_SECRET` | Operator | `openssl rand -hex 32`; compose also refuses to start without them |
| Refresh tokens hashed at rest, single use, rotation atomic | Done in code | SHA-256 hash, a single `DELETE ... RETURNING`; concurrency covered by the integration tests, replay check in the smoke script (both run in CI against PostgreSQL) |
| Cookies: `httpOnly`, `SameSite=Strict`, `Secure` in production | Done in code | requires HTTPS to work in production |
| Always set `NODE_ENV=production` outside compose | Operator | an unset `NODE_ENV` starts with secrets made up at that start, a non-`Secure` cookie and a 5000 rate limit. Compose and the server image set it |
| Serve everything over HTTPS (TLS termination) | Operator | no TLS proxy in compose; add HSTS at the proxy |
| `CORS_ORIGIN` set to the real client origin | Operator | single exact origin |
| Request validation (zod) and strict whitelists on write bodies | Done in code | profile, routines, recipes, measurements and creates; mass-assignment audit done; ownership checks covered by unit tests and smoke |
| Per-user data scoping on every query | Done in code | audited in the recipe-privacy PR (table in PR #19); no automated guard against new unscoped queries |
| Rate limiting (global, AI, reminders, admin) | Done in code | global limit is per IP, with a separate budget per signed-in user (`USER_RATE_LIMIT_MAX`, default 1500); failed sign-ins are limited per account; admin limit per admin (`ADMIN_RATE_LIMIT_PER_15MIN`, default 300) |
| Express `trust proxy` for deployments behind a reverse proxy | Operator | set `TRUST_PROXY` to the number of proxies (usually `1`); without it all users behind a proxy share one IP bucket |
| Security headers | Done in code | API: `helmet` defaults. Client image (nginx): `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` (checked by the CI docker job). No CSP anywhere (not tested; could break the app); HSTS belongs on the TLS proxy |
| Secrets in `.env` only, never committed | Operator | `.env.example` documents names only |
| Dependency audit (`npm audit`, `pip audit`) | Operator | not part of CI |
| Admin accounts | Done in code | no API can grant admin; operators run `node dist/scripts/makeAdmin.js <email>` (the `npm run make-admin` form needs ts-node, which the production image does not have). Admin routes: authenticated, role-checked, rate limited, audited; the last active admin cannot be demoted or deactivated (small race between two admins acting at the same instant, no transaction) |
| **Upgrade: legacy default admin** | Operator | older `migrateData.ts` created `admin@kaizen.com` with a publicly known password. Run `node dist/scripts/checkDefaultAdmin.js` (exit 3 = found; the server also logs a `[Kaizen SECURITY]` line at startup). Delete or demote and deactivate that account and delete its refresh tokens **before enabling the admin panel**. See `docs/admin.md` |
| Password reset | **Open** | no email delivery; the app says so. Signed-in people can change their password, and an operator can set one with `node dist/scripts/resetPassword.js <email>` |
| Email verification, 2FA, account lockout | **Open** | not implemented |

## Data

| Item | Status | Notes |
| --- | --- | --- |
| PostgreSQL password set | Done in compose | `POSTGRES_PASSWORD` is required; compose does not publish 5432. Use a managed Postgres or keep it private |
| Do not expose PostgreSQL publicly | Operator | do not add a public port mapping |
| Backups and a tested restore | Operator | none in the repo; see `docs/deployment.md` |
| Indexes and constraints | Done in code | SQL migrations in `server/prisma/migrations`, applied on server start. Unique: email, per-day logs, the XP ledger and `(user_id, client_request_id)` idempotency keys; foreign keys cascade from `users`. `refresh_tokens.token_hash` has a normal (NON-unique) index for lookups; tokens are random and looked up by hash. See `docs/database.md` |
| Retention / user data export / account deletion | **Open** | no endpoints |

## Reliability and monitoring

| Item | Status | Notes |
| --- | --- | --- |
| Health endpoints | Done in code | server (`db` up/down) and AI service; compose health checks (not run by CI) |
| AI outage tolerance | Done in code | heuristic fallbacks for coach, insights, food parsing; provider layer returns `None` on failure |
| Central logging, metrics, alerting | Operator | console logs only |
| Uptime monitoring on the health endpoints | Operator | |
| Resource limits and restart policy | Operator | compose sets `restart: always` only |

## Release gates (what CI actually checks)

| Check | Where | Status |
| --- | --- | --- |
| Server and client build (`tsc`, vite) | `ci.yml` on PRs and main | Done |
| Server unit tests (`npm test`) | `ci.yml` (server job) | Done |
| Smoke test against real PostgreSQL 16 (`scripts/smoke.sh` + `scripts/smoke.d/*.sh`) | `smoke.yml` after merge to main | Done (post-merge, not a PR gate) |
| Integration tests on real PostgreSQL (concurrency, constraints, cascades, search) and the MongoDB importer rehearsal | `ci.yml` (integration job) | Done |
| Real browser E2E (Playwright: chromium, firefox, webkit) | `e2e.yml` on PRs and main | Done (runs against `vite preview`, not the nginx image) |
| Docker image builds, nginx config, SPA fallback and security headers of the client image | `ci.yml` docker job | Done |
| `docker compose up` of the whole stack | none | **Not covered by CI** |
| AI provider calls (NVIDIA NIM/Ollama/OpenAI/Anthropic) | `ai_services/tests/test_nvidia_and_fallback.py` (mock HTTP transport only) | **Never exercised against a real provider** |

## Not verified (stated honestly)
- No deployment to a real host has been done; `docker compose up` was never run in CI or by the authors of these docs.
- Real LLM providers, Spoonacular and Open Food Facts calls were never exercised end to end.
- The offline queue and cache behaviour is covered by unit tests of the pure logic and (for the user-switch flow) one E2E spec; the service worker and IndexedDB were not tested in a real offline browser.
- **Admin:** smoke test `82-admin.sh` only checks that a normal user gets 403 on the admin routes and 401 without a token (and cannot make themselves admin). The admin success paths (stats, role change, deactivation, last-admin 409, global foods CRUD, audit writes) are covered by unit tests of the pure logic only and are **NOT verified against a real database**, nor are `makeAdmin` and `checkDefaultAdmin`.
- The seed scripts were not run against a real PostgreSQL database by these docs' authors.
- **The MongoDB to PostgreSQL importer has been rehearsed on synthetic Mongo-shaped data only, not on real user data.** Run `npm run import:mongo -- --dry-run` against a copy first (see `docs/database.md`).
- The Docker images and compose file for PostgreSQL were written but **not built or started** in the environment that made the change; CI's `docker` job builds the server image, but run `docker compose up --build` once before relying on it.

## Before the first real deployment
1. Provision HTTPS, set the env vars, generate the secrets, and decide the AI provider (or run with heuristic fallbacks only).
2. Keep PostgreSQL private and schedule backups (`pg_dump`); do a restore drill.
3. Decide how the API sits behind your proxy (the `trust proxy` gap above).
4. Seed the exercise catalog and foods (`seedFoods` deletes all global foods: only on an empty database, see `docs/deployment.md`). Create the first admin with `makeAdmin` and run `checkDefaultAdmin`.
5. Run `scripts/smoke.sh <your API URL>` against the deployed stack (it registers a throwaway user; use a non-production database
   or clean up afterwards) and click through the app once in a real browser.
