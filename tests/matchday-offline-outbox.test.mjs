import assert from 'node:assert/strict'
import test from 'node:test'
import { appendMatchDayCommand, createMatchDayOutbox, mergeMatchDayCommandSnapshot, projectMatchDayOutbox } from '../apps/mobile-core/src/matchDayOutboxCore.js'
import { getCoachMatchDayActions } from '../apps/mobile-core/src/coachMatchDayCore.js'
import { canCorrectMatchDayCommand } from '../apps/mobile-core/src/matchDayOutboxCore.js'
import { validateCoachMatchDayEventParticipants, validateCoachMatchDayEventForm } from '../apps/mobile-core/src/coachMatchDayCore.js'
import { getMatchTimerElapsedSeconds } from '../src/lib/matchday-timer.js'
import { buildMatchDayNativeMessage } from '../netlify/functions/lib/_match-day-native-message.js'
import { sendExpoPushMessages } from '../netlify/functions/lib/_expo-push.js'
import { deliverCoachMatchDayCommands } from '../netlify/functions/lib/_coach-match-day-command-notifications.js'

const at = Date.now() - 3600000
const iso = minutes => new Date(at + minutes * 60000).toISOString()
const match = { id: 'fixture', clubId: 'club', teamId: 'team', updatedAt: iso(0), status: 'live', currentMatchPhase: 'first_half',
  timerStatus: 'running', timerStartedAt: iso(0), timerElapsedSeconds: 0, homeAway: 'away', homeScore: 0, awayScore: 0, matchDurationMinutes: 70, clockMode: 'fixed', events: [] }
const initial = () => ({ baseMatch: structuredClone(match), pending: [], verifiedAt: iso(0), error: '' })
const preMatch = { ...match, status: 'scheduled', currentMatchPhase: 'pre_match', timerStatus: 'not_started', timerStartedAt: null }

test('online kickoff uses the verified revision and confirms before any journal writes', async () => {
  let journal = { ...initial(), baseMatch: preMatch }
  let writes = 0
  const calls = []
  const box = createMatchDayOutbox({ key: 'kickoff-online-test', readCommitted: async () => journal,
    update: async change => { writes++; return (journal = change(journal)) } })
  const accepted = { ...match, updatedAt: iso(3) }
  const receipt = await box.kickoffOnline('kickoff-1', preMatch, async command => { calls.push(command); return accepted })
  assert.deepEqual(receipt, { match: accepted, queued: false })
  assert.equal(calls[0].expectedUpdatedAt, preMatch.updatedAt)
  assert.equal(writes, 0)
  const next = await box.enqueue({ id: 'score-1', kind: 'score', payload: { homeScore: 1, awayScore: 0 } }, accepted)
  assert.equal(next.pending[0].expectedUpdatedAt, accepted.updatedAt, 'The next local action uses the confirmed clock without waiting for background cache')
})

test('an uncertain kickoff keeps the same action ID, clock and revision when it syncs', async () => {
  let journal = { ...initial(), baseMatch: preMatch }
  let first, retried
  const box = createMatchDayOutbox({ key: 'kickoff-ambiguous-test', read: async () => journal,
    update: async change => (journal = change(journal)),
    send: async command => { retried = command; return { ...match, updatedAt: iso(3) } } })
  const receipt = await box.kickoffOnline('kickoff-2', preMatch, async command => {
    first = command
    throw new Error('The reply was lost')
  })
  assert.equal(receipt.queued, true)
  assert.equal(receipt.match.timerStartedAt, first.capturedAt)
  assert.deepEqual(journal.pending, [first])
  await box.sync()
  assert.deepEqual(retried, first)
  assert.equal(journal.pending.length, 0)
})

test('an earlier queued action prevents online kickoff and a verified server conflict is not queued', async () => {
  let journal = { ...initial(), baseMatch: preMatch, pending: [{ id: 'prior' }] }
  const box = createMatchDayOutbox({ key: 'kickoff-sequence-test', read: async () => journal,
    update: async () => assert.fail('The archive must not change') })
  await assert.rejects(box.kickoffOnline('kickoff-3', preMatch, async () => assert.fail('The request must not be sent')), /Sync saved/)
  journal = { ...journal, pending: [] }
  await assert.rejects(box.kickoffOnline('kickoff-4', preMatch, async () => {
    throw Object.assign(new Error('Match changed'), { code: '40001' })
  }), /Match changed/)
})

