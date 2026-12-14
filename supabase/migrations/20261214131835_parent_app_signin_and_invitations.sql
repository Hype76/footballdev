begin;

-- FP-PARENT-APP-SIGNIN-20261214. Only the service can issue or consume a proof.
-- Never persist the clear code, the app's verifier or any session credential.
create schema parent_app_private;
revoke all on schema parent_app_private from public, anon, authenticated, service_role;
grant usage on schema parent_app_private to service_role, authenticated;

-- A registered push token alone does not mean the installed version has an inbox.
alter table public.parent_mobile_push_installations add column team_inbox_seen_at timestamptz;

create table public.parent_app_signins (
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  method text not null check (method in ('browser', 'email')),
  challenge text not null check (challenge ~ '^[0-9a-f]{64}$'),
  email_digest text not null check (email_digest ~ '^[0-9a-f]{64}$'),
  code_digest text not null check (code_digest ~ '^[0-9a-f]{64}$'),
  browser_session uuid,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  primary key (auth_user_id, method),
  unique (method, challenge),
  check ((method = 'browser') = (browser_session is not null))
);
create index parent_app_signins_expiry on public.parent_app_signins (expires_at);
alter table public.parent_app_signins enable row level security;
alter table public.parent_app_signins force row level security;
revoke all on public.parent_app_signins from public, anon, authenticated;
grant select, insert, update, delete on public.parent_app_signins to service_role;

