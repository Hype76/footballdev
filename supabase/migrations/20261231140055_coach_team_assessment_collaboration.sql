-- Collaboration is explicit and never widens evaluation_drafts RLS.
create table app_private.coach_team_assessment_grants (
  draft_id uuid primary key references public.evaluation_drafts(id) on delete cascade,
  owner_id uuid not null, club_id uuid not null, team_id uuid not null,
  player_id uuid not null, form_id text not null, shared boolean not null default false
);
alter table app_private.coach_team_assessment_grants enable row level security;
alter table app_private.coach_team_assessment_grants force row level security;
revoke all on app_private.coach_team_assessment_grants from public,anon,authenticated,service_role;

-- Single-use write capabilities cannot be manufactured through client settings.
create table app_private.coach_team_assessment_writes (
  transaction_id bigint not null, backend_id integer not null, draft_id uuid not null,
  primary key(transaction_id,backend_id,draft_id)
);
alter table app_private.coach_team_assessment_writes enable row level security;
alter table app_private.coach_team_assessment_writes force row level security;
revoke all on app_private.coach_team_assessment_writes from public,anon,authenticated,service_role;

create function app_private.coach_team_assessment_rank(club_value uuid,team_value uuid)
returns integer language sql stable security definer set search_path='' as $$
  select case when membership.role='admin' then membership.role_rank
    else least(membership.role_rank,assignment.role_rank) end
  from public.users actor
  join auth.users identity on identity.id=actor.id
  join public.user_club_memberships membership on membership.auth_user_id=actor.id
    and membership.club_id=club_value and membership.role=actor.role and membership.role_rank=actor.role_rank
  join public.clubs club on club.id=club_value
  join public.teams team on team.id=team_value and team.club_id=club.id
  left join public.team_staff assignment on assignment.user_id=actor.id and assignment.team_id=team.id
    and assignment.role_key in ('head_manager','manager','coach','assistant_coach') and assignment.role_rank>=20
  where actor.id=auth.uid() and actor.club_id=club_value and actor.status='active'
    and identity.email_confirmed_at is not null and identity.deleted_at is null
    and (identity.banned_until is null or identity.banned_until<=now())
    and membership.role in ('admin','head_manager','manager','coach','assistant_coach') and membership.role_rank>=20
    and (membership.role='admin' or assignment.user_id is not null)
    and club.archived_at is null and coalesce(club.status,'active')='active'
    and team.archived_at is null and coalesce(team.status,'active')='active'
    and public.current_user_can_access_team(club_value,team_value)
    and public.can_use_plan_feature(club_value,'assessments')
$$;

create function app_private.coach_team_assessment_field_allowed(field_value jsonb,rank_value integer,owner_value boolean)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(jsonb_typeof(field_value)='object'
    and coalesce(field_value->>'enabled','true')='true'
    and coalesce(field_value->>'isEnabled','true')='true'
    and coalesce(field_value->>'is_enabled','true')='true'
    and (owner_value or (coalesce(field_value->>'staffPrivate','false')='false'
      and coalesce(field_value->>'staff_private','false')='false'
      and coalesce(field_value->>'visibility','')<>'staff_private'))
    and case when coalesce(field_value->>'minimum_role_rank',field_value->>'minimumRoleRank',field_value->>'roleRank','20') ~ '^[0-9]{1,3}$'
      then coalesce(field_value->>'minimum_role_rank',field_value->>'minimumRoleRank',field_value->>'roleRank','20')::integer<=rank_value
      else false end,false)
$$;

create function app_private.coach_team_assessment_safe_value(value jsonb)
returns boolean language sql immutable set search_path='' as $$
  select octet_length(value::text)<=10000 and (jsonb_typeof(value) in ('null','string','number','boolean')
    or (jsonb_typeof(value)='array' and not exists(select 1 from jsonb_array_elements(
      case when jsonb_typeof(value)='array' then value else '[]'::jsonb end) item
      where jsonb_typeof(item) not in ('string','number','boolean'))))
$$;

create function app_private.coach_team_assessment_meta(d public.evaluation_drafts)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('id',d.id,'playerId',d.player_id,'formId',d.draft_data->>'selectedFeedbackFormId',
    'ownerId',d.created_by_user_id,'version',d.client_save_version,'updatedAt',d.updated_at)
$$;

