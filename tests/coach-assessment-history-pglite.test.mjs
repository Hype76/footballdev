import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const sql = await readFile(new URL('../supabase/migrations/20261231140055_coach_team_assessment_collaboration.sql', import.meta.url), 'utf8')
const historySql = (await readFile(new URL('../supabase/migrations/20261231153900_parent_fixture_awards_and_coach_history.sql', import.meta.url), 'utf8')).split('-- Coach assessment history')[1]
const id = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const owner = id(1), coach = id(2), parent = id(3), club = id(10), team = id(11), player = id(12), form = id(13), draft = id(14)
const fields = [{ id: 'score', parentVisible: true }, { id: 'private', staffPrivate: true }, { id: 'senior', minimumRoleRank: 70 }, { id: 'disabled', enabled: false, parentVisible: true }, { id: 'invalid', minimumRoleRank: 'bad' }, { id: 'legacy', visibility: 'staff_private' }]

async function setup() {
  const db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema app_private;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
    create function public.current_user_can_access_team(uuid,uuid) returns boolean language sql stable as $$select coalesce(current_setting('test.access',true),'')<>'denied'$$;
    create function public.can_use_plan_feature(uuid,text) returns boolean language sql stable as $$select coalesce(current_setting('test.plan',true),'')<>'denied'$$;
    create table auth.users(id uuid primary key,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz);
    create table public.users(id uuid primary key,club_id uuid,status text,role text,role_rank integer);
    create table public.clubs(id uuid primary key,status text,archived_at timestamptz);
    create table public.teams(id uuid primary key,club_id uuid,status text,archived_at timestamptz);
    create table public.team_staff(user_id uuid,team_id uuid,role_key text,role_rank integer);
    create table public.user_club_memberships(auth_user_id uuid,club_id uuid,role text,role_rank integer);
    create table public.players(id uuid primary key,club_id uuid,team_id uuid,status text,archived_at timestamptz);
    create table public.feedback_forms(id uuid primary key,club_id uuid,team_id uuid,status text,archived_at timestamptz,access_scope text,fields jsonb);
    create table public.feedback_form_starter_templates(template_key text,version integer,is_current boolean,fields jsonb);
    create table public.feedback_form_starter_preferences(club_id uuid,team_id uuid,template_key text,hidden boolean);
    create table public.evaluation_drafts(id uuid primary key,club_id uuid,team_id uuid,player_id uuid,created_by_user_id uuid,report_type text,status text,client_save_version bigint,draft_data jsonb,last_saved_at timestamptz,updated_at timestamptz);
    grant usage on schema auth to authenticated;
    grant select,insert,update on public.evaluation_drafts to authenticated;
    alter table public.evaluation_drafts enable row level security;
    create policy own_read on public.evaluation_drafts for select to authenticated using(created_by_user_id=auth.uid());
    create policy own_insert on public.evaluation_drafts for insert to authenticated with check(created_by_user_id=auth.uid() and status='draft');
    create policy own_update on public.evaluation_drafts for update to authenticated using(created_by_user_id=auth.uid() and status='draft') with check(created_by_user_id=auth.uid());
    insert into public.clubs values('${club}','active',null);
    insert into public.teams values('${team}','${club}','active',null);
    insert into public.players values('${player}','${club}','${team}','active',null);
    insert into public.feedback_forms values('${form}','${club}','${team}','active',null,'team','${JSON.stringify(fields)}');
    insert into public.evaluation_drafts values('${draft}','${club}','${team}','${player}','${owner}','development_record','draft',2,
      '{"responseValues":{"score":7,"private":"Owner secret","senior":9,"disabled":"Hidden","invalid":"Hidden","legacy":"Owner legacy secret","unknown":"Hidden"},"notes":"Team summary","selectedFeedbackFormId":"${form}","metadata":{"preserve":true}}',now(),now());
  `)
  for (const [actor, role, rank] of [[owner, 'coach', 30], [coach, 'assistant_coach', 20], [parent, 'parent_portal', 90]]) {
    await db.query('insert into auth.users values($1,now(),null,null)', [actor])
    await db.query("insert into public.users values($1,$2,'active',$3,$4)", [actor, club, role, rank])
    await db.query('insert into public.user_club_memberships values($1,$2,$3,$4)', [actor, club, role, rank])
    await db.query('insert into public.team_staff values($1,$2,$3,$4)', [actor, team, role, rank])
  }
  await db.exec(`
    alter table public.users add column display_name text, add column name text, add column username text;
    update public.users set display_name=case when id='${owner}' then 'Owner Coach' else 'Other Coach' end;
    create table public.coach_mobile_notification_events(id bigint generated always as identity primary key,
      auth_user_id uuid,user_profile_id uuid,club_id uuid,team_id uuid,intent_type text,title text,body text,data jsonb,status text,sent_at timestamptz);
    create function app_private.actor_can_manage_team_resource(uuid,uuid,uuid,integer) returns boolean language sql stable as $$select true$$;
  `)
  await db.exec(sql)
  await db.exec(historySql)
  await actor(db, owner)
  return db
}
async function actor(db, value) { await db.exec('reset role'); await db.query("select set_config('test.actor',$1,false)", [value]); await db.exec('set role authenticated') }
async function admin(db, query, args = []) { await db.exec('reset role'); await db.query(query, args); await db.exec('set role authenticated') }
async function rpc(db, name, args = []) {
  const types = { list: ['uuid', 'uuid'], open: ['uuid', 'uuid', 'uuid'], history: ['uuid', 'uuid', 'uuid'], access: ['uuid', 'uuid', 'uuid', 'bigint', 'boolean'], save: ['uuid', 'uuid', 'uuid', 'bigint', 'jsonb', 'text'] }[name]
  return (await db.query(`select public.coach_team_assessment_${name}(${types.map((type, i) => `$${i + 1}::${type}`).join(',')}) as result`, [club, team, ...args])).rows[0].result
}
const share = db => rpc(db, 'access', [draft, 2, true])


test('shared saves attribute immutable versions and history filters private answers using current fields', async () => {
  const db=await setup()
  try {
    await share(db)
    let opened=await rpc(db,'open',[draft])
    assert.equal(opened.lastEditorId,owner); assert.equal(opened.lastEditorName,'Owner Coach')
    await actor(db,coach)
    const saved=await rpc(db,'save',[draft,3,{score:8},'Second coach summary'])
    assert.equal(saved.lastEditorId,coach); assert.equal(saved.lastEditorName,'Other Coach')
    const versions=await rpc(db,'history',[draft])
    assert.deepEqual(versions.map(x=>x.version),[4,3])
    assert.deepEqual(versions.map(x=>x.editorId),[coach,owner])
    assert.deepEqual(versions.map(x=>x.values),[{score:8},{score:7}])
    assert.equal(versions[1].notes,'Team summary')
    await assert.rejects(rpc(db,'save',[draft,3,{score:9},'Stale']),/version_conflict/)
    assert.equal((await rpc(db,'history',[draft])).length,2)
    await actor(db,owner)
    assert.equal((await rpc(db,'history',[draft]))[1].values.private,'Owner secret')
    await admin(db,"update public.feedback_forms set fields='[{\"id\":\"score\",\"staffPrivate\":true}]'")
    await actor(db,coach)
    assert.deepEqual((await rpc(db,'history',[draft])).map(x=>x.values),[{},{}])
    await admin(db,"update public.feedback_forms set fields='[{\"id\":\"private\"}]'")
    assert.deepEqual((await rpc(db,'history',[draft])).map(x=>x.values),[{},{}])
    await assert.rejects(db.query('select * from app_private.coach_team_assessment_versions'),/permission denied/)
  } finally {await db.close()}
})

test('sharing notifies only other authorised coaches once per transition using generic existing inbox events', async () => {
  const db=await setup()
  const events=async()=>{await db.exec('reset role');const rows=(await db.query('select * from public.coach_mobile_notification_events order by id')).rows;await db.exec('set role authenticated');return rows}
  try {
    await share(db)
    let rows=await events(); assert.equal(rows.length,1);assert.equal(rows[0].auth_user_id,coach)
    assert.deepEqual(rows[0].data,{app:'coach',type:'team_assessment_shared',route:'development',targetId:draft,teamId:team,version:3})
    assert.equal(rows[0].body.includes('secret'),false);assert.equal(rows[0].body.includes(player),false)
    await rpc(db,'access',[draft,3,true]);assert.equal((await events()).length,1)
    await rpc(db,'access',[draft,4,false])
    await admin(db,'delete from public.team_staff where user_id=$1',[coach])
    await rpc(db,'access',[draft,5,true]);assert.equal((await events()).length,1)
  } finally {await db.close()}
})

for (const [name,mutation] of [
  ['assignment revoked','delete from public.team_staff where user_id=$1'],
  ['inactive staff',"update public.users set status='inactive' where id=$1"],
  ['mismatched membership','update public.user_club_memberships set role_rank=99 where auth_user_id=$1'],
  ['deleted identity','update auth.users set deleted_at=now() where id=$1'],
  ['banned identity',"update auth.users set banned_until=now()+interval '1 day' where id=$1"],
  ['unconfirmed identity','update auth.users set email_confirmed_at=null where id=$1'],
]) test(`${name} removes history access and notification eligibility`,async()=>{
  const db=await setup()
  try {
    await admin(db,mutation,[coach]);await share(db)
    await db.exec('reset role')
    assert.equal((await db.query('select count(*)::int n from public.coach_mobile_notification_events')).rows[0].n,0)
    await actor(db,coach);await assert.rejects(rpc(db,'history',[draft]),/not_authorised/)
  }finally{await db.close()}
})

test('unshare, plan expiry and template revocation immediately prevent history reads',async()=>{
  const db=await setup()
  try{
    await share(db);await actor(db,coach)
    await db.exec("select set_config('test.plan','denied',false)")
    await assert.rejects(rpc(db,'history',[draft]),/not_authorised/)
    await db.exec("select set_config('test.plan','',false)")
    await actor(db,owner);await rpc(db,'access',[draft,3,false]);await actor(db,coach)
    await assert.rejects(rpc(db,'history',[draft]),/not_authorised/)
    await actor(db,owner);await rpc(db,'access',[draft,4,true])
    await admin(db,"update public.feedback_forms set access_scope='creator'")
    await assert.rejects(rpc(db,'history',[draft]),/not_authorised/)
    await actor(db,parent);await assert.rejects(rpc(db,'history',[draft]),/not_authorised/)
    await db.exec('reset role;set role anon');await assert.rejects(rpc(db,'history',[draft]),/permission denied/)
  }finally{await db.close()}
})