-- Verify the current Auth address, even across clubs. A request to sign in
-- also needs live or sent Parent access and cannot replace MFA or SSO.
create function parent_app_private.account_id(p_email text, p_signin boolean, p_session uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u
  where lower(u.email) = lower(btrim(p_email))
    and u.email_confirmed_at is not null and u.deleted_at is null
    and not u.is_anonymous and (u.banned_until is null or u.banned_until <= now())
    and (p_session is null or exists (
      select 1 from auth.sessions s where s.user_id = u.id and s.id = p_session
        and (s.not_after is null or s.not_after > now())))
    and not u.is_sso_user
    and (p_signin is false or (
      not exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified')
      and exists (
        select 1 from public.parent_player_links l
        join public.players p on p.id = l.player_id and p.club_id = l.club_id
        where lower(btrim(l.email)) = lower(u.email) and l.link_type = 'parent'
          and p.archived_at is null and coalesce(p.status, 'active') <> 'archived'
          and ((l.status = 'active' and l.auth_user_id = u.id)
            or (l.status = 'pending' and (l.auth_user_id is null or l.auth_user_id = u.id)
              and l.invite_sent_at is not null and l.invite_token is not null
              and (l.expires_at is null or l.expires_at > now())))))
  )
$$;
revoke all on function parent_app_private.account_id(text,boolean,uuid) from public, anon, authenticated;
grant execute on function parent_app_private.account_id(text,boolean,uuid) to service_role;

create function public.parent_app_account_id(p_email text, p_signin boolean, p_session uuid default null)
returns uuid language sql stable security invoker set search_path = '' as $$
  select parent_app_private.account_id(p_email,p_signin,p_session)
$$;
revoke all on function public.parent_app_account_id(text,boolean,uuid) from public, anon, authenticated;
grant execute on function public.parent_app_account_id(text,boolean,uuid) to service_role;

create function public.consume_parent_app_signin(p_method text, p_challenge text, p_digest text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  proof public.parent_app_signins%rowtype;
begin
  delete from public.parent_app_signins where expires_at <= clock_timestamp();
  select * into proof from public.parent_app_signins
    where method = p_method and challenge = p_challenge for update;
  if not found or proof.expires_at <= clock_timestamp() or proof.attempts >= 5 then return null; end if;
  if proof.code_digest is distinct from p_digest then
    update public.parent_app_signins set attempts = attempts + 1
      where method = p_method and challenge = p_challenge;
    return null;
  end if;
  delete from public.parent_app_signins where method = p_method and challenge = p_challenge;
  return jsonb_build_object('userId',proof.auth_user_id,'emailDigest',proof.email_digest,'sessionId',proof.browser_session);
end;
$$;
revoke all on function public.consume_parent_app_signin(text,text,text) from public, anon, authenticated;
grant execute on function public.consume_parent_app_signin(text,text,text) to service_role;

-- The caller can view only sent invitations for their own verified address.
-- Keep the invite token in Postgres and use the same acceptance path as web.
create function parent_app_private.invitations(p_accept uuid, p_sent_at timestamptz, p_installation uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
  address text;
  invited record;
  accepted uuid;
  invitations jsonb := '[]'::jsonb;
begin
  select lower(btrim(u.email)) into address from auth.users u
    where u.id = account and u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
      and lower(btrim(u.email)) = lower(btrim(auth.jwt()->>'email'));
  if nullif(address, '') is null then raise exception 'Verify your email to view invitations.'; end if;
  if p_installation is not null and p_accept is null then
    update public.parent_mobile_push_installations set team_inbox_seen_at = now()
      where installation_id = p_installation and auth_user_id = account and enabled and status = 'active'
        and (team_inbox_seen_at is null or team_inbox_seen_at < now() - interval '1 day');
  end if;
  if p_accept is not null then
    perform 1 from public.parent_player_links l where l.id = p_accept
      and l.status = 'pending' and lower(btrim(l.email)) = address and l.link_type = 'parent'
      and l.invite_sent_at = p_sent_at for update;
    if not found then raise exception 'Invitation no longer available.'; end if;
  end if;
  for invited in
    select l.id, l.invite_token, l.invite_sent_at, p.player_name, t.name as team_name, c.name as club_name
      from public.parent_player_links l
      join public.players p on p.id = l.player_id and p.club_id = l.club_id
      join public.teams t on t.id = l.team_id and t.club_id = l.club_id
      join public.clubs c on c.id = l.club_id
      where l.link_type = 'parent' and l.status = 'pending' and lower(btrim(l.email)) = address
        and (l.auth_user_id is null or l.auth_user_id = account)
        and l.invite_sent_at is not null and l.invite_token is not null
        and (l.expires_at is null or l.expires_at > now())
        and p.archived_at is null and coalesce(p.status, 'active') <> 'archived'
        and c.archived_at is null and coalesce(c.status, 'active') = 'active'
        and exists (select 1 from public.player_team_memberships m
          where m.club_id = l.club_id and m.team_id = l.team_id and m.player_id = l.player_id
            and m.status = 'active' and m.ended_at is null)
        and (p_accept is null or (l.id = p_accept and l.invite_sent_at = p_sent_at))
      order by l.invite_sent_at desc
  loop
    if p_accept is not null then
      select a.id into accepted from public.accept_parent_player_link(invited.invite_token) a
        where a.auth_user_id = account and a.status = 'active';
      if accepted is null then raise exception 'Invitation no longer available.'; end if;
      return jsonb_build_object('acceptedId',accepted);
    end if;
    invitations := invitations || jsonb_build_object('id',invited.id,'sentAt',invited.invite_sent_at,
      'player',invited.player_name,'team',invited.team_name,'club',invited.club_name);
  end loop;
  if p_accept is not null then raise exception 'Invitation no longer available.'; end if;
  return jsonb_build_object('invitations',invitations);
end;
$$;
revoke all on function parent_app_private.invitations(uuid,timestamptz,uuid) from public, anon, service_role;
grant execute on function parent_app_private.invitations(uuid,timestamptz,uuid) to authenticated;
create function public.parent_app_invitations(p_accept uuid default null, p_sent_at timestamptz default null, p_installation uuid default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select parent_app_private.invitations(p_accept,p_sent_at,p_installation)
$$;
revoke all on function public.parent_app_invitations(uuid,timestamptz,uuid) from public, anon, service_role;
grant execute on function public.parent_app_invitations(uuid,timestamptz,uuid) to authenticated;

create index parent_app_invite_address_idx on public.parent_player_links (lower(btrim(email)))
  where link_type = 'parent' and status in ('active','pending');
commit;
