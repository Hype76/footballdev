-- section: calendar
alter table public.calendar_events
  add column paused_occurrence_reasons jsonb not null default '{}'::jsonb
  check (jsonb_typeof(paused_occurrence_reasons) = 'object');

-- Match the established calendar's weekly, fortnightly and rolling monthly dates.
create function app_private.calendar_series_dates(anchor_date date, end_date date, frequency text)
returns setof date
language sql immutable security invoker set search_path = '' as $$
  with recursive dates(occurrence_date) as (
    select anchor_date where anchor_date <= end_date
    union all
    select next.occurrence_date
    from dates
    cross join lateral (
      select case frequency
        when 'weekly' then dates.occurrence_date + 7
        when 'fortnightly' then dates.occurrence_date + 14
        when 'monthly' then (date_trunc('month', dates.occurrence_date::timestamp) + interval '1 month')::date
          + extract(day from dates.occurrence_date)::int - 1
      end as occurrence_date
    ) next
    where next.occurrence_date <= end_date
  )
  select occurrence_date from dates;
$$;

-- Only recover availability cancelled in the same transaction as the event.
-- The existing recipient snapshot excludes withdrawn, expired and revoked links.
create function app_private.before_restore_training_availability()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.training_availability_request_players recipient
  set status = case when recipient.email_sent_at is not null then 'sent' else 'pending' end,
      updated_at = now()
  from app_private.cancelled_training_event_recipients captured,
       public.training_availability_requests request
  where captured.event_id = old.id and captured.request_player_id = recipient.id
    and request.id = recipient.request_id and request.calendar_event_id = old.id
    and request.club_id = old.club_id and request.team_id = old.team_id
    and recipient.calendar_event_id = old.id and recipient.club_id = old.club_id and recipient.team_id = old.team_id
    and request.status = 'cancelled' and request.updated_at = old.updated_at
    and request.occurrence_starts_at > now()
    and request.occurrence_date <> all(new.deleted_occurrence_dates)
    and request.occurrence_date in (
      select app_private.calendar_series_dates((new.starts_at at time zone 'Europe/London')::date,
        coalesce(new.recurrence_until, (new.starts_at at time zone 'Europe/London')::date), new.recurrence_frequency)
    )
    and recipient.status = 'cancelled' and recipient.token_revoked_at is null
    and coalesce(recipient.response_deadline_at, request.occurrence_starts_at) > now()
    and not public.is_calendar_event_player_excluded_internal(old.id, recipient.player_id, request.occurrence_date);

  with restored as (
    update public.training_availability_requests request
    set status = case when request.sent_at is not null then 'sent' else 'pending' end,
      locked_at = null, updated_at = now()
  where request.calendar_event_id = old.id and request.club_id = old.club_id and request.team_id = old.team_id
    and request.status = 'cancelled' and request.updated_at = old.updated_at and request.occurrence_starts_at > now()
    and request.occurrence_date <> all(new.deleted_occurrence_dates)
    and request.occurrence_date in (
      select app_private.calendar_series_dates((new.starts_at at time zone 'Europe/London')::date,
        coalesce(new.recurrence_until, (new.starts_at at time zone 'Europe/London')::date), new.recurrence_frequency)
    )
    returning request.*
  )
  insert into public.training_availability_processor_work
    (work_key, work_type, club_id, team_id, setting_id, request_id, due_at, state, revision)
  select 'request:' || id::text, 'request', club_id, team_id, setting_id, id, greatest(send_at, now()), 'pending', 1
  from restored where status = 'pending' and setting_id is not null
  on conflict (work_key) do update
  set state = 'pending', due_at = excluded.due_at,
      revision = public.training_availability_processor_work.revision + 1,
      claim_owner = null, claimed_at = null, claim_expires_at = null,
      completed_at = null, last_error_code = null;
  return new;
end;
$$;

revoke all on function app_private.before_restore_training_availability() from public, anon, authenticated, service_role;
create trigger before_restore_training_availability
before update of cancelled_at on public.calendar_events
for each row when (old.cancelled_at is not null and new.cancelled_at is null and new.event_type = 'training')
execute function app_private.before_restore_training_availability();

-- Calendar writes still use the existing Coach row policies and entitlement triggers.
create function public.pause_calendar_series(event_id_value uuid, club_id_value uuid, from_date date, through_date date, reason_value text)
returns public.calendar_events
language plpgsql security invoker set search_path = '' as $$
declare
  calendar public.calendar_events%rowtype;
  paused_dates date[];
  pause_reasons jsonb;
  reason_text text := trim(coalesce(reason_value, ''));
  anchor_date date;
  end_date date;
