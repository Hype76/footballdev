-- Match Day can submit a lineup independently of a saved Formation Board.
alter table public.match_day_starting_squads
  alter column board_id drop not null,
  alter column board_version_id drop not null,
  drop constraint match_day_starting_squads_board_id_fkey,
  drop constraint match_day_starting_squads_board_version_id_fkey,
  add foreign key (board_id) references public.formation_boards(id) on delete set null,
  add foreign key (board_version_id) references public.formation_board_versions(id) on delete set null;

create or replace function public.save_match_day_starting_lineup(
  target_match_day_id uuid,
  starting_player_ids uuid[],
  expected_submitted_at timestamptz
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  fixture public.match_days%rowtype;
  previous public.match_day_starting_squads%rowtype;
  saved public.match_day_starting_squads%rowtype;
begin
  select * into fixture
  from public.match_days
  where id = target_match_day_id and deleted_at is null for update;

  if auth.uid() is null or public.can_manage_match_day(fixture.team_id) is not true
    or public.can_use_plan_feature(fixture.club_id, 'matchDay') is not true then
    raise exception using errcode = '42501', message = 'starting_squad_match_forbidden';
  end if;
  if fixture.status in ('cancelled', 'postponed') then
    raise exception using errcode = '22023', message = 'starting_squad_match_invalid';
  end if;
  if coalesce(cardinality(starting_player_ids), 0) not between 1 and 11
    or (select count(distinct player_id) from unnest(starting_player_ids) as starters(player_id))
       <> cardinality(starting_player_ids) then
    raise exception using errcode = '22023', message = 'starting_squad_selection_invalid';
  end if;

  select * into previous from public.match_day_starting_squads where match_day_id = fixture.id;
  if previous.submitted_at is distinct from expected_submitted_at then
    raise exception using errcode = '40001', message = 'starting_squad_lineup_changed';
  end if;

  if exists (
    select 1 from unnest(starting_player_ids) as starters(player_id)
    where not exists (
      select 1 from public.players player
      where player.id = starters.player_id and player.club_id = fixture.club_id
        and (
          (player.team_id = fixture.team_id and player.archived_at is null and coalesce(player.status, 'active') <> 'archived')
          or player.id = any(previous.player_ids)
          or exists (
            select 1 from public.match_day_player_squad_decisions decision
            where decision.match_day_id = fixture.id and decision.player_id = player.id and decision.status = 'selected'
          )
          or exists (
            select 1 from public.match_day_events event
            where event.match_day_id = fixture.id
              and event.voided_at is null and coalesce(event.event_status, 'active') in ('active', 'corrected')
              and (
                (event.team_side = 'club' and not coalesce(event.is_own_goal, false)
                  and (event.scorer_player_id = player.id or event.assist_player_id = player.id))
                or (event.team_side = 'opponent' and event.event_type = 'goal' and event.is_own_goal
                  and event.scorer_player_id = player.id)
              )
          )
        )
    )
  ) then
    raise exception using errcode = '42501', message = 'starting_squad_player_forbidden';
  end if;

  insert into public.match_day_starting_squads
    (match_day_id, club_id, team_id, player_ids, submitted_by, submitted_at)
  values (fixture.id, fixture.club_id, fixture.team_id, starting_player_ids, auth.uid(), clock_timestamp())
  on conflict (match_day_id) do update set
    board_id = null, board_version_id = null, player_ids = excluded.player_ids,
    submitted_by = excluded.submitted_by, submitted_at = excluded.submitted_at
  returning * into saved;
  return jsonb_build_object('player_ids', saved.player_ids, 'submitted_at', saved.submitted_at);
end;
$$;

revoke all on function public.save_match_day_starting_lineup(uuid, uuid[], timestamptz) from public, anon, service_role;
grant execute on function public.save_match_day_starting_lineup(uuid, uuid[], timestamptz) to authenticated;
