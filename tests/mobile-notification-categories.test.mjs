import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { allowsMobileNotification, normalizeNotificationCategories } from '../apps/mobile-core/src/notificationCategories.js'
import { filterMobileNotificationMessages } from '../netlify/functions/lib/_mobile-notification-preferences.js'
import { sendExpoPushMessages } from '../netlify/functions/lib/_expo-push.js'

test('Coach suppresses resource announcements while Parent choices remain independent', () => {
  assert.equal(allowsMobileNotification({ resources: true }, { app: 'coach', route: 'resources', type: 'resource_shared' }), false)
  assert.equal(allowsMobileNotification({ resources: true }, { app: 'parent', route: 'resources', type: 'resource_shared' }), true)
  assert.equal(allowsMobileNotification({ invites: true }, { app: 'coach', route: 'calendar', type: 'calendar_change' }), true)
})

test('tournament elimination respects Parent Game Day choices', () => {
  const data = { app: 'parent', route: 'matchday', type: 'tournament_knocked_out' }
  assert.equal(allowsMobileNotification(undefined, data), true)
  assert.equal(allowsMobileNotification({ gameDay: 'scores_cards' }, data), true)
  assert.equal(allowsMobileNotification({ gameDay: 'full' }, data), true)
  assert.equal(allowsMobileNotification({ gameDay: 'off' }, data), false)
  assert.equal(allowsMobileNotification(undefined, { ...data, app: 'coach' }), false)
})

test('requested defaults and every Game Day level have independent category behaviour', () => {
  assert.deepEqual(normalizeNotificationCategories(), { gameDay: 'scores_cards', invites: true, invite_replies: false, chats: true, resources: true, development: true })
  const scoreTypes = ['goal','score_correction','yellow_card','red_card','live','match_started','half_time','second_half','penalties','start_penalties','shootout_kick','full_time']
  const fullTypes = ['pause','resume','hydration','conclude','substitution','extra_time','penalty_shootout']
  for (const type of [...scoreTypes, ...fullTypes]) {
    const data = { route: 'matchday', type }
    assert.equal(allowsMobileNotification({ gameDay: 'off' }, data), false, type)
    assert.equal(allowsMobileNotification({ gameDay: 'full' }, data), true, type)
    assert.equal(allowsMobileNotification(undefined, data), scoreTypes.includes(type), type)
  }
  for (const [key, data] of [
    ['invites',{ route:'matchday',type:'scorer_request' }], ['invites',{route:'invites',type:'matchday_availability'}],
    ['invites',{route:'matchday',type:'scorer_selected'}], ['invites',{route:'matchday',type:'scorer_volunteer'}],
    ['invites',{route:'calendar',type:'calendar_change'}], ['invites',{route:'sessions',type:'training_availability_response'}],
    ['chats',{route:'chat',type:'staff_chat'}], ['chats',{route:'messages',type:'parent_message'}],
    ['development',{app:'parent',route:'development',type:'development_report'}],
    ['chats',{route:'polls',type:'poll_results'}], ['resources',{route:'resources',type:'resource_shared'}],
  ]) {
    assert.equal(allowsMobileNotification({ gameDay:'off' },data),true)
    assert.equal(allowsMobileNotification({ [key]:false },data),false)
  }
})

function database(preferences = []) {
  const rows = {
    parent_mobile_push_installations: [
      { auth_user_id:'one',expo_push_token:'ExpoPushToken[one]',enabled:true,status:'active',detail_level:'minimal' },
      { auth_user_id:'two',expo_push_token:'ExpoPushToken[two]',enabled:true,status:'active',detail_level:'detailed' },
      { auth_user_id:'three',expo_push_token:'ExpoPushToken[three]',enabled:false,status:'active',detail_level:'minimal' },
    ],
    coach_mobile_push_installations: [{auth_user_id:'one',expo_push_token:'ExpoPushToken[coach]',enabled:true,status:'active',detail_level:'minimal'}],
    mobile_notification_preferences: preferences,
    fan_devices: [{auth_user_id:'fan',token:'ExpoPushToken[fan]'}],
  }
  return { from(table) { let selected = rows[table]; return {
    select(){return this}, eq(key,value){ selected=selected.filter(row=>row[key]===value);return this },
    in(key,values){ selected=selected.filter(row=>values.includes(row[key]));return this },
    then(resolve){return Promise.resolve({data:selected,error:null}).then(resolve)},
  } } }
}