create function app_private.coach_team_assessment_template(d public.evaluation_drafts)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((select jsonb_agg(f.value||jsonb_build_object('id',coalesce(
      nullif(btrim(coalesce(nullif(f.value->>'id',''),nullif(f.value->>'key',''),f.value->>'field_key')),''),
      'field-'||f.ordinality::text)) order by f.ordinality)
    from jsonb_array_elements(template.fields) with ordinality f(value,ordinality)
    where jsonb_typeof(f.value)='object'),'[]'::jsonb) from (
    select f.fields from public.feedback_forms f where f.id::text=d.draft_data->>'selectedFeedbackFormId'
      and f.club_id=d.club_id and f.team_id=d.team_id and f.status='active' and f.archived_at is null and f.access_scope='team'
    union all
    select f.fields from public.feedback_form_starter_templates f
      where 'platform-starter:'||f.template_key||':'||f.version::text=d.draft_data->>'selectedFeedbackFormId'
        and f.is_current and not exists(select 1 from public.feedback_form_starter_preferences p
          where p.club_id=d.club_id and p.team_id=d.team_id and p.template_key=f.template_key and p.hidden)
  ) template where d.status='draft' and d.report_type='development_record'
    and exists(select 1 from public.players p where p.id=d.player_id and p.club_id=d.club_id and p.team_id=d.team_id
      and p.status='active' and p.archived_at is null)
$$;

create function app_private.coach_team_assessment_matches(d public.evaluation_drafts)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from app_private.coach_team_assessment_grants g
    where g.draft_id=d.id and g.shared and g.owner_id=d.created_by_user_id and g.club_id=d.club_id
      and g.team_id=d.team_id and g.player_id=d.player_id and g.form_id=d.draft_data->>'selectedFeedbackFormId')
$$;

create function app_private.coach_team_assessment_project(d public.evaluation_drafts,fields_value jsonb,rank_value integer)
returns jsonb language sql stable set search_path='' as $$
  select app_private.coach_team_assessment_meta(d)||jsonb_build_object('notes',coalesce(d.draft_data->>'notes',''),
    'allowedFieldIds',coalesce((select jsonb_agg(f->>'id') from jsonb_array_elements(fields_value) f
      where f->>'id' is not null and app_private.coach_team_assessment_field_allowed(f,rank_value,d.created_by_user_id=auth.uid())),'[]'::jsonb),
    'values',coalesce((select jsonb_object_agg(v.key,v.value) from jsonb_each(coalesce(d.draft_data->'responseValues','{}'::jsonb)) v
      where app_private.coach_team_assessment_safe_value(v.value) and exists(select 1 from jsonb_array_elements(fields_value) f
        where f->>'id'=v.key and app_private.coach_team_assessment_field_allowed(f,rank_value,d.created_by_user_id=auth.uid()))),'{}'::jsonb))
$$;

create function app_private.guard_coach_team_assessment_write()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from app_private.coach_team_assessment_grants g where g.draft_id=old.id and g.shared) then
    delete from app_private.coach_team_assessment_writes where transaction_id=txid_current()
      and backend_id=pg_backend_pid() and draft_id=old.id;
    if not found then raise exception using errcode='42501',message='team_assessment_shared_use_rpc'; end if;
  elsif old.status='draft' and new.status='draft' and old.report_type='development_record'
    and new.report_type=old.report_type and new.created_by_user_id=auth.uid()
    and new.created_by_user_id=old.created_by_user_id and new.club_id=old.club_id
    and new.team_id=old.team_id and new.player_id=old.player_id
    and new.draft_data->>'selectedFeedbackFormId'=old.draft_data->>'selectedFeedbackFormId'
    and jsonb_typeof(new.draft_data)='object'
    and exists(select 1 from app_private.coach_team_assessment_grants g where g.draft_id=old.id
      and not g.shared and g.owner_id=old.created_by_user_id and g.club_id=old.club_id
      and g.team_id=old.team_id and g.player_id=old.player_id
      and g.form_id=old.draft_data->>'selectedFeedbackFormId') then
    -- Finalisation compares responseValues with the current validated form.
    -- Keep omitted answers only in the private draft, outside that comparison
    -- and outside all team projections and parent visibility snapshots.
    new.draft_data:=jsonb_set(new.draft_data,'{archivedAssessmentAnswers}',
      (case when jsonb_typeof(old.draft_data->'archivedAssessmentAnswers')='object' then old.draft_data->'archivedAssessmentAnswers' else '{}'::jsonb end
      ||case when jsonb_typeof(old.draft_data->'responseValues')='object' then old.draft_data->'responseValues' else '{}'::jsonb end)
      - array(select jsonb_object_keys(case when jsonb_typeof(new.draft_data->'responseValues')='object' then new.draft_data->'responseValues' else '{}'::jsonb end)));
  end if;
  return new;