test('an in-flight kickoff holds other kickoff and capture calls for the same fixture only', async () => {
  let resolve
  const wait = new Promise(done => { resolve = done })
  const create = key => createMatchDayOutbox({ key, read: async () => ({ ...initial(), baseMatch: preMatch }),
    update: async () => assert.fail('The archive must not change') })
  const first = create('fixture-key').kickoffOnline('first', preMatch, async () => wait)
  const sameFixture = create('fixture-key')
  await assert.rejects(sameFixture.kickoffOnline('duplicate', preMatch, async () => assert.fail('Duplicate kickoff')), /Wait for/)
  await assert.rejects(sameFixture.enqueue({ id: 'score' }), /still being confirmed/)
  assert.equal((await create('other-fixture-key').kickoffOnline('other', preMatch, async () => match)).queued, false)
  resolve(match)
  await first
})

for (const archiveChanged of [false, true]) {
  test(`an uncertain kickoff after leaving the view ${archiveChanged ? 'cannot write after the archive scope changes' : 'is still queued for the original account'}`, async () => {
    let journal = { ...initial(), baseMatch: preMatch }
    let reject, sent, scopeCurrent = true
    const sentPromise = new Promise(resolve => { sent = resolve })
    const network = new Promise((_resolve, fail) => { reject = fail })
    const box = createMatchDayOutbox({ key: 'kickoff-unmount-test', read: async () => journal,
      update: async change => (journal = change(journal)), onChange: () => assert.fail('The closed view must not receive the receipt') })
    const result = box.kickoffOnline('kickoff-leave-view', preMatch, command => { sent(command); return network }, () => {
      if (!scopeCurrent) throw new Error('Archive scope changed')
    })
    const command = await sentPromise
    box.stop()
    scopeCurrent = !archiveChanged
    reject(new Error('Response was lost'))
    if (archiveChanged) {
      await assert.rejects(result, /Archive scope changed/)
      assert.deepEqual(journal.pending, [])
    } else {
      assert.equal((await result).queued, true)
      assert.deepEqual(journal.pending, [command])
    }
  })
}

test('header sync activity covers the actual send and stops once the durable queue is empty', async () => {
  let journal = { ...initial(), pending: [{ id: 'pending-one', kind: 'score', payload: { homeScore: 1, awayScore: 0 } }] }
  const activity = []
  let finish, start
  const started = new Promise(resolve => { start = resolve })
  const box = createMatchDayOutbox({ read: async () => journal, update: async change => (journal = change(journal)),
    send: () => { start(); return new Promise(resolve => { finish = resolve }) }, onSyncStateChange: value => activity.push(value) })
  const syncing = box.sync()
  await started
  assert.deepEqual(activity, [true])
  finish({ ...match, homeScore: 1 })
  await syncing
  assert.deepEqual(activity, [true, false])
  assert.equal(journal.pending.length, 0)
  await box.sync()
  assert.deepEqual(activity, [true, false], 'An empty queue must not show a saving spinner')
})

test('a stopped account cannot send a command after its deferred journal read resolves', async () => {
  let finishRead, sends = 0
  const activity = []
  const box = createMatchDayOutbox({ read: () => new Promise(resolve => { finishRead = resolve }), update: async change => change(initial()),
    send: async () => { sends++; return match }, onSyncStateChange: value => activity.push(value) })
  const syncing = box.sync()
  box.stop()
  finishRead({ ...initial(), pending: [{ id: 'old-account-command' }] })
  await syncing
  assert.equal(sends, 0)
  assert.deepEqual(activity, [])
})

test('identical recent server snapshots do not rewrite encrypted journals, but changes and old verification do', async () => {
  let journal = { ...initial(), verifiedAt: new Date().toISOString() }
  let writes = 0
  let transactions = 0
  let fullReads = 0
  const box = createMatchDayOutbox({ read: async () => { fullReads++; return journal }, readCommitted: async () => structuredClone(journal), update: async change => {
    transactions++
    const next = change(journal)
    if (next !== journal) writes++
    journal = next
    return next
  }, send: async () => { throw new Error('No action should be sent') } })
  assert.deepEqual(await box.load(), journal)
  await box.refresh(structuredClone(match))
  assert.equal(writes, 0)
  assert.equal(fullReads, 0)
  assert.equal(transactions, 0)
  const updated = { ...match, homeScore: 1, updatedAt: new Date().toISOString() }
  await box.refresh(updated)
  assert.equal(writes, 1)
  journal = { ...journal, verifiedAt: new Date(Date.now() - 60001).toISOString() }
  await box.refresh(updated)
  assert.equal(writes, 2)
  journal = { ...journal, error: 'Earlier cache failure' }
  await box.refresh(updated)
  assert.equal(writes, 3)
  assert.equal(journal.error, '')
  assert.equal(transactions, 3)
})
const goal = (id, minute = 5) => ({ id, kind: 'event', capturedAt: iso(minute), payload: { eventType: 'goal', teamSide: 'club', minute, scorerName: 'FP TEST' } })

