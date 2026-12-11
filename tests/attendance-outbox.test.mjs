import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { performance } from 'node:perf_hooks'
import { createRequire } from 'node:module'
import { randomBytes } from 'node:crypto'

const coreSource = fs.readFileSync(new URL('../apps/mobile-core/src/attendanceOutboxCore.js', import.meta.url), 'utf8')
const core = await import(`data:text/javascript;base64,${Buffer.from(coreSource).toString('base64')}`)
const clone = value => JSON.parse(JSON.stringify(value))
const prep = { route: 'parent_match', target: { parentLinkId: 'synthetic-parent', requestId: 'synthetic-request', eventId: 'synthetic-event', playerId: 'synthetic-player', clubId: 'synthetic-club', teamId: 'synthetic-team' }, baseline: { revision: '0', status: 'pending', respondedAt: null } }
const saved = { outcome: 'saved', current: { revision: '1', status: 'available', respondedAt: '2026-10-05T00:00:00Z' }, result: { changed: true, respondedAt: '2026-10-05T00:00:00Z' } }
function deferred() { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b }); return { promise, resolve, reject } }
const flush = async () => { for (let i=0; i<20; i++) await Promise.resolve() }
function harness(options={}) {
  let commands = clone(options.commands || []), current=true, online=options.online ?? false, id=0
  const reactions=[], changes=[], calls=[], receipts=[]
  const engine=core.createAttendanceOutbox({ scope: options.scope || 'synthetic-user:synthetic-parent',
    read: async () => clone(commands), update: async change => { if (options.storageGate) await options.storageGate.promise; if (options.storageError) throw options.storageError; commands=clone(change(commands)); return clone(commands) },
    makeId: () => `synthetic-command-${++id}`, now: options.now || (() => 100), canSend: () => online, isCurrent: () => current,
    execute: async command => { calls.push(clone(command)); return options.execute ? options.execute(command) : clone(saved) },
    notify: options.notify, onReaction: command => reactions.push({ command, at: performance.now() }), onChange: value => changes.push(clone(value)),
    onReceipt: command => receipts.push(clone(command)) })
  return { engine, reactions, changes, calls, receipts, read: () => commands, offline: () => { online=false }, connect: () => { online=true }, invalidate: () => { current=false } }
}

const coachPrep = { ...prep, route: 'coach_player_match', target: { eventId: prep.target.eventId, playerId: prep.target.playerId, clubId: prep.target.clubId, teamId: prep.target.teamId } }
const preferOnline = { preferOnline: true }

test('a current Coach online answer closes on its server receipt without writing the encrypted archive', async () => {
  const network = deferred(), f = harness({ online: true, execute: () => network.promise, storageError: new Error('Unexpected archive write') })
  const acceptance = f.engine.enqueue(coachPrep, 'available', 'Synthetic fixture', preferOnline)
  await flush()
  assert.equal(f.reactions[0].command.status, 'sending')
  assert.equal(f.calls.length, 1)
  assert.deepEqual(f.receipts, [])
  network.resolve(saved)
  const confirmed = await acceptance
  assert.equal(confirmed.status, 'saved')
  assert.deepEqual(confirmed.receipt, saved)
  assert.deepEqual(f.receipts, [confirmed])
  assert.deepEqual(f.read(), [])
})

test('an ambiguous Coach reply retry preserves the command ID, target and original baseline', async () => {
  const retry = deferred()
  let attempts = 0
  const f = harness({ online: true, execute: () => {
    if (++attempts === 1) throw new Error('Response was lost')
    return retry.promise
  } })
  const queued = await f.engine.enqueue(coachPrep, 'available', 'Synthetic fixture', preferOnline)
  await flush()
  assert.equal(queued.status, 'pending')
  assert.equal(f.reactions[1].command.status, 'persisting')
  assert.equal(f.read()[0].id, queued.id)
  assert.equal(f.calls.length, 2)
  assert.equal(f.calls[1].id, f.calls[0].id)
  assert.equal(f.calls[1].response, f.calls[0].response)
  assert.deepEqual(f.calls[1].preparation, f.calls[0].preparation)
  retry.resolve({ ...saved, duplicate: true })
  await f.engine.sync()
  assert.equal(f.read()[0].status, 'saved')
})

