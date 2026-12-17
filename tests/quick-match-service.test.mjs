import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import process from 'node:process'
import { createQuickMatchJournal, quickDeviceClock } from '../apps/mobile-core/src/quickMatchJournal.js'
import { QUICK_BATCH_LIMIT, QUICK_CORE_VERSION } from '../apps/mobile-core/src/quickMatchCore.js'
import { serveQuickMatch } from '../netlify/functions/lib/_quick-match-service.js'
import { resolveCoachRoute, getCoachRouteState } from '../apps/coach-mobile/src/coachNavigationCore.js'

const teamId = randomUUID()
const clubId = randomUUID()
const user = { id: randomUUID(), clubId }
const player = randomUUID()
const event = { id: randomUUID(), occurrenceDate:'2026-12-14', kind:'calendar' }
function setup() {
  const scope = { team_id:teamId, club_id:clubId }
  const role = { role:'coach', role_rank:30 }
  const tables = {
    users:[{ ...role, id:user.id, club_id:clubId, status:'active' }],
    user_club_memberships:[{ ...role, auth_user_id:user.id, club_id:clubId }],
    clubs:[{ id:clubId, status:'active' }],
    teams:[{ id:teamId, club_id:clubId, archived_at:null, status:'active' }],
    team_staff:[{ ...role, id:randomUUID(), user_id:user.id, team_id:teamId }],
    player_team_memberships:[{ ...scope, player_id:player, status:'active', ended_at:null }],
    players:[{ id:player, club_id:clubId, player_name:'Player One', status:'active', archived_at:null }],
    calendar_events:[{ ...scope, id:event.id, event_type:'tournament', starts_at:'2026-12-14T10:00:00Z', ends_at:'2026-12-14T15:00:00Z', cancelled_at:null }],
    coach_quick_matches:[],
  }
  const db = { from(name) {
    const filters = []
    let insert, update, single
    return {
      select(){return this}, order(){return this},
      eq(key,value){filters.push(row=>row[key]===value);return this},
      is(key,value){return this.eq(key,value)},
      in(key,values){filters.push(row=>values.includes(row[key]));return this},
      single(){single=true;return this}, maybeSingle(){return this.single()},
      insert(values){insert=values;return this},update(values){update=values;return this},
      then(resolve){
        if (insert) tables[name].push({revision:1, created_at:new Date().toISOString(), ...insert})
        const rows = tables[name].filter(row=>filters.every(filter=>filter(row)))
        if (update) rows.forEach(row=>Object.assign(row,update))
        resolve({data:structuredClone(single ? rows[0] : rows)})
      },
    }
  } }
  const sent = []
  const run = (input, notify = async ({command}) => {sent.push(command.type)}) =>
    serveQuickMatch(db,user,{teamId,action:'save',...input},notify)
  return { run,tables,sent }
}
const start = () => ({id:randomUUID(),type:'start',mode:'tournament'})