test('a delayed committed load or refresh cannot replace newly published pending actions', async () => {
  for (const operation of ['load', 'refresh']) {
    let journal = { ...initial(), verifiedAt: new Date().toISOString() }
    let releaseSnapshot
    const published = []
    const box = createMatchDayOutbox({
      read: async () => journal,
      readCommitted: () => {
        const snapshot = structuredClone(journal)
        return new Promise(resolve => { releaseSnapshot = () => resolve(snapshot) })
      },
      update: async change => (journal = change(journal)),
      send: async () => { throw new Error('No action should be sent') },
      onChange: value => published.push(value.pending.map(command => command.id)),
    })
    const reading = box[operation](match)
    await box.enqueue(goal('new-goal'))
    releaseSnapshot()
    assert.deepEqual((await reading).pending.map(command => command.id), ['new-goal'])
    assert.deepEqual(published, [['new-goal']])
  }
})

test('a delayed committed refresh cannot restore a pending action already acknowledged by sync', async () => {
  const capturedAt = new Date().toISOString()
  let journal = { ...initial(), verifiedAt: capturedAt, pending: [goal('confirmed-goal')] }
  const updated = { ...match, awayScore: 1, updatedAt: capturedAt }
  let releaseSnapshot
  const published = []
  const box = createMatchDayOutbox({
    read: async () => journal,
    readCommitted: () => {
      const snapshot = structuredClone(journal)
      return new Promise(resolve => { releaseSnapshot = () => resolve(snapshot) })
    },
    update: async change => (journal = change(journal)),
    send: async () => updated,
    onChange: value => published.push(value.pending.map(command => command.id)),
  })
  const reading = box.refresh(match)
  await box.sync()
  releaseSnapshot()
  assert.deepEqual((await reading).pending, [])
  assert.deepEqual(published, [[]])
  assert.equal(journal.baseMatch.awayScore, 1)
})

test('definitively rejected substitution can be corrected without losing later full time or captured times', async () => {
  let journal = appendMatchDayCommand(initial(), { id:'bad-sub', kind:'event', capturedAt:iso(3), payload:{eventType:'substitution',teamSide:'club',minute:3,playerName:'Paul',playerOnName:'Other: Pat',notes:'Keep note'} })
  for (const [index, action] of ['resume','hydration','resume','full_time'].entries()) journal = appendMatchDayCommand(journal,{id:`timer-${index}`,kind:'timer',payload:{action},capturedAt:iso(4+index)})
  const original = structuredClone(journal.pending)
  const sent = []
  const box = createMatchDayOutbox({read:async()=>journal,update:async fn=>(journal=fn(journal)),send:async(command,base)=>{
    if(command.id==='bad-sub') throw Object.assign(new Error('Choose one eligible Match Player from this fixture Team.'),{code:'22023'})
    sent.push(command);return {...projectMatchDayOutbox({baseMatch:base,pending:[command]}),updatedAt:command.capturedAt}
  }})
  await box.sync()
  assert.equal(canCorrectMatchDayCommand(journal),true)
  assert.equal(canCorrectMatchDayCommand({...journal,error:'Choose one selected Match squad Player On from this fixture Team.'}),true)
  for (const errorCode of ['', '42501', '40001']) assert.equal(canCorrectMatchDayCommand({...journal,errorCode}),false)
  await box.correctRejected({commandId:'bad-sub',id:'fixed-sub',payload:{...original[0].payload,playerName:'Other: Paul',participantType:'other'}})
  assert.equal(journal.pending[1].previousCommandId,'fixed-sub')
  assert.deepEqual(journal.pending.slice(2),original.slice(2))
  assert.equal(journal.pending[0].capturedAt,original[0].capturedAt)
  assert.equal(journal.pending[0].payload.notes,'Keep note')
  assert.deepEqual(journal.corrections[0].original,original[0])
  await box.sync()
  assert.equal(journal.pending.length,0)
  assert.equal(journal.baseMatch.status,'full_time')
  assert.equal(journal.baseMatch.events.length,1)
  assert.equal(sent.length,5)
})

test('uncertain transport errors cannot be rewritten and invalid roster names are caught before saving', async () => {
  let journal = appendMatchDayCommand(initial(),{id:'card',kind:'event',capturedAt:iso(3),payload:{eventType:'red_card',teamSide:'club',playerName:'Coach: Dave'}})
  const box = createMatchDayOutbox({read:async()=>journal,update:async fn=>(journal=fn(journal)),send:async()=>{throw new Error('Response lost')}})
  await box.sync()
  await assert.rejects(box.correctRejected({commandId:'card',id:'new',payload:journal.pending[0].payload}),/Sync saved actions first/)
  assert.equal(journal.pending[0].id,'card')
  assert.throws(()=>validateCoachMatchDayEventParticipants({eventType:'substitution',teamSide:'club',playerName:'Paul'},[]),/selected squad player/)
  const card = validateCoachMatchDayEventForm({eventType:'red_card',teamSide:'club',participantType:'coach',playerName:'Dave',minute:3})
  assert.equal(validateCoachMatchDayEventParticipants(card,[]).playerName,'Coach: Dave')
})