test('a queued Coach answer keeps priority when the device reconnects', async () => {
  const f = harness()
  const queued = await f.engine.enqueue(coachPrep, 'available', 'Synthetic fixture', preferOnline)
  assert.equal(queued.status, 'pending')
  assert.equal(f.calls.length, 0)
  f.connect()
  await assert.rejects(f.engine.enqueue(coachPrep, 'unavailable', 'Synthetic fixture', preferOnline), /already pending/)
  assert.equal(f.calls.length, 0)
})

test('a new Training request retains the previous unsettled command without showing its answer', async () => {
  const original = { ...coachPrep, route: 'coach_player_training', target: { ...coachPrep.target, occurrenceDate: '2026-12-11', requestId: 'original' } }
  const replacement = { ...original, target: { ...original.target, requestId: 'replacement' } }
  const scope = 'coach-test-scope'
  const f = harness({ scope })
  await f.engine.enqueue(original, 'available')
  const shown = core.projectAttendanceChoice({ attendancePreparation: replacement }, f.read(), scope, replacement)
  assert.equal(shown.attendancePending, true)
  assert.equal(shown.status, 'pending')
  f.connect()
  await assert.rejects(f.engine.enqueue(replacement, 'unavailable', 'Training', preferOnline), /already pending/)
  assert.equal(f.calls.length, 0)
})

test('an online Coach conflict and a permission rejection are never confirmed or queued', async () => {
  const conflict = { outcome: 'conflict', current: { ...saved.current, status: 'unavailable' } }
  const f = harness({ online: true, execute: async () => conflict })
  const result = await f.engine.enqueue(coachPrep, 'available', 'Synthetic fixture', preferOnline)
  assert.equal(result.status, 'conflict')
  assert.deepEqual(f.receipts, [result])
  assert.deepEqual(f.read(), [])
  const denied = harness({ online: true, execute: async () => { throw Object.assign(new Error('Access changed'), { code: '42501' }) } })
  await assert.rejects(denied.engine.enqueue(coachPrep, 'available', 'Synthetic fixture', preferOnline), /Access changed/)
  assert.deepEqual(denied.read(), [])
  assert.deepEqual(denied.receipts, [])
})

test('a second Coach screen cannot send the same response while the first still owns the target', async () => {
  const network = deferred(), scope = 'coach-test-scope'
  const response = core.withCoachAttendanceResponse(scope, coachPrep, () => network.promise)
  const raw = { route: coachPrep.route, target: { eventId: prep.target.eventId, playerId: prep.target.playerId } }
  await assert.rejects(core.withCoachAttendanceResponse(scope, raw, () => assert.fail('Second write')), /still being saved/)
  await core.withCoachAttendanceResponse(scope, { ...raw, target: { ...raw.target, playerId: 'another-player' } }, async () => {})
  network.resolve()
  await response
  await core.withCoachAttendanceResponse(scope, raw, async () => {})
})

test('Coach self attendance uses the same lock before and after server preparation', async () => {
  const network = deferred(), scope = 'coach-test-scope'
  const raw = { route: 'coach_self_training', target: { attendanceId: 'attendance' } }
  const canonical = { ...raw, target: { ...raw.target, eventId: 'event', requestId: 'request', occurrenceDate: '2026-12-11' } }
  const response = core.withCoachAttendanceResponse(scope, canonical, () => network.promise)
  await assert.rejects(core.withCoachAttendanceResponse(scope, raw, () => assert.fail('Second write')), /still being saved/)
  network.resolve()
  await response
})

test('visible pending callback <=1 second precedes blocked encrypted write and any network call', async () => {
  const gate=deferred(), f=harness({ storageGate: gate, online:true }), start=performance.now()
  let closed=false
  const acceptance=f.engine.enqueue(prep,'available','Synthetic fixture').then(() => { closed=true })
  assert.equal(f.reactions.length,1)
  const elapsed=f.reactions[0].at-start
  assert.ok(elapsed<=1000, `Synthetic callback ${elapsed} ms`)
  assert.equal(f.reactions[0].command.status,'persisting')
  assert.equal(closed,false)
  assert.equal(f.calls.length,0)
  gate.resolve()
  await acceptance
  assert.equal(closed,true)
  await f.engine.sync()
  assert.equal(f.read()[0].status,'saved')
})

