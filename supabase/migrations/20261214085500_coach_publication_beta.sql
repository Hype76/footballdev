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