test('a rejected goal is corrected after reload and its queued actions sync exactly once in order', async () => {
  const ownGoal = { eventType: 'goal', teamSide: 'opponent', isOwnGoal: true, minute: 35, stoppageMinute: 2, notes: 'Original note' }
  let journal = appendMatchDayCommand(initial(), { id: 'invalid-goal', kind: 'event', payload: ownGoal, capturedAt: iso(36) })
  const attempts = []
  const accepted = new Map()
  let responseLost = false
  const box = createMatchDayOutbox({
    read: async () => journal,
    update: async (change) => (journal = change(journal)),
    send: async (command, base) => {
      attempts.push(command.id)
      if (command.id === 'invalid-goal') {
        throw Object.assign(new Error('Choose a linked scorer or explicitly choose Other.'), { code: 'P0001' })
      }
      if (accepted.has(command.id)) return accepted.get(command.id)
      const result = { ...projectMatchDayOutbox({ baseMatch: base, pending: [command] }), updatedAt: command.capturedAt }
      accepted.set(command.id, result)
      if (command.id === 'fixed-goal' && !responseLost) {
        responseLost = true
        throw new Error('Response lost')
      }
      return result
    },
  })
  await box.sync()
  await box.enqueue({ id: 'another-goal', kind: 'event', payload: { eventType: 'goal', teamSide: 'opponent', minute: 52 }, capturedAt: iso(52) })
  await box.enqueue({ id: 'finish', kind: 'timer', payload: { action: 'full_time' }, capturedAt: iso(71) })
  journal = JSON.parse(JSON.stringify(journal))
  assert.equal(canCorrectMatchDayCommand(journal), true)
  assert.equal(canCorrectMatchDayCommand({ ...journal, errorCommandId: 'finish' }), false)
  await box.sync()
  assert.deepEqual(attempts, ['invalid-goal'])
  const [invalid, next, finish] = journal.pending
  const corrected = validateCoachMatchDayEventParticipants(validateCoachMatchDayEventForm({
    ...ownGoal, scorerParticipantType: 'other', scorerName: 'Match-only scorer',
  }))
  await box.correctRejected({ commandId: invalid.id, id: 'fixed-goal', payload: { ...corrected, minute: 99, notes: 'Do not change' } })
  assert.equal(journal.pending[0].capturedAt, invalid.capturedAt)
  assert.equal(journal.pending[0].payload.minute, 35)
  assert.equal(journal.pending[0].payload.stoppageMinute, 2)
  assert.equal(journal.pending[0].payload.notes, ownGoal.notes)
  assert.equal(journal.pending[0].payload.isOwnGoal, true)
  assert.deepEqual(journal.pending.slice(1), [{ ...next, previousCommandId: 'fixed-goal' }, finish])
  await box.sync()
  assert.equal(canCorrectMatchDayCommand(journal), false)
  assert.equal(journal.pending.length, 3)
  await box.sync()
  assert.deepEqual(attempts, ['invalid-goal', 'fixed-goal', 'fixed-goal', 'another-goal', 'finish'])
  assert.equal(journal.pending.length, 0)
  assert.equal(journal.baseMatch.status, 'full_time')
  assert.equal(journal.baseMatch.homeScore, 2)
  assert.deepEqual(journal.baseMatch.events.map(event => event.id), ['fixed-goal', 'another-goal'])
})

test('scorer validation accepts a selected player or an explicit Other and preserves anonymous opponent goals', () => {
  const players = [{ id: 'scorer' }, { id: 'assist' }]
  const validate = (form) => validateCoachMatchDayEventParticipants(validateCoachMatchDayEventForm({
    eventType: 'goal', minute: 40, ...form,
  }), players)
  for (const form of [{}, { scorerPlayerId: 'stale' }, { teamSide: 'opponent', isOwnGoal: true }]) {
    assert.throws(() => validate(form), /Choose an eligible scorer/)
  }
  assert.equal(validate({ scorerParticipantType: 'other', scorerName: 'Match-only scorer' }).scorerName, 'Other: Match-only scorer')
  assert.equal(validate({ scorerPlayerId: 'scorer', assistPlayerId: 'assist' }).assistPlayerId, 'assist')
  assert.throws(() => validate({ scorerPlayerId: 'scorer', assistPlayerId: 'scorer' }), /different eligible assist/)
  assert.throws(() => validate({ scorerPlayerId: 'scorer', assistName: 'Unknown' }), /different eligible assist/)
  assert.doesNotThrow(() => validate({ teamSide: 'opponent' }))
  assert.doesNotThrow(() => validate({ teamSide: 'club', isOwnGoal: true }))
})