test('Coach rows available before enrichment retain queued and server-confirmed responses for their exact target', () => {
  const choice = { route: 'coach_player_match', target: { eventId: 'synthetic-event', playerId: 'synthetic-player' } }
  const baseline = { revision: '0', status: 'pending', respondedAt: null }
  const scope = 'coach-test-scope'
  const target = { ...choice.target, clubId: 'synthetic-club', teamId: 'synthetic-team' }
  const command = core.createAttendanceCommand({ id: 'command', scope, preparation: { ...choice, target, baseline }, response: 'available' })
  const earlyRow = { status: 'pending', respondedAt: '' }
  assert.equal(core.projectAttendanceChoice(earlyRow, [command], scope, choice).attendancePending, true)
  assert.equal(core.projectAttendanceChoice(earlyRow, [command], 'another-scope', choice), earlyRow)
  assert.equal(core.hasUnsettledAttendanceChoice([command], scope, choice), true)
  assert.equal(core.hasUnsettledAttendanceChoice([command], scope, { ...choice, target: { ...choice.target, playerId: 'another-player' } }), false)
  const confirmed = { ...command, status: 'saved', receipt: saved }
  assert.equal(core.hasUnsettledAttendanceChoice([confirmed], scope, choice), false)
  const shown = core.projectAttendanceChoice(earlyRow, [confirmed], scope, choice)
  assert.equal(shown.status, 'available')
  assert.equal(shown.attendancePreparation, undefined, 'A display-only receipt cannot authorise a new offline response')
  const later = { status: 'unavailable', respondedAt: '2026-10-06T00:00:00Z' }
  assert.equal(core.projectAttendanceChoice(later, [confirmed], scope, choice), later)
  const review = { ...command, status: 'conflict', receipt: { current: { ...saved.current, status: 'unavailable' } } }
  const conflicted = core.projectAttendanceChoice(earlyRow, [review], scope, choice)
  assert.equal(conflicted.status, 'unavailable')
  assert.equal(conflicted.attendancePendingStatus, 'conflict')
})

test('safe closure does not wait for delayed network and remains visibly pending', async () => {
  const network=deferred(), f=harness({ online:true, execute:()=>network.promise })
  const command=await f.engine.enqueue(prep,'available')
  await flush()
  assert.equal(command.status,'pending')
  assert.equal(f.read()[0].status,'sending')
  const item=core.projectAttendanceChoice({attendancePreparation:prep,responseState:'pending',canChangeResponse:true},f.read(),'synthetic-user:synthetic-parent')
  assert.equal(item.responseState,'available'); assert.equal(item.attendancePending,true); assert.equal(item.canChangeResponse,true)
  network.resolve(saved)
  await f.engine.sync()
  assert.equal(f.read()[0].status,'saved')
})

test('storage failure has reaction but no durable receipt, closure or mutation', async () => {
  const f=harness({ online:true, storageError:new Error('Synthetic disk full') })
  await assert.rejects(f.engine.enqueue(prep,'available'),/disk full/)
  assert.equal(f.reactions.length,1); assert.equal(f.calls.length,0); assert.equal(f.read().length,0)
})

test('rapid repeated choices share one acceptance even before local persistence', async () => {
  const gate=deferred(), f=harness({storageGate:gate})
  const first=f.engine.enqueue(prep,'available')
  await assert.rejects(f.engine.enqueue(prep,'unavailable'),/being saved/)
  gate.resolve(); await first
  assert.equal(f.read().length,1)
  await assert.rejects(f.engine.enqueue(prep,'unavailable'),/already pending/)
})