test('planned tournament, roster eligibility, retries and concurrent edits',async()=>{
  const {run,tables,sent} = setup()
  const {players} = await run({action:'load',event})
  assert.deepEqual(players,[{id:player,playerName:'Player One'}])
  await assert.rejects(run({event:{...event,occurrenceDate:'2026-12-15'},command:start()}),{statusCode:403})
  const command = start()
  const {session} = await run({event,command})
  assert.equal(session.state.games[0].opponent,'Opposition')
  assert.equal((await run({event,command})).session.id,session.id)
  const goal = { sessionId:session.id,revision:1,command:{type:'goal',side:'us',id:randomUUID()} }
  await assert.rejects(run({...goal,command:{...goal.command,scorerId:randomUUID()}}),{statusCode:400})
  const saved = await run(goal)
  assert.equal(saved.session.revision,2)
  await run(goal)
  await assert.rejects(run({...goal,command:{...goal.command,id:randomUUID()}}),{statusCode:409})
  assert.deepEqual(sent,['start','goal'])
  const undo = await run({...goal,revision:2,command:{type:'undo_goal',id:randomUUID(),goalId:goal.command.id}},async()=>{throw Error()})
  assert.match(undo.warning,/saved/)
  assert.equal(undo.session.state.games[0].goals.length,0)
  tables.calendar_events[0].cancelled_at = '2026-12-14'
  await assert.rejects(run({...goal,revision:3}),{statusCode:403})
  await run({...goal,revision:3,command:{type:'full',id:randomUUID()}})
  await run({...goal,revision:4,command:{type:'finish',id:randomUUID()}})
  assert.deepEqual(sent,['start','goal','full'])
})
test('quick start and unattributed goal need no roster or fixture, revoked team access fails',async()=>{
  const {run,tables} = setup()
  tables.players = []
  const {session} = await run({command:start()})
  const saved = await run({sessionId:session.id,revision:1,command:{type:'goal',id:randomUUID(),side:'us'}})
  assert.equal(saved.session.state.games[0].goals.length,1)
  tables.team_staff = []
  await assert.rejects(run({action:'load'}),{statusCode:403})
  await assert.rejects(run({command:start()}),{statusCode:403})
})
function device(service, overrides = {}) {
  const phone = { online: false, clock: Date.now() - 7200000, captured: [], current: null, store: null, ...overrides }
  const storage = {
    key: randomUUID(), read: async () => structuredClone(phone.store),
    async update(change) {
      if (phone.full) throw new Error('Disk full')
      phone.store = structuredClone(change(structuredClone(phone.store)))
      return structuredClone(phone.store)
    },
    async roster() { return [{id:player,playerName:'Player One'}] },
  }
  phone.restart = async () => {
    phone.journal?.stop()
    phone.journal = createQuickMatchJournal({
      storage, online: () => phone.online, now: () => phone.clock, uuid: randomUUID, actorId: user.id,
      load: link => service.run({action:'load',event:link}),
      async send(body) {
        phone.captured.push(body)
        const result = await service.run(body)
        if (phone.lose) { phone.lose = false; throw new Error('Lost receipt') }
        return result
      },
    })
    phone.journal.open(phone.event, snapshot => { phone.current = snapshot })
    await new Promise(resolve => setImmediate(resolve))
  }
  phone.act = async (type, fields = {}) => {
    const current = type === 'start' ? null : phone.current.sessions[0]
    await phone.journal.record(current,{type,...fields},phone.event)
  }
  return phone
}

test('airplane mode start, scoring, pause, shootout and next game survive restart and replay with their original times', async () => {
  const service = setup()
  const phone = device(service,{event})
  await phone.restart()
  await phone.act('start',{mode:'tournament',opponent:'First'})
  phone.clock += 60000
  await phone.act('goal',{side:'us',scorerId:player})
  phone.clock += 30000
  await phone.act('half')
  await phone.restart()
  phone.clock += 600000
  await phone.act('resume')
  phone.clock += 30000
  await phone.act('full')
  await phone.act('shootout')
  await phone.act('kick',{side:'us',scored:true})
  await phone.act('end_shootout')
  await phone.act('next',{opponent:'Second'})
  phone.clock += 300000
  await phone.act('full')
  await phone.act('finish')
  const expected = structuredClone(phone.current.sessions[0])
  assert.equal(expected.state.games[0].elapsedMs,120000)
  assert.equal(expected.state.games[0].goals[0].elapsedMs,60000)
  assert.equal(phone.captured.length,0)
  phone.online = true
  await phone.journal.retry()
  assert.equal(phone.captured.length,1)
  assert.equal(phone.current.pending.length,0)
  assert.deepEqual(service.tables.coach_quick_matches[0].state,expected.state)
  assert.equal(service.tables.coach_quick_matches[0].event_id,event.id)
  assert.deepEqual(service.sent,[],'No historical alert burst on reconnect')
})

test('lost acknowledgement freezes exact prefix, keeps new taps and deduplicates the score and alert after restart',async()=>{
  const service = setup()
  const phone = device(service,{lose:true,clock:Date.now()-10000})
  await phone.restart()
  await phone.act('start')
  await phone.act('goal',{side:'us'})
  phone.online = true
  await phone.journal.retry()
  assert.equal(phone.store.frozen,2)
  phone.online = false
  await phone.act('half')
  await phone.restart()
  phone.online = true
  await phone.journal.retry()
  assert.deepEqual(phone.captured[0].entries,phone.captured[1].entries)
  assert.equal(phone.store.pending.length,0)
  const saved = service.tables.coach_quick_matches[0]
  assert.equal(saved.revision,3)
  assert.equal(saved.state.games[0].goals.length,1)
  assert.equal(saved.state.games[0].phase,'half')
  assert.deepEqual(service.sent,['goal'])
})

