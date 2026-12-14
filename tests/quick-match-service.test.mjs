import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import process from 'node:process'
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
        if (insert) tables[name].push({...insert, revision:1, created_at:new Date().toISOString()})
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
test('More route is private to beta and needs an eligible team',()=>{
  const context = {teamId,roleRank:30,planKey:'team'}
  delete process.env.EXPO_PUBLIC_COACH_REPORT_BETA
  assert.equal(resolveCoachRoute('quick-match',context),'')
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