test('server notification retries retain failure and preserve the recorded score and recipient scope', async () => {
  const calls = []
  const command = { id: 'command', match: { id: 'fixture', home_score: 1, away_score: 0 }, type: 'goal', eventId: 'event' }
  const client = {
    async rpc(name, args) {
      calls.push({ name, args })
      return { data: name.startsWith('claim_') ? [command] : name.startsWith('get_') ? ['parent-1', 'parent-1', 'parent-2'] : null }
    },
    from() { return { select() { return this }, eq() { return this }, is() { return this }, async maybeSingle() { return { data: { teams: {name:'FP TEST'}, clubs: {name:'FP TEST',status:'active'} } } } } },
  }
  let first = true
  const deliver = async input => {
    assert.equal(input.match.home_score,1)
    assert.equal(input.eventId,'event')
    assert.deepEqual(input.targetParentLinkIds,['parent-1','parent-2'])
    const result = { mobileFailed: first ? 1 : 0, webFailed: 0 }
    first = false
    return result
  }
  assert.deepEqual(await deliverCoachMatchDayCommands('command','coach',{client,deliver}),{completed:0,failed:1})
  assert.match(calls.at(-1).args.error_value,/not accepted/)
  assert.deepEqual(calls[0].args,{command_id_value:'command',actor_user_id_value:'coach'})
  assert.deepEqual(await deliverCoachMatchDayCommands('command','coach',{client,deliver}),{completed:1,failed:0})
  assert.equal(calls.at(-1).args.error_value,'')
})

test('Coach can record goals offline only with a prepared fixture and active mutation authority', () => {
  const context = { role: 'coach', roleRank: 30, paymentAccess: { canMutate: true } }
  assert.equal(getCoachMatchDayActions({ context, match, stale: true }).canRecordEvents, false)
  const actions = getCoachMatchDayActions({ context, match, stale: true, offlineReady: true })
  assert.equal(actions.canRecordEvents, true)
  assert.ok(actions.timerActions.some(item => item.action === 'half_time'))
  assert.equal(actions.canSaveFinalReport, false)
  assert.equal(actions.canSelectVolunteers, false)
  assert.equal(getCoachMatchDayActions({ context: { ...context, paymentAccess: { canMutate: false } }, match, stale: true, offlineReady: true }).canRecordEvents, false)
  assert.equal(getCoachMatchDayActions({ context: { ...context, role: 'parent_portal' }, match, stale: true, offlineReady: true }).canRecordEvents, false)
  assert.equal(getCoachMatchDayActions({ context, match: { ...match, status: 'full_time', timerStatus: 'full_time' }, stale: true, offlineReady: true }).canRecordEvents, false)
})

test('server clock clears replace earlier local clock anchors after sync', () => {
  const merged = mergeMatchDayCommandSnapshot({ ...match, timerPausedAt: iso(10), fullTimeResumeStatus: 'live', requestScorer: true },
    { timer_started_at: null, timer_paused_at: null, full_time_resume_status: null, request_scorer: false })
  assert.equal(merged.timer_started_at ?? merged.timerStartedAt ?? '', '')
  assert.equal(merged.timer_paused_at ?? merged.timerPausedAt ?? '', '')
  assert.equal(merged.full_time_resume_status ?? merged.fullTimeResumeStatus ?? '', '')
  assert.equal(merged.request_scorer === true || merged.requestScorer === true, false)
  assert.equal(merged.teamId, match.teamId)
})

test('screen and app sync share a lock and preserve pending actions when the screen closes', async () => {
  let release
  let calls = 0
  const h = harness(async () => { calls += 1; if (calls === 1) await new Promise(resolve => { release = resolve }); return { ...match, awayScore: 1 } })
  const screen = createMatchDayOutbox({ ...h.options, key: 'same-fixture' })
  const app = createMatchDayOutbox({ ...h.options, key: 'same-fixture' })
  await screen.enqueue(goal('goal-1'))
  const first = screen.sync()
  await new Promise(resolve => setImmediate(resolve))
  await app.sync()
  assert.equal(calls, 1)
  screen.stop()
  release()
  await first
  assert.equal(h.get().pending.length, 1)
  await app.sync()
  assert.equal(h.get().pending.length, 0)
})

test('offline goal, pause, restart and half time preserve the recorded clock across a restart', () => {
  let journal = appendMatchDayCommand(initial(), goal('goal-1'))
  journal = appendMatchDayCommand(journal, { id: 'pause', kind: 'timer', payload: { action: 'pause' }, capturedAt: iso(10) })
  assert.equal(getMatchTimerElapsedSeconds(projectMatchDayOutbox(journal), at + 15 * 60000), 600)
  journal = appendMatchDayCommand(journal, { id: 'resume', kind: 'timer', payload: { action: 'resume' }, capturedAt: iso(15) })
  journal = appendMatchDayCommand(journal, { id: 'half', kind: 'timer', payload: { action: 'half_time' }, capturedAt: iso(40) })
  const restored = JSON.parse(JSON.stringify(journal))
  const projected = projectMatchDayOutbox(restored)
  assert.equal(projected.awayScore, 1)
  assert.equal(projected.timerElapsedSeconds, 2100)
  assert.equal(projected.status, 'half_time')
  assert.equal(projected.events[0].minute, 5)
  assert.equal(restored.pending[1].previousCommandId, 'goal-1')
})

