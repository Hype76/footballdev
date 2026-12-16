import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {PGlite} from '@electric-sql/pglite'
import {serveSocialTest,purgeSocialTests} from '../netlify/functions/lib/_social-test-window.js'

test('disposable social samples are write-only to the server and cannot outlive enrolment',async()=>{
  const db=new PGlite()
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);')
    await db.exec(`
      create schema app_private;
      create schema cron;
      create table cron.job(jobid bigint primary key,jobname text unique,schedule text,command text);
      create function cron.schedule(text,text,text) returns void language sql as $$
        insert into cron.job values(1,$1,$2,$3) on conflict(jobname) do update set schedule=$2,command=$3;
      $$;
      create function cron.unschedule(bigint) returns void language sql as $$delete from cron.job where jobid=$1;$$;
    `)
    await db.exec(await readFile('supabase/migrations/20261215164237_private_coach_social_test_window.sql','utf8'))
    const id=randomUUID(), other=randomUUID()
    await db.query('insert into auth.users values ($1),($2)',[id,other])
    const insert="insert into coach_social_test_windows(tester_id,expires_at) values ($1,date_trunc('day',now())+interval '6 days')"
    await assert.rejects(db.query(insert.replace('6 days','8 days'),[id]),/check constraint/)
    await assert.rejects(db.query("insert into coach_social_test_windows values($1,date_trunc('day',now()),date_trunc('day',now())+interval '7 days')",[id]),/check constraint/)
    await db.query(insert,[id])
    await assert.rejects(db.query(insert,[other]),/unique constraint/)
    await db.exec(await readFile('supabase/migrations/20261216105900_coach_social_multiple_test_accounts.sql','utf8'))
    await db.query(insert,[other])
    await assert.rejects(db.query(insert,[id]),/unique constraint/)
    assert.equal((await db.query('select count(*)::int as n from cron.job')).rows[0].n,1)
    await db.query('delete from coach_social_test_windows where tester_id=$1',[other])
    const scheduled=(await db.query('select schedule,command from cron.job')).rows[0]
    assert.equal(scheduled.schedule,'0 * * * *')
    assert.equal(scheduled.command,'select app_private.expire_coach_social_test()')
    await db.query(scheduled.command)
    assert.equal((await db.query('select * from coach_social_test_windows')).rows.length,1)
    const sql="insert into coach_social_test_samples(tester_id,expires_at,kind,action,comments,model_request,shown_draft,outcome) values ($1,date_trunc('day',now())+interval '6 days','fixture','generate','  notes  ','{}','Test draft.','ready')"
    for (const role of ['anon','authenticated','service_role']){
      await db.exec('set role '+role)
      await assert.rejects(db.query('select * from app_private.active_coach_social_test_samples'),/permission denied/)
      for (const table of ['coach_social_test_samples','coach_social_test_windows']) {
        await assert.rejects(db.query('select * from '+table),/permission denied/)
        await assert.rejects(db.query('update '+table+' set tester_id=$1',[other]),/permission denied/)
      }
      await assert.rejects(db.query(insert,[other]),/permission denied/)
      if (role==='service_role'){
        assert.equal((await db.query('select expires_at from coach_social_test_windows where tester_id=$1',[id])).rows.length,1)
        await assert.rejects(db.query(sql,[other]),/foreign key/)
        await assert.rejects(db.query(sql.replace('6 days','0 days'),[id]),/check constraint/)
        await db.query(sql,[id])
      } else await assert.rejects(db.query(sql,[id]),/permission denied/)
      await db.exec('reset role')
    }
    assert.equal((await db.query('select comments from app_private.active_coach_social_test_samples')).rows[0].comments,'  notes  ')
    const {rows:[definition]}=await db.query("select pg_get_viewdef('app_private.active_coach_social_test_samples'::regclass) as body")
    assert.match(definition.body,/expires_at > clock_timestamp\(\)/)
    const cleanup={from:table=>({delete:()=>({lte:async(col,now)=>{
      assert.equal(table,'coach_social_test_windows')
      assert.equal(col,'expires_at')
      return {count:(await db.query('delete from coach_social_test_windows where expires_at<=$1',[now])).affectedRows}
    }})})}
    await db.exec('set role service_role')
    assert.equal(await purgeSocialTests(cleanup,new Date().toISOString()),0)
    assert.equal(await purgeSocialTests(cleanup,new Date(Date.now()+7*86400000).toISOString()),1)
    await db.exec('reset role')
    assert.deepEqual((await db.query('select * from coach_social_test_samples')).rows,[])
    await db.query(insert,[id])
    await db.query(sql,[id])
    await db.query(insert,[other])
    await db.query(sql,[other])
    assert.equal((await db.query('select count(*)::int as n from app_private.active_coach_social_test_samples')).rows[0].n,2)
    await db.query('delete from coach_social_test_windows where tester_id=$1',[id])
    await db.query(scheduled.command)
    assert.equal((await db.query('select tester_id from coach_social_test_samples')).rows[0].tester_id,other)
    assert.equal((await db.query('select * from cron.job')).rows.length,1)
    await db.query('delete from coach_social_test_windows where tester_id=$1',[other])
    await assert.rejects(db.query(sql,[id]),/foreign key/)
    assert.deepEqual((await db.query('select * from coach_social_test_samples')).rows,[])
    await db.query(scheduled.command)
    assert.equal((await db.query('select * from cron.job')).rows.length,0)
    await db.query("insert into coach_social_test_windows values($1, date_trunc('day',now())-interval '1 day',date_trunc('day',now()))",[id])
    await db.query(scheduled.command)
    assert.equal((await db.query('select * from coach_social_test_windows')).rows.length,0)
    assert.equal((await db.query('select * from cron.job')).rows.length,0)
  } finally { await db.close() }
})

