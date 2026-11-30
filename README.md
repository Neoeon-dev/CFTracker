# CF//QUEST

A multi-user competitive programming command center built on Codeforces data. Open it and within seconds you know **what to practise today, how much you've improved, how close you are to your goal, where you're weak, and what your next milestone is.**

- **Today's mission**: an adaptive daily target, quests tuned to your level, and a single clear next action.
- **Recommendations**: warm-up, weak-topic, stretch and "unfinished" problems, each with the reason it was picked.
- **Analytics**: rating history, a contribution heatmap, weekly volume, difficulty distribution, topic mastery, submission success and personal records. Measured stats are kept visibly separate from estimates.
- **Road to mastery**: every Codeforces rank from Newbie to Legendary Grandmaster, your position on it, and a personal target rating.
- **Meaningful gamification**: deterministic XP that rewards stretch solves, consistency, new and weak topics, personal records and contests. It can't be farmed, and missed days are forgiven with streak shields.
- **Multi-user**: Supabase Auth accounts, per-user goals, timezones and dashboards, with proof-of-ownership verification for Codeforces handles.
- **Admin console**: role-based access for creating, editing, templating and deactivating challenges (form or JSON editor), plus system and sync health.

---

## Architecture

```
Browser ──► Next.js (frontend/)            ──►  FastAPI (backend/)        ──►  PostgreSQL (Supabase)
            • pages, UI, charts                  • verifies Supabase JWT        • profiles, identities,
            • Supabase Auth (anon key)           • ownership + role checks        submissions, problems,
            • /api/cfquest/* proxy  ───────────► • services: sync, engine,        rating history, challenges
              (backend URL stays server-side)      analytics, recommendations   • RLS on every table
                                                 • Codeforces client  ──────►  codeforces.com/api
```