test('match milestones reach default and saved Score and cards devices in both apps', async () => {
  for (const app of ['coach', 'parent']) {
    const token = app === 'coach' ? 'ExpoPushToken[coach]' : 'ExpoPushToken[one]'
    const messages = ['live', 'match_started', 'half_time', 'second_half', 'penalties', 'start_penalties', 'shootout_kick', 'full_time', 'substitution', 'hydration'].map(type => (
      { to: token, data: { app, route: 'matchday', type } }
    ))
    for (const gameDay of [undefined, 'scores_cards', 'off', 'full']) {
      const client = database(gameDay ? [{ auth_user_id: 'one', app, game_day: gameDay }] : [])
      const delivered = await filterMobileNotificationMessages(messages, client)
      const expected = gameDay === 'off' ? [] : gameDay === 'full' ? messages : messages.slice(0, 8)
      assert.deepEqual(delivered, expected, `${app}: ${gameDay || 'default'}`)
    }
  }
})

test('delivery rechecks account and app choices, including queued alerts, without sending suppressed pushes', async () => {
  const preferences = [{auth_user_id:'one',app:'parent',game_day:'full',chats:false,invites:true,resources:false}]
  const client = database(preferences)
  const message = (id,type='staff_chat',app='parent',route='chat') => ({to:`ExpoPushToken[${id}]`,data:{app,route,type}})
  const messages = [message('one'),message('two'),message('three'),message('coach','staff_chat','coach'),message('missing')]
  const allowed = await filterMobileNotificationMessages(messages,client)
  assert.deepEqual(allowed.map(row=>row.to),['ExpoPushToken[two]','ExpoPushToken[coach]'])
  assert.equal((await filterMobileNotificationMessages([message('one','substitution','parent','matchday')],client)).length,1)
  preferences[0].game_day='off'
  assert.equal((await filterMobileNotificationMessages([message('one','goal','parent','matchday')],client)).length,0)
  const originalFetch = globalThis.fetch
  const sent = []
  globalThis.fetch = async (url,options) => { sent.push(...JSON.parse(options.body)); return Response.json({data:[{status:'ok'},{status:'ok'}]}) }
  try {
    assert.deepEqual(await sendExpoPushMessages(messages,{client}),{skipped:3,sent:2,failed:0,invalidTokens:[]})
    assert.deepEqual(sent.map(row=>row.to),['ExpoPushToken[two]','ExpoPushToken[coach]'])
    sent.length=0
    assert.deepEqual(await sendExpoPushMessages([message('one')],{client}),{sent:0,failed:0,invalidTokens:[],skipped:1})
    assert.equal(sent.length,0)
    const broken = {from(){return {select(){return this},in(){return Promise.resolve({error:new Error('unavailable')})}}}}
    await assert.rejects(sendExpoPushMessages([message('two')],{client:broken}),/unavailable/)
    assert.equal(sent.length,0)
  } finally { globalThis.fetch=originalFetch }
})

test('Fan-only devices receive permitted Game Day alerts and respect account preferences', async () => {
  const preferences = []
  const client = database(preferences)
  const message = (type, token = 'fan') => ({to:`ExpoPushToken[${token}]`,data:{app:'parent',route:'fans',type}})
  assert.deepEqual(await filterMobileNotificationMessages([message('goal'),message('half_time'),message('penalties'),message('shootout_kick'),message('full_time'),message('substitution'),message('goal','missing')],client),[message('goal'),message('half_time'),message('penalties'),message('shootout_kick'),message('full_time')])
  preferences.push({auth_user_id:'fan',app:'parent',game_day:'full'})
  assert.equal((await filterMobileNotificationMessages([message('half_time')],client)).length,1)
  preferences[0].game_day='off'
  assert.equal((await filterMobileNotificationMessages([message('goal')],client)).length,0)
  assert.equal((await filterMobileNotificationMessages([message('penalties'),message('shootout_kick'),message('full_time')],client)).length,0)
  assert.equal((await filterMobileNotificationMessages([message('goal','three')],client)).length,0)
})

