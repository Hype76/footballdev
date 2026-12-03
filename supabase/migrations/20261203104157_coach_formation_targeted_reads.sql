-- Lists contain metadata only. Full snapshots are limited to the selected board
-- or to the actor's recent candidates when recovering an interrupted create.
create or replace function public.coach_formation_board_read(
  target_team_id uuid,
  read_mode text,
  target_board_id uuid default null,
  target_match_id uuid default null,
  created_since timestamptz default null
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor_id uuid := auth.uid();
  target_team public.teams%rowtype;
  result_value jsonb;
begin
  if actor_id is null then
    raise exception using errcode = '28000', message = 'formation_board_auth_required';
  end if;
  select * into target_team from public.teams where id = target_team_id and status = 'active';
  if not found then
    raise exception using errcode = 'P0002', message = 'formation_board_team_not_found';
  end if;
  if app_private.formation_board_team_role_rank(actor_id, target_team.id, target_team.club_id) < 20
    and not app_private.formation_board_is_club_admin(actor_id, target_team.club_id) then
    raise exception using errcode = '42501', message = 'formation_board_forbidden';
  end if;
  if read_mode is null or read_mode not in ('summaries', 'exact', 'recovery')
    or (read_mode = 'exact' and target_board_id is null)
    or (read_mode = 'recovery' and created_since is null) then
    raise exception using errcode = '22023', message = 'formation_board_invalid_read';
  end if;
  select coalesce(jsonb_agg(
    case when read_mode = 'summaries' then
      jsonb_build_object('board', to_jsonb(board), 'isLocked', false,
        'canEdit', app_private.formation_board_can_edit(actor_id, board.id),
        'canDelete', app_private.formation_board_can_delete(actor_id, board.id))
      else app_private.formation_board_payload(board.id) end
    || jsonb_build_object('createdByName', coalesce(nullif(btrim(creator.display_name), ''), nullif(btrim(creator.name), ''), ''))
    order by board.updated_at desc
  ), '[]'::jsonb) into result_value
  from public.formation_boards board
  left join public.users creator on creator.id = board.created_by_profile_id
  where board.team_id = target_team.id and board.club_id = target_team.club_id
    and board.deleted_at is null and board.archived_at is null
    and app_private.formation_board_can_view(actor_id, board.id)
    and (read_mode <> 'exact' or board.id = target_board_id)
    and (read_mode = 'exact' or board.linked_match_day_id is not distinct from target_match_id)
    and (read_mode <> 'recovery' or (board.created_by_profile_id = actor_id and board.created_at >= created_since));
  perform app_private.formation_board_record_audit(actor_id, target_team.club_id, target_team.id, 'formation_board_listed', target_team.id,
    jsonb_build_object('readMode', read_mode, 'resultCount', jsonb_array_length(result_value)));
  return result_value;
end;
$$;
revoke all on function public.coach_formation_board_read(uuid, text, uuid, uuid, timestamptz) from public, anon;
grant execute on function public.coach_formation_board_read(uuid, text, uuid, uuid, timestamptz) to authenticated;
