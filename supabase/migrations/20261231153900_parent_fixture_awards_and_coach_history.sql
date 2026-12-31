-- Only an award linked by a fixture in the same club and team is a free vote.
-- Preserve the watched-match rule for named awards on paid plans.
create function app_private.parent_award_fixture(p_poll_id uuid,p_club_id uuid,p_team_id uuid)
returns uuid language sql stable set search_path='' as $$
  select m.id from public.match_days m
  where m.motm_poll_id=p_poll_id and m.club_id=p_club_id and m.team_id=p_team_id
  order by m.id limit 1
$$;
revoke all on function app_private.parent_award_fixture(uuid,uuid,uuid) from public,anon,authenticated,service_role;

drop function public.get_parent_portal_polls(uuid);
CREATE OR REPLACE FUNCTION public.submit_parent_portal_poll_vote(parent_link_id_value uuid, poll_id_value uuid, option_id_value text, watched_match_value boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor_auth_id uuid := (select auth.uid());
  audit_actor_id uuid;
  link_row public.parent_player_links%rowtype;
  poll_row public.polls%rowtype;
  normalized_option_id text := btrim(coalesce(option_id_value, ''));
  selected_option jsonb;
  selected_player_id_value text;
  voter_email_value text;
  voter_name_value text;
  existing_vote_id uuid;
  current_vote_count integer;
  vote_id_value uuid;
begin
  if actor_auth_id is null
    or parent_link_id_value is null
    or poll_id_value is null
    or normalized_option_id = ''
    or length(normalized_option_id) > 80 then
    raise exception using errcode = '42501', message = 'parent_poll_unavailable';
  end if;

  select profile.id
  into audit_actor_id
  from public.users profile
  where profile.id = actor_auth_id
  limit 1;

  select link.*
  into link_row
  from public.parent_player_links link
  where link.id = parent_link_id_value
    and link.auth_user_id = actor_auth_id
    and link.status = 'active'
  for key share;

  if link_row.id is null then
    raise exception using errcode = '42501', message = 'parent_poll_unavailable';
  end if;

  select poll.*
  into poll_row
  from public.polls poll
  where poll.id = poll_id_value
    and poll.club_id = link_row.club_id
    and poll.audience = 'parents'
    and poll.status = 'open'
    and poll.created_at >= date_trunc('day', link_row.created_at)
    and (public.can_use_plan_feature(poll.club_id,'teamPolls')
      or (public.can_use_plan_feature(poll.club_id,'matchDay') and poll.poll_type='awards'
        and app_private.parent_award_fixture(poll.id,poll.club_id,poll.team_id) is not null))
    and (poll.team_id is null or poll.team_id = link_row.team_id)
    and (poll.closes_at is null or poll.closes_at > timezone('utc', now()))
  for update;

  if poll_row.id is null then
    raise exception using errcode = '42501', message = 'parent_poll_unavailable';
  end if;

  if (exists (select 1 from public.match_days match where match.motm_poll_id = poll_row.id) or (poll_row.poll_type = 'awards' and btrim(poll_row.title) ~* '^(player|man) of the match([ :]|$)')) and watched_match_value is distinct from true then
    raise exception using errcode = '22023', message = 'Confirm "I watched the match" before voting.';
  end if;

  select option_row
  into selected_option
  from jsonb_array_elements(poll_row.options) option_row
  where option_row ->> 'id' = normalized_option_id
  limit 1;

  if selected_option is null then
    raise exception using errcode = '22023', message = 'parent_poll_option_invalid';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(poll_row.id::text || ':' || actor_auth_id::text, 0));

  select
    lower(coalesce(
      (select nullif(app_user.email, '') from public.users app_user where app_user.id = actor_auth_id),
      nullif(link_row.email, ''),
      nullif(auth.jwt() ->> 'email', ''),
      actor_auth_id::text
    )),
    coalesce(
      (select coalesce(app_user.name, app_user.display_name, app_user.username, app_user.email) from public.users app_user where app_user.id = actor_auth_id),
      nullif(auth.jwt() ->> 'email', ''),
      'Parent'
    )
  into voter_email_value, voter_name_value;

  select vote.id
  into existing_vote_id
  from public.poll_votes vote
  where vote.poll_id = poll_row.id
    and vote.auth_user_id = actor_auth_id
    and vote.option_id = normalized_option_id
  for update;

  if existing_vote_id is not null
    and poll_row.allow_multiple is true
    and poll_row.allow_vote_changes is true then
    delete from public.poll_votes vote
    where vote.id = existing_vote_id;

    insert into public.audit_logs (club_id, actor_id, action, entity_type, entity_id, metadata)
    values (
      poll_row.club_id,
      audit_actor_id,
      'parent_poll_vote_removed',
      'poll',
      poll_row.id,
      jsonb_build_object(
        'actorAuthUserId', actor_auth_id,
        'teamId', poll_row.team_id,
        'parentLinkId', link_row.id,
        'optionId', normalized_option_id,
        'watchedMatch', watched_match_value is true
      )
    );

    return existing_vote_id;
  end if;

  if existing_vote_id is not null then
    return existing_vote_id;
  end if;

  if poll_row.allow_multiple is false
    and poll_row.allow_vote_changes is false
    and exists (
      select 1 from public.poll_votes vote
      where vote.poll_id = poll_row.id and vote.auth_user_id = actor_auth_id
    ) then
    raise exception using errcode = '55000', message = 'parent_poll_vote_locked';
  end if;

  selected_player_id_value := nullif(selected_option ->> 'playerId', '');

  if poll_row.allow_own_child_votes is false
    and selected_player_id_value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and selected_player_id_value::uuid = link_row.player_id then
    raise exception using errcode = '42501', message = 'parent_poll_vote_not_permitted';
  end if;

  if poll_row.allow_multiple is false then
    delete from public.poll_votes vote
    where vote.poll_id = poll_row.id and vote.auth_user_id = actor_auth_id;
  else
    select count(*)::integer
    into current_vote_count
    from public.poll_votes vote
    where vote.poll_id = poll_row.id and vote.auth_user_id = actor_auth_id;

    if poll_row.max_choices is not null and current_vote_count >= poll_row.max_choices then
      raise exception using errcode = '55000', message = 'parent_poll_vote_limit_reached';
    end if;
  end if;

  insert into public.poll_votes (
    poll_id,
    club_id,
    team_id,
    auth_user_id,
    voter_email,
    voter_name,
    option_id,
    parent_link_id
  )
  values (
    poll_row.id,
    poll_row.club_id,
    poll_row.team_id,
    actor_auth_id,
    voter_email_value,
    voter_name_value,
    normalized_option_id,
    link_row.id
  )
  on conflict (poll_id, voter_email, option_id) do update
  set auth_user_id = excluded.auth_user_id,
      parent_link_id = excluded.parent_link_id,
      voter_name = excluded.voter_name,
      updated_at = timezone('utc', now())
  returning id into vote_id_value;

  insert into public.audit_logs (club_id, actor_id, action, entity_type, entity_id, metadata)
  values (
    poll_row.club_id,
    audit_actor_id,
    'parent_poll_vote_submitted',
    'poll',
    poll_row.id,
    jsonb_build_object(
      'actorAuthUserId', actor_auth_id,
      'teamId', poll_row.team_id,
      'parentLinkId', link_row.id,
      'optionId', normalized_option_id,
        'watchedMatch', watched_match_value is true
    )
  );

  return vote_id_value;
