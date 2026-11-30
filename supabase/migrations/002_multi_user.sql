-- CF//QUEST 002: multi-user accounts, Codeforces identity metadata, sync state,
-- rating history and problemset statistics.
--
-- Forward-only and idempotent: safe to run more than once. It never deletes or
-- rewrites existing rows. Existing `public.users` rows are Codeforces identities
-- (one per handle) and keep all of their submission history; they are NOT
-- assigned to any application account. An account only sees that history after
-- it links the handle, and only shows as "verified" after proving ownership.
--
-- Run after supabase/schema.sql and supabase/challenge_migration.sql.

begin;

-- ---------------------------------------------------------------------------
-- Codeforces identities (legacy table `users`): profile + sync metadata
-- ---------------------------------------------------------------------------
alter table public.users add column if not exists rating integer;
alter table public.users add column if not exists max_rating integer;
alter table public.users add column if not exists rank text;
alter table public.users add column if not exists max_rank text;
alter table public.users add column if not exists avatar_url text;
alter table public.users add column if not exists info_synced_at timestamptz;
alter table public.users add column if not exists last_synced_at timestamptz;
alter table public.users add column if not exists sync_status text not null default 'idle';
alter table public.users add column if not exists sync_started_at timestamptz;
alter table public.users add column if not exists sync_error text;
-- Legacy identities were bootstrapped with a 30-day window. `false` makes the
-- next sync backfill the full history (idempotently, via ON CONFLICT DO NOTHING).
alter table public.users add column if not exists history_complete boolean not null default false;

do $$ begin
  alter table public.users add constraint users_sync_status_check
    check (sync_status in ('idle', 'running', 'failed'));
exception when duplicate_object then null; end $$;

-- Handles are case-insensitive on Codeforces.
create unique index if not exists users_cf_handle_lower_idx on public.users (lower(cf_handle));

-- ---------------------------------------------------------------------------
-- Application accounts (one per Supabase auth user)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  role text not null default 'user' check (role in ('user', 'admin')),
  timezone text not null default 'UTC',
  target_rating integer check (target_rating is null or target_rating between 0 and 4000),
  daily_goal integer not null default 3 check (daily_goal between 1 and 20),
  theme text not null default 'dark' check (theme in ('dark', 'light', 'system')),
  cf_user_id uuid references public.users(id) on delete set null,
  handle_verified boolean not null default false,
  handle_verified_at timestamptz,
  verify_contest_id integer,
  verify_problem_index text,
  verify_started_at timestamptz,
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_cf_user_idx on public.profiles (cf_user_id);
-- At most one account may hold a *verified* claim on a Codeforces handle.
create unique index if not exists profiles_verified_handle_idx
  on public.profiles (cf_user_id) where handle_verified;

-- ---------------------------------------------------------------------------
-- Contest rating history (from Codeforces user.rating)
-- ---------------------------------------------------------------------------
create table if not exists public.rating_changes (
  cf_user_id uuid not null references public.users(id) on delete cascade,
  contest_id integer not null,
  contest_name text not null,
  contest_rank integer,
  old_rating integer not null,
  new_rating integer not null,
  rated_at timestamptz not null,
  primary key (cf_user_id, contest_id)
);
create index if not exists rating_changes_user_time_idx on public.rating_changes (cf_user_id, rated_at);

-- ---------------------------------------------------------------------------
-- Shared problem metadata: global solve counts power recommendations
-- ---------------------------------------------------------------------------
alter table public.problems add column if not exists solved_count integer;
create index if not exists problems_rating_idx on public.problems (rating) where rating is not null;

-- Small key/value store for global state (e.g. problemset refresh time).
create table if not exists public.system_state (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Challenges: authorship, templates, audit timestamps
-- ---------------------------------------------------------------------------
alter table public.challenges add column if not exists created_by uuid references public.profiles(id) on delete set null;
alter table public.challenges add column if not exists is_template boolean not null default false;
alter table public.challenges add column if not exists updated_at timestamptz not null default now();

-- Speeds up "first accepted submission per problem" and attempts queries.
create index if not exists submissions_user_problem_idx
  on public.submissions (user_id, contest_id, problem_index, submitted_at);

-- ---------------------------------------------------------------------------
-- Row-level security
--
-- The FastAPI backend connects with a privileged role that bypasses RLS and
-- enforces ownership itself. These policies are defence in depth for anyone
-- reaching the tables through the Supabase Data API with a user's JWT: a user
-- can read and update only their own profile and nothing else.
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.rating_changes enable row level security;
alter table public.system_state enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());

-- Users may not change their own role or verification state through the Data API.
revoke update on public.profiles from authenticated, anon;
grant update (display_name, timezone, target_rating, daily_goal, theme) on public.profiles to authenticated;
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

commit;

-- ---------------------------------------------------------------------------
-- After running: promote your administrator account (sign up first), e.g.
--   update public.profiles set role = 'admin' where email = 'you@example.com';
-- ---------------------------------------------------------------------------
