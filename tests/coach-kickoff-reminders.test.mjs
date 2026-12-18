import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { processCoachKickoffs } from '../netlify/functions/process-coach-kickoff-reminders.mjs'
import { allowsMobileNotification } from '../apps/mobile-core/src/notificationCategories.js'

const id = n => '61000000-0000-4000-8000-' + String(n).padStart(12,'0')

test('only assigned, active Coach devices qualify within 30 minutes, without a scorer', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema private; create schema auth;
      create function public.can_use_plan_feature(uuid,text) returns boolean language sql as $$select $2='matchDay'$$;
      create table auth.users(id uuid primary key,banned_until timestamptz);
      create table users(id uuid primary key,status text,role text);
      create table clubs(id uuid primary key,status text,timezone_name text);
      create table teams(id uuid primary key,club_id uuid,status text,archived_at timestamptz);
      create table team_staff(team_id uuid,user_id uuid,role_rank int);
      create table user_club_memberships(auth_user_id uuid,club_id uuid,role text,role_rank int);
      create table mobile_notification_preferences(auth_user_id uuid,app text,invites boolean);
      create table coach_mobile_push_installations(installation_id uuid primary key,auth_user_id uuid,user_profile_id uuid,
        status text,enabled boolean,detail_level text,expo_push_token text,platform text);
      create table match_days(id uuid primary key,club_id uuid,team_id uuid,match_date date,kickoff_time time,opponent text,
        kickoff_time_tbc boolean,deleted_at timestamptz,concluded_at timestamptz,status text,timer_status text,timer_started_at timestamptz);
      insert into clubs values ('${id(1)}','active','Europe/London');
      insert into teams values ('${id(2)}','${id(1)}','active',null);
      insert into match_days select '${id(3)}','${id(1)}','${id(2)}',k::date,k::time,'Visitors',false,null,null,'scheduled','not_started',null
        from (select (now()+interval '29 minutes') at time zone 'Europe/London' k) q;
      ${[4,5,6,7].map(n=>`
        insert into auth.users values ('${id(n)}',null);
        insert into users values ('${id(n)}','active','coach');
        insert into user_club_memberships values ('${id(n)}','${id(1)}','coach',30);
        insert into team_staff values ('${id(n===6?9:2)}','${id(n)}',${n===5?20:30});
        insert into coach_mobile_push_installations values ('${id(n+10)}','${id(n)}','${id(n)}','active',true,'minimal','token${n}','ios');
      `).join('')}
      insert into mobile_notification_preferences values ('${id(7)}','coach',false);
    `)
    await db.exec(await readFile(new URL('../supabase/migrations/20261218151500_coach_fixture_reminders_and_postponement.sql',import.meta.url),'utf8'))
    await db.exec("update match_days set postponement_reason=repeat('a',240)")
    await assert.rejects(db.exec("update match_days set postponement_reason=repeat('x',241)"),/check constraint/)
    await db.exec('update match_days set postponement_reason=null')
    const rows = async sql => (await db.query(sql)).rows
    const due = minutes => rows(`select * from match_days m cross join lateral private.due_coach_kickoffs(
      ((m.match_date+m.kickoff_time) at time zone 'Europe/London')-interval '${minutes} minutes') d`)
    assert.equal((await due(31)).length,0)
    assert.equal((await due(30)).length,2)
    assert.equal((await due(0)).length,0)
    for (const change of ["status='cancelled'", "status='postponed'", "timer_started_at=now()", "kickoff_time_tbc=true", "deleted_at=now()", "concluded_at=now()"]) {
      await db.exec('begin; update match_days set '+change)
      assert.equal((await due(20)).length,0)
      await db.exec('rollback')
    }
    await db.exec('set role authenticated')
    await assert.rejects(rows('select * from public.claim_coach_kickoffs(gen_random_uuid())'),/permission denied/)
    await db.exec('reset role; set role service_role')
    const claim = () => rows('select * from public.claim_coach_kickoffs(gen_random_uuid())')
    const jobs = await claim()
    assert.deepEqual(jobs.map(j=>j.auth_user_id).sort(),[id(4),id(5)])
    assert.deepEqual(await claim(),[])
    const current = async job => (await rows(`select public.current_coach_kickoff('${job.id}','${job.lease_id}') as device`))[0].device
    assert.ok((await current(jobs[0])).token)
    await db.exec("reset role; update match_days set status='postponed'")
    assert.equal(await current(jobs[0]),null)
    await db.exec(`update match_days set status='scheduled'; delete from team_staff where user_id='${jobs[1].auth_user_id}'`)
    assert.equal(await current(jobs[1]),null)
    await db.exec("update coach_kickoff_deliveries set leased_until=now()-interval '1 minute'")
    const [retry] = await claim()
    assert.equal(retry.attempts,2)
    assert.equal(await current(jobs[0]),null)
    await db.exec("set role service_role; update coach_kickoff_deliveries set state='sent'")
    assert.deepEqual(await claim(),[])
  } finally { await db.close() }
})

test('Coach push uses Matchday, respects minimal details, stops at kick-off and isolates retries', async () => {
  const sent = [], states = []
  const client = {
    async rpc(name,args) {
      if (name==='claim_coach_kickoffs') return { data: [1,2,3,4,5].map(n=>({
        id:n, auth_user_id:'coach'+n, team_id:'team', match_day_id:'match', lease_id:args.lease_value,
        kickoff_at:new Date(Date.now()+(n===3?-1:1799000)).toISOString(),
      })) }
      return { data:args.job_value===4?null:{ token:'token'+args.job_value, detail:args.job_value===1?'minimal':'detailed',
        platform:'android', opponent:'Visitors', time:'10:00' } }
    },
    from(){return {update(value){states.push(value.state);return {eq(){return this}}}}}
  }
  const summary = await processCoachKickoffs(client,async ([message],opts)=>{
    sent.push([message,opts.expectedAuthUserId])
    return message.to==='token5'?{failed:1}:{sent:1}
  })
  assert.deepEqual(summary,{sent:2,skipped:2,retry:1})
  assert.equal(states.length,4)
  assert.equal(sent[0][1],'coach1')
  assert.doesNotMatch(sent[0][0].body,/Visitors/)
  assert.match(sent[1][0].body,/Visitors.*10:00/)
  const {data,ttl}=sent[0][0]
  assert.ok(ttl>900 && ttl<=1800)
  assert.equal(data.route,'matchday')
  assert.equal(data.targetId,'match')
  assert.equal(allowsMobileNotification({invites:false},data),false)
  assert.equal(allowsMobileNotification({},data),true)
})
