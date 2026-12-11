import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import test from 'node:test'
import { xchacha20poly1305 } from '../apps/parent-mobile/node_modules/@noble/ciphers/chacha.js'
import { openCoachArchive, sealCoachArchive } from '../apps/coach-mobile/src/coachArchiveCrypto.js'
import { createCoachAttendanceJournal } from '../apps/coach-mobile/src/coachAttendanceJournal.js'
import { bytesToUtf8, utf8ToBytes } from '../apps/parent-mobile/node_modules/@noble/ciphers/utils.js'
import { withMobileAsyncTimeout } from '../apps/mobile-core/src/http.js'
import { createEncryptedOfflineStore } from '../apps/mobile-core/src/offlineStorageCore.js'
import { createCoachFileStorage } from '../apps/mobile-core/src/coachFileStorage.js'
import { createCoachVersionedOfflineStore } from '../apps/mobile-core/src/coachVersionedOfflineStore.js'
import { createCoachPageSnapshots } from '../apps/coach-mobile/src/coachPageSnapshots.js'
import { createCoachFormationDraftStore } from '../apps/coach-mobile/src/coachFormationDraftStore.js'
import { mergeFormationPendingSaves } from '../apps/coach-mobile/src/coachFormationSaveQueueCore.js'
import { formationContentKey, updateFormationLocalDraft } from '../apps/mobile-core/src/coachFormationDraftCore.js'
import { createCoachRecoveryNotice } from '../apps/coach-mobile/src/coachRecoveryNotice.js'
import { withCoachOfflineStorageLock } from '../apps/coach-mobile/src/coachOfflineStorageBudget.js'
import { activateCoachOfflineAccount, captureCoachOfflineAccount, invalidateCoachOfflineAccount } from '../apps/coach-mobile/src/coachOfflineAccountSession.js'
import { getCoachCacheByteLength, COACH_PHASE_31F_MAX_CACHE_BYTES } from '../apps/mobile-core/src/coachPhase31FCore.js'
import * as coach from '../apps/mobile-core/src/coachOfflineCore.js'
import * as parent from '../apps/mobile-core/src/parentOfflineCore.js'
import * as links from '../apps/mobile-core/src/parentLinks.js'
import { applyParentNotificationAction } from '../apps/mobile-core/src/parentNotificationInboxCore.js'
import { getScopedTeamBranding } from '../src/lib/team-branding-display.js'