begin
  if from_date is null or through_date is null or through_date < from_date
    or not isfinite(from_date) or not isfinite(through_date)
    or from_date < (now() at time zone 'Europe/London')::date
    or length(reason_text) not between 1 and 1000 then
    raise exception using errcode = '22023', message = 'Enter a valid future date range and a reason.';
  end if;

  select event.* into calendar from public.calendar_events event
  where event.id = event_id_value and event.club_id = club_id_value and event.cancelled_at is null
    and event.recurrence_frequency in ('weekly', 'fortnightly', 'monthly')
  for update;
  if not found then
    raise exception using errcode = '42501', message = 'This repeat series is no longer available to pause.';
  end if;

  anchor_date := (calendar.starts_at at time zone 'Europe/London')::date;
  end_date := least(through_date, coalesce(calendar.recurrence_until, anchor_date));
  select array_agg(occurrence_date order by occurrence_date),
         jsonb_object_agg(to_char(occurrence_date, 'YYYY-MM-DD'), reason_text)
    into paused_dates, pause_reasons
  from (
    select app_private.calendar_series_dates(anchor_date, end_date, calendar.recurrence_frequency) as occurrence_date
    union
    -- Coach's existing month-end view clamps to the last day of a short month.
    select least((month_start + interval '1 month')::date - 1,
      month_start::date + extract(day from anchor_date)::int - 1)
    from generate_series(date_trunc('month', anchor_date::timestamp),
      date_trunc('month', end_date::timestamp), interval '1 month') month_start
    where calendar.recurrence_frequency = 'monthly'
  ) dates
  where occurrence_date between from_date and through_date
    and occurrence_date between anchor_date and end_date
    and ((occurrence_date + (calendar.starts_at at time zone 'Europe/London')::time) at time zone 'Europe/London') > now()
    and occurrence_date <> all(calendar.deleted_occurrence_dates);

  if paused_dates is null then
    raise exception using errcode = '22023', message = 'There are no scheduled occurrences in those dates.';
  end if;

  update public.calendar_events event
  set deleted_occurrence_dates = event.deleted_occurrence_dates || paused_dates,
      paused_occurrence_reasons = event.paused_occurrence_reasons || pause_reasons,
      updated_by = (select auth.uid())
  where event.id = calendar.id
  returning event.* into calendar;
  if not found then
    raise exception using errcode = '42501', message = 'This repeat series cannot be changed.';
  end if;
  return calendar;
end;
$$;

revoke all on function app_private.calendar_series_dates(date, date, text) from public, anon, authenticated, service_role;
grant execute on function app_private.calendar_series_dates(date, date, text) to authenticated;
revoke all on function public.pause_calendar_series(uuid, uuid, date, date, text) from public, anon;
grant execute on function public.pause_calendar_series(uuid, uuid, date, date, text) to authenticated;

-- Return the scoped series independently from the creation of reply requests.
create function public.get_parent_portal_calendar_series(parent_link_id_value uuid)
returns setof jsonb
language sql stable security definer set search_path = '' as $$
  with selected_link as (
    select link.id, link.club_id, link.team_id, link.player_id
    from public.parent_player_links link
    where link.id = parent_link_id_value and link.auth_user_id = (select auth.uid())
      and link.status = 'active' and public.current_user_can_access_parent_link(link.id, link.player_id)
  )
  select jsonb_build_object(
    'id', event.id, 'club_id', event.club_id, 'team_id', event.team_id,
    'event_type', event.event_type, 'title', event.title, 'starts_at', event.starts_at,
    'ends_at', event.ends_at, 'location', event.location, 'notes', event.notes,
    'parent_visible', event.parent_visible, 'parent_audience', event.parent_audience,
    'recurrence_frequency', event.recurrence_frequency, 'recurrence_until', event.recurrence_until,
    'deleted_occurrence_dates', event.deleted_occurrence_dates,
    'paused_occurrence_reasons', event.paused_occurrence_reasons,
    'parent_occurrence_exclusions', coalesce((
      select jsonb_agg(jsonb_build_object('scope', exclusion.scope, 'date', exclusion.effective_from_date))
      from public.event_player_occurrence_exclusions exclusion
      where exclusion.calendar_event_id = event.id and exclusion.player_id = link.player_id
        and exclusion.club_id = link.club_id and exclusion.team_id = link.team_id
    ), '[]'::jsonb)
  )
  from selected_link link
  join public.calendar_events event on event.club_id = link.club_id
  where event.parent_visible and event.cancelled_at is null
    and event.recurrence_frequency in ('weekly', 'fortnightly', 'monthly')
    and event.recurrence_until >= (now() at time zone 'Europe/London')::date
    and event.starts_at < now() + interval '91 days'
    and (
      event.parent_audience = 'all_club_parents'
      or (event.parent_audience = 'all_team_parents' and event.team_id = link.team_id)
      or (event.parent_audience = 'involved_players' and event.team_id = link.team_id and exists (
        select 1 from public.calendar_event_invites invite
        where invite.calendar_event_id = event.id and invite.club_id = link.club_id and invite.team_id = link.team_id
          and invite.parent_link_id = link.id and invite.player_id = link.player_id and invite.invite_status <> 'cancelled'
      ))
    );