end;
$function$;


CREATE OR REPLACE FUNCTION public.get_parent_portal_polls(parent_link_id_value uuid)
 RETURNS TABLE(id uuid, club_id uuid, team_id uuid, title text, description text, audience text, poll_type text, options jsonb, status text, closes_at timestamp with time zone, allow_multiple boolean, max_choices integer, allow_own_child_votes boolean, allow_vote_changes boolean, hide_votes boolean, allow_comments boolean, created_at timestamp with time zone, current_option_id text, current_option_ids jsonb, votes jsonb, requires_watched_match boolean, match_day_fixture_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with parent_link as (
    select link.*
    from public.parent_player_links link
    where link.id = parent_link_id_value
      and link.auth_user_id = (select auth.uid())
      and link.status = 'active'
    limit 1
  ),
  own_votes as (
    select
      vote.poll_id,
      jsonb_agg(vote.option_id order by vote.option_id) as option_ids,
      min(vote.option_id) as first_option_id
    from public.poll_votes vote
    where vote.auth_user_id = (select auth.uid())
    group by vote.poll_id
  ),
  vote_counts as (
    select vote.poll_id, vote.option_id, count(*)::integer as vote_count
    from public.poll_votes vote
    group by vote.poll_id, vote.option_id
  )
  select
    poll.id,
    poll.club_id,
    poll.team_id,
    poll.title,
    poll.description,
    poll.audience,
    poll.poll_type,
    poll.options,
    poll.status,
    poll.closes_at,
    poll.allow_multiple,
    poll.max_choices,
    poll.allow_own_child_votes,
    poll.allow_vote_changes,
    poll.hide_votes,
    poll.allow_comments,
    poll.created_at,
    own_votes.first_option_id,
    coalesce(own_votes.option_ids, '[]'::jsonb),
    case
      when poll.hide_votes
        and poll.status = 'open'
        and (poll.closes_at is null or poll.closes_at > timezone('utc', now()))
        and own_votes.poll_id is null then '[]'::jsonb
      else coalesce(
        jsonb_agg(
          jsonb_build_object('optionId', vote_counts.option_id, 'count', vote_counts.vote_count)
          order by vote_counts.option_id
        ) filter (where vote_counts.option_id is not null),
        '[]'::jsonb
      )
    end,
    (exists (select 1 from public.match_days match where match.motm_poll_id = poll.id) or (poll.poll_type = 'awards' and btrim(poll.title) ~* '^(player|man) of the match([ :]|$)')),
    case when poll.poll_type='awards' then app_private.parent_award_fixture(poll.id,poll.club_id,poll.team_id) end
  from public.polls poll
  join parent_link link
    on link.club_id = poll.club_id
   and (poll.team_id is null or poll.team_id = link.team_id)
  left join own_votes on own_votes.poll_id = poll.id
  left join vote_counts on vote_counts.poll_id = poll.id
  where poll.audience = 'parents'
    and poll.created_at >= date_trunc('day', link.created_at)
    and (public.can_use_plan_feature(poll.club_id,'teamPolls')
      or (public.can_use_plan_feature(poll.club_id,'matchDay') and poll.poll_type='awards'
        and app_private.parent_award_fixture(poll.id,poll.club_id,poll.team_id) is not null))
  group by poll.id, own_votes.poll_id, own_votes.first_option_id, own_votes.option_ids
  order by
    case when poll.status = 'open' and (poll.closes_at is null or poll.closes_at > timezone('utc', now())) then 0 else 1 end,
    poll.created_at desc;
$function$;


alter function public.submit_parent_portal_poll_vote(uuid,uuid,text,boolean) owner to postgres;
revoke all on function public.submit_parent_portal_poll_vote(uuid,uuid,text,boolean) from public, anon, service_role;
grant execute on function public.submit_parent_portal_poll_vote(uuid,uuid,text,boolean) to authenticated;
alter function public.get_parent_portal_polls(uuid) owner to postgres;
revoke all on function public.get_parent_portal_polls(uuid) from public, anon, service_role;
grant execute on function public.get_parent_portal_polls(uuid) to authenticated;

-- Coach assessment history
-- Private snapshots are exposed only through current assessment authorisation and field projections.
create table app_private.coach_team_assessment_versions (
  draft_id uuid not null references public.evaluation_drafts(id) on delete cascade,
  version bigint not null, editor_id uuid, editor_name text, captured_at timestamptz not null,
  snapshot public.evaluation_drafts not null, fields jsonb not null,
  primary key(draft_id,version)
);
alter table app_private.coach_team_assessment_versions enable row level security;
alter table app_private.coach_team_assessment_versions force row level security;
revoke all on app_private.coach_team_assessment_versions from public,anon,authenticated,service_role;

create function app_private.capture_coach_team_assessment_version(d public.evaluation_drafts)
returns void language sql security definer set search_path='' as $$
  insert into app_private.coach_team_assessment_versions(draft_id,version,editor_id,editor_name,captured_at,snapshot,fields)
  select d.id,d.client_save_version,auth.uid(),coalesce(nullif(u.display_name,''),nullif(u.name,''),nullif(u.username,'')),d.updated_at,d,coalesce(app_private.coach_team_assessment_template(d),'[]'::jsonb)
  from public.users u where u.id=auth.uid()
  on conflict(draft_id,version) do nothing
$$;

create function app_private.track_coach_team_assessment_version()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if app_private.coach_team_assessment_matches(new) and new.client_save_version is distinct from old.client_save_version then
    perform app_private.capture_coach_team_assessment_version(new);
  end if;
  return new;
end;
$$;
create trigger evaluation_drafts_team_assessment_history after update on public.evaluation_drafts
  for each row execute function app_private.track_coach_team_assessment_version();

create function app_private.share_coach_team_assessment_notification()
returns trigger language plpgsql security definer set search_path='' as $$
declare d public.evaluation_drafts%rowtype;
begin
  if not new.shared or (tg_op='UPDATE' and old.shared) then return new; end if;
  select * into d from public.evaluation_drafts where id=new.draft_id;
  perform app_private.capture_coach_team_assessment_version(d);
  -- The existing Coach inbox stores a generic prompt only, never player data or answers.
  insert into public.coach_mobile_notification_events(auth_user_id,user_profile_id,club_id,team_id,intent_type,title,body,data,status,sent_at)
  select distinct u.id,u.id,d.club_id,d.team_id,'coach_update','Team assessment shared',
    'A shared assessment is available in Team assessments.',
    jsonb_build_object('app','coach','type','team_assessment_shared','route','development','targetId',d.id,'teamId',d.team_id,'version',d.client_save_version),'sent',now()
  from public.users u
  join auth.users a on a.id=u.id and a.email_confirmed_at is not null and a.deleted_at is null
    and (a.banned_until is null or a.banned_until<=now())
  join public.user_club_memberships m on m.auth_user_id=u.id and m.club_id=d.club_id and m.role=u.role and m.role_rank=u.role_rank
  where u.id<>auth.uid() and u.club_id=d.club_id and u.status='active'
    and m.role in ('admin','head_manager','manager','coach','assistant_coach') and m.role_rank>=20
    and (m.role='admin' or exists(select 1 from public.team_staff s where s.team_id=d.team_id and s.user_id=u.id
      and s.role_key in ('head_manager','manager','coach','assistant_coach') and s.role_rank>=20))
    and app_private.actor_can_manage_team_resource(u.id,d.club_id,d.team_id,20)
    and not exists(select 1 from public.coach_mobile_notification_events e where e.auth_user_id=u.id
      and e.data->>'type'='team_assessment_shared' and e.data->>'targetId'=d.id::text and e.data->>'version'=d.client_save_version::text);
  return new;
end;
$$;
create trigger coach_team_assessment_shared_notification after insert or update on app_private.coach_team_assessment_grants
  for each row execute function app_private.share_coach_team_assessment_notification();

create or replace function app_private.coach_team_assessment_meta(d public.evaluation_drafts)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',d.id,'playerId',d.player_id,'formId',d.draft_data->>'selectedFeedbackFormId',
    'ownerId',d.created_by_user_id,'version',d.client_save_version,'updatedAt',d.updated_at,
    'lastEditorId',(select v.editor_id from app_private.coach_team_assessment_versions v where v.draft_id=d.id order by v.version desc limit 1),
    'lastEditorName',(select v.editor_name from app_private.coach_team_assessment_versions v where v.draft_id=d.id order by v.version desc limit 1))