function harness(send) {
  let journal = initial()
  const changes = []
  const options = { read: async () => structuredClone(journal), update: async change => { journal = change(journal); return structuredClone(journal) }, send,
    onChange: value => changes.push(value) }
  return { controller: createMatchDayOutbox(options), get: () => journal, options, changes }
}

test('lost acknowledgement retries the same ID and never duplicates an accepted goal', async () => {
  const accepted = new Map()
  let loseResponse = true
  const h = harness(async command => {
    if (!accepted.has(command.id)) accepted.set(command.id, { ...match, awayScore: accepted.size + 1, updatedAt: iso(20) })
    if (loseResponse) { loseResponse = false; throw new Error('Connection lost') }
    return accepted.get(command.id)
  })
  await h.controller.enqueue(goal('goal-1'))
  await h.controller.sync()
  assert.equal(h.get().pending.length, 1)
  h.controller.stop()
  const restarted = createMatchDayOutbox(h.options)
  await restarted.sync()
  assert.equal(accepted.size, 1)
  assert.equal(h.get().pending.length, 0)
  assert.equal(h.get().baseMatch.awayScore, 1)
  await restarted.refresh(match)
  assert.equal(h.get().baseMatch.awayScore, 1, 'an old poll cannot replace the acknowledged score')
})

test('new actions recorded during sync survive acknowledgement of the first action', async () => {
  let release
  const gate = new Promise(resolve => { release = resolve })
  const sent = []
  const h = harness(async command => { sent.push(command.id); if (sent.length === 1) await gate; return { ...match, awayScore: sent.length, updatedAt: iso(20 + sent.length) } })
  await h.controller.enqueue(goal('one'))
  const syncing = h.controller.sync()
  await new Promise(resolve => setTimeout(resolve, 0))
  await h.controller.enqueue(goal('two', 6))
  release()
  await syncing
  assert.deepEqual(sent, ['one', 'two'])
  assert.equal(h.get().pending.length, 0)
  assert.equal(h.get().baseMatch.awayScore, 2)
})

test('conflicts retain every action and storage failure is never shown as a saved goal', async () => {
  const h = harness(async () => { throw new Error('Match changed on another device') })
  await h.controller.enqueue(goal('one'))
  await h.controller.enqueue(goal('two', 6))
  await h.controller.sync()
  assert.equal(h.get().pending.length, 2)
  assert.match(h.get().error, /another device/)
  const broken = createMatchDayOutbox({ ...h.options, update: async () => { throw new Error('Disk full') } })
  await assert.rejects(broken.enqueue(goal('three')), /Disk full/)
  assert.equal(h.get().pending.length, 2)
})

test('expired preparation and invalid corrections are rejected before enqueue', () => {
  assert.throws(() => appendMatchDayCommand({ ...initial(), verifiedAt: new Date(at - 86400001).toISOString() }, goal('one')), /24 hours/)
  assert.throws(() => appendMatchDayCommand(initial(), { id: 'score', kind: 'score', capturedAt: iso(1), payload: { homeScore: -1, awayScore: 0 } }), /valid whole/)
})

test('time-critical match pushes use high priority without collapsing pending updates', () => {
  const message = buildMatchDayNativeMessage({ device: { expo_push_token: 'ExpoPushToken[synthetic]', parent_link_id: 'link', detail_level: 'minimal' },
    notificationCopy: { tag: 'match-day-fixture' }, nativePayload: { title: 'Match', minimalBody: 'Goal', detailedBody: 'FP TEST scored', data: { matchDayId: 'fixture' } } })
  assert.equal(message.priority, 'high')
  assert.equal(message.collapseId, undefined)
  assert.equal(message.threadId, 'match-day-fixture')
  assert.equal(message.body, 'Goal')
  assert.equal(message.data.parentLinkId, 'link')
  assert.ok(message.ttl > 0)
})

test('missing provider tickets cannot be counted as successful delivery', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ data: [{ status: 'ok' }] }) })
  try {
    const result = await sendExpoPushMessages([{ to: 'ExpoPushToken[one]' }, { to: 'ExpoPushToken[two]' }])
    assert.equal(result.sent, 1)
    assert.equal(result.failed, 1)
  } finally { globalThis.fetch = original }
})

