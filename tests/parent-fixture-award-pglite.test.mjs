import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const sql = (await readFile(new URL('../supabase/migrations/20261231153900_parent_fixture_awards_and_coach_history.sql', import.meta.url), 'utf8')).split('-- Coach assessment history')[0]
const id = n => '20000000-0000-4000-8000-' + String(n).padStart(12, '0')
test('only linked parents can list and vote for fixture awards on Matchday, ordinary polls stay paid', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role authenticated; create role anon; create role service_role;
      create schema auth; create schema app_private;
      create function auth.uid() returns uuid language sql as $$ select '${id(1)}'::uuid $$;
      create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
      create table users(id uuid,email text,name text,display_name text,username text);
      create table parent_player_links(id uuid,auth_user_id uuid,club_id uuid,team_id uuid,status text,player_id uuid,email text,created_at timestamptz);
      create table polls(id uuid primary key,club_id uuid,team_id uuid,title text,description text,audience text,poll_type text,options jsonb,status text,closes_at timestamptz,allow_multiple boolean,max_choices int,allow_own_child_votes boolean,allow_vote_changes boolean,hide_votes boolean,allow_comments boolean,created_at timestamptz);
      create table match_days(id uuid,club_id uuid,team_id uuid,motm_poll_id uuid);
      create table poll_votes(id uuid default gen_random_uuid(),poll_id uuid,club_id uuid,team_id uuid,auth_user_id uuid,voter_email text,voter_name text,option_id text,parent_link_id uuid,updated_at timestamptz,unique(poll_id,voter_email,option_id));
      create table audit_logs(club_id uuid,actor_id uuid,action text,entity_type text,entity_id uuid,metadata jsonb);
      create function get_parent_portal_polls(uuid) returns void language sql as $$ select $$;
      create function can_use_plan_feature(uuid,text) returns boolean language sql as $$ select $2='matchDay' or current_setting('test.paid')='yes' $$;
      set test.paid='no';
      insert into parent_player_links values ('${id(2)}','${id(1)}','${id(3)}','${id(4)}','active','${id(5)}','test@example.invalid',now());
      insert into polls select p,'${id(3)}','${id(4)}','Player of the Match','','parents',kind,'[{"id":"a"},{"id":"b"}]','open',now()+interval '1 hour',false,1,true,false,false,false,now()
        from (values ('${id(6)}'::uuid,'awards'),('${id(7)}','awards'),('${id(8)}','general')) as t(p,kind);
      insert into match_days values ('${id(9)}','${id(3)}','${id(4)}','${id(6)}'),('${id(10)}','${id(3)}','${id(11)}','${id(7)}');
      ${sql}
      set role authenticated;
    `)
    const list = async () => (await db.query('select id,match_day_fixture_id from get_parent_portal_polls($1)', [id(2)])).rows
    const vote = (n, watched = true, option = 'a') => db.query('select submit_parent_portal_poll_vote($1,$2,$3,$4)', [id(2), id(n), option, watched])
    assert.deepEqual(await list(), [{ id: id(6), match_day_fixture_id: id(9) }])
    for (const n of [7, 8]) await assert.rejects(vote(n), /unavailable/)
    await assert.rejects(vote(6, false), /watched the match/)
    await vote(6)
    await assert.rejects(vote(6, true, 'b'), /locked/)
    await db.exec("set test.paid='yes'")
    assert.equal((await list()).length, 3)
    await vote(8)
    await db.exec("reset role; update parent_player_links set status='inactive'; set role authenticated")
    assert.deepEqual(await list(), [])
    await assert.rejects(vote(6), /unavailable/)
  } finally { await db.close() }
})