for(const kind of ['fixture','quick']){
  test(kind+' uses verified identity and the displayed test window only, without recording passive reads or sharing',async()=>{
    const id=randomUUID(),other=randomUUID(),records=[]
    const comments='  The midfield worked hard.\nWe used the wings.  '
    let until=new Date(Date.now()+100000).toISOString()
    let fail=false,hidden=false
    const db={from(table){
      if(table==='coach_social_test_samples') return {insert:async value=>{
        if(fail)throw new Error('do not log details')
        records.push(value)
        return {}
      }}
      assert.equal(table,'coach_social_test_windows')
      let eligible
      return {select(){return this},eq(key,value){assert.equal(key,'tester_id');eligible=value===id;return this},
        gt(key,time){assert.equal(key,'expires_at');eligible=eligible&&time<until;return this},
        maybeSingle(){return {data:eligible?{expires_at:until}:null}}}
    }}
    const user=who=>kind==='fixture'?{id:who,authUserId:other}:{authUserId:who,id:other}
    const serve=async(db,usr,input,config)=>{
      config.trace?.request({model:'gpt-6.1-terra',messages:[{content:'Test facts'}]})
      config.trace?.answer('Model output','stop')
      return {text:'Current.',status:'ready',policy:{mode:hidden?'hidden':'first'},suggestion:{text:'Shown to coach.'}}
    }
    const run=(who,action,extra={})=>serveSocialTest(db,user(who),{comments,action,tester_id:id,testPreview:true,testUntil:until,...extra},
      {key:'never-save'},serve,kind)
    assert.equal((await run(id,'inspect')).testUntil,until)
    assert.equal((await run(other,'generate')).testUntil,undefined)
    for(const action of ['share','edit','accept','discard','privacy','read','rule','pdf'])await run(id,action)
    await run(id,'generate',{testPreview:false})
    await run(id,'regenerate',{testUntil:'old'})
    hidden=true
    await run(id,'generate')
    hidden=false
    assert.equal(records.length,0)
    const response=await run(id,'regenerate')
    assert.equal(response.testSaved,true)
    assert.equal(records.length,1)
    assert.equal(records[0].comments,comments)
    assert.equal(records[0].model_reply,'Model output')
    assert.equal(records[0].shown_draft,response.suggestion.text)
    assert.doesNotMatch(JSON.stringify(records),/never-save/)
    assert.doesNotMatch(JSON.stringify(response),/Model output|midfield|Test facts/)
    await run(id,'generate')
    assert.equal(records[1].shown_draft,'Current.')
    fail=true
    const failed=await run(id,'generate')
    assert.equal(failed.testSaveFailed,true)
    assert.equal(failed.testSaved,undefined)
    until=new Date(Date.now()-5000).toISOString()
    assert.equal((await run(id,'generate')).testUntil,undefined)
    assert.equal(records.length,2)
  })
}
