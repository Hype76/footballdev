alter table public.mobile_notification_preferences add column invite_replies boolean not null default false;

create or replace function public.set_mobile_notification_preference(app_value text, key_value text, value_json jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  saved public.mobile_notification_preferences;
begin
  if actor is null then raise exception 'Sign in before changing notifications'; end if;
  if app_value is null or app_value not in ('coach','parent') then raise exception 'Invalid app'; end if;
  if key_value is null or (key_value not in ('gameDay','invites','chats','resources','development') and not (app_value = 'coach' and key_value = 'invite_replies')) then raise exception 'Invalid notification category'; end if;
  if value_json is null then raise exception 'Invalid notification choice'; end if;
  if key_value = 'gameDay' then
    if jsonb_typeof(value_json) <> 'string' or value_json #>> '{}' not in ('off','scores_cards','full') then raise exception 'Invalid Game Day choice'; end if;
  elsif jsonb_typeof(value_json) <> 'boolean' then raise exception 'Invalid notification switch'; end if;

  insert into public.mobile_notification_preferences(auth_user_id, app) values(actor, app_value)
  on conflict (auth_user_id, app) do nothing;
  update public.mobile_notification_preferences set
    game_day = case when key_value = 'gameDay' then value_json #>> '{}' else game_day end,
    invite_replies = case when key_value = 'invite_replies' then (value_json #>> '{}')::boolean else invite_replies end,
    invites = case when key_value = 'invites' then (value_json #>> '{}')::boolean else invites end,
    chats = case when key_value = 'chats' then (value_json #>> '{}')::boolean else chats end,
    development = case when key_value = 'development' then (value_json #>> '{}')::boolean else development end,
    resources = case when key_value = 'resources' then (value_json #>> '{}')::boolean else resources end,
    updated_at = now()
  where auth_user_id = actor and app = app_value returning * into saved;
  return jsonb_build_object('gameDay',saved.game_day,'invites',saved.invites,'chats',saved.chats,'resources',saved.resources,'development',saved.development,'invite_replies',saved.invite_replies);
end;
$$;
revoke all on function public.set_mobile_notification_preference(text,text,jsonb) from public, anon;
grant execute on function public.set_mobile_notification_preference(text,text,jsonb) to authenticated;

-- Only the notification worker has access. Coalesce rapid changes on the
-- same reply and keep identifiers only, never the player's name or notes.
create table public.coach_invite_reply_queue (
  id uuid primary key default gen_random_uuid(),
  installation_id uuid not null,
  auth_user_id uuid not null,
  club_id uuid not null,
  team_id uuid not null,
  kind text not null check (kind in ('match','training')),
  response_id uuid not null,
  answer text not null check (answer in ('available','unavailable')),
  created_at timestamptz not null default now(),
  ready_at timestamptz not null default now(),
  unique (kind,response_id,installation_id)
);
alter table public.coach_invite_reply_queue enable row level security;
revoke all on public.coach_invite_reply_queue from public,anon,authenticated;
grant select,update,delete on public.coach_invite_reply_queue to service_role;
create index coach_invite_reply_due on public.coach_invite_reply_queue(ready_at);

create function public.queue_coach_invite_reply() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  source_kind text := case when tg_table_name = 'match_day_player_availability' then 'match' else 'training' end;
begin
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then return new; end if;
  delete from public.coach_invite_reply_queue where kind = source_kind and response_id = new.id;
  if new.status not in ('available','unavailable') then return new; end if;
  if source_kind = 'match' then
    if new.selected_by_request_id is null and new.selected_by_parent_link_id is null then return new; end if;
  elsif coalesce(new.response_source,'') not in ('parent','adult_player') then return new;
  end if;

  insert into public.coach_invite_reply_queue(installation_id,auth_user_id,club_id,team_id,kind,response_id,answer)
  select distinct d.installation_id,d.auth_user_id,new.club_id,new.team_id,source_kind,new.id,new.status
  from public.team_staff s
  join public.coach_mobile_push_installations d on d.user_profile_id=s.user_id
  join public.mobile_notification_preferences p on p.auth_user_id=d.auth_user_id and p.app='coach' and p.invite_replies
  where s.team_id=new.team_id and s.role_rank>=20 and d.status='active' and d.enabled and d.detail_level <> 'off'
    and d.auth_user_id is distinct from auth.uid();
  return new;
exception when others then
  raise warning 'Invite reply queue error %',sqlstate;
  return new;
end;
$$;
revoke all on function public.queue_coach_invite_reply() from public,anon,authenticated;
create trigger coach_match_invite_reply after insert or update of status on public.match_day_player_availability
  for each row execute function public.queue_coach_invite_reply();
create trigger coach_training_invite_reply after insert or update of status on public.training_availability_responses
  for each row execute function public.queue_coach_invite_reply();
