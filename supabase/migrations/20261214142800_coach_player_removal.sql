-- Resolve the scope on the server. A change between preview and confirmation
-- must never turn a team removal into a club archive or the reverse.
create function public.coach_player_removal(
  player_id_value uuid, team_id_value uuid, scope_value text,
  expected_action text default null, request_token_value uuid default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  preview jsonb;
  club uuid;
  primary_team uuid;
  required_action text;
  result jsonb;
begin
  if auth.uid() is null or scope_value is null or scope_value not in ('team_only','team_and_future_events')
    or (expected_action is null) <> (request_token_value is null) then
    raise exception 'Check your sign-in and the player removal request.';
  end if;

  -- The existing preview enforces active membership, club, rank and staff assignment.
  preview := public.preview_player_team_removal(player_id_value, team_id_value, scope_value);
  club := (preview->>'clubId')::uuid;
  if request_token_value is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('player-archive:' || player_id_value::text, 0));
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('player-team-removal:' || player_id_value::text || ':' || team_id_value::text, 0));
    perform 1 from public.players where id = player_id_value and club_id = club for update;
    perform 1 from public.player_team_memberships where player_id = player_id_value order by id for update;
    preview := public.preview_player_team_removal(player_id_value, team_id_value, scope_value);
  end if;

  select p.team_id into primary_team from public.players p
    where p.id = player_id_value and p.club_id = club and p.status = 'active';
  if not found then raise exception 'Refresh this player before continuing.'; end if;

  if exists (select 1 from public.player_team_memberships m where m.player_id = player_id_value
      and m.club_id = club and m.status = 'active' and m.team_id <> team_id_value) then
    required_action := 'remove';
  elsif primary_team = team_id_value then
    required_action := 'archive';
  else
    raise exception 'Team membership needs review. Refresh the squad before continuing.';
  end if;
  if request_token_value is null then
    return preview || jsonb_build_object('playerAction', required_action);
  end if;
  if expected_action is distinct from required_action then
    raise exception 'Team membership changed. Close this window and review the player again.';
  end if;
  if required_action = 'archive' then
    result := public.archive_player_with_future_events(player_id_value, 'Removed from the last team in Coach mobile', request_token_value);
    if result->>'status' is distinct from 'archived' or result->>'historyPreserved' is distinct from 'true' then
      raise exception 'Archive could not be verified.';
    end if;
    return result || jsonb_build_object('playerAction', required_action, 'clubId', club, 'teamId', team_id_value);
  end if;
  result := public.remove_player_from_team(player_id_value, team_id_value, scope_value, request_token_value);
  return result || jsonb_build_object('playerAction', required_action);
end;
$$;

revoke all on function public.coach_player_removal(uuid,uuid,text,text,uuid) from public, anon;
grant execute on function public.coach_player_removal(uuid,uuid,text,text,uuid) to authenticated;
