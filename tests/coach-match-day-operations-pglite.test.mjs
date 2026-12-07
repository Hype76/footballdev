import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const prefix = '51000000-0000-4000-8000-0000000000'
const id = value => prefix + String(value).padStart(2, '0')
const migration = new URL('../supabase/migrations/20261207150700_coach_match_day_operations.sql', import.meta.url)

test('Coach reset authorises only the current team and preserves every match that has any event', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema private;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select '${id(1)}'::uuid $$;
      create function public.current_user_role() returns text language sql stable as $$ select current_setting('app.actor', true) $$;
      create function public.can_manage_match_day(uuid) returns boolean language sql stable as $$ select $1 = '${id(2)}'::uuid $$;
      create function public.can_use_plan_feature(uuid,text) returns boolean language sql stable as $$
        select $2 <> 'parentPortal' or current_setting('app.parent_plan', true) is distinct from 'off'
      $$;
      create table auth.users(id uuid primary key, banned_until timestamptz);
      create table public.users(id uuid primary key, name text, email text, status text, role text, club_id uuid);
      create table public.clubs(id uuid primary key, timezone_name text);
      create table public.match_days(
        id uuid primary key, team_id uuid, club_id uuid, status text, current_match_phase text,
        timer_status text, timer_started_at timestamptz, phase_started_at timestamptz,
        timer_paused_at timestamptz, timer_elapsed_seconds integer, full_time_resume_status text,
        updated_at timestamptz, deleted_at timestamptz, concluded_at timestamptz,
        home_score integer, away_score integer, request_scorer boolean,
        match_date date, kickoff_time time, kickoff_time_tbc boolean
      );
      create table public.match_day_events(match_day_id uuid, event_status text);
      create table public.match_day_shootout_kicks(match_day_id uuid);
      create table public.match_day_event_log(club_id uuid, team_id uuid, match_day_id uuid,
        actor_user_id uuid, actor_display_name text, actor_role text, event_type text, event_label text,
        previous_value jsonb, new_value jsonb, metadata jsonb);
      create table public.match_day_role_assignments(id uuid primary key, match_day_id uuid, role text,
        club_id uuid, team_id uuid, parent_link_id uuid, auth_user_id uuid);
      create table public.parent_player_links(id uuid primary key, auth_user_id uuid, club_id uuid, team_id uuid, status text, player_id uuid);
      create table public.players(id uuid primary key, club_id uuid, team_id uuid, archived_at timestamptz, status text);
      insert into public.users values ('${id(1)}','Sample Coach',null,'active','coach','${id(3)}');
      insert into public.users values ('${id(7)}','Sample Parent',null,'active','parent_portal','${id(3)}');
      insert into auth.users values ('${id(7)}',null);
      insert into public.clubs values ('${id(3)}','Europe/London');
      insert into public.match_days(id, team_id, club_id, status, current_match_phase, timer_status, timer_started_at, phase_started_at,
        timer_elapsed_seconds, updated_at, home_score, away_score, request_scorer, match_date, kickoff_time, kickoff_time_tbc)
      values ('${id(4)}','${id(2)}','${id(3)}','live','first_half','running',now(),now(),12,'2026-12-07 12:00Z',0,0,true,'2026-12-07','12:30',false);
    `)
    await db.exec(await readFile(migration, 'utf8'))
    const reset = (team = id(2), updated = '2026-12-07 12:00Z') =>
      db.query('select public.reset_coach_match_day_start($1,$2,$3) result', [id(4), team, updated])

    await db.exec("set app.actor='parent_portal'")
    await assert.rejects(reset(), /authorised Coach/)
    await db.exec("set app.actor='coach'")
    await assert.rejects(reset(id(9)), /authorised Coach/)
    await assert.rejects(reset(id(2), '2026-12-07 11:00Z'), /match changed/)
    await db.query("insert into public.match_day_events values ($1,'voided')", [id(4)])
    await assert.rejects(reset(), /before any match events/)
    await db.exec('delete from public.match_day_events')
    await db.query("update public.match_days set home_score=1 where id=$1", [id(4)])
    await assert.rejects(reset(), /before any match events/)
    await db.query("update public.match_days set home_score=0 where id=$1", [id(4)])
    assert.equal((await reset()).rows[0].result.status, 'scorer_request')
    const fixture = (await db.query('select * from public.match_days where id=$1',[id(4)])).rows[0]
    assert.deepEqual([fixture.current_match_phase,fixture.timer_status,fixture.timer_elapsed_seconds,fixture.timer_started_at], ['pre_match','not_started',0,null])
    assert.equal((await db.query('select metadata from public.match_day_event_log')).rows[0].metadata.action,'reset_start')

    await db.query("insert into public.players(id,club_id,team_id,status) values ($1,$2,$3,'active')", [id(5),id(3),id(2)])
    await db.query("insert into public.parent_player_links values ($1,$2,$3,$4,'active',$5)", [id(6),id(7),id(3),id(2),id(5)])
    await db.query("insert into public.match_day_role_assignments values ($1,$2,'scorer',$3,$4,$5,$6)", [id(8),id(4),id(3),id(2),id(6),id(7)])
    const due = at => db.query('select * from private.due_match_day_scorer_kickoffs($1)', [at])
    assert.equal((await due('2026-12-07 12:14:59Z')).rows.length,0)
    assert.equal((await due('2026-12-07 12:15Z')).rows[0].parent_link_id,id(6))
    assert.equal((await due('2026-12-07 12:30Z')).rows.length,0)
    await db.exec("update public.match_days set match_date='2026-07-15'")
    assert.equal((await due('2026-07-15 11:15Z')).rows.length,1,'British Summer Time')
    await db.exec("update public.match_days set match_date=(now() at time zone 'Europe/London' + interval '10 minutes')::date, kickoff_time=(now() at time zone 'Europe/London' + interval '10 minutes')::time")
    const claim = lease => db.query('select id,attempts from public.claim_match_day_scorer_kickoff_deliveries($1)',[lease])
    const current = (delivery, lease) => db.query('select public.get_current_scorer_kickoff_fixture($1,$2) fixture',[delivery,lease])
    const [delivery] = (await claim(id(9))).rows
    assert.equal(delivery.attempts,1)
    assert.equal((await claim(id(10))).rows.length,0)
    assert.equal((await current(delivery.id,id(9))).rows[0].fixture.id,id(4))
    await db.exec("update public.match_days set kickoff_time_tbc=true")
    assert.equal((await current(delivery.id,id(9))).rows[0].fixture,null)
    await db.exec("update public.match_days set kickoff_time_tbc=false,status='live'")
    assert.equal((await current(delivery.id,id(9))).rows[0].fixture,null)
    await db.exec("update public.match_days set status='cancelled'")
    assert.equal((await current(delivery.id,id(9))).rows[0].fixture,null)
    await db.exec("update public.match_days set status='scheduled'")
    await db.exec("set app.parent_plan='off'")
    assert.equal((await current(delivery.id,id(9))).rows[0].fixture,null)
    await db.exec("set app.parent_plan='on'")
    await db.query("update public.users set status='suspended' where id=$1", [id(7)])
    assert.equal((await current(delivery.id,id(9))).rows[0].fixture,null)
    await db.query("update public.users set status='active' where id=$1", [id(7)])
    await db.query("update auth.users set banned_until=now() + interval '1 hour' where id=$1", [id(7)])
    assert.equal((await current(delivery.id,id(9))).rows[0].fixture,null)
    await db.query("update auth.users set banned_until=null where id=$1", [id(7)])
    await db.exec("update public.parent_player_links set status='revoked'")
    assert.equal((await current(delivery.id,id(9))).rows[0].fixture,null)
    assert.equal((await db.query("select has_function_privilege('authenticated','public.claim_match_day_scorer_kickoff_deliveries(uuid)','EXECUTE') allowed")).rows[0].allowed,false)
  } finally {
    await db.close()
  }
})

test('kick-off delivery targets only the current scorer, checkpoints accepted targets and skips invalidated fixtures', async () => {
  const { processScorerKickoffReminders } = await import('../netlify/functions/lib/_scorer-kickoff-reminders.js')
  const calls = []
  const deliveries = []
  const updates = []
  const fixture = { id: 'fixture', club_id: 'club', team_id: 'team', opponent: 'Visiting team' }
  const row = (id, parent) => ({ id, parent_link_id: parent, kickoff_at: new Date(Date.now() + 600000).toISOString(), delivered_targets: { 'mobile:accepted': true } })
  const client = {
    async rpc(name, args) {
      calls.push([name, args])
      if (name === 'claim_match_day_scorer_kickoff_deliveries') return { data: [row('current', 'scorer-only'), row('stale', 'replaced'), row('retry', 'different-scorer')] }
      if (name === 'get_current_scorer_kickoff_fixture') return { data: args.delivery_id_value === 'stale' ? null : fixture }
      return { data: null }
    },
    from() {
      return { update: value => ({ eq: (_column, id) => ({ eq: (_lease, leaseId) => {
        updates.push([id, leaseId, value.state])
        return { error: null }
      } }) }) }
    },
  }
  const result = await processScorerKickoffReminders({ client, leaseId: 'run', async deliver(payload) {
    deliveries.push(payload)
    assert.equal(payload.checkpoint.has('mobile:accepted'), true)
    await payload.checkpoint.save('web:accepted')
    return { mobileFailed: payload.notificationId === 'retry' ? 1 : 0, webFailed: 0 }
  } })
  assert.deepEqual(result, { sent: 1, skipped: 1, retry: 1 })
  assert.deepEqual(deliveries.map(payload => payload.targetParentLinkIds), [['scorer-only'], ['different-scorer']])
  assert.equal(deliveries[0].notificationCopy.notificationType,'scorer_kickoff_reminder')
  assert.ok(deliveries[0].notificationCopy.ttl <= 900)
  assert.equal(updates.some(([id, lease, status]) => id === 'current' && lease === 'run' && status === 'sent'), true)
  assert.equal(updates.some(([id, , status]) => id === 'stale' && status === 'skipped'), true)
  assert.equal(updates.some(([id]) => id === 'retry'), false)
  assert.equal(calls.filter(([name]) => name === 'checkpoint_match_day_scorer_kickoff').length,2)
})