test('distinct fixture/recurring targets can queue independently', async () => {
  const f=harness()
  await f.engine.enqueue(prep,'available')
  await f.engine.enqueue({...prep,target:{...prep.target,eventId:'another-event',requestId:'another-request'}},'unavailable')
  assert.equal(f.read().length,2)
  const one={route:'coach_player_training',target:{eventId:'event',playerId:'player',occurrenceDate:'2026-10-05',requestId:'first'},baseline:prep.baseline}
  const two={...one,target:{...one.target,occurrenceDate:'2026-10-12',requestId:'second'}}
  assert.notEqual(core.attendanceTargetKey(one),core.attendanceTargetKey(two))
})

test('an answer added during an active send syncs without a foreground or timer retry', async () => {
  const network = deferred()
  const f = harness({ online: true, execute: command => command.preparation.target.eventId === prep.target.eventId ? network.promise : clone(saved) })
  const first = await f.engine.enqueue(prep, 'available')
  await flush()
  assert.equal(f.calls.length, 1)
  const other = { ...prep, target: { ...prep.target, eventId: 'another-event', requestId: 'another-request' } }
  const second = await f.engine.enqueue(other, 'available')
  assert.equal(f.read().find(command => command.id === second.id).status, 'pending')
  network.resolve(saved)
  await f.engine.sync()
  assert.deepEqual(f.calls.map(command => command.id), [first.id, second.id])
  assert.deepEqual(f.read().map(command => command.status), ['saved', 'saved'])
})

test('offline durable queue survives restart and sends identical original command', async () => {
  const f=harness(); const command=await f.engine.enqueue(prep,'available')
  const restart=harness({commands:f.read(),online:true})
  await restart.engine.sync()
  assert.equal(restart.calls[0].id,command.id)
  assert.deepEqual(restart.calls[0].preparation,command.preparation)
  assert.equal(restart.read()[0].status,'saved')
})

test('restart during ambiguous sending replays original ID/baseline without a new choice', async () => {
  const entry=core.createAttendanceCommand({id:'synthetic-interrupted',scope:'synthetic-user:synthetic-parent',preparation:prep,response:'available'})
  const f=harness({commands:[{...entry,status:'sending',attempts:1}],online:true,execute:async()=>({...saved,duplicate:true})})
  await f.engine.sync({explicitRetry:true})
  assert.equal(f.calls.length,1); assert.equal(f.calls[0].id,entry.id); assert.deepEqual(f.calls[0].preparation.baseline,prep.baseline)
})

test('network error retains exact command and explicit retry cannot manufacture new baseline', async () => {
  let attempt=0
  const f=harness({online:true,execute:async()=>{ if (++attempt===1) throw new Error('Synthetic timeout after commit'); return {...saved,duplicate:true} }})
  await f.engine.enqueue(prep,'available'); await f.engine.sync()
  assert.equal(f.read()[0].status,'retryable')
  const before=clone(f.read()[0])
  await f.engine.sync({explicitRetry:true})
  assert.equal(f.calls.length,2); assert.equal(f.calls[1].id,before.id); assert.deepEqual(f.calls[1].preparation,before.preparation)
  assert.equal(f.read()[0].status,'saved')
})

test('server conflict retains reviewable intent without automatic overwrite or fresh command', async () => {
  const f=harness({online:true,execute:async()=>({outcome:'conflict',current:{revision:'9',status:'unavailable',respondedAt:'2026-10-05T01:00:00Z'}})})
  await f.engine.enqueue(prep,'available'); await f.engine.sync({explicitRetry:true})
  assert.equal(f.read()[0].status,'conflict'); assert.equal(f.calls.length,1)
  await f.engine.sync({explicitRetry:true}); assert.equal(f.calls.length,1)
  const original={attendancePreparation:prep,responseState:'unavailable'}
  const projected=core.projectAttendanceChoice(original,f.read(),'synthetic-user:synthetic-parent')
  assert.equal(projected.responseState,'unavailable'); assert.equal(projected.attendancePending,true)
  await assert.rejects(f.engine.enqueue(prep,'maybe'),/already pending/)
  await f.engine.review(f.read()[0].id); assert.equal(f.read().length,0)
})

