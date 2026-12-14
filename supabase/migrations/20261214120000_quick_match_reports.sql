-- One private, server-managed publication and generation claim per Quick session.
create table public.coach_quick_publications (
  session_id uuid primary key references public.coach_quick_matches(id) on delete cascade,
  club_id uuid not null references public.clubs(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  started_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','ready','fallback')),
  story jsonb,
  edit text check (length(edit) <= 12000),
  edit_key text,
  closing smallint check (closing between 0 and 2),
  model text,
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  cached_tokens integer check (cached_tokens >= 0),
  estimated_usd numeric(12,9) check (estimated_usd >= 0),
  revision integer not null default 0
);
alter table public.coach_quick_publications enable row level security;
revoke all on public.coach_quick_publications from public, anon, authenticated;
grant select, insert, update on public.coach_quick_publications to service_role;