test('a late receipt followed by a second coach change never overwrites either score', async () => {
  const service = setup()
  const phone = device(service,{lose:true})
  await phone.restart()
  await phone.act('start')
  phone.online = true
  await phone.journal.retry()
  phone.online = false
  const id = phone.current.sessions[0].id
  await service.run({sessionId:id,revision:1,command:{type:'goal',side:'opposition',id:randomUUID()}})
  await phone.act('goal',{side:'us'})
  phone.online = true
  await phone.journal.retry()
  assert.equal(phone.current.problem,409)
  assert.equal(phone.current.pending.length,1)
  assert.equal(phone.current.sessions[0].state.games[0].goals[0].side,'us')
  assert.equal(service.tables.coach_quick_matches[0].state.games[0].goals[0].side,'opposition')
  await phone.journal.discard(id)
  assert.equal(phone.current.sessions[0].state.games[0].goals[0].side,'opposition')
})

test('a slow acknowledgement never stalls local scoring, stale loads or later actions', async () => {
  const service = setup()
  let release
  const slow = new Promise(resolve=>{ release=resolve })
  const phone = device({run:async body => { await slow;return service.run(body) }},{online:true})
  await phone.restart()
  await phone.act('start')
  await phone.act('goal',{side:'us'})
  await phone.act('undo_goal',{goalId:phone.current.sessions[0].state.games[0].goals[0].id})
  for (let i=0;i<QUICK_BATCH_LIMIT+2;i++) await phone.act('goal',{side:'opposition'})
  assert.equal(phone.current.pending.length,QUICK_BATCH_LIMIT+5)
  assert.equal(phone.current.sessions[0].state.games[0].goals.length,QUICK_BATCH_LIMIT+2)
  release()
  await phone.journal.retry()
  assert.equal(phone.current.pending.length,0)
  assert.equal(service.tables.coach_quick_matches[0].state.games[0].goals.length,QUICK_BATCH_LIMIT+2)
  assert.ok(phone.captured.every(body=>body.entries.length<=QUICK_BATCH_LIMIT))
})

test('a history response arriving after a fast kick-off receipt adds the squad without rolling the score back',async()=>{
  const service=setup()
  let release
  const load=new Promise(resolve=>{ release=resolve })
  const phone=device({run:async body=>body.action==='load'?load:service.run(body)},{online:true})
  await phone.restart()
  await phone.act('start')
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(phone.current.pending.length,0)
  release({players:[{id:player,playerName:'Fresh squad'}],sessions:[],nowMs:Date.now()})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(phone.current.players[0].playerName,'Fresh squad')
  assert.equal(phone.current.sessions[0].state.status,'active')
})

test('failed local storage, revoked access, stale squad and spoofed actions cannot be reported as saved online', async () => {
  const service = setup()
  const phone = device(service,{full:true})
  await phone.restart()
  await assert.rejects(phone.act('start'),/Disk full/)
  assert.equal(phone.current.sessions.length,0)
  phone.full=false
  await phone.act('start')
  await phone.act('goal',{side:'us',scorerId:player})
  service.tables.players=[]
  phone.online=true
  await phone.journal.retry()
  assert.equal(phone.current.problem,400)
  assert.equal(phone.current.pending.length,2)
  const batch = phone.captured[0]
  await assert.rejects(service.run({...batch,actorId:randomUUID()}),{statusCode:403})
  await assert.rejects(service.run({...batch,coreVersion:QUICK_CORE_VERSION+1}),{statusCode:403})
  await assert.rejects(service.run({...batch,entries:[batch.entries[0],batch.entries[0]]}),{statusCode:400})
  await assert.rejects(service.run({...batch,entries:[{...batch.entries[0],command:{...batch.entries[0].command,state:{}}}]}),{statusCode:400})
  service.tables.team_staff=[]
  await phone.journal.retry()
  assert.equal(phone.current.problem,403)
  assert.equal(service.tables.coach_quick_matches.length,0)
})