const projectRef = 'ndohkecigwlwayghsopw'
function deferred() { let resolve; const promise = new Promise((done) => { resolve = done }); return {promise,resolve} }
function fixture(role, options = {}) {
  const values = new Map(), keys = new Map()
  const storage = { fail: false, async getItem(key) { return values.get(key) ?? null }, async removeItem(key) { values.delete(key) }, async setItem(key,value) { if (this.fail) throw new Error('synthetic_write_failure'); values.set(key,value) }, async getAllKeys() { return [...values.keys()] } }
  const keyStore = { async getItemAsync(key) { return keys.get(key) ?? null }, async setItemAsync(key,value) {keys.set(key,value)}, async deleteItemAsync(key) {keys.delete(key)} }
  const dependencies = { ...coach, ...parent, ...links, applyParentNotificationAction, createEncryptedOfflineStore, createCoachFileStorage, createCoachVersionedOfflineStore, createCoachRecoveryNotice, createCoachPageSnapshots, getScopedTeamBranding,
    createCoachFormationDraftStore, createCoachAttendanceJournal, mergeFormationPendingSaves, formationContentKey, updateFormationLocalDraft,
    withMobileAsyncTimeout, withCoachOfflineStorageLock, activateCoachOfflineAccount, captureCoachOfflineAccount, invalidateCoachOfflineAccount, getCoachCacheByteLength, COACH_PHASE_31F_MAX_CACHE_BYTES,
    AsyncStorage: storage, SecureStore:keyStore, Crypto:{randomUUID, CryptoDigestAlgorithm:{SHA256:'SHA256'}, digestStringAsync:async (_, value)=>createHash('sha256').update(value).digest('hex'), getRandomBytesAsync:async (n)=>new Uint8Array(randomBytes(n))}, xchacha20poly1305,bytesToUtf8,utf8ToBytes,openCoachArchive,sealCoachArchive,
    requireOptionalNativeModule:()=>null, observeCoachStartupPhase:(_stage, operation)=>operation(),
    getMobileRuntimeConfig:()=>({isUsable:true,isProduction:false,supabaseUrl:`https://${projectRef}.supabase.co`}),
    APPROVED_MOBILE_PRODUCTION:{supabaseRef:'production'}, APPROVED_MOBILE_TEST:{supabaseRef:projectRef},
    markParentMessageRead:options.markParentMessageRead || (async()=>{}),submitParentPollVote:async()=>{} }
  const source = readFileSync(new URL(`../apps/${role}-mobile/src/offline.js`,import.meta.url),'utf8')
    .replace(/^import[\s\S]*? from ['"][^'"]+['"]\r?\n/gm,'').replace(/^export /gm,'')
  const exported = [...readFileSync(new URL(`../apps/${role}-mobile/src/offline.js`,import.meta.url),'utf8').matchAll(/^export (?:async function|function|const) (\w+)/gm)].map((m)=>m[1])
  const load = ()=>new Function(...Object.keys(dependencies),source+`\nreturn {${exported.join(',')}}`)(...Object.values(dependencies))
  const api = load()
  const profile = role==='coach' ? {id:'user',coachContexts:[{id:'context',clubId:'club',teamId:'team'}]} : {id:'user',parentPortalLinks:[{id:'context',clubId:'club',teamId:'team',playerId:'player'}],selectedParentLinkId:'context'}
  const profileStore = api[`${role}OfflineProfileStore`]
  const read = async (instance=api)=>role==='coach'?instance.readCoachOfflineResources('user','context'):(await instance.readParentOfflineView('user','context')).cache
  const save = (resources)=>role==='coach'?api.saveCoachOfflineResources('user','context',resources):api.saveParentOfflineResources(profile,'context',resources)
  return {api,profile,profileStore,read,save,storage,load,values}
}
for (const role of ['coach','parent']) {
  test(`${role}: actual adapter merges concurrent resources, overlapping updates, survives a failed write and restart`,async()=>{
    const f=fixture(role);await f.profileStore.read('user');await f.profileStore.write(f.profile)
    const batches=role==='coach'?[{players:[{id:'p'}]},{calendar:[{id:'c'}]},{matchDayList:[{id:'m'}]}]:[{calendar:[{id:'c'}]},{polls:[{id:'p'}]},{notifications:[{id:'n'}]}]
    await Promise.all(batches.map(f.save))
    for (const batch of batches) {const key=Object.keys(batch)[0];assert.equal((await f.read()).resources[key][0].id,batch[key][0].id)}
    await Promise.all([f.save({calendar:[{id:'first'}]}),f.save({calendar:[{id:'last'}]})])
    assert.equal((await f.read()).resources.calendar[0].id,'last')
    f.storage.fail=true;await assert.rejects(f.save({calendar:[{id:'lost'}]}),/synthetic_write_failure/);f.storage.fail=false
    const reloaded = f.load(); await reloaded[`${role}OfflineProfileStore`].read('user')
    assert.equal((await f.read(reloaded)).resources.calendar[0].id,'last')
    await f.save({calendar:[{id:'recovered'}]});assert.equal((await f.read()).resources.calendar[0].id,'recovered')
    assert.ok([...f.values.values()].every((value)=>!value.includes('recovered')),'only ciphertext is persisted')
  })
  test(`${role}: revoked context and logout cannot be restored by old profile or resource work`,async()=>{
    const f=fixture(role);await f.profileStore.read('user');await f.profileStore.write(f.profile)
    await f.save({calendar:[{id:'old'}]})
    const revoked=role==='coach'?{...f.profile,coachContexts:[]}:{...f.profile,parentPortalLinks:[]}
    await Promise.allSettled([f.save({calendar:[{id:'inflight'}]}),f.profileStore.write(revoked),f.save({calendar:[{id:'stale-context'}]})])
    assert.equal(await f.read(),null)
    await f.profileStore.clear()
    await assert.rejects(f.save({calendar:[{id:'after-logout'}]}),/offline_scope_invalidated/)
    await assert.rejects(f.profileStore.write(f.profile),role==='coach' ? {message:'offline_account_session_changed'} : /offline_scope_invalidated/)
    await f.profileStore.read('different-user')
    await assert.rejects(f.save({calendar:[{id:'old-account'}]}),/offline_scope_invalidated/)
  })
}
test('Parent simultaneous queued reads are all retained and a sync completion preserves new actions and revocation',async()=>{
  const f=fixture('parent');await f.profileStore.read('user');await f.profileStore.write(f.profile)
  await Promise.all([1,2,3].map((id)=>f.api.queueParentMessageRead(f.profile,'context',{id:String(id),createdAt:'2026-09-01'})))
  let document=(await f.api.readParentOfflineView('user','context')).document
  assert.equal(document.journal.length,3)
  const gate=deferred(),started=deferred()
  const coordinator=parent.createParentSyncCoordinator({readDocument:async()=>document,updateDocument:async(_,change)=>{document=change(document);return document},execute:async()=>{started.resolve();await gate.promise}})
  const run=coordinator.sync({userScope:'user'});await started.promise
  document=parent.enqueueParentOfflineCommand(document,{actorScope:'user',childScope:'context',entityId:'four',type:'message_read',payload:{}},{commandId:'four'}).document
  document=parent.setParentOfflineProfile(document,{...document.profile.value,parentPortalLinks:[]})
  gate.resolve();await run
  assert.equal(document.journal.length,4)
  assert.ok(document.journal.every((command)=>command.status==='permanently_rejected'))
})

