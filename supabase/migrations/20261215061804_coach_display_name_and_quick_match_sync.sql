-- The general profile editor also updates usernames and club memberships.
-- The Coach account screen is only allowed to change the signed-in staff member's display name.
create function app_private.set_own_coach_display_name(expected_user_id uuid, new_display_name text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  display_value text := btrim(coalesce(new_display_name, ''));
  saved_name text;
begin
  if actor_id is null or actor_id is distinct from expected_user_id
     or public.current_user_has_active_authority() is not true then
    raise exception using errcode = '42501', message = 'profile_update_not_permitted';
  end if;
  if char_length(display_value) not between 1 and 80 or display_value ~ '[[:cntrl:]]'
     or display_value !~ '[^[:space:]]' then
    raise exception using errcode = '22023', message = 'invalid_display_name';
  end if;
  update public.users u set display_name = display_value
    where u.id = actor_id and u.status = 'active' and u.role <> 'parent_portal'
      and lower(btrim(u.email)) <> 'demo@playerfeedback.online'
    returning u.display_name into saved_name;
  if not found then
    raise exception using errcode = '42501', message = 'profile_update_not_permitted';
  end if;
  return saved_name;
end;
$$;
revoke all on function app_private.set_own_coach_display_name(uuid,text) from public, anon, service_role;
grant execute on function app_private.set_own_coach_display_name(uuid,text) to authenticated;

create function public.set_own_coach_display_name(expected_user_id uuid, new_display_name text)
returns text
language sql security invoker set search_path = ''
as $$
  select app_private.set_own_coach_display_name(expected_user_id, new_display_name)
$$;
revoke all on function public.set_own_coach_display_name(uuid,text) from public, anon, service_role;
grant execute on function public.set_own_coach_display_name(uuid,text) to authenticated;

-- Service-only receipts commit in the same write as the score. They contain
-- batch hashes, revisions and clock anchors, never names or credentials.
alter table public.coach_quick_matches
  add column sync_receipts jsonb not null default '[]'::jsonb
  check (jsonb_typeof(sync_receipts) = 'array' and jsonb_array_length(sync_receipts) <= 32);
