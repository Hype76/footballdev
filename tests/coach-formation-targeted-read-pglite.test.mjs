import { readFile } from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'

test('targeted formation reads retain access boundaries and restrict full snapshots', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth; create schema app_private;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.actor', true), '')::uuid $$;
      create table teams (id uuid, club_id uuid, status text);
      create table users (id uuid, display_name text, name text);
      create table formation_boards (id uuid, team_id uuid, club_id uuid, created_by_profile_id uuid, linked_match_day_id uuid, created_at timestamptz, updated_at timestamptz, deleted_at timestamptz, archived_at timestamptz, title text);
      create function app_private.formation_board_team_role_rank(uuid,uuid,uuid) returns int language sql as $$ select case when $1 = '00000000-0000-0000-0000-000000000001'::uuid then 30 else 0 end $$;
      create function app_private.formation_board_is_club_admin(uuid,uuid) returns boolean language sql as $$ select false $$;
      create function app_private.formation_board_can_view(uuid,uuid) returns boolean language sql as $$ select $2 <> '00000000-0000-0000-0000-000000000099'::uuid $$;
      create function app_private.formation_board_can_edit(uuid,uuid) returns boolean language sql as $$ select true $$;
      create function app_private.formation_board_can_delete(uuid,uuid) returns boolean language sql as $$ select true $$;
      create function app_private.formation_board_payload(uuid) returns jsonb language sql as $$ select jsonb_build_object('board',to_jsonb(b),'currentVersion',jsonb_build_object('placements',jsonb_build_array('private player'))) from formation_boards b where b.id=$1 $$;
      create function app_private.formation_board_record_audit(uuid,uuid,uuid,text,uuid,jsonb) returns void language sql as $$ select $$;
      insert into teams values ('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000020','active');
      insert into users values ('00000000-0000-0000-0000-000000000001','Coach','Coach');
      insert into formation_boards select id::uuid, '00000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000020', '00000000-0000-0000-0000-000000000001', match_id::uuid, now(), now(), null, archived::timestamptz, id from (values
        ('00000000-0000-0000-0000-000000000031','00000000-0000-0000-0000-000000000040',null),
        ('00000000-0000-0000-0000-000000000032','00000000-0000-0000-0000-000000000041',null),
        ('00000000-0000-0000-0000-000000000033',null,null),
        ('00000000-0000-0000-0000-000000000034','00000000-0000-0000-0000-000000000040','2026-01-01'),
        ('00000000-0000-0000-0000-000000000035','00000000-0000-0000-0000-000000000040',null),
        ('00000000-0000-0000-0000-000000000099','00000000-0000-0000-0000-000000000040',null)) v(id,match_id,archived);
      update formation_boards set created_by_profile_id = '00000000-0000-0000-0000-000000000002' where id = '00000000-0000-0000-0000-000000000035';
      select set_config('test.actor','00000000-0000-0000-0000-000000000001',false);
    `)
    await db.exec(await readFile(new URL('../supabase/migrations/20261203104157_coach_formation_targeted_reads.sql', import.meta.url), 'utf8'))
    const call = async (mode, board = null, match = null, since = null) => (await db.query('select public.coach_formation_board_read($1,$2,$3,$4,$5) as value', ['00000000-0000-0000-0000-000000000010', mode, board, match, since])).rows[0].value
    const match = '00000000-0000-0000-0000-000000000040'
    const summaries = await call('summaries', null, match)
    assert.equal(summaries.length, 2)
    assert.ok(summaries.every(item => item.currentVersion === undefined))
    assert.equal((await call('exact', '00000000-0000-0000-0000-000000000031'))[0].currentVersion.placements[0], 'private player')
    assert.equal((await call('exact', '00000000-0000-0000-0000-000000000099')).length, 0)
    assert.equal((await call('recovery', null, match, '2020-01-01')).length, 1)
    assert.equal((await call('recovery', null, null, '2020-01-01')).length, 1)
    await assert.rejects(call(null), /formation_board_invalid_read/)
    await db.exec("select set_config('test.actor','00000000-0000-0000-0000-000000000002',false)")
    await assert.rejects(call('summaries', null, match), /formation_board_forbidden/)
  } finally { await db.close() }
})