test('new authoritative revision stays visible while an older queued intent awaits reconciliation', async () => {
  const f=harness(); await f.engine.enqueue(prep,'available')
  const item={attendancePreparation:{...prep,baseline:{revision:'2',status:'unavailable',respondedAt:'2026-10-05T01:00:00Z'}},responseState:'unavailable',status:'unavailable'}
  const projected=core.projectAttendanceChoice(item,f.read(),'synthetic-user:synthetic-parent')
  assert.equal(projected.responseState,'unavailable'); assert.equal(projected.attendancePending,true)
})

test('fresh same-answer preparation retires redundant conflict without mutation or notification', async () => {
  const f=harness({online:true,execute:async()=>({outcome:'conflict',current:saved.current})})
  await f.engine.enqueue(prep,'available'); await f.engine.sync()
  assert.equal(f.read()[0].status,'conflict')
  await f.engine.reconcile([{...prep,baseline:saved.current}])
  assert.deepEqual(f.read(),[]); assert.equal(f.calls.length,1)
})

test('conflict reconciliation preserves different answers, stale reads, renewed invitations and rejected access', async () => {
  const current={...saved.current,status:'unavailable',revision:'4'}
  for (const fresh of [[], [{...prep,baseline:current}], [{...prep,baseline:{...saved.current,revision:'0'}}], [{...prep,target:{...prep.target,requestId:'renewed'},baseline:{...saved.current,revision:'5'}}]]) {
    const f=harness({online:true,execute:async()=>({outcome:'conflict',current})})
    await f.engine.enqueue(prep,'available'); await f.engine.sync(); await f.engine.reconcile(fresh)
    assert.equal(f.read()[0].status,'conflict'); assert.equal(f.calls.length,1)
  }
  const f=harness({online:true,execute:async()=>{throw Object.assign(Error('Access changed'),{code:'42501'})}})
  await f.engine.enqueue(prep,'available'); await f.engine.sync(); await f.engine.reconcile([{...prep,baseline:saved.current}])
  assert.equal(f.read()[0].status,'rejected')
})

test('late conflict reconciliation cannot remove another account or active pending intent', async () => {
  const f=harness({online:true,execute:async()=>({outcome:'conflict',current:saved.current})})
  await f.engine.enqueue(prep,'available'); await f.engine.sync(); f.invalidate()
  await f.engine.reconcile([{...prep,baseline:saved.current}]); assert.equal(f.read()[0].status,'conflict')
  const pending=harness(); await pending.engine.enqueue(prep,'available')
  await pending.engine.reconcile([{...prep,baseline:saved.current}]); assert.equal(pending.read()[0].status,'pending')
})

test('confirmed result remains visible before resource refresh and across restart, then yields to newer authority', async () => {
  const f=harness({online:true}); await f.engine.enqueue(prep,'available');await f.engine.sync()
  const item={attendancePreparation:prep,responseState:'pending'}
  const projected=core.projectAttendanceChoice(item,clone(f.read()),'synthetic-user:synthetic-parent')
  assert.equal(projected.responseState,'available'); assert.equal(projected.attendancePending,undefined)
  assert.equal(projected.attendancePreparation.baseline.revision,'1')
  const newer={...item,responseState:'unavailable',attendancePreparation:{...prep,baseline:{...prep.baseline,revision:'2',status:'unavailable'}}}
  const latest=core.projectAttendanceChoice(newer,f.read(),'synthetic-user:synthetic-parent')
  assert.equal(latest.responseState,'unavailable');assert.equal(latest.attendanceSaved,undefined)
})

test('current authority rejection remains visible and never retries mutation automatically', async () => {
  const f=harness({online:true,execute:async()=>{ throw Object.assign(new Error('Synthetic access revoked'),{code:'42501'}) }})
  await f.engine.enqueue(prep,'available'); await f.engine.sync()
  assert.equal(f.read()[0].status,'rejected')
  assert.equal(f.read()[0].rejectionKind,'review')
  await f.engine.sync({explicitRetry:true}); assert.equal(f.calls.length,1)
})

