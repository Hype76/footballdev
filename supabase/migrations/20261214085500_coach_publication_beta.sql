-- All publication access goes through the authenticated Coach function.
create table public.coach_publication_rules (
  club_id uuid not null references public.clubs(id) on delete cascade,
  scope text not null check (scope = 'club' or scope like 'age:%' or scope like 'team:%'),
  setting text not null check (setting in ('hidden','first','full','inherit')),
  primary key (club_id, scope)
);
create table public.coach_publications (
  match_id uuid primary key references public.match_days(id) on delete cascade,
  club_id uuid not null references public.clubs(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  started_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','ready','fallback')),
  hidden boolean not null default false,
  story jsonb,
  edit text check (length(edit) <= 2400),
  edit_key text,
  closing smallint check (closing between 0 and 2),
  model text,
  input_tokens integer,
  output_tokens integer,
  cached_tokens integer,
  estimated_usd numeric(12,9),
  revision integer not null default 0
);
alter table public.coach_publication_rules enable row level security;
alter table public.coach_publications enable row level security;
revoke all on public.coach_publication_rules, public.coach_publications from public, anon, authenticated;
grant select, insert, update on public.coach_publication_rules, public.coach_publications to service_role;

create table public.coach_quick_matches (
  id uuid primary key,
  club_id uuid not null references public.clubs(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1,
  last_command_id uuid not null,
  event_kind text check (event_kind in ('fixture','calendar')),
  event_id uuid,
  occurrence_date date,
  state jsonb not null,
  check (num_nonnulls(event_kind,event_id,occurrence_date) in (0,3)),
  unique (team_id,event_kind,event_id,occurrence_date)
);
create index coach_quick_matches_history on public.coach_quick_matches(team_id,created_at desc);
create unique index coach_quick_matches_live on public.coach_quick_matches(team_id) where state->>'status' = 'active';
alter table public.coach_quick_matches enable row level security;
revoke all on public.coach_quick_matches from public, anon, authenticated;
grant select, insert, update on public.coach_quick_matches to service_role;
