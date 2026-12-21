set local lock_timeout = '5s';

alter table public.formation_board_presets
  drop constraint formation_board_presets_game_format_check,
  add constraint formation_board_presets_game_format_check check (game_format in ('2v2', '3v3', '4v4', '5v5', '6v6', '7v7', '8v8', '9v9', '10v10', '11v11', '12v12', '13v13', '14v14', '15v15'));

alter table public.formation_boards
  drop constraint formation_boards_game_format_check,
  add constraint formation_boards_game_format_check check (game_format in ('2v2', '3v3', '4v4', '5v5', '6v6', '7v7', '8v8', '9v9', '10v10', '11v11', '12v12', '13v13', '14v14', '15v15'));

alter table public.formation_board_versions
  drop constraint formation_board_versions_game_format_check,
  add constraint formation_board_versions_game_format_check check (game_format in ('2v2', '3v3', '4v4', '5v5', '6v6', '7v7', '8v8', '9v9', '10v10', '11v11', '12v12', '13v13', '14v14', '15v15'));

alter table public.formation_board_presets
  drop constraint formation_board_presets_player_count_check,
  add constraint formation_board_presets_player_count_check
    check (player_count between 2 and 15 and game_format = player_count::text || 'v' || player_count::text);

alter table public.formation_board_versions
  drop constraint formation_board_versions_custom_slots_check,
  add constraint formation_board_versions_custom_slots_check
    check (jsonb_typeof(custom_slots) = 'array' and jsonb_array_length(custom_slots) <= 15);

insert into public.formation_board_presets (registry_version, preset_key, display_name, game_format, player_count, slots, sort_order)
values
  (1, '6v6-2-2-1', '2-2-1', '6v6', 6, '[{"id":"gk","group":"goalkeeper","x":0.5,"y":0.9},{"id":"def-1","group":"defender","x":0.3333333333333333,"y":0.68},{"id":"def-2","group":"defender","x":0.6666666666666666,"y":0.68},{"id":"mid-1","group":"midfielder","x":0.3333333333333333,"y":0.46},{"id":"mid-2","group":"midfielder","x":0.6666666666666666,"y":0.46},{"id":"forward-1","group":"forward","x":0.5,"y":0.22}]', 10),
  (1, '6v6-2-1-2', '2-1-2', '6v6', 6, '[{"id":"gk","group":"goalkeeper","x":0.5,"y":0.9},{"id":"def-1","group":"defender","x":0.3333333333333333,"y":0.68},{"id":"def-2","group":"defender","x":0.6666666666666666,"y":0.68},{"id":"mid-1","group":"midfielder","x":0.5,"y":0.46},{"id":"forward-1","group":"forward","x":0.3333333333333333,"y":0.22},{"id":"forward-2","group":"forward","x":0.6666666666666666,"y":0.22}]', 20);

insert into public.formation_board_presets (registry_version, preset_key, display_name, game_format, player_count, slots, sort_order)
select 1, n || 'v' || n || '-custom', 'Custom', n || 'v' || n, n, '[]'::jsonb, 100
from generate_series(2, 15) n where n not in (5, 7, 9, 11);

create or replace function app_private.formation_board_normalize_custom_slots(custom_slots_value jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  normalized jsonb;
begin
  if jsonb_typeof(coalesce(custom_slots_value, '[]'::jsonb)) <> 'array'
    or jsonb_array_length(coalesce(custom_slots_value, '[]'::jsonb)) > 15
    or exists (
      select 1
      from jsonb_array_elements(coalesce(custom_slots_value, '[]'::jsonb)) item
      where jsonb_typeof(item) <> 'object'
        or coalesce(item->>'id', '') !~ '^custom-([1-9]|1[0-5])$'
        or jsonb_typeof(item->'x') <> 'number'
        or jsonb_typeof(item->'y') <> 'number'
        or (item->>'x')::numeric < 0.04
        or (item->>'x')::numeric > 0.96
        or (item->>'y')::numeric < 0.04
        or (item->>'y')::numeric > 0.96
    )
    or (
      select count(*) <> count(distinct item->>'id')
      from jsonb_array_elements(coalesce(custom_slots_value, '[]'::jsonb)) item
    ) then
    raise exception using errcode = '22023', message = 'formation_board_custom_slots_invalid';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', item->>'id',
        'x', round((item->>'x')::numeric, 4),
        'y', round((item->>'y')::numeric, 4)
      ) order by ordinal
    ),
    '[]'::jsonb
  )
  into normalized
  from jsonb_array_elements(coalesce(custom_slots_value, '[]'::jsonb)) with ordinality slots(item, ordinal);

  return normalized;
end;
$$;

revoke all on function app_private.formation_board_normalize_custom_slots(jsonb) from public, anon, authenticated;