test('legacy unclassified rejection is retired only from its original scope on recovery', async () => {
  const command=core.createAttendanceCommand({id:'legacy',scope:'synthetic-user:synthetic-parent',preparation:prep,response:'available'})
  const other={...command,id:'other',scope:'another-user:another-parent'}
  const f=harness({commands:[{...command,status:'rejected',error:'Legacy warning'},{...other,status:'rejected',error:'Other warning'}]})
  await f.engine.recover()
  assert.deepEqual(f.read(),[{...other,status:'rejected',error:'Other warning'}])
})

test('closed invitation rejection refreshes once and retires without an access warning', async () => {
  const error=Object.assign(new Error('This player does not have an active training availability invitation.'),{code:'P0001'})
  const f=harness({online:true,execute:async()=>{ throw error }})
  await f.engine.enqueue({...prep,route:'coach_player_training'},'available'); await f.engine.sync()
  assert.deepEqual(f.read(),[]); assert.equal(f.calls.length,1)
  assert.ok(f.changes.some(commands => commands.some(command => command.status==='obsolete')))
  await f.engine.sync({explicitRetry:true}); assert.equal(f.calls.length,1)
})

test('unknown validation rejection remains visible for review', async () => {
  const error=Object.assign(new Error('Synthetic attendance validation failed.'),{code:'P0001'})
  const f=harness({online:true,execute:async()=>{ throw error }})
  await f.engine.enqueue(prep,'available'); await f.engine.sync()
  assert.equal(f.read()[0].status,'rejected')
  assert.equal(f.read()[0].rejectionCode,'P0001')
  assert.match(f.read()[0].error,/invitation or your access changed/)
})

test('account/link invalidation during submission cannot publish late success or change another scope', async () => {
  const network=deferred(),f=harness({online:true,execute:()=>network.promise})
  await f.engine.enqueue(prep,'available'); await flush()
  const length=f.changes.length
  f.invalidate(); network.resolve(saved); await f.engine.sync()
  assert.equal(f.changes.length,length)
  assert.equal(f.read()[0].status,'sending')
  assert.equal(core.projectAttendanceChoice({attendancePreparation:prep,responseState:'pending'},f.read(),'another-user:another-parent').attendancePending,undefined)
  const other=harness({scope:'another-user:another-parent',commands:f.read(),online:true})
  await other.engine.sync(); assert.equal(other.calls.length,0)
})

test('training notification failure retains confirmed response and durable delivery retry only', async () => {
  let notifications=0
  const f=harness({online:true,notify:async()=>++notifications>1})
  await f.engine.enqueue({...prep,route:'parent_training'},'available'); await f.engine.sync()
  assert.equal(f.read()[0].status,'saved'); assert.equal(f.read()[0].notifyPending,true)
  await f.engine.sync({explicitRetry:true})
  assert.equal(f.calls.length,1); assert.equal(notifications,2); assert.equal(f.read()[0].notifyPending,false)
})

test('same-answer confirmation does not produce duplicate notification work', async () => {
  let notifications=0
  const f=harness({online:true,execute:async()=>({...saved,result:{...saved.result,changed:false}}),notify:async()=>{notifications++;return true}})
  await f.engine.enqueue({...prep,route:'parent_training'},'available'); await f.engine.sync()
  assert.equal(f.read()[0].status,'saved'); assert.equal(notifications,0)
})

test('older saved notification retry never covers a newer pending or saved training choice', async () => {
  const preparation={...prep,route:'parent_training'},scope='synthetic-user:synthetic-parent'
  const first=core.createAttendanceCommand({id:'first',scope,preparation,response:'available'})
  const retained={...first,status:'saved',notifyPending:true,receipt:saved}
  const nextPreparation={...preparation,baseline:saved.current}
  const second=core.createAttendanceCommand({id:'second',scope,preparation:nextPreparation,response:'unavailable'})
  const item={attendancePreparation:nextPreparation,responseState:'available'}
  for(const status of ['persisting','pending','sending','retryable','conflict']) {
    const projected=core.projectAttendanceChoice(item,[retained,{...second,status}],scope)
    assert.equal(projected.attendanceCommandId,'second');assert.equal(projected.attendancePending,true)
    if(status!=='conflict')assert.equal(projected.responseState,'unavailable')
  }
  const latest={...second,status:'saved',receipt:{...saved,current:{...saved.current,revision:'2',status:'unavailable'}}}
  for(const commands of [[retained,latest],[latest,retained]]) {
    const projected=core.projectAttendanceChoice(item,commands,scope)
    assert.equal(projected.responseState,'unavailable');assert.equal(projected.attendancePreparation.baseline.revision,'2')
  }
})

