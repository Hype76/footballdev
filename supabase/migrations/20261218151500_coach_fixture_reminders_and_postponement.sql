-- One reminder per Coach installation and scheduled kick-off, independent of scorer assignments.
create table public.coach_kickoff_deliveries (
  id uuid primary key default gen_random_uuid(),
  match_day_id uuid not null references public.match_days(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  installation_id uuid not null references public.coach_mobile_push_installations(installation_id) on delete cascade,
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  kickoff_at timestamptz not null,
  attempts integer not null default 1,
  lease_id uuid not null,
  leased_until timestamptz not null,
  state text not null default 'pending' check (state in ('pending','sent','skipped')),
  unique (match_day_id, team_id, installation_id, auth_user_id, kickoff_at)
);
alter table public.coach_kickoff_deliveries enable row level security;
revoke all on public.coach_kickoff_deliveries from public, anon, authenticated;
grant select, update(state) on public.coach_kickoff_deliveries to service_role;

create function private.due_coach_kickoffs(now_value timestamptz, fixture_id uuid default null)
returns table(match_day_id uuid, team_id uuid, installation_id uuid, auth_user_id uuid, kickoff_at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select distinct m.id, m.team_id, d.installation_id, d.auth_user_id, k.kickoff_at
  from public.match_days m
  join public.clubs c on c.id=m.club_id and c.status='active'
  join public.teams t on t.id=m.team_id and t.club_id=c.id and t.status='active' and t.archived_at is null
  join public.team_staff s on s.team_id=t.id and s.role_rank>=20
  join public.users u on u.id=s.user_id and u.status='active' and u.role <> 'super_admin'
  join auth.users a on a.id=u.id and (a.banned_until is null or a.banned_until<=now_value)
  join public.user_club_memberships b on b.club_id=c.id and b.auth_user_id=u.id
    and b.role_rank>=20 and b.role not in ('super_admin','parent_portal','adult_player')
  join public.coach_mobile_push_installations d on d.auth_user_id=u.id and d.user_profile_id=u.id
    and d.status='active' and d.enabled and d.detail_level<>'off' and d.expo_push_token is not null
  left join public.mobile_notification_preferences p on p.auth_user_id=u.id and p.app='coach'
  cross join lateral (select (m.match_date + m.kickoff_time) at time zone
    coalesce(nullif(btrim(c.timezone_name),''),'Europe/London') as kickoff_at) k
  where (fixture_id is null or m.id=fixture_id)
    and m.match_date between (now_value at time zone 'UTC')::date - 1 and (now_value at time zone 'UTC')::date + 1
    and m.kickoff_time is not null and m.kickoff_time_tbc is not true
    and m.deleted_at is null and m.concluded_at is null and m.status in ('scheduled','scorer_request')
    and m.timer_status='not_started' and m.timer_started_at is null
    and k.kickoff_at>now_value and k.kickoff_at<=now_value + interval '30 minutes'
    and p.invites is not false and public.can_use_plan_feature(m.club_id,'matchDay');
$$;
revoke all on function private.due_coach_kickoffs(timestamptz,uuid) from public,anon,authenticated;

create function public.claim_coach_kickoffs(lease_value uuid)
returns setof public.coach_kickoff_deliveries
language sql security definer set search_path = ''
as $$
  insert into public.coach_kickoff_deliveries as job
    (match_day_id,team_id,installation_id,auth_user_id,kickoff_at,lease_id,leased_until)
  select due.*,lease_value,statement_timestamp()+interval '2 minutes'
  from private.due_coach_kickoffs(statement_timestamp()) due
  left join public.coach_kickoff_deliveries previous
    using (match_day_id,team_id,installation_id,auth_user_id,kickoff_at)
  where previous.id is null or (previous.state='pending' and previous.attempts<3 and previous.leased_until<=statement_timestamp())
  order by due.kickoff_at,due.match_day_id,due.installation_id limit 50
  on conflict (match_day_id,team_id,installation_id,auth_user_id,kickoff_at) do update
    set attempts=job.attempts+1,lease_id=excluded.lease_id,leased_until=excluded.leased_until
    where job.state='pending' and job.attempts<3 and job.leased_until<=statement_timestamp()
  returning job.*;
$$;
revoke all on function public.claim_coach_kickoffs(uuid) from public,anon,authenticated;
grant execute on function public.claim_coach_kickoffs(uuid) to service_role;

create function public.current_coach_kickoff(job_value uuid,lease_value uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('token',d.expo_push_token,'platform',d.platform,'detail',d.detail_level,
    'opponent',m.opponent,'time',to_char(m.kickoff_time,'HH24:MI'))
  from public.coach_kickoff_deliveries j
  join lateral private.due_coach_kickoffs(statement_timestamp(),j.match_day_id) due
    using (match_day_id,team_id,installation_id,auth_user_id,kickoff_at)
  join public.coach_mobile_push_installations d on d.installation_id=j.installation_id
  join public.match_days m on m.id=j.match_day_id
  where j.id=job_value and j.lease_id=lease_value and j.state='pending' and j.leased_until>statement_timestamp();
$$;
revoke all on function public.current_coach_kickoff(uuid,uuid) from public,anon,authenticated;
grant execute on function public.current_coach_kickoff(uuid,uuid) to service_role;

alter table public.match_days add column proposed_match_date date,
  add column postponement_reason text
  check (char_length(postponement_reason) <= 240);
