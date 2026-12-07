create or replace function public.reset_coach_match_day_start(
  target_match_day_id uuid,
  target_team_id uuid,
  expected_updated_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  fixture public.match_days%rowtype;
  ready_status text;
  actor_role_value text;
  actor_name text;
  reset_at timestamptz := clock_timestamp();
begin
  select * into fixture from public.match_days
  where id = target_match_day_id and team_id = target_team_id and deleted_at is null
  for update;

  actor_role_value := public.current_user_role();
  if actor_id is null or fixture.id is null
    or coalesce(actor_role_value, '') in ('super_admin', 'parent_portal', 'adult_player')
    or public.can_manage_match_day(fixture.team_id) is not true
    or public.can_use_plan_feature(fixture.club_id, 'matchDay') is not true then
    raise exception using errcode = '42501', message = 'An authorised Coach for this match is required.';
  end if;

  if expected_updated_at is null or fixture.updated_at is distinct from expected_updated_at then
    raise exception using errcode = '40001', message = 'This match changed. Refresh before resetting the clock.';
  end if;

  if fixture.concluded_at is not null or fixture.status is distinct from 'live'
    or fixture.current_match_phase is distinct from 'first_half'
    or coalesce(fixture.timer_status, '') not in ('running', 'paused')
    or coalesce(fixture.home_score, 0) <> 0 or coalesce(fixture.away_score, 0) <> 0
    or exists (select 1 from public.match_day_events event where event.match_day_id = fixture.id)
    or exists (select 1 from public.match_day_shootout_kicks kick where kick.match_day_id = fixture.id) then
    raise exception using errcode = '55000', message = 'Reset is only available in the first half before any match events are recorded.';
  end if;

  ready_status := case when fixture.request_scorer then 'scorer_request' else 'scheduled' end;
  select coalesce(nullif(btrim(account.name), ''), account.email, '') into actor_name
    from public.users account where account.id = actor_id;

  perform pg_catalog.set_config('app.match_day_lifecycle_authorized', 'true', true);
  update public.match_days
  set status = ready_status, current_match_phase = 'pre_match', timer_status = 'not_started',
      phase_started_at = null, timer_started_at = null, timer_paused_at = null,
      timer_elapsed_seconds = 0, full_time_resume_status = null, updated_at = reset_at
  where id = fixture.id;

  insert into public.match_day_event_log (
    club_id, team_id, match_day_id, actor_user_id, actor_display_name, actor_role,
    event_type, event_label, previous_value, new_value, metadata
  ) values (
    fixture.club_id, fixture.team_id, fixture.id, actor_id, coalesce(actor_name, ''), actor_role_value,
    'match_day_updated', 'Match start reset',
    jsonb_build_object('status', fixture.status, 'timerStatus', fixture.timer_status),
    jsonb_build_object('status', ready_status, 'timerStatus', 'not_started'),
    jsonb_build_object('action', 'reset_start', 'source', 'coach_match_day')
  );
  return jsonb_build_object('matchDayId', fixture.id, 'status', ready_status);
end;
$$;

revoke all on function public.reset_coach_match_day_start(uuid, uuid, timestamptz) from public, anon, service_role;
grant execute on function public.reset_coach_match_day_start(uuid, uuid, timestamptz) to authenticated;

-- Kick-off reminders supplement the existing morning scorer email.
create table public.match_day_scorer_kickoff_deliveries (
  id uuid primary key default gen_random_uuid(),
  match_day_id uuid not null references public.match_days(id) on delete cascade,
  role_assignment_id uuid not null references public.match_day_role_assignments(id) on delete cascade,
  parent_link_id uuid not null references public.parent_player_links(id) on delete cascade,
  kickoff_at timestamptz not null,
  state text not null default 'pending' check (state in ('pending', 'sent', 'skipped')),
  attempts integer not null default 0,
  lease_id uuid,
  leased_until timestamptz,
  delivered_targets jsonb not null default '{}'::jsonb,
  unique (match_day_id, role_assignment_id, parent_link_id, kickoff_at)
);
alter table public.match_day_scorer_kickoff_deliveries enable row level security;
revoke all on public.match_day_scorer_kickoff_deliveries from public, anon, authenticated;
grant select, update on public.match_day_scorer_kickoff_deliveries to service_role;

create or replace function private.due_match_day_scorer_kickoffs(now_value timestamptz)
returns table(match_day_id uuid, role_assignment_id uuid, parent_link_id uuid, kickoff_at timestamptz)
language sql stable
set search_path = ''
as $$
  select fixture.id, assignment.id, link.id, timing.kickoff_at
  from public.match_days fixture
  join public.clubs club on club.id = fixture.club_id
  join public.match_day_role_assignments assignment
    on assignment.match_day_id = fixture.id and assignment.role = 'scorer'
    and assignment.club_id = fixture.club_id and assignment.team_id = fixture.team_id
  join public.parent_player_links link
    on link.id = assignment.parent_link_id and link.auth_user_id = assignment.auth_user_id
    and link.club_id = fixture.club_id and link.team_id = fixture.team_id and link.status = 'active'
  join auth.users auth_account on auth_account.id = link.auth_user_id
  join public.players player
    on player.id = link.player_id and player.club_id = fixture.club_id
    and player.team_id = fixture.team_id and player.archived_at is null
    and coalesce(player.status, 'active') <> 'archived'
  cross join lateral (select
    (fixture.match_date + fixture.kickoff_time) at time zone
      coalesce(nullif(btrim(club.timezone_name), ''), 'Europe/London') as kickoff_at
  ) timing
  where fixture.match_date between (now_value at time zone 'UTC')::date - 1 and (now_value at time zone 'UTC')::date + 1
    and fixture.kickoff_time is not null and fixture.kickoff_time_tbc is not true
    and fixture.deleted_at is null and fixture.concluded_at is null
    and fixture.status in ('scheduled', 'scorer_request')
    and fixture.timer_status = 'not_started' and fixture.timer_started_at is null
    and public.can_use_plan_feature(fixture.club_id, 'matchDay')
    and public.can_use_plan_feature(fixture.club_id, 'parentPortal')
    and (auth_account.banned_until is null or auth_account.banned_until <= now_value)
    and not exists (
      select 1 from public.users account
      where account.id = link.auth_user_id and account.status = 'suspended'
        and (account.role = 'parent_portal' or account.club_id = link.club_id)
    )
    and timing.kickoff_at > now_value and timing.kickoff_at <= now_value + interval '15 minutes';
$$;
revoke all on function private.due_match_day_scorer_kickoffs(timestamptz) from public, anon, authenticated, service_role;

create or replace function public.claim_match_day_scorer_kickoff_deliveries(lease_id_value uuid)
returns setof public.match_day_scorer_kickoff_deliveries
language sql security definer
set search_path = ''
as $$
  insert into public.match_day_scorer_kickoff_deliveries as delivery (
    match_day_id, role_assignment_id, parent_link_id, kickoff_at, attempts, lease_id, leased_until
  )
  select due.match_day_id, due.role_assignment_id, due.parent_link_id, due.kickoff_at,
      1, lease_id_value, statement_timestamp() + interval '2 minutes'
  from private.due_match_day_scorer_kickoffs(statement_timestamp()) due
  left join public.match_day_scorer_kickoff_deliveries previous
    using (match_day_id, role_assignment_id, parent_link_id, kickoff_at)
  where lease_id_value is not null
    and (previous.id is null or (previous.state = 'pending' and previous.attempts < 3 and previous.leased_until <= statement_timestamp()))
  order by due.kickoff_at, due.role_assignment_id
  limit 20
  on conflict (match_day_id, role_assignment_id, parent_link_id, kickoff_at) do update
  set attempts = delivery.attempts + 1, lease_id = excluded.lease_id, leased_until = excluded.leased_until
  where delivery.state = 'pending' and delivery.attempts < 3 and delivery.leased_until <= statement_timestamp()
  returning delivery.*;
$$;
revoke all on function public.claim_match_day_scorer_kickoff_deliveries(uuid) from public, anon, authenticated;
grant execute on function public.claim_match_day_scorer_kickoff_deliveries(uuid) to service_role;

create or replace function public.get_current_scorer_kickoff_fixture(delivery_id_value uuid, lease_id_value uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select to_jsonb(fixture)
  from public.match_day_scorer_kickoff_deliveries delivery
  join private.due_match_day_scorer_kickoffs(statement_timestamp()) due
    using (match_day_id, role_assignment_id, parent_link_id, kickoff_at)
  join public.match_days fixture on fixture.id = delivery.match_day_id
  where delivery.id = delivery_id_value and delivery.lease_id = lease_id_value
    and delivery.state = 'pending' and delivery.leased_until > statement_timestamp();
$$;
revoke all on function public.get_current_scorer_kickoff_fixture(uuid, uuid) from public, anon, authenticated;
grant execute on function public.get_current_scorer_kickoff_fixture(uuid, uuid) to service_role;

create or replace function public.checkpoint_match_day_scorer_kickoff(delivery_id_value uuid, lease_id_value uuid, target_value text)
returns void
language sql security definer
set search_path = ''
as $$
  update public.match_day_scorer_kickoff_deliveries
  set delivered_targets = delivered_targets || jsonb_build_object(target_value, true)
  where id = delivery_id_value and lease_id = lease_id_value and state = 'pending'
    and leased_until > statement_timestamp() and nullif(target_value, '') is not null;
$$;
revoke all on function public.checkpoint_match_day_scorer_kickoff(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.checkpoint_match_day_scorer_kickoff(uuid, uuid, text) to service_role;