test('database enforces account isolation, atomic field updates, defaults and strict inputs', async () => {
  const db = new PGlite()
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
      insert into auth.users values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');`)
    await db.exec(await readFile(new URL('../supabase/migrations/20260907124940_mobile_notification_categories.sql',import.meta.url),'utf8'))
    await db.exec(await readFile(new URL('../supabase/migrations/20261007182800_mobile_development_notification_preference.sql',import.meta.url),'utf8'))
    await db.exec("set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false)")
    const save=async(app,key,value)=>(await db.query('select public.set_mobile_notification_preference($1,$2,$3) as value',[app,key,JSON.stringify(value)])).rows[0].value
    assert.deepEqual(await save('parent','chats',false),{gameDay:'scores_cards',invites:true,chats:false,resources:true,development:true})
    assert.deepEqual(await save('parent','gameDay','full'),{gameDay:'full',invites:true,chats:false,resources:true,development:true})
    assert.deepEqual(await save('coach','resources',false),{gameDay:'scores_cards',invites:true,chats:true,resources:false,development:true})
    assert.equal((await save('parent','development',false)).development,false)
    assert.equal((await save('parent','invites',false)).development,false)
    assert.equal((await save('parent','development',true)).chats,false)
    for(const args of [['web','chats',true],['parent','unknown',false],['parent','chats','false'],['coach','gameDay','detailed'],['coach','gameDay',null]]) await assert.rejects(save(...args),/Invalid/)
    await assert.rejects(db.exec("update public.mobile_notification_preferences set chats=true"),/permission denied/)
    await db.exec("select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false)")
    assert.equal((await db.query('select * from public.mobile_notification_preferences')).rows.length,0)
    assert.deepEqual(await save('parent','invites',false),{gameDay:'scores_cards',invites:false,chats:true,resources:true,development:true})
    await db.exec("select set_config('request.jwt.claim.sub','',false)")
    await assert.rejects(save('parent','chats',true),/Sign in/)
    await db.exec('reset role; set role anon')
    await assert.rejects(save('parent','chats',true),/permission denied/)
  } finally { await db.close() }
})

test('Development delivery uses its own saved choice independently of Chats and older missing rows', async () => {
  const data={app:'parent',route:'development',type:'development_report'}
  assert.equal(allowsMobileNotification({chats:false},data),true)
  assert.equal(allowsMobileNotification({development:false,chats:true},data),false)
  const message={to:'ExpoPushToken[one]',data}
  assert.deepEqual(await filterMobileNotificationMessages([message],database([{auth_user_id:'one',app:'parent',chats:false,development:true}])),[message])
  assert.deepEqual(await filterMobileNotificationMessages([message],database([{auth_user_id:'one',app:'parent',chats:true,development:false}])),[])
  assert.deepEqual(await filterMobileNotificationMessages([message],database()),[message])
})

test('Coach replies require explicit opt-in, skip staff edits and coalesce changed answers', async () => {
  const data = { app: 'coach', route: 'invites', type: 'availability_response' }
  assert.equal(allowsMobileNotification({ invites: true }, data), false)
  assert.equal(allowsMobileNotification({ invites: false, invite_replies: true }, data), true)
  const db = new PGlite()
  const coach = '00000000-0000-4000-8000-000000000001'
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      insert into auth.users values ('${coach}');
      create table team_staff(team_id uuid,user_id uuid,role_rank int);
      create table coach_mobile_push_installations(installation_id uuid,auth_user_id uuid,user_profile_id uuid,status text,enabled boolean,detail_level text);
      insert into team_staff values ('${coach}','${coach}',20);
      insert into coach_mobile_push_installations values ('${coach}','${coach}','${coach}','active',true,'minimal');
      create table match_day_player_availability(id uuid,club_id uuid,team_id uuid,status text,selected_by_request_id uuid,selected_by_parent_link_id uuid);
      create table training_availability_responses(id uuid,club_id uuid,team_id uuid,status text,response_source text);`)
    for (const file of ['20260907124940_mobile_notification_categories','20261007182800_mobile_development_notification_preference','20261218093158_coach_invite_reply_notifications']) {
      await db.exec(await readFile(new URL('../supabase/migrations/' + file + '.sql',import.meta.url),'utf8'))
    }
    const answers = async () => (await db.query('select answer from coach_invite_reply_queue order by kind')).rows.map(r => r.answer)
    await db.exec(`insert into match_day_player_availability values ('${coach}','${coach}','${coach}','available','${coach}',null)`)
    assert.deepEqual(await answers(), [])
    await db.exec(`select set_config('request.jwt.claim.sub','${coach}',false)`)
    await assert.rejects(db.exec("select set_mobile_notification_preference('parent','invite_replies','true')"))
    await db.exec("select set_mobile_notification_preference('coach','invite_replies','true'); select set_config('request.jwt.claim.sub','',false)")
    await db.exec("update match_day_player_availability set status='unavailable'")
    assert.deepEqual(await answers(), ['unavailable'])
    await db.exec(`insert into training_availability_responses values ('${coach}','${coach}','${coach}','available','staff_on_behalf')`)
    assert.deepEqual(await answers(), ['unavailable'])
    await db.exec("update training_availability_responses set status='unavailable',response_source='parent'; update training_availability_responses set status='available'")
    assert.deepEqual(await answers(), ['unavailable','available'])
    await db.exec("update match_day_player_availability set status='available',selected_by_request_id=null")
    assert.deepEqual(await answers(), ['available'])
  } finally { await db.close() }
})