test('review after a confirmed conflict preserves command identity and uses the latest match version', async () => {
  let conflict = true
  let attempts = 0
  const h = harness(async (command, base) => {
    attempts += 1
    if (conflict) throw Object.assign(new Error('Changed on another device'), { code: '40001' })
    assert.equal(command.id, 'goal-review')
    assert.equal(command.expectedUpdatedAt, iso(10))
    return { ...base, awayScore: 3, updatedAt: iso(11) }
  })
  await h.controller.enqueue(goal('goal-review'))
  const original = structuredClone(h.get().pending[0])
  await assert.rejects(h.controller.reviewAgainstLatest({ ...match, updatedAt: iso(10) }), /Sync saved/)
  await h.controller.sync()
  await h.controller.sync()
  assert.equal(attempts, 1, 'Automatic sync must pause once the server reports a conflict')
  assert.equal(h.get().errorCode, '40001')
  await assert.rejects(h.controller.reviewAgainstLatest({ ...match, id: 'other', updatedAt: iso(10) }), /Refresh/)
  await assert.rejects(h.controller.reviewAgainstLatest({ ...match, status: 'full_time', updatedAt: iso(10) }), /Refresh/)
  await h.controller.reviewAgainstLatest({ ...match, awayScore: 2, updatedAt: iso(10) })
  assert.deepEqual(h.get().pending[0].payload, original.payload)
  assert.equal(h.get().pending[0].capturedAt, original.capturedAt)
  assert.equal(h.get().pending[0].id, original.id)
  conflict = false
  await h.controller.sync()
  assert.equal(h.get().pending.length, 0)
  assert.equal(h.get().baseMatch.awayScore, 3)
})

test('Coach can explicitly remove only a redundant rejected start and retain the queued goal', async () => {
  const h = harness(async () => { throw Object.assign(new Error('Changed on another device'), { code: '40001' }) })
  await h.controller.enqueue({ id: 'start', kind: 'timer', payload: { action: 'start' }, capturedAt: iso(1) })
  await h.controller.enqueue(goal('goal-after-start', 5))
  await h.controller.sync()
  const original = structuredClone(h.get().pending[1])
  const latest = { ...match, status: 'live', currentMatchPhase: 'first_half', timerStatus: 'running', updatedAt: iso(3) }
  await assert.rejects(h.controller.reviewAgainstLatest(latest), /already running/)
  await assert.rejects(h.controller.reviewAgainstLatest(latest, { removeRedundantStart: true, expectedIds: ['start'] }), /changed/)
  await h.controller.reviewAgainstLatest(latest, { removeRedundantStart: true, expectedIds: ['start', 'goal-after-start'] })
  assert.equal(h.get().pending[0].id, original.id)
  assert.deepEqual(h.get().pending[0].payload, original.payload)
  assert.equal(h.get().pending[0].capturedAt, original.capturedAt)
  assert.equal(h.get().pending[0].expectedUpdatedAt, latest.updatedAt)
  assert.equal(h.get().pending[0].previousCommandId, null)
})

test('an uncertain timeout cannot rebase a command that might already have been accepted', async () => {
  const h = harness(async () => { throw new Error('Request timed out') })
  await h.controller.enqueue(goal('uncertain'))
  await h.controller.sync()
  await assert.rejects(h.controller.reviewAgainstLatest({ ...match, updatedAt: iso(10) }), /Sync saved/)
  assert.equal(h.get().pending[0].expectedUpdatedAt, match.updatedAt)
})

test('Coach can conclude a parent-scored full time match with prepared offline authority', () => {
  const context = { role: 'coach', roleRank: 30, paymentAccess: { canMutate: true } }
  const finished = { ...match, status: 'full_time', timerStatus: 'full_time', currentMatchPhase: 'full_time', isScorer: false }
  assert.ok(getCoachMatchDayActions({ context, match: finished }).timerActions.some(item => item.action === 'conclude'))
  assert.ok(getCoachMatchDayActions({ context, match: finished, stale: true, offlineReady: true }).timerActions.some(item => item.action === 'conclude'))
  assert.ok(!getCoachMatchDayActions({ context, match: finished, stale: true, offlineReady: false }).timerActions.some(item => item.action === 'conclude'))
  assert.ok(!getCoachMatchDayActions({ context: { ...context, roleRank: 0 }, match: finished, stale: true, offlineReady: true }).timerActions.some(item => item.action === 'conclude'))
})