test('a removed scorer can be dropped explicitly without losing goals, timing or other player credits',async()=>{
  const service=setup()
  const phone=device(service)
  await phone.restart()
  await phone.act('start')
  phone.clock+=90000
  await phone.act('goal',{side:'us',scorerId:player})
  service.tables.players=[]
  phone.online=true
  await phone.journal.retry()
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(phone.current.comparison.missingIds,[player])
  await phone.journal.removeUnavailableCredits(phone.current.sessions[0].id)
  assert.equal(phone.current.pending.length,0)
  const goal=service.tables.coach_quick_matches[0].state.games[0].goals[0]
  assert.equal(goal.scorerId,null)
  assert.equal(goal.elapsedMs,90000)
})

test('a phone clock running ahead cannot create future goals or collapse the offline match to zero minutes',async()=>{
  const service=setup()
  const phone=device(service,{clock:Date.now()+3600000})
  await phone.restart()
  await phone.act('start')
  phone.clock+=120000
  await phone.act('goal',{side:'opposition'})
  phone.clock+=180000
  await phone.act('full')
  phone.online=true
  await phone.journal.retry()
  const saved=service.tables.coach_quick_matches[0]
  assert.equal(saved.state.games[0].elapsedMs,300000)
  assert.equal(saved.state.games[0].goals[0].elapsedMs,120000)
  assert.ok(saved.sync_receipts[0].atMs<=Date.now())
  assert.match(saved.sync_receipts[0].warning,/clock/)
  let wall=1000, timer=20
  const now=quickDeviceClock(()=>wall,()=>timer)
  wall-=3600000
  timer+=10000
  assert.equal(now(),11000)
})

test('More route is private to beta and needs an eligible team',()=>{
  const context = {teamId,roleRank:30,planKey:'team'}
  delete process.env.EXPO_PUBLIC_COACH_REPORT_BETA
  assert.equal(resolveCoachRoute('quick-match',context),'quick-match')
  process.env.EXPO_PUBLIC_COACH_REPORT_BETA='true'
  assert.equal(resolveCoachRoute('quick-match',context),'quick-match')
  assert.deepEqual(getCoachRouteState('quick-match'),{activeRoute:'more',moreRoute:'quick-match'})
  assert.equal(resolveCoachRoute('quick-match',{...context,teamId:null}),'')
  assert.equal(resolveCoachRoute('quick-match',{...context,roleRank:10}),'')
})


test('load returns the normal saved team notification name and fallback', async () => {
  const { run, tables } = setup()
  tables.teams[0].name = 'Full team name'
  tables.teams[0].notification_display_name = '  Falcons  '
  assert.equal((await run({ action: 'load' })).teamDisplayName, 'Falcons')
  tables.teams[0].notification_display_name = null
  assert.equal((await run({ action: 'load' })).teamDisplayName, 'Full team name')
})

test('both modes notify kickoff and full time, next game kicks off once and finishing adds no alert', async () => {
  for (const mode of ['match', 'tournament']) {
    const { run, sent } = setup()
    const command = { ...start(), mode }
    let { session } = await run({ command })
    await run({ command })
    async function save(type) {
      const input = { sessionId: session.id, revision: session.revision, command: { id: randomUUID(), type } }
      session = (await run(input)).session
      await run(input)
    }
    await save('full')
    if (mode === 'tournament') {
      await save('next')
      await save('full')
    }
    await save('finish')
    assert.deepEqual(sent, mode === 'tournament' ? ['start', 'full', 'next', 'full'] : ['start', 'full'])
  }
})

test('only the saved coach knockout decision adds a tournament elimination alert', async () => {
  const { run, sent } = setup()
  let {session} = await run({command:{...start(),mode:'tournament'}})
  const save = type => ({sessionId:session.id,revision:session.revision,command:{id:randomUUID(),type}})
  await assert.rejects(run(save('knocked_out')))
  session = (await run(save('full'))).session
  assert.deepEqual(sent,['start','full'])
  const out = save('knocked_out')
  await run(out)
  await run(out)
  assert.deepEqual(sent,['start','full','knocked_out'])
})
