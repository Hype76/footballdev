create or replace function public.list_formation_boards(
  target_team_id uuid,
  include_archived boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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

  select coalesce(jsonb_agg(
    app_private.formation_board_payload(board.id)
      || jsonb_build_object('createdByName', coalesce(nullif(btrim(creator.display_name), ''), nullif(btrim(creator.name), ''), ''))
    order by board.updated_at desc
  ), '[]'::jsonb)
  into result_value
  from public.formation_boards board
  left join public.users creator on creator.id = board.created_by_profile_id
  where board.team_id = target_team.id
    and board.club_id = target_team.club_id
    and board.deleted_at is null
    and (include_archived or board.archived_at is null)
    and app_private.formation_board_can_view(actor_id, board.id);
  perform app_private.formation_board_record_audit(actor_id, target_team.club_id, target_team.id, 'formation_board_listed', target_team.id, jsonb_build_object('includeArchived', include_archived, 'resultCount', jsonb_array_length(result_value)));
  return result_value;
end;
$$;