$$;

create function public.coach_team_assessment_history(p_club_id uuid,p_team_id uuid,p_draft_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d public.evaluation_drafts%rowtype; fields_value jsonb; rank_value integer;
begin
  rank_value:=app_private.coach_team_assessment_rank(p_club_id,p_team_id);
  select * into d from public.evaluation_drafts where id=p_draft_id and club_id=p_club_id and team_id=p_team_id;
  fields_value:=app_private.coach_team_assessment_template(d);
  if rank_value is null or rank_value<20 or fields_value is null or not app_private.coach_team_assessment_matches(d) then
    raise exception using errcode='42501',message='team_assessment_not_authorised'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('version',v.version,'updatedAt',v.captured_at,
      'editorId',v.editor_id,'editorName',v.editor_name,'values',projected->'values','notes',projected->'notes',
      'allowedFieldIds',projected->'allowedFieldIds') order by v.version desc)
    from (select * from app_private.coach_team_assessment_versions where draft_id=d.id
      and (snapshot).club_id=d.club_id and (snapshot).team_id=d.team_id and (snapshot).player_id=d.player_id
      and (snapshot).created_by_user_id=d.created_by_user_id
      and (snapshot).draft_data->>'selectedFeedbackFormId'=d.draft_data->>'selectedFeedbackFormId'
      order by version desc limit 100) v
    cross join lateral (select app_private.coach_team_assessment_project(v.snapshot,
      coalesce((select jsonb_agg(current_field) from jsonb_array_elements(fields_value) current_field
        where exists(select 1 from jsonb_array_elements(v.fields) previous_field
          where previous_field->>'id'=current_field->>'id'
            and app_private.coach_team_assessment_field_allowed(previous_field,rank_value,d.created_by_user_id=auth.uid()))),'[]'::jsonb),rank_value) projected) p),'[]'::jsonb);
end;
$$;
revoke all on function app_private.capture_coach_team_assessment_version(public.evaluation_drafts),
  app_private.track_coach_team_assessment_version(),app_private.share_coach_team_assessment_notification(),
  public.coach_team_assessment_history(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.coach_team_assessment_history(uuid,uuid,uuid) to authenticated;