end;
$$;
create trigger evaluation_drafts_shared_write_guard before update on public.evaluation_drafts
  for each row execute function app_private.guard_coach_team_assessment_write();

create function public.coach_team_assessment_list(p_club_id uuid,p_team_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare rank_value integer;
begin
  rank_value:=app_private.coach_team_assessment_rank(p_club_id,p_team_id);
  if rank_value is null or rank_value<20 then raise exception using errcode='42501',message='team_assessment_not_authorised'; end if;
  return coalesce((select jsonb_agg(app_private.coach_team_assessment_meta(d)||case
      when app_private.coach_team_assessment_template(d) is null then jsonb_build_object('canOpen',false)
      else '{}'::jsonb end order by d.updated_at desc,d.id)
    from public.evaluation_drafts d where d.club_id=p_club_id and d.team_id=p_team_id
      and app_private.coach_team_assessment_matches(d)
      and (app_private.coach_team_assessment_template(d) is not null or (d.created_by_user_id=auth.uid()
        and d.status='draft' and d.report_type='development_record'))),'[]'::jsonb);
end;
$$;

create function public.coach_team_assessment_open(p_club_id uuid,p_team_id uuid,p_draft_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d public.evaluation_drafts%rowtype; fields_value jsonb; rank_value integer;
begin
  rank_value:=app_private.coach_team_assessment_rank(p_club_id,p_team_id);
  select * into d from public.evaluation_drafts where id=p_draft_id and club_id=p_club_id and team_id=p_team_id;
  fields_value:=app_private.coach_team_assessment_template(d);
  if rank_value is null or rank_value<20 or fields_value is null
    or not app_private.coach_team_assessment_matches(d) then
    raise exception using errcode='42501',message='team_assessment_not_authorised'; end if;
  return app_private.coach_team_assessment_project(d,fields_value,rank_value);
end;
$$;

create function public.coach_team_assessment_access(p_club_id uuid,p_team_id uuid,p_draft_id uuid,p_version bigint,p_shared boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.evaluation_drafts%rowtype; fields_value jsonb; rank_value integer;
begin
  rank_value:=app_private.coach_team_assessment_rank(p_club_id,p_team_id);
  select * into d from public.evaluation_drafts where id=p_draft_id and club_id=p_club_id and team_id=p_team_id for update;
  if rank_value is null or rank_value<20 or d.id is null or d.created_by_user_id is distinct from auth.uid()
    or d.status<>'draft' or d.report_type<>'development_record' or p_shared is null then
    raise exception using errcode='42501',message='team_assessment_not_authorised'; end if;
  if p_version is null or d.client_save_version<>p_version then
    raise exception using errcode='40001',message='team_assessment_version_conflict'; end if;
  fields_value:=app_private.coach_team_assessment_template(d);
  if p_shared and fields_value is null then raise exception using errcode='42501',message='team_assessment_not_authorised'; end if;
  if p_shared then
    insert into app_private.coach_team_assessment_grants(draft_id,owner_id,club_id,team_id,player_id,form_id,shared)
      values(d.id,d.created_by_user_id,d.club_id,d.team_id,d.player_id,d.draft_data->>'selectedFeedbackFormId',false)
      on conflict(draft_id) do update set owner_id=excluded.owner_id,club_id=excluded.club_id,team_id=excluded.team_id,
        player_id=excluded.player_id,form_id=excluded.form_id;
  end if;
  insert into app_private.coach_team_assessment_writes values(txid_current(),pg_backend_pid(),d.id);
  update public.evaluation_drafts set client_save_version=client_save_version+1,updated_at=now(),last_saved_at=now()
    where id=d.id returning * into d;
  delete from app_private.coach_team_assessment_writes where transaction_id=txid_current() and backend_id=pg_backend_pid() and draft_id=d.id;
  update app_private.coach_team_assessment_grants set shared=p_shared where draft_id=d.id;
  return app_private.coach_team_assessment_project(d,coalesce(fields_value,'[]'::jsonb),rank_value);
end;
$$;

create function public.coach_team_assessment_save(p_club_id uuid,p_team_id uuid,p_draft_id uuid,p_version bigint,p_values jsonb,p_notes text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.evaluation_drafts%rowtype; fields_value jsonb; rank_value integer; entry_value record; hidden_values jsonb; visibility_value jsonb;
begin
  rank_value:=app_private.coach_team_assessment_rank(p_club_id,p_team_id);
  select * into d from public.evaluation_drafts where id=p_draft_id and club_id=p_club_id and team_id=p_team_id for update;
  fields_value:=app_private.coach_team_assessment_template(d);
  if rank_value is null or rank_value<20 or fields_value is null or not app_private.coach_team_assessment_matches(d) then
    raise exception using errcode='42501',message='team_assessment_not_authorised'; end if;
  if p_version is null or d.client_save_version<>p_version then
    raise exception using errcode='40001',message='team_assessment_version_conflict'; end if;
  if coalesce(jsonb_typeof(p_values),'')<>'object' or octet_length(p_values::text)>100000
    or p_notes is null or octet_length(p_notes)>20000 then
    raise exception using errcode='22023',message='team_assessment_invalid_values'; end if;
  for entry_value in select * from jsonb_each(p_values) loop
    if not app_private.coach_team_assessment_safe_value(entry_value.value) or not exists(select 1 from jsonb_array_elements(fields_value) f
      where f->>'id'=entry_value.key and app_private.coach_team_assessment_field_allowed(f,rank_value,d.created_by_user_id=auth.uid())) then
      raise exception using errcode='42501',message='team_assessment_field_not_authorised'; end if;
  end loop;
  select coalesce(jsonb_object_agg(v.key,v.value),'{}'::jsonb) into hidden_values
    from jsonb_each(coalesce(d.draft_data->'responseValues','{}'::jsonb)) v where not exists(
      select 1 from jsonb_array_elements(fields_value) f where f->>'id'=v.key
        and app_private.coach_team_assessment_field_allowed(f,rank_value,d.created_by_user_id=auth.uid()));
  select jsonb_build_object('parentShared',coalesce(jsonb_object_agg(f->>'id',(hidden_values||p_values)->(f->>'id')) filter(
    where (hidden_values||p_values) ? (f->>'id') and
      coalesce(f->>'enabled','true')='true' and coalesce(f->>'isEnabled','true')='true' and coalesce(f->>'is_enabled','true')='true' and
      (f->>'parentVisible'='true' or f->>'parent_visible'='true' or f->>'visibility'='parent_shared')
      and coalesce(f->>'staffPrivate','false')='false' and coalesce(f->>'staff_private','false')='false'
      and coalesce(f->>'visibility','')<>'staff_private'),'{}'::jsonb),
    'staffPrivate',coalesce(jsonb_object_agg(f->>'id',(hidden_values||p_values)->(f->>'id')) filter(
    where (hidden_values||p_values) ? (f->>'id') and not coalesce(
      coalesce(f->>'enabled','true')='true' and coalesce(f->>'isEnabled','true')='true' and coalesce(f->>'is_enabled','true')='true' and
      (f->>'parentVisible'='true' or f->>'parent_visible'='true' or f->>'visibility'='parent_shared')
      and coalesce(f->>'staffPrivate','false')='false' and coalesce(f->>'staff_private','false')='false'
      and coalesce(f->>'visibility','')<>'staff_private',false)),'{}'::jsonb))
    into visibility_value from jsonb_array_elements(fields_value) f where f->>'id' is not null;
  insert into app_private.coach_team_assessment_writes values(txid_current(),pg_backend_pid(),d.id);
  update public.evaluation_drafts set draft_data=draft_data||jsonb_build_object('responseValues',hidden_values||p_values,
    'visibility',visibility_value,'notes',p_notes),client_save_version=client_save_version+1,updated_at=now(),last_saved_at=now()
    where id=d.id returning * into d;
  return app_private.coach_team_assessment_project(d,fields_value,rank_value);
end;
$$;

revoke all on function app_private.coach_team_assessment_rank(uuid,uuid),
  app_private.coach_team_assessment_field_allowed(jsonb,integer,boolean),app_private.coach_team_assessment_safe_value(jsonb),
  app_private.coach_team_assessment_meta(public.evaluation_drafts),app_private.coach_team_assessment_template(public.evaluation_drafts),
  app_private.coach_team_assessment_matches(public.evaluation_drafts),
  app_private.coach_team_assessment_project(public.evaluation_drafts,jsonb,integer),
  app_private.guard_coach_team_assessment_write() from public,anon,authenticated,service_role;
revoke all on function public.coach_team_assessment_list(uuid,uuid),public.coach_team_assessment_open(uuid,uuid,uuid),
  public.coach_team_assessment_access(uuid,uuid,uuid,bigint,boolean),
  public.coach_team_assessment_save(uuid,uuid,uuid,bigint,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.coach_team_assessment_list(uuid,uuid),public.coach_team_assessment_open(uuid,uuid,uuid),
  public.coach_team_assessment_access(uuid,uuid,uuid,bigint,boolean),
  public.coach_team_assessment_save(uuid,uuid,uuid,bigint,jsonb,text) to authenticated;
