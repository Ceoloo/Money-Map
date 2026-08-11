-- ============================================================================
-- Money Map — Database Schema (PostgreSQL / Supabase)
-- ============================================================================
-- The Money Map is the unified student record. This schema stores the inputs
-- (identity, starting point, current position, goals, signals), the derived
-- state (as a cached JSONB projection for cheap reads), the event log, the
-- admin-configurable milestone catalog, milestone progress, snapshots for
-- history, and the future partner/offer graph.
--
-- Design notes:
--   * Derived fields are recomputed by the engine and cached in `money_maps`
--     as JSONB so the dashboard reads are a single row fetch. The event log is
--     the source of truth and can rebuild the projection at any time.
--   * History is never destroyed: `money_map_snapshots` preserves progress
--     over time; the event log is append-only.
--   * `updated_at` is maintained by a trigger.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Enums (kept in sync with src/domain/types.ts)
-- ---------------------------------------------------------------------------
do $$ begin
  create type money_map_state as enum (
    'onboarding','baseline_created','foundation','stabilizing','building',
    'accelerating','asset_acquisition','income_growth','business_ready','wealth_building'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type career_stage as enum (
    'exploring','pre_apprentice','apprentice','journeyman','employed','advancing','business_owner'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type credit_status as enum ('unknown','none','building','fair','good','excellent');
exception when duplicate_object then null; end $$;

do $$ begin
  create type milestone_category as enum (
    'foundation','stability','career','asset','growth','business','wealth'
  );
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Students
-- ---------------------------------------------------------------------------
create table if not exists students (
  id            uuid primary key default gen_random_uuid(),
  external_ref  text unique,                 -- auth user id, etc.
  trade         text not null,
  cohort        text,
  career_stage  career_stage not null default 'exploring',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Money Maps (one live map per student)
-- ---------------------------------------------------------------------------
create table if not exists money_maps (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references students(id) on delete cascade,

  -- Starting point (baseline; do not silently overwrite).
  starting_income          numeric(12,2) not null default 0,
  starting_savings         numeric(12,2) not null default 0,
  starting_debt            numeric(12,2) not null default 0,
  starting_credit_status   credit_status not null default 'unknown',
  starting_expenses        numeric(12,2) not null default 0,
  starting_asset_position  numeric(12,2) not null default 0,
  starting_financial_score numeric(5,2)  not null default 0,
  assessment_date          date,

  -- Current position (live).
  current_income     numeric(12,2) not null default 0,
  current_savings    numeric(12,2) not null default 0,
  current_debt       numeric(12,2) not null default 0,
  current_expenses   numeric(12,2) not null default 0,
  current_credit_status credit_status not null default 'unknown',
  hourly_wage        numeric(8,2),

  -- Goals.
  primary_goal          text,
  secondary_goals       jsonb not null default '[]'::jsonb,
  target_income         numeric(12,2) not null default 0,
  target_savings        numeric(12,2) not null default 0,
  target_debt           numeric(12,2) not null default 0,
  target_asset          numeric(12,2) not null default 0,
  target_date           date,
  emergency_fund_months int not null default 3,

  -- Activity signals fed by other modules.
  signals jsonb not null default '{}'::jsonb,

  -- Derived state (cached projection recomputed by the engine).
  state         money_map_state not null default 'onboarding',
  overall_score numeric(5,2) not null default 0,
  scorecard     jsonb not null default '{}'::jsonb,
  progress      jsonb not null default '{}'::jsonb,
  current_milestone jsonb,
  next_milestone    jsonb,
  recommended_action jsonb,
  recommended_actions jsonb not null default '[]'::jsonb,

  version    bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (student_id)
);

create index if not exists money_maps_student_idx on money_maps(student_id);
create index if not exists money_maps_state_idx on money_maps(state);

-- ---------------------------------------------------------------------------
-- Event log (append-only source of truth)
-- ---------------------------------------------------------------------------
create table if not exists money_map_events (
  id          uuid primary key default gen_random_uuid(),
  map_id      uuid not null references money_maps(id) on delete cascade,
  type        text not null,
  payload     jsonb not null default '{}'::jsonb,
  source      text,
  occurred_at timestamptz not null default now(),
  recorded_at timestamptz not null default now()
);

create index if not exists money_map_events_map_idx on money_map_events(map_id, occurred_at);
create index if not exists money_map_events_type_idx on money_map_events(type);

-- ---------------------------------------------------------------------------
-- Milestone catalog (admin-configurable)
-- ---------------------------------------------------------------------------
create table if not exists milestone_definitions (
  id            text primary key,            -- e.g. 'stability.emergency_fund_1000'
  category      milestone_category not null,
  title         text not null,
  description   text not null default '',
  metric        text not null,
  target        numeric not null,
  sort_order    int not null default 0,
  eligible_states money_map_state[] not null default '{}',
  deadline_days int,
  weight        numeric not null default 1,
  cohort        text,                         -- null = applies to all cohorts
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists milestone_definitions_cohort_idx on milestone_definitions(cohort) where active;

-- Per-map milestone progress (denormalized for querying/leaderboards).
create table if not exists money_map_milestones (
  map_id       uuid not null references money_maps(id) on delete cascade,
  milestone_id text not null references milestone_definitions(id) on delete cascade,
  current      numeric not null default 0,
  target       numeric not null,
  progress     numeric not null default 0,   -- 0..1
  completed    boolean not null default false,
  completed_at timestamptz,
  deadline     date,
  updated_at   timestamptz not null default now(),
  primary key (map_id, milestone_id)
);

-- ---------------------------------------------------------------------------
-- Snapshots (history — never overwrite meaningful progress)
-- ---------------------------------------------------------------------------
create table if not exists money_map_snapshots (
  id            uuid primary key default gen_random_uuid(),
  map_id        uuid not null references money_maps(id) on delete cascade,
  captured_at   timestamptz not null default now(),
  state         money_map_state not null,
  overall_score numeric(5,2) not null,
  income        numeric(12,2) not null,
  savings       numeric(12,2) not null,
  hourly_wage   numeric(8,2),
  snapshot      jsonb not null                -- full DashboardView/Snapshot blob
);

create index if not exists money_map_snapshots_map_idx on money_map_snapshots(map_id, captured_at);

-- ---------------------------------------------------------------------------
-- Analytics events (product measurement)
-- ---------------------------------------------------------------------------
create table if not exists money_map_analytics (
  id         uuid primary key default gen_random_uuid(),
  map_id     uuid references money_maps(id) on delete set null,
  student_id uuid references students(id) on delete set null,
  name       text not null,
  properties jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists money_map_analytics_name_idx on money_map_analytics(name, created_at);

-- ---------------------------------------------------------------------------
-- Partner graph (future financial partners / offers) — see spec.
-- Financial-product offers are kept structurally separate from neutral
-- education and require explicit student consent + disclosure.
-- ---------------------------------------------------------------------------
create table if not exists partners (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  category   text not null,                   -- banking, credit, savings, insurance, tax, ...
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists partner_offers (
  id           uuid primary key default gen_random_uuid(),
  partner_id   uuid not null references partners(id) on delete cascade,
  title        text not null,
  disclosure   text not null,                 -- required legal disclosure
  eligibility  jsonb not null default '{}'::jsonb,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

create table if not exists offer_referrals (
  id          uuid primary key default gen_random_uuid(),
  offer_id    uuid not null references partner_offers(id) on delete cascade,
  map_id      uuid not null references money_maps(id) on delete cascade,
  consented   boolean not null default false, -- explicit student consent
  consented_at timestamptz,
  converted   boolean not null default false,
  converted_at timestamptz,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

do $$
declare t text;
begin
  foreach t in array array['students','money_maps','milestone_definitions','money_map_milestones']
  loop
    execute format('drop trigger if exists trg_%s_updated on %I', t, t);
    execute format('create trigger trg_%s_updated before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
end $$;