$$;

revoke all on function public.get_parent_portal_calendar_series(uuid) from public, anon;
grant execute on function public.get_parent_portal_calendar_series(uuid) to authenticated;

do $migration$
declare
  definition text := pg_get_functiondef('public.get_own_coach_offline_resource(uuid,uuid,text,text)'::regprocedure);
  previous_fields text := 'recurrence_until,deleted_occurrence_dates,created_at,updated_at';
begin
  if position(previous_fields in definition) = 0 then
    raise exception 'Coach offline Calendar projection was not recognised';
  end if;
  execute replace(definition, previous_fields, 'recurrence_until,deleted_occurrence_dates,paused_occurrence_reasons,created_at,updated_at');
end;
$migration$;

-- section: parent-contact
create or replace function public.parent_chat_sync_parent_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  link_record public.parent_player_links%rowtype;
  resolved_team_id uuid;
  room_record record;
begin
  if current_setting('app.demo_reset_skip_communication_sync', true) = 'on' then
    return coalesce(new, old);
  end if;

  -- A contact with an unaccepted invitation has no room membership yet.
  if tg_op <> 'DELETE' and new.status = 'pending' and new.auth_user_id is null
    and (tg_op = 'INSERT' or old.status is distinct from 'active' or old.auth_user_id is null) then
    return new;
  end if;

  link_record := case when tg_op = 'DELETE' then old else new end;

  -- Parent Portal links remain independently usable when Parent Chat is not
  -- included in the club plan. Authoritative room access checks still read the
  -- current link, so a skipped reconciliation cannot preserve chat access.
  if public.can_use_plan_feature(link_record.club_id, 'parentChat') is not true then
    return coalesce(new, old);
  end if;

  select coalesce(link_record.team_id, player.team_id)
  into resolved_team_id
  from public.players player
  where player.id = link_record.player_id;

  if tg_op <> 'DELETE'
    and new.status = 'active'
    and new.auth_user_id is not null
    and resolved_team_id is not null then
    insert into public.parent_chat_rooms (
      club_id,
      team_id,
      player_id,
      room_type,
      title
    ) values (
      new.club_id,
      resolved_team_id,
      new.player_id,
      'parent_staff',
      'Chat with Staff'
    )
    on conflict (club_id, team_id, player_id) where room_type = 'parent_staff'
    do nothing;

    insert into public.parent_chat_rooms (
      club_id,
      team_id,
      room_type,
      title
    )
    select
      team.club_id,
      team.id,
      'team',
      team.name || ' Team Chat'
    from public.teams team
    where team.id = resolved_team_id
      and team.club_id = new.club_id
    on conflict (club_id, team_id) where room_type = 'team'
    do nothing;
  end if;

  for room_record in
    select room.id
    from public.parent_chat_rooms room
    where room.club_id = link_record.club_id
      and room.team_id = resolved_team_id
      and (
        room.room_type <> 'parent_staff'
        or room.player_id = link_record.player_id
      )
  loop
    perform public.parent_chat_reconcile_room(room_record.id);
  end loop;

  return coalesce(new, old);
end;
$$;

revoke all on function public.parent_chat_sync_parent_link() from public;
revoke execute on function public.parent_chat_sync_parent_link() from anon, authenticated;
grant execute on function public.parent_chat_sync_parent_link() to service_role;

-- section: platform-analytics
-- Each input report is a single JSON value. The outer report reads several keys
-- from each one, so letting Postgres inline them repeats the underlying queries.
do $migration$
declare
  definition text := pg_get_functiondef(
    'public.get_platform_analytics_canonical_v4(date,date,uuid,text,text,text,text,text,text,boolean,boolean)'::regprocedure
  );
begin
  if position('base_report as (' in definition) = 0 or position('identity_report as (' in definition) = 0 then
    raise exception 'Platform Analytics report inputs were not recognised';
  end if;
  definition := replace(definition, 'base_report as (', 'base_report as materialized (');
  definition := replace(definition, 'identity_report as (', 'identity_report as materialized (');
  execute definition;
end;
$migration$;