test('Coach attendance changes survive a restart without rewriting the account archive', async () => {
  const f = fixture('coach')
  const context = f.profile.coachContexts[0]
  await f.profileStore.read(f.profile.id)
  await f.profileStore.write(f.profile)
  await f.save({ calendar: [{ id: 'saved-calendar' }] })
  const archive = () => [...f.values].filter(([key]) => /\.coach2\.user\.g\.[ab]$/.test(key))
  const before = archive()
  assert.ok(before.length)
  const command = { id: 'synthetic-invitation-command', status: 'pending' }
  const saved = await f.api.updateCoachAttendanceCommands(f.profile, context, commands => [...commands, command])
  assert.deepEqual(saved, [command])
  assert.deepEqual(archive(), before)
  assert.ok([...f.values].some(([key, value]) => key.includes('.coach2.startup-attendance.g.') && !value.includes(command.id)))

  const restarted = f.load()
  await restarted.coachOfflineProfileStore.read(f.profile.id)
  assert.deepEqual(await restarted.readCoachAttendanceCommands(f.profile, context), [command])
  await assert.rejects(restarted.readCoachAttendanceCommands(f.profile, { ...context, teamId: 'another-team' }), /Refresh access/)
  await restarted.coachOfflineProfileStore.clear()
  assert.ok([...f.values.keys()].every(key => !key.includes('.coach2.startup-attendance.')))
})