**Identity model.** An *application account* (`profiles`, one per Supabase `auth.users` row) is separate from a *Codeforces identity* (`users`, one per handle, holding that handle's public submissions). An account links one identity. Linking proves nothing, because handles are public. An account becomes the **verified** owner by submitting a compilation error to a problem the server picks, inside a 15-minute window. Only one account can hold a verified claim on a handle (enforced by a partial unique index).

**Authorization.** Every user route resolves "whose data" from the verified token's `sub` claim. No route accepts a user id or handle that decides ownership, so there's nothing to tamper with. Admin routes require `profiles.role = 'admin'`, checked on the server. The backend connects with a privileged role that bypasses RLS, so it enforces all of this itself. RLS is defence in depth for anyone reaching the tables through Supabase's Data API.

**Determinism.** XP, levels, quests, achievements and analytics are computed on demand from synced history (`backend/app/services/gamification.py`). Nothing derived is stored, so results are reproducible and always consistent with the data. XP counts each problem once (first accepted submission only).

### Backend layout (`backend/app`)

| Path | Responsibility |
|---|---|
| `main.py` | App, CORS, request-id + structured access logging, routers |
| `config.py` | Settings from environment |
| `auth.py` | Supabase JWT verification (JWKS or HS256), `current_account`, `require_admin` |
| `errors.py` | Typed errors → consistent `{"detail", "code"}` responses |
| `ratelimit.py` | Per-account sliding-window limits (in-process) |
| `api/me.py`, `api/admin.py` | Routes |
| `services/sync.py` | Idempotent, incremental, lock-protected Codeforces sync; problemset refresh |
| `services/gamification.py` | XP rules, levels, forgiving streaks, adaptive quests, achievements |
| `services/analytics.py` | Measured stats and labelled estimates |
| `services/recommendations.py` | Explainable, seeded-per-day problem picks |
| `services/accounts.py` | Settings, handle linking, ownership verification |
| `services/dashboard.py` | Composes engine output into responses |
| `repositories.py` | SQL queries |
| `codeforces.py` | API client with process-wide pacing, retries and typed errors |

### Frontend layout (`frontend/`)

| Path | Responsibility |
|---|---|
| `app/(auth)/*` | Sign in, sign up, forgot and reset password |
| `app/onboarding` | Link handle → goals and timezone → first sync |
| `app/(app)/*` | Overview, Practice, Challenges, Analytics, Achievements, Roadmap, Profile, Settings, Admin (behind the auth guard in `app/(app)/layout.tsx`) |
| `app/api/cfquest/[...path]` | Server-side proxy to the backend's `/api/*` |
| `components/ui`, `components/charts`, `components/shell`, `components/auth` | Design-system components, SVG charts, sidebar and mobile nav, auth |
| `features/` | Domain components (quests, recommendations, progression, sync) |
| `hooks/useApi.ts` | Stale-while-revalidate data cache |
| `lib/` | API client, types, ranks, formatting, mission logic, challenge form |
| `app/globals.css` | Design tokens (dark and light) and component styles |

---

## Local development

Requirements: Python 3.12+, Node 20+, a Supabase project (or any PostgreSQL 13+ for the API alone).

### 1. Database

In the Supabase SQL editor, run these **in order**. Every file is idempotent and never deletes data.

1. `supabase/schema.sql` (base tables, skip if already applied)
2. `supabase/challenge_migration.sql` (skip if already applied)
3. `supabase/migrations/002_multi_user.sql` (accounts, sync metadata, rating history, RLS)

See [Migrating an existing database](#migrating-an-existing-database) before running step 3 on production.

### 2. Supabase Auth

Dashboard → **Authentication**:

- **Providers → Email**: enabled. Keep "Confirm email" on for production.
- **URL Configuration**: set *Site URL* to your frontend origin (e.g. `http://localhost:3000`). Add `http://localhost:3000/**` and your production origin `https://<your-domain>/**` to *Redirect URLs*. Sign-up confirmation redirects to `/onboarding`, and password recovery to `/reset-password`.
- **Settings → API**: copy the project URL and the **anon/publishable** key for the frontend. If your project still uses the legacy JWT secret rather than signing keys, copy the **JWT secret** for the backend. **Never** give the service-role key to the frontend; the app doesn't need it anywhere.

### 3. Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env          # set DATABASE_URL, SUPABASE_URL (and SUPABASE_JWT_SECRET if legacy)
uvicorn app.main:app --reload --port 8000
```

### 4. Frontend

```bash
cd frontend
npm install
cp .env.example .env.local    # CFQUEST_BACKEND_URL, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY
npm run dev                   # http://localhost:3000
```

### Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `DATABASE_URL` | backend | `postgresql+psycopg://…` connection string |
| `SUPABASE_URL` | backend | Used to fetch the JWKS that verifies access tokens |
| `SUPABASE_JWT_SECRET` | backend | Only for projects on the legacy HS256 secret |
| `CORS_ORIGINS` | backend | Origins allowed to call the API directly (not needed behind the proxy) |
| `SYNC_PAGE_SIZE`, `INITIAL_SYNC_DAYS`, `SYNC_COOLDOWN_SECONDS`, `PROBLEMSET_REFRESH_HOURS`, `LOG_LEVEL` | backend | Tuning (see `.env.example`) |
| `CFQUEST_BACKEND_URL` | frontend (server) | Where the Next.js proxy forwards API calls |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | frontend (public) | Supabase Auth in the browser |

---

## Administrator setup

The shared `X-Admin-Key` mechanism has been removed. Admins are regular accounts with a role:

1. Sign up in the app with the account that should be admin.
2. In the Supabase SQL editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```
3. Reload the app. **Admin** appears in the sidebar.

Users can't change their own role: the API rejects unknown fields, and the migration revokes `UPDATE` on `role` and verification columns from the `authenticated` role.

---

## Migrating an existing database

`002_multi_user.sql` is additive. It adds columns and tables, creates indexes and enables RLS, and never deletes or rewrites rows.

- Existing `users` rows become **Codeforces identities**, with all of their submissions kept. They're **not assigned to any account.** When someone signs up and links that handle, they see its history but show as **unverified** until they prove ownership. Nobody gets legacy data automatically.
- Legacy identities were bootstrapped with a 30-day window, so they're marked `history_complete = false`. Their next sync backfills full history, idempotently.
- Existing challenges are kept and remain active. Emoji icons still render.
- The migration adds a case-insensitive unique index on handles. If it fails with a duplicate-key error, find duplicates with
  `select lower(cf_handle), count(*) from users group by 1 having count(*) > 1;`
  and merge them before re-running.

Recommended production procedure: take a backup (Supabase → Database → Backups), run the migration in a transaction (the file already wraps one), deploy the backend, then deploy the frontend.

---

## Testing

```bash
# Backend: real PostgreSQL. Starts a throwaway local cluster automatically if
# `initdb`/`pg_ctl` are installed; otherwise point TEST_DATABASE_URL at a
# disposable database (tables are truncated between tests).
cd backend && pytest

# Frontend
cd frontend && npm test && npm run typecheck && npm run build
```

Backend tests cover token validation (bad signature, expiry, audience, `alg=none`, non-user roles), cross-account isolation, role enforcement, handle verification and claim conflicts, sync idempotency, duplicate and re-solve anti-farming, concurrent-sync locking, Codeforces outages, XP rules and adaptive quests, recommendations, and the migration itself (legacy data preserved, idempotent, RLS behaviour). Frontend tests cover rank and format helpers, mission logic, the challenge form and its JSON round-trip, progress components, and the sign-in and sign-up flows.

---

## Deployment

- **Frontend (Vercel)**: import `frontend/`. Set `CFQUEST_BACKEND_URL`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` for Production and Preview, then redeploy. `NEXT_PUBLIC_*` values are inlined at build time, so changing them requires a new build.
- **Backend**: any host that runs `uvicorn app.main:app --host 0.0.0.0 --port $PORT` (Render, Fly.io, Railway, a VM). Set the backend variables above. Logs are JSON lines on stdout with a request id, which is echoed in the `X-Request-Id` header.
- Add the production frontend URL to Supabase's redirect URLs.
- Rate limits are in-process. If you run several backend instances, move `ratelimit.py` to a shared store such as Redis. Sync locking is already database-backed, so it is safe across instances.