test('queued conclusion survives relaunch after earlier actions and closes local writes', async () => {
  let journal = appendMatchDayCommand(initial(), { id: 'score', kind: 'score', payload: { homeScore: 2, awayScore: 1 }, capturedAt: iso(1) })
  journal = appendMatchDayCommand(journal, { id: 'full', kind: 'timer', payload: { action: 'full_time' }, capturedAt: iso(2) })
  journal = appendMatchDayCommand(journal, { id: 'conclude', kind: 'timer', payload: { action: 'conclude' }, capturedAt: iso(3) })
  const projected = projectMatchDayOutbox(journal)
  assert.equal(projected.concludedAt, iso(3))
  assert.equal(projected.homeScore, 2)
  assert.throws(() => appendMatchDayCommand(journal, { id: 'after', kind: 'score', payload: { homeScore: 3, awayScore: 1 }, capturedAt: iso(4) }), /closed/)
  journal = JSON.parse(JSON.stringify(journal))
  const sent = []
  const box = createMatchDayOutbox({ read: async () => journal, update: async fn => (journal = fn(journal)), send: async (command, base) => {
    sent.push(command.id)
    return { ...projectMatchDayOutbox({ baseMatch: base, pending: [command] }), updatedAt: command.capturedAt }
  } })
  await box.sync()
  assert.deepEqual(sent, ['score', 'full', 'conclude'])
  assert.equal(journal.pending.length, 0)
  assert.equal(journal.baseMatch.homeScore, 2)
  assert.equal(journal.baseMatch.concludedAt, iso(3))
})

test('consecutive online goals use their confirmed revisions ahead of blocked archive writes', async () => {
  const journal = initial()
  const box = createMatchDayOutbox({ key: 'goals-online-fast', readCommitted: async () => journal,
    update: async () => assert.fail('The score must not wait for an archive write') })
  const send = async (command, base) => {
    assert.equal(command.expectedUpdatedAt, base.updatedAt)
    return { ...base, updatedAt: iso(base.awayScore + 1), awayScore: base.awayScore + 1,
      events: [...base.events, { id: 'event-' + command.id, requestId: command.id }] }
  }
  const goal = { id: 'first', kind: 'event', payload: { eventType: 'goal', teamSide: 'club' }, capturedAt: iso(4) }
  const first = await box.captureOnline(goal, match, send)
  assert.equal(first.queued, false)
  assert.equal(first.match.awayScore, 1)
  const second = await box.captureOnline({ ...goal, id: 'second' }, first.match, send)
  assert.equal(second.match.awayScore, 2)
  assert.deepEqual(second.match.events.map(event => event.requestId), ['first', 'second'])
})

test('a lost goal response is retried unchanged and a later clock action stays behind it', async () => {
  let journal = initial()
  const calls = []
  const goal = { id: 'goal', kind: 'event', payload: { eventType: 'goal', teamSide: 'club' }, capturedAt: iso(3) }
  const confirmed = { ...match, awayScore: 1, updatedAt: iso(3), events: [{ id: 'one-goal', requestId: goal.id }] }
  const box = createMatchDayOutbox({ key: 'goals-ambiguous', read: async () => journal,
    update: async change => (journal = change(journal)), send: async (command, base) => {
      calls.push(command)
      return command.id === goal.id ? confirmed : { ...base, status: 'half_time', updatedAt: iso(5) }
    } })
  const result = await box.captureOnline(goal, match, async command => { calls.push(command); throw new Error('Response lost') })
  assert.equal(result.match.awayScore, 1)
  assert.equal(result.queued, true)
  const timer = { id: 'ht', kind: 'timer', payload: { action: 'half_time' }, capturedAt: iso(4) }
  assert.equal(await box.captureOnline(timer, match, async () => assert.fail('Must respect prior goal')), null)
  await box.enqueue(timer, match)
  await box.sync()
  assert.deepEqual(calls[0], calls[1])
  assert.equal(calls[2].previousCommandId, goal.id)
  assert.equal(journal.baseMatch.awayScore, 1)
  assert.deepEqual(journal.baseMatch.events, confirmed.events)
  assert.equal(journal.baseMatch.status, 'half_time')
  assert.deepEqual(journal.pending, [])
})

test('an offline action can follow a confirmed goal before its archive refresh finishes', async () => {
  let journal = initial()
  const box = createMatchDayOutbox({ key: 'goal-to-offline', read: async () => journal,
    update: async change => (journal = change(journal)) })
  const goal = { id: 'goal', kind: 'event', payload: { eventType: 'goal', teamSide: 'club' }, capturedAt: iso(3) }
  const confirmed = { ...match, awayScore: 1, updatedAt: iso(3), events: [{ id: 'goal-event', requestId: goal.id }] }
  await box.captureOnline(goal, match, async () => confirmed)
  assert.equal(journal.baseMatch.awayScore, 0, 'The archive has not yet cached the receipt')
  const pause = { id: 'pause-offline', kind: 'timer', payload: { action: 'pause' }, capturedAt: iso(4) }
  await box.enqueue(pause, confirmed, iso(3))
  assert.equal(journal.verifiedAt, iso(3))
  assert.equal(journal.pending[0].expectedUpdatedAt, confirmed.updatedAt)
  assert.equal(projectMatchDayOutbox(journal).awayScore, 1)
  assert.equal(projectMatchDayOutbox(journal).timerStatus, 'paused')
})