test('Coach attendance recovers an interrupted first copy and never reimports a committed journal', async () => {
  let saved = null, phase = '', hasGeneration = false, fail = true, readCount = 0
  const before = [{ id: 'original-command', status: 'sending' }]
  const guard = () => {}
  const create = () => createCoachAttendanceJournal({
    storage: {
      activate() {}, async inspectArtifacts() { return { hasPointer: Boolean(saved), hasGeneration } },
      async readSnapshot(_, select) { return { document: saved ? select(saved) : null, status: saved ? 'ready' : 'missing' } },
      async update(_, change) {
        const next = change(saved)
        hasGeneration = true
        if (fail) throw new Error('Interrupted before pointer write')
        saved = next
        return saved
      },
    },
    capture: () => guard, authorize: async () => guard,
    marker: { read: async () => phase, write: async next => { phase = next } },
    readLegacy: async () => { readCount++; return before },
    createDocument: userScope => ({ userScope }), checkSize() {},
  })
  await assert.rejects(create().read('user', {}), /Interrupted/)
  assert.equal(phase, 'user:copying')
  fail = false
  const recovered = create()
  const [first, second] = await Promise.all([recovered.read('user', {}), recovered.read('user', {})])
  assert.deepEqual(first, before)
  assert.deepEqual(second, before)
  assert.equal(phase, 'user:active')
  assert.equal(readCount, 2)
  await recovered.update('user', {}, commands => commands.map(command => ({ ...command, status: 'saved' })))
  assert.equal((await create().read('user', {}))[0].status, 'saved')
  assert.equal(readCount, 2)
  saved = null
  await assert.rejects(create().read('user', {}), /needs recovery/)
})

test('clear invalidates an update already inside its transaction',async()=>{
  const f=fixture('coach'), gate=deferred(),started=deferred()
  const store=createEncryptedOfflineStore({appRole:'coach',environment:'test',projectRef,storage:f.storage,keyStore:{getItemAsync:async()=>null,setItemAsync:async()=>{},deleteItemAsync:async()=>{}},cryptoProvider:{open:async()=>'',seal:async()=>new Uint8Array(),randomBytes:async()=>new Uint8Array(32)}})
  store.activate('user')
  const update=store.update('user',async()=>{started.resolve();await gate.promise;return {userScope:'user'}})
  await started.promise;const cleared=store.clear();gate.resolve()
  await assert.rejects(update,/offline_scope_invalidated/);await cleared
  assert.equal((await store.read('user')).document,null)
})

test('shared Parent sync returns each caller only its own player attention summary', async () => {
  const remote = deferred(), started = deferred()
  const f = fixture('parent', { markParentMessageRead: async () => {
    started.resolve()
    await remote.promise
    throw Object.assign(new Error('access revoked'), { code: '42501' })
  } })
  f.profile.parentPortalLinks.push({ id: 'context-two', clubId: 'club', teamId: 'team', playerId: 'player-two' })
  await f.profileStore.read('user')
  await f.profileStore.write(f.profile)
  await f.api.queueParentMessageRead(f.profile, 'context', { id: 'message', createdAt: '2026-10-07' })
  const first = f.api.syncParentOfflineCommands(f.profile)
  await started.promise
  const second = f.api.syncParentOfflineCommands({ ...f.profile, selectedParentLinkId: 'context-two' })
  remote.resolve()
  const [firstResult, secondResult] = await Promise.all([first, second])
  assert.equal(firstResult.needsAttention, 1)
  assert.equal(secondResult.needsAttention, 0)
  assert.equal(secondResult.attentionItems.length, 0)
})

test('Parent refresh commits fresh resources and preserves queued actions and stale-work fences', async () => {
  const f = fixture('parent')
  const link = f.profile.parentPortalLinks[0]
  await f.profileStore.read('user')
  await f.profileStore.write(f.profile)
  await f.api.queueParentMessageRead(f.profile, link.id, { id: 'pending', createdAt: '2026-11-18' })
  const options = { matches: [], reconcile: true, isCurrent: () => true }
  await f.api.commitParentRefresh(f.profile, link, { calendar: [{ id: 'fresh' }], messages: [{ id: 'pending' }], polls: [] }, options)
  await f.api.commitParentRefresh(f.profile, link, { calendar: [{ id: 'stale' }] }, { ...options, isCurrent: () => false })
  const view = await f.api.readParentOfflineView('user', link.id)
  assert.equal(view.cache.resources.calendar[0].id, 'fresh')
  assert.equal(view.document.journal.length, 1)
  assert.equal(view.document.journal[0].status, 'pending')
})