test('malformed cached preparations fail closed before reaction/durable acceptance', async () => {
  for (const baseline of [{revision:null,status:'pending',respondedAt:null},{revision:'0',status:'pending'},{revision:'0',status:'available',respondedAt:'bad'}, {revision:'9007199254740993',status:'pending',respondedAt:null}]) {
    const f=harness(); await assert.rejects(f.engine.enqueue({...prep,baseline},'available'))
    assert.equal(f.reactions.length,0); assert.equal(f.read().length,0)
  }
})

test('authoritative preparation reconciles a response row read before an intervening save', () => {
  const scope='synthetic-user:synthetic-parent', baseline={revision:'2',status:'unavailable',respondedAt:'2026-10-05T00:01:00Z'}
  const item={attendancePreparation:{...prep,baseline},responseState:'available',status:'available',canChangeResponse:false}
  const command={...core.createAttendanceCommand({id:'saved',scope,preparation:prep,response:'available'}),status:'saved',receipt:saved}
  for(const commands of [[],[command],[{...command,receipt:{...saved,current:baseline}}]]) {
    const result=core.projectAttendanceChoice(item,commands,scope)
    assert.equal(result.responseState,'unavailable');assert.equal(result.status,'unavailable')
    assert.equal(result.respondedAt,baseline.respondedAt);assert.equal(result.canChangeResponse,false)
  }
})

test('actual encrypted offline store retains pending commands across restart and rejects stale account writes', async () => {
  const requireSource=createRequire(new URL('../apps/parent-mobile/package.json', import.meta.url))
  const {xchacha20poly1305}=requireSource('@noble/ciphers/chacha.js')
  const storageSource=fs.readFileSync(new URL('../apps/mobile-core/src/offlineStorageCore.js',import.meta.url),'utf8')
  const {createEncryptedOfflineStore}=await import(`data:text/javascript;base64,${Buffer.from(storageSource).toString('base64')}`)
  const raw=new Map(), keys=new Map()
  const storage={getItem:async key=>raw.get(key)||null,setItem:async(key,value)=>raw.set(key,value),removeItem:async key=>raw.delete(key)}
  const keyStore={getItemAsync:async key=>keys.get(key)||null,setItemAsync:async(key,value)=>keys.set(key,value),deleteItemAsync:async key=>keys.delete(key)}
  const cryptoProvider={randomBytes:async size=>new Uint8Array(randomBytes(size)),seal:async({aad,ciphertext,key,nonce,plaintext})=>xchacha20poly1305(key,nonce,new TextEncoder().encode(aad)).encrypt(new TextEncoder().encode(plaintext)),open:async({aad,ciphertext,key,nonce})=>new TextDecoder().decode(xchacha20poly1305(key,nonce,new TextEncoder().encode(aad)).decrypt(ciphertext))}
  const options={appRole:'parent',environment:'test',projectRef:'syntheticattendanceaa',storage,keyStore,cryptoProvider}
  const store=createEncryptedOfflineStore(options); store.activate('synthetic-user')
  const command=core.createAttendanceCommand({id:'synthetic-secret-command',scope:'synthetic-user:synthetic-parent',preparation:prep,response:'available'})
  await store.write('synthetic-user',{documentSchemaVersion:1,userScope:'synthetic-user',attendanceCommands:[command]})
  assert.ok([...raw.values()].every(value=>!value.includes('synthetic-secret-command')))
  const restart=createEncryptedOfflineStore(options); restart.activate('synthetic-user')
  const read=await restart.read('synthetic-user')
  assert.deepEqual(read.document.attendanceCommands,[command])
  const guard=restart.captureScopeGuard('synthetic-user'); restart.activate('another-user')
  assert.throws(guard,/offline_/)
})
