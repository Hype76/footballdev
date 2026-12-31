import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { formationContentKey } from '../apps/mobile-core/src/coachFormationDraftCore.js'
import { resolveCoachStaffContext } from '../apps/mobile-core/src/coachContextCore.js'
import { setCoachOfflineResources } from '../apps/mobile-core/src/coachOfflineCore.js'
import { resolveCoachBranding } from '../apps/coach-mobile/src/coachThemeCore.js'
const mocks = {
  'expo': "const key=p=>'file:'+p.split('/').pop().replace(/\\.json(?=\\.pending$|$)/,'');\nconst nativePaths=new Map(),directories=new Set();const directoryKey=p=>p.replace(/\\/+$/,'');\nexport const requireOptionalNativeModule=()=>({documentDirectory:'file:///documents/',\n getInfoAsync:async p=>directories.has(directoryKey(p))?{exists:true,isDirectory:true,size:0}:{exists:globalThis.offlineCiphertext.has(key(p)),isDirectory:false,size:globalThis.offlineCiphertext.has(key(p))?new TextEncoder().encode(globalThis.offlineCiphertext.get(key(p))).byteLength:undefined},\n readDirectoryAsync:async p=>[...nativePaths.keys()].filter(path=>path.startsWith(directoryKey(p)+'/')&&globalThis.offlineCiphertext.has(key(path))).map(path=>path.slice(directoryKey(p).length+1)),\n makeDirectoryAsync:async p=>{directories.add(directoryKey(p))},readAsStringAsync:async p=>globalThis.offlineCiphertext.get(key(p)),\n writeAsStringAsync:async(p,v)=>{if(globalThis.offlineNativeFailure==='data-write')throw Error('Device storage unavailable');nativePaths.set(p,key(p));globalThis.offlineCiphertext.set(key(p),v)},\n deleteAsync:async p=>{nativePaths.delete(p);globalThis.offlineCiphertext.delete(key(p))},\n moveAsync:async({from,to})=>{const v=globalThis.offlineCiphertext.get(key(from));if(v===undefined)throw Error('Missing native file');nativePaths.delete(from);nativePaths.set(to,key(to));globalThis.offlineCiphertext.delete(key(from));globalThis.offlineCiphertext.set(key(to),v)}\n})",
  '@react-native-async-storage/async-storage': `globalThis.offlineCiphertext=new Map();export default {getAllKeys:async()=>[...globalThis.offlineCiphertext.keys()],getItem:async k=>globalThis.offlineCiphertext.get(k)||null,setItem:async(k,v)=>{if(globalThis.offlineNativeFailure==='data-write')throw new Error('Device storage unavailable');globalThis.offlineCiphertext.set(k,v)},removeItem:async k=>{if(k.includes('.startup-revoked.'))await globalThis.offlineBeforeRevocationRemove?.();globalThis.offlineCiphertext.delete(k)}}`,
  'expo-secure-store': `globalThis.offlineKeys=new Map();const keys=globalThis.offlineKeys;export const AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY='device';export const getItemAsync=async k=>keys.get(k)||null;export const setItemAsync=async(k,v)=>{if(globalThis.offlineNativeFailure==='key-write')throw new Error('SecureStore unavailable');keys.set(k,v)};export const deleteItemAsync=async k=>{keys.delete(k)};`,
  'expo-crypto': `import {randomBytes as random,randomUUID as uuid,createHash} from 'node:crypto';export const CryptoDigestAlgorithm={SHA256:'SHA-256'};export const digestStringAsync=async(_,v)=>createHash('sha256').update(v).digest('hex');export const getRandomBytesAsync=async n=>new Uint8Array(random(n));export const randomUUID=uuid;`,
  config: `export const getMobileRuntimeConfig=()=>({isUsable:true,isProduction:false,supabaseUrl:'https://ndohkecigwlwayghsopw.supabase.co'})`,
}
const offlineEntry = path.resolve('apps/coach-mobile/src/offline.js')
const instrumentedOffline = `${(await readFile(offlineEntry, 'utf8')).replace('const legacyStore = createLegacyStore(environment, ref)', 'const legacyStore = createLegacyStore(environment, ref); globalThis.testLegacyStore = legacyStore')}\nexport const testCoachStorage = coachStorage\nexport const testDevelopmentStore = developmentStore\nexport const testEncryptedStore = store\nexport const testFormationJournalStore = formationJournalStore\n`
const bundle = await build({entryPoints:[offlineEntry],bundle:true,write:false,format:'esm',platform:'node',nodePaths:[path.resolve('apps/coach-mobile/node_modules')],plugins:[{name:'synthetic-native-adapters',setup(b){b.onResolve({filter:/.*/},args=>{const key=args.path.endsWith('/config')?'config':args.path;return mocks[key]?{path:key,namespace:'mock'}:undefined});b.onLoad({filter:/offline\.js$/},args=>args.path === offlineEntry ? {contents:instrumentedOffline,loader:'js',resolveDir:path.dirname(offlineEntry)} : undefined);b.onLoad({filter:/.*/,namespace:'mock'},args=>({contents:mocks[args.path],loader:'js'}))}}]})
await mkdir('output/feedback-tools',{recursive:true})
const file=path.resolve('output/feedback-tools/offline-storage-under-test.mjs')
await writeFile(file,bundle.outputFiles[0].text)
const storage=await import(pathToFileURL(file))

for (const fixture of [false, true]) test(`Attendance can reach the server during encrypted ${fixture ? 'fixture preparation' : 'resource caching'}`, async () => {
  const { createAttendanceOutbox } = await import('../apps/mobile-core/src/attendanceOutboxCore.js')
  await storage.clearCoachOfflineState()
  const user = { id: 'training-coach' }
  const context = { id: 'training-context', clubId: 'club', teamId: 'team', role: 'coach', authorityId: 'staff', authoritySource: 'team_staff' }
  await storage.coachOfflineProfileStore.read(user.id)
  await storage.coachOfflineProfileStore.write({ ...user, coachContexts: [context] })
  const preparation = { route: fixture ? 'coach_player_match' : 'coach_player_training', target: { eventId: 'event', playerId: 'player', ...(fixture ? {} : { occurrenceDate: '2099-01-01', requestId: 'request' }) },
    baseline: { revision: '0', status: 'pending', respondedAt: null } }
  let unblock, started, sent = 0
  const gate = new Promise(resolve => { unblock = resolve })
  const busy = new Promise(resolve => { started = resolve })
  const measure = storage.testCoachStorage.measureBytes
  storage.testCoachStorage.measureBytes = async () => { started(); await gate; return measure() }
  const save = storage.createCoachOfflineResourceSaver({ ...user, coachContexts: [context] }, context)
  const cache = fixture ? storage.saveCoachPreparedMatchDays(user.id, context, [{ id: 'event', clubId: 'club', teamId: 'team' }]) : save({ players: [{ id: 'player' }] })
  const engine = createAttendanceOutbox({ scope: 'scope', makeId: () => 'training-id', canSend: () => true, isCurrent: () => true,
    read: () => storage.readCoachAttendanceCommands(user, context),
    update: change => storage.updateCoachAttendanceCommands(user, context, change),
    execute: async () => { sent++; return { outcome: 'saved', current: { ...preparation.baseline, status: 'available' } } },
  })
  let result
  try {
    await busy
    result = engine.enqueue(preparation, 'available', 'Training', { preferOnline: true })
    const receipt = await Promise.race([result, wait(1000, null, { ref: false })])
    assert.equal(sent, 1, 'The attendance RPC must start before the unrelated cache write is released')
    assert.equal(receipt?.status, 'saved')
    await assert.rejects(storage.readCoachAttendanceCommands(user, { ...context, teamId: 'other' }), /different workspace/)
  } finally {
    unblock()
    storage.testCoachStorage.measureBytes = measure
    await cache
    await result
  }
  assert.deepEqual(await storage.readCoachAttendanceCommands(user, context), [])
})

test('A Training read waits for a queued attendance change before checking for duplicates', async () => {
  await storage.clearCoachOfflineState()
  const user = { id: 'answers' }
  const context = { id: 'ctx', clubId: 'club', teamId: 'team', role: 'coach', authorityId: 'staff', authoritySource: 'team_staff' }
  await storage.coachOfflineProfileStore.read(user.id)
  await storage.coachOfflineProfileStore.write({ ...user, coachContexts: [context] })
  let unblock, started
  const gate = new Promise(resolve => { unblock = resolve })
  const busy = new Promise(resolve => { started = resolve })
  const measure = storage.testCoachStorage.measureBytes
  storage.testCoachStorage.measureBytes = async () => { started(); await gate; return measure() }
  const cache = storage.saveCoachOfflineResources(user.id, context, { players: [{ id: 'player' }] })
  try {
    await busy
    const answer = { id: 'queued', status: 'pending' }
    const write = storage.updateCoachAttendanceCommands(user, context, () => [answer])
    const check = storage.readCoachAttendanceCommands(user, context)
    unblock()
    await Promise.all([cache, write])
    assert.deepEqual(await check, [answer])
    const failed = storage.updateCoachAttendanceCommands(user, context, () => { throw new Error('Synthetic disk failure') })
    const afterFailure = storage.readCoachAttendanceCommands(user, context)
    await assert.rejects(failed, /Synthetic disk failure/)
    assert.deepEqual(await afterFailure, [answer])
  } finally {
    unblock()
    storage.testCoachStorage.measureBytes = measure
    await cache
  }
})

test('Quick Match has a separate encrypted queue for each authority and counts work before logout', async () => {
  await storage.clearCoachOfflineState()
  const context = { id: 'team:one', teamId: 'one', clubId: 'club', authorityId: 'staff-1',
    authoritySource: 'team_staff', role: 'coach', roleRank: 30, paymentAccess:{canMutate:true}, hasActivePlanAccess:true }
  const other = { ...context, id:'team:two', teamId:'two', authorityId:'staff-2' }
  const user = { id:'offline-coach', activeTeamId:'one', clubId:'club', coachContexts:[context,other] }
  await storage.coachOfflineProfileStore.read(user.id)
  await storage.coachOfflineProfileStore.write(user)
  const device = storage.coachQuickMatchStorage(user,context)
  const action = { pending:[{ command:{ opponent:'Sensitive Example',type:'start' } }] }
  assert.equal(await device.read(),null)
  await device.update(()=>action)
  assert.deepEqual(await storage.coachQuickMatchStorage(user,context).read(),action)
  assert.equal(await storage.countPendingQuickMatchActions(user.id),1)
  assert.equal(await storage.coachQuickMatchStorage({...user,activeTeamId:'two'},other).read(),null)
  await assert.rejects(storage.coachQuickMatchStorage(user,{...context,authorityId:'revoked'}).read())
  await assert.rejects(storage.coachQuickMatchStorage(user,{...context,paymentAccess:{canMutate:false}}).update(()=>action))
  assert.doesNotMatch([...globalThis.offlineCiphertext.values()].join(''),/Sensitive Example/)
  await storage.markCoachWorkspaceDenied(user.id,context.clubId)
  await assert.rejects(device.read())
  await storage.allowVerifiedCoachWorkspace(user.id,context.clubId,()=>true)
  await storage.clearCoachOfflineState()
  await assert.rejects(device.update(()=>action))
  await storage.coachOfflineProfileStore.read(user.id)
  assert.equal(await storage.countPendingQuickMatchActions(user.id),0)
})

test('Coach startup keeps separate encrypted Home snapshots for authorised workspaces', async () => {
  await storage.clearCoachOfflineState()
  const account = 'startup-home-coach'
  const context = { id: 'team-1', clubId: 'club-1', teamId: 'team-1', role: 'coach', authorityId: 'a', authoritySource: 'team_staff' }
  const other = { ...context, id: 'team-2', clubId: 'club-2', teamId: 'team-2', authorityId: 'b' }
  await storage.coachOfflineProfileStore.read(account)
  await storage.coachOfflineProfileStore.write({ id: account, coachContexts: [context, other] })
  const saved = { nextMatch: { id: 'one' }, savedAt: '2026-12-08T11:00:00Z' }
  const second = { ...saved, nextMatch: { id: 'two' } }
  await storage.saveCoachStartupHome(account, context, saved)
  await storage.saveCoachStartupHome(account, other, second)
  assert.deepEqual(await storage.readCoachStartupHome(account, context), saved)
  assert.deepEqual(await storage.readCoachStartupHome(account, other), second)
  assert.equal(await storage.readCoachStartupHome(account, { ...context, authorityId: 'removed' }), null)
  await storage.markCoachWorkspaceDenied(account, context.clubId)
  assert.equal(await storage.readCoachStartupHome(account, context), null)
  assert.deepEqual(await storage.readCoachStartupHome(account, other), second)
  await storage.saveCoachStartupHome(account, context, null)
  await storage.allowVerifiedCoachWorkspace(account, context.clubId, () => true)
  assert.equal(await storage.readCoachStartupHome(account, context), null)
  assert.deepEqual(await storage.readCoachStartupHome(account, other), second)
})

test('saved pages use encrypted narrow reads and fall back after the canonical revision changes', async () => {
  await storage.clearCoachOfflineState()
  const account = 'saved-pages-coach'
  const baseContext = { id: 'team:one', clubId: 'club-1', teamId: 'team-1', role: 'coach', roleRank: 40,
    authorityId: 'assigned', authoritySource: 'team_staff', hasActivePlanAccess: true }
  const second = { ...baseContext, id: 'team:two', teamId: 'team-2', clubId: 'club-2', authorityId: 'other' }
  const profile = { id: account, coachContexts: [baseContext, second] }
  await storage.coachOfflineProfileStore.read(account)
  const savedProfile = await storage.coachOfflineProfileStore.write(profile)
  const [context, other] = savedProfile.coachContexts
  const original = [{ id: 'private-player-before-refresh' }]
  const large = [{ id: 'archive-session', name: 'V'.repeat(105_000) }]
  await storage.saveCoachOfflineResources(account, context, { players: original, sessions: large })
  await storage.saveCoachOfflineResources(account, other, { players: [{ id: 'other-workspace-player' }] })
  await storage.saveLocalCoachDevelopmentDraft(account, context, { playerId: 'p', formId: 'f', values: { score: 3 }, notes: 'Keep the draft' })
  const pagePointer = () => [...globalThis.offlineCiphertext.keys()].find(key => key.endsWith('startup-pages.active'))
  for (let attempt = 0; attempt < 100 && !pagePointer(); attempt += 1) await wait(10)
  assert.ok(pagePointer(), 'The optional mirror is written once the archive settles')
  assert.ok(![...globalThis.offlineCiphertext.values()].some(value => value.includes(original[0].id)))
  const openArchive = storage.testEncryptedStore.readSnapshot
  storage.testEncryptedStore.readSnapshot = () => { throw new Error('archive opened') }
  try {
    const page = await storage.readCoachOfflineResources(account, context, ['players'])
    assert.deepEqual(page.resources.players, original)
    assert.ok(page.savedAt)
    assert.equal(page.stale, true)
    assert.equal((await storage.readCoachOfflineResources(account, other, ['players'])).resources.players[0].id, 'other-workspace-player')
    await assert.rejects(storage.readCoachOfflineResources(account, context, ['sessions']), /archive opened/)
    await storage.markCoachWorkspaceDenied(account, other.clubId)
    assert.equal(await storage.readCoachOfflineResources(account, other, ['players']), null)

    // Bypass projection scheduling to reproduce a crash after the archive commits.
    const canonical = [...globalThis.offlineCiphertext.keys()].find(key => key.endsWith('.coach2.saved_pages_coach.active'))
    const pointer = JSON.parse(globalThis.offlineCiphertext.get(canonical))
    assert.match(pointer.revision, /^[A-Za-z0-9+/]{32}$/)
    globalThis.offlineCiphertext.set(canonical, JSON.stringify({ ...pointer, revision: 'A'.repeat(32) }))
    await assert.rejects(storage.readCoachOfflineResources(account, context, ['players']), /archive opened/)
    globalThis.offlineCiphertext.set(canonical, JSON.stringify(pointer))
  } finally {
    storage.testEncryptedStore.readSnapshot = openArchive
  }
  assert.deepEqual((await storage.readCoachOfflineResources(account, context, ['sessions'])).resources.sessions, large)
  assert.equal(Object.values(await storage.readCoachDevelopmentDrafts(account, context))[0].notes, 'Keep the draft')
  await storage.coachOfflineProfileStore.write({ ...profile, coachContexts: [second] })
  assert.equal(await storage.readCoachOfflineResources(account, context, ['players']), null)
  await storage.coachOfflineProfileStore.revoke(account)
  assert.equal(await storage.readCoachOfflineResources(account, other, ['players']), null)
  await storage.clearCoachOfflineState()
})

test('verified identical Match Day cache skips the account transaction without skipping fresh or wrong-scope values', async () => {
  await storage.clearCoachOfflineState()
  const account = 'fixtures-cache-coach'
  const context = { id: 'fixtures-context', clubId: 'club', teamId: 'team', role: 'coach', authorityId: 'assignment', authoritySource: 'team_staff' }
  const options = { skipUnchangedMatchDay: true }
  const detail = { id: 'fixture', teamId: context.teamId, clubId: context.clubId, homeScore: 0 }
  await storage.coachOfflineProfileStore.read(account)
  await storage.coachOfflineProfileStore.write({ id: account, coachContexts: [context] })
  await storage.saveCoachOfflineResources(account, context, { matchDayDetail: detail, matchDayList: [detail] }, options)
  const update = storage.testEncryptedStore.update
  let transactions = 0
  storage.testEncryptedStore.update = (...args) => { transactions += 1; return update(...args) }
  try {
    await storage.saveCoachOfflineResources(account, context, { matchDayDetail: { ...detail }, matchDayList: [{ ...detail }] }, options)
    assert.equal(transactions, 0)
    await storage.saveCoachOfflineResources(account, context, { matchDayDetail: { ...detail, homeScore: 1 } }, options)
    assert.equal(transactions, 1)
    const saved = await storage.readCoachOfflineResources(account, context, ['matchDayDetail', 'matchDayList'])
    assert.equal(saved.resources.matchDayDetail.homeScore, 1)
    assert.deepEqual(saved.resources.matchDayList, [detail])
    await assert.rejects(storage.saveCoachOfflineResources(account, { ...context, authorityId: 'other' }, { matchDayDetail: { ...detail, homeScore: 1 } }, options), /offline_context_scope_mismatch/)
    assert.equal(transactions, 2)

    let unblock
    let started
    const hold = new Promise(resolve => { unblock = resolve })
    const entered = new Promise(resolve => { started = resolve })
    const earlier = storage.testEncryptedStore.update(account, async document => {
      started()
      await hold
      return setCoachOfflineResources(document, context, { matchDayDetail: { ...detail, homeScore: 2 } })
    })
    await entered
    const later = storage.saveCoachOfflineResources(account, context, { matchDayDetail: { ...detail, homeScore: 1 } }, options)
    unblock()
    await Promise.all([earlier, later])
    assert.equal(transactions, 4, 'An equal-looking save must follow an earlier queued change')
    assert.equal((await storage.readCoachOfflineResources(account, context, ['matchDayDetail'])).resources.matchDayDetail.homeScore, 1)

    const calendar = { calendar: [{ id: 'practice', title: 'Practice' }], calendarPlayers: [], calendarResourceOptions: [] }
    const calendarOptions = { skipUnchangedCalendar: true }
    await storage.saveCoachOfflineResources(account, context, calendar, calendarOptions)
    assert.equal(transactions, 5, 'Calendar must save its first snapshot')
    await storage.saveCoachOfflineResources(account, context, { ...calendar, calendar: [{ ...calendar.calendar[0] }] }, calendarOptions)
    assert.equal(transactions, 5, 'Equivalent Calendar data does not rewrite encrypted storage')
    await storage.saveCoachOfflineResources(account, context, { calendar: null }, calendarOptions)
    assert.equal(transactions, 6, 'Calendar removal still updates the encrypted storage')
  } finally {
    storage.testEncryptedStore.update = update
    await storage.clearCoachOfflineState()
  }
})

test('new runtime migrates an encrypted legacy profile and pending work without deleting the old copy', async () => {
  await storage.clearCoachOfflineState()
  globalThis.testLegacyStore.activate('migration-coach')
  await globalThis.testLegacyStore.write('migration-coach', { cacheSchemaVersion: 3, contexts: {}, profile: { value: { id: 'migration-coach', coachContexts: [] } }, matchDayOutboxes: { team: { match: { pending: [{ id: 'unsent' }] } } } })
  const oldKeys = [...globalThis.offlineCiphertext.keys()].filter(key => key.includes('.g.'))
  assert.equal((await storage.coachOfflineProfileStore.read('migration-coach')).id, 'migration-coach')
  assert.equal((await storage.testEncryptedStore.read('migration-coach')).document.matchDayOutboxes.team.match.pending[0].id, 'unsent')
  for (const key of oldKeys) assert.ok(globalThis.offlineCiphertext.has(key))
  await storage.clearCoachOfflineState()
})

test('a compact encrypted startup profile reopens without reading the full team cache', async () => {
  await storage.clearCoachOfflineState()
  const account = 'fast-startup-coach'
  await storage.coachOfflineProfileStore.read(account)
  await storage.coachOfflineProfileStore.write({ id: account, displayName: 'Private name', coachContexts: [] })
  assert.ok([...globalThis.offlineCiphertext.keys()].some(key => key.includes('startup-profile')))
  assert.ok(![...globalThis.offlineCiphertext.values()].some(value => String(value).includes('Private name')))
  const read = storage.testEncryptedStore.read
  storage.testEncryptedStore.read = async () => { throw Error('Large team data is still busy') }
  try {
    assert.equal((await storage.coachOfflineProfileStore.read(account)).id, account)
  } finally {
    storage.testEncryptedStore.read = read
  }
  assert.equal(await storage.coachOfflineProfileStore.read('other-account'), null)
  assert.equal((await storage.coachOfflineProfileStore.read(account)).id, account)
  await storage.clearCoachOfflineState()
  assert.equal(await storage.coachOfflineProfileStore.read(account), null)
  await storage.clearCoachOfflineState()
})

test('saved Coach profiles retain authorised team branding for the header across refresh and restart', async () => {
  await storage.clearCoachOfflineState()
  await storage.coachOfflineProfileStore.read('branding-coach')
  const context = { id: 'branding-context', clubId: 'branding-club', teamId: 'branding-team', role: 'head_manager', roleRank: 70, planKey: 'matchday', authorityId: 'branding-authority', authoritySource: 'team_staff' }
  const display = { teamId: context.teamId, clubId: context.clubId, source: 'team', logoAllowed: true, coloursAllowed: true, baseLogoAllowed: false, baseColoursAllowed: false, expiresAt: '2099-01-07T16:56:22Z', logoUrl: 'https://example.test/uploaded-team-badge.png', accent: '#e22400', buttonStyle: 'solid', privateManagementNotes: 'Do not cache' }
  const profile = { id: 'branding-coach', activeCoachContextId: context.id, coachContexts: [{ ...context, teamBrandingDisplay: display }] }
  const headerBranding = value => resolveCoachBranding(resolveCoachStaffContext({ profile: value }).context)
  const saved = await storage.coachOfflineProfileStore.write(profile)
  assert.equal(headerBranding(saved).logoUrl, display.logoUrl)
  assert.equal(headerBranding(saved).accent, display.accent)
  assert.equal(saved.coachContexts[0].teamBrandingDisplay.privateManagementNotes, undefined)
  const reopened = await storage.coachOfflineProfileStore.read(profile.id)
  assert.deepEqual(headerBranding(reopened), headerBranding(saved))
  const replacement = { ...display, logoUrl: 'https://example.test/replacement-badge.png', accent: 'blue' }
  const refreshed = await storage.coachOfflineProfileStore.write({ ...profile, coachContexts: [{ ...context, teamBrandingDisplay: replacement }] })
  assert.equal(headerBranding(refreshed).logoUrl, replacement.logoUrl)
  assert.equal(headerBranding(refreshed).accent, 'blue')
  for (const rejected of [{ ...display, teamId: 'another-team' }, { ...display, clubId: 'another-club' }, { ...display, expiresAt: '2000-01-01T00:00:00Z' }, { ...display, logoAllowed: false, coloursAllowed: false }]) {
    const denied = await storage.coachOfflineProfileStore.write({ ...profile, coachContexts: [{ ...context, teamBrandingDisplay: rejected }] })
    assert.equal(headerBranding(denied).logoUrl, '')
    assert.equal(headerBranding(denied).accent, 'green')
  }
  await storage.clearCoachOfflineState()
})

test('revoking startup access preserves encrypted pending work and blocks both saved profiles', async () => {
  await storage.clearCoachOfflineState()
  const account = 'revoked-startup-coach'
  const profile = { id: account, displayName: 'Test Coach', coachContexts: [] }
  await storage.coachOfflineProfileStore.read(account)
  await storage.coachOfflineProfileStore.write(profile)
  await storage.testEncryptedStore.update(account, document => ({
    ...document,
    matchDayOutboxes: { team: { match: { pending: [{ id: 'unsent' }] } } },
  }))
  const read = storage.testEncryptedStore.read
  const key = name => name.includes('.startup-revoked.') && name.endsWith(account)
  storage.testEncryptedStore.read = async () => { throw new Error('Full team cache must not be opened') }
  try {
    globalThis.offlineNativeFailure = 'data-write'
    await storage.coachOfflineProfileStore.revoke(account)
    assert.ok([...globalThis.offlineKeys.keys()].some(key), 'Secure storage preserves denial when ordinary storage fails')
    globalThis.offlineNativeFailure = null
    await storage.coachOfflineProfileStore.revoke(account)
    assert.ok([...globalThis.offlineCiphertext.keys()].some(key))
    assert.equal(await storage.coachOfflineProfileStore.read(account), null)
  } finally {
    globalThis.offlineNativeFailure = null
    storage.testEncryptedStore.read = read
  }
  assert.equal((await read(account)).document.matchDayOutboxes.team.match.pending[0].id, 'unsent')

  let finishRemoval
  const removalStarted = new Promise(resolve => {
    globalThis.offlineBeforeRevocationRemove = () => new Promise(finish => {
      finishRemoval = finish
      resolve()
    })
  })
  try {
    const staleWrite = storage.coachOfflineProfileStore.write(profile)
    await removalStarted
    const newerDenial = storage.coachOfflineProfileStore.revoke(account)
    finishRemoval()
    await Promise.all([staleWrite, newerDenial])
    assert.ok([...globalThis.offlineCiphertext.keys()].some(key), 'The newer denial must survive an older profile write')
    assert.equal(await storage.coachOfflineProfileStore.read(account), null)
  } finally {
    delete globalThis.offlineBeforeRevocationRemove
  }

  await storage.coachOfflineProfileStore.write(profile)
  assert.equal((await storage.coachOfflineProfileStore.read(account)).id, account)
  assert.equal((await read(account)).document.matchDayOutboxes.team.match.pending[0].id, 'unsent')
  await storage.clearCoachOfflineState()
})

test('actual encrypted adapter retains every fixture and Development work with account and authority isolation',async()=>{
  const context={id:'context',authorityId:'authority',authoritySource:'team_staff',clubId:'club',teamId:'team',role:'coach'}
  await storage.coachOfflineProfileStore.read('coach')
  await storage.coachOfflineProfileStore.write({id:'coach',coachContexts:[context]})
  await storage.saveCoachOfflineResources('coach',context,{players:[{id:'player',playerName:'Private Player'}],'phase31e:development':{players:[{id:'player'}],forms:[{id:'form'}]}})
  for(let i=0;i<17;i++) await storage.updateCoachMatchDayOutbox('coach',context,'match'+i,()=>({baseMatch:{id:'match'+i,clubId:'club',teamId:'team',updatedAt:new Date().toISOString()},pending:[],verifiedAt:new Date(Date.now()+i).toISOString()}))
  const ready=await storage.readCoachOfflineReadiness('coach',context)
  assert.equal(ready.journals.length,17)
  assert.equal((await storage.readCoachMatchDayOutbox('coach',context,'match0')).baseMatch.id,'match0')
  assert.equal((await storage.readCoachMatchDayOutbox('coach',context,'match16')).baseMatch.id,'match16')
  assert.equal(ready.resources.players[0].playerName,'Private Player')
  await storage.saveLocalCoachDevelopmentDraft('coach',context,{playerId:'player',formId:'form',values:{score:4},notes:'Private assessment'})
  const reopened=await storage.readCoachDevelopmentDrafts('coach',context)
  assert.equal(Object.values(reopened)[0].notes,'Private assessment')
  assert.equal(await storage.countPendingCoachDevelopmentDrafts('coach'),1)
  assert.ok(![...globalThis.offlineCiphertext.values()].join('').includes('Private assessment'))
  await assert.rejects(storage.readCoachDevelopmentDrafts('other',context))
  await storage.coachOfflineProfileStore.read('coach')
  await assert.rejects(storage.readCoachDevelopmentDrafts('coach',{...context,teamId:'foreign'}))
  await storage.coachOfflineProfileStore.write({id:'coach',coachContexts:[{...context,role:'assistant_coach'}]})
  await assert.rejects(storage.readCoachDevelopmentDrafts('coach',{...context,role:'assistant_coach'}))
  await storage.clearCoachOfflineState()
  assert.equal(await storage.countPendingCoachDevelopmentDrafts('coach'),0)
})

test('Formation edits only write the open draft and recover older drafts, failed writes and confirmed saves', async () => {
  const userId = 'formation-coach'
  const context = { id: 'formation-a', authorityId: 'staff-a', authoritySource: 'team_staff', clubId: 'club-a', teamId: 'team-a', role: 'coach' }
  const other = { ...context, id: 'formation-b', authorityId: 'staff-b', teamId: 'team-b' }
  await storage.coachOfflineProfileStore.read(userId)
  await storage.coachOfflineProfileStore.write({ id: userId, coachContexts: [context, other] })
  await storage.saveCoachOfflineResources(userId, context, { players: [] })
  const legacyKey = 'board:legacy'
  const legacy = { title: 'Earlier private draft' }
  await storage.testEncryptedStore.update(userId, document => ({
    ...document,
    contexts: { ...document.contexts, [context.id]: {
      ...document.contexts[context.id], resources: { formation: { localDrafts: { [legacyKey]: legacy }, board: { id: 'legacy' } } },
    } },
  }))
  const oldJournalKey = 'board:old-journal'
  const oldJournalDraft = { title: 'Draft from the previous journal' }
  const workspaceScope = JSON.stringify([context.id, context.authorityId, context.authoritySource, context.clubId, context.role, context.teamId])
  storage.testFormationJournalStore.activate(userId)
  await storage.testFormationJournalStore.update(userId, () => ({
    workspaces: { [workspaceScope]: { drafts: { [oldJournalKey]: oldJournalDraft } } },
  }))
  const accountCiphertext = () => [...globalThis.offlineCiphertext].filter(([key]) => !key.includes('startup-formation') && !key.startsWith('fp.coach.formation-draft.'))
  const accountBefore = accountCiphertext()
  const draft = { title: 'Unsynced private board', draft: { gameFormat: '11v11' }, matchDayId: '' }
  const pending = { ...draft, queueKey: ':new', boardId: '', startedAt: '2026-11-30T14:00:00Z' }
  await storage.saveCoachFormationLocalDraft(userId, context, 'standalone:new', draft)
  await storage.saveCoachOfflineResources(userId, context, { formation: { pendingSave: pending, pendingSaveChanges: { ':new': pending } } })
  assert.deepEqual(accountCiphertext(), accountBefore)
  const readFormation = async active => (await storage.readCoachOfflineResources(userId, active, ['formation']))?.resources.formation
  const restored = await readFormation(context)
  assert.deepEqual(restored.localDrafts, { [legacyKey]: legacy, [oldJournalKey]: oldJournalDraft, 'standalone:new': draft })
  const secondKey = 'board:another-board'
  const secondDraft = { ...draft, title: 'Another board still being edited' }
  await storage.saveCoachFormationLocalDraft(userId, context, secondKey, secondDraft)
  const savedKeys = new Map(globalThis.offlineCiphertext)
  const edited = { ...draft, title: 'Player moved to the new position' }
  await storage.saveCoachFormationLocalDraft(userId, context, 'standalone:new', edited)
  const changedKeys = [...new Set([...savedKeys.keys(), ...globalThis.offlineCiphertext.keys()])]
    .filter(key => savedKeys.get(key) !== globalThis.offlineCiphertext.get(key))
  assert.ok(changedKeys.length > 0)
  const rewritten = new Set(changedKeys.map(key => key.match(/startup-formation-draft-([a-f0-9]{64})/)?.[1]))
  assert.equal(rewritten.has(undefined), false)
  assert.equal(rewritten.size, 1)
  const latest = await storage.readCoachOfflineResources(userId, context, ['formation'], { draftKey: 'standalone:new' })
  assert.deepEqual(latest.resources.formation.localDrafts['standalone:new'], edited)
  assert.equal(Object.hasOwn(latest.resources.formation.localDrafts, secondKey), false)
  assert.deepEqual((await readFormation(context)).localDrafts[secondKey], secondDraft)
  globalThis.offlineNativeFailure = 'data-write'
  try {
    await assert.rejects(storage.saveCoachFormationLocalDraft(userId, context, 'standalone:new', { title: 'Failed replacement' }))
  } finally {
    globalThis.offlineNativeFailure = null
  }
  assert.deepEqual((await readFormation(context)).localDrafts['standalone:new'], edited)
  assert.deepEqual(restored.pendingSaves, { ':new': pending })
  assert.equal(await readFormation(other), undefined)
  assert.ok(![...globalThis.offlineCiphertext.values()].join('').includes(draft.title))
  await storage.saveCoachFormationLocalDraft(userId, context, legacyKey, null)
  const done = { ...pending, boardId: 'confirmed', acknowledged: true }
  await storage.saveCoachOfflineResources(userId, context, { formation: { pendingSave: done, pendingSaveChanges: { ':new': null, ':confirmed': done } } })
  assert.deepEqual((await readFormation(context)).pendingSaves, { ':confirmed': done })
  const confirm = entry => storage.saveCoachOfflineResources(userId, context, { formation: {
    board: { id: 'confirmed' },
    clearDraftKey: 'standalone:new',
    clearDraftContent: { contentKey: formationContentKey(entry.draft, entry.title), shared: false, submitStartingSquad: false },
    pendingSave: null,
    pendingSaveChanges: { ':confirmed': null },
  } })
  await storage.saveCoachFormationLocalDraft(userId, context, 'standalone:new', draft)
  await confirm(edited)
  assert.deepEqual((await readFormation(context)).localDrafts['standalone:new'], draft)
  await confirm(draft)
  const cleared = await readFormation(context)
  assert.deepEqual(cleared.localDrafts, { [oldJournalKey]: oldJournalDraft, [secondKey]: secondDraft })
  assert.deepEqual(cleared.pendingSaves, {})
  await storage.saveCoachFormationLocalDraft(userId, context, 'standalone:new', draft)
  assert.deepEqual((await readFormation(context)).localDrafts, { [oldJournalKey]: oldJournalDraft, [secondKey]: secondDraft, 'standalone:new': draft })
  await storage.clearCoachOfflineState()
  assert.equal([...globalThis.offlineCiphertext.keys()].some(key => key.includes('startup-formation') || key.startsWith('fp.coach.formation-draft.')), false)
})

test('a blank match board reads only its draft and preserves acknowledged saves and legacy tombstones for that fixture', async () => {
  const userId = 'targeted-fixture-coach'
  const context = { id: 'targeted-scope', authorityId: 'staff-a', authoritySource: 'team_staff', clubId: 'club-a', teamId: 'team-a', role: 'coach' }
  const scope = JSON.stringify([context.id, context.authorityId, context.authoritySource, context.clubId, context.role, context.teamId])
  const acknowledged = { matchDayId: 'wanted', boardId: 'saved', acknowledged: true, submitStartingSquad: true, startingSquadSubmitted: false }
  const legacy = { matchDayId: 'wanted', boardId: 'legacy' }
  const unrelated = { matchDayId: 'other', boardId: 'private' }
  await storage.coachOfflineProfileStore.read(userId)
  await storage.coachOfflineProfileStore.write({ id: userId, coachContexts: [context] })
  await storage.saveCoachOfflineResources(userId, context, { players: [] })
  await storage.testEncryptedStore.update(userId, document => ({
    ...document, contexts: { ...document.contexts, [context.id]: {
      ...document.contexts[context.id], resources: { formation: {
        pendingSave: legacy, pendingSaves: { 'wanted:legacy': legacy, 'other:private': unrelated },
        localDrafts: { 'match:other': { title: 'Unrelated draft' } },
      } },
    } },
  }))
  storage.testFormationJournalStore.activate(userId)
  await storage.testFormationJournalStore.update(userId, () => ({
    workspaces: { [scope]: { saves: { 'wanted:legacy': null, 'wanted:saved': acknowledged, 'other:private': unrelated } } },
  }))
  const draft = { title: 'Fixture draft' }
  await storage.saveCoachFormationLocalDraft(userId, context, 'match:wanted', draft)
  const { resources } = await storage.readCoachOfflineResources(userId, context, ['formation'], { draftKey: 'match:wanted', blankMatchId: 'wanted' })
  assert.deepEqual(resources.formation.localDrafts, { 'match:wanted': draft })
  assert.deepEqual(resources.formation.pendingSaves, { 'wanted:saved': acknowledged })
  assert.equal(resources.formation.pendingSave, null)
  await storage.clearCoachOfflineState()
})

const recoveryContext = { id: 'recovery-context', authorityId: 'recovery-authority', authoritySource: 'team_staff', clubId: 'recovery-club', teamId: 'recovery-team', role: 'head_manager' }

test('unchanged assessment save preserves synced status and avoids any encrypted storage rewrite', async () => {
  await storage.clearCoachOfflineState()
  await storage.coachOfflineProfileStore.read('unchanged-coach')
  await storage.coachOfflineProfileStore.write({ id: 'unchanged-coach', coachContexts: [recoveryContext] })
  const input = { playerId: 'player', formId: 'form', formFingerprint: 'same-form', values: { score: 6, comments: 'Retained' }, notes: 'Latest summary' }
  const pending = await storage.saveLocalCoachDevelopmentDraft('unchanged-coach', recoveryContext, input)
  const key = JSON.stringify([input.playerId, input.formId])
  await storage.updateCoachDevelopmentDraft('unchanged-coach', recoveryContext, key, draft => ({ ...draft, status: 'synced', serverVersion: 1 }))
  const before = [...globalThis.offlineCiphertext.entries()]
  const saved = await storage.saveLocalCoachDevelopmentDraft('unchanged-coach', recoveryContext, { ...input, values: { comments: 'Retained', score: 6 } })
  assert.equal(saved.revision, pending.revision)
  assert.equal(saved.status, 'synced')
  assert.deepEqual([...globalThis.offlineCiphertext.entries()], before)
  await storage.clearCoachOfflineState()
})

const liveProfile = { id: 'recovery-coach', coachContexts: [recoveryContext] }

test('bulk prepared fixtures save every older base in one account update while preserving pending edits',async()=>{
 await freshRecoveryAccount()
 await storage.coachOfflineProfileStore.write(liveProfile)
 const matches=Array.from({length:21},(_,index)=>({id:'prepared-'+index,clubId:recoveryContext.clubId,teamId:recoveryContext.teamId,homeScore:2}))
 await storage.updateCoachMatchDayOutbox(liveProfile.id,recoveryContext,matches[0].id,()=>({baseMatch:{...matches[0],homeScore:0},pending:[{id:'unsent-goal',operation:'goal'}]}))
 const pending=await storage.readCoachMatchDayOutbox(liveProfile.id,recoveryContext,matches[0].id)
 const update=storage.testEncryptedStore.update
 let updates=0
 storage.testEncryptedStore.update=(...args)=>{updates++;return update(...args)}
 try { await storage.saveCoachPreparedMatchDays(liveProfile.id,recoveryContext,matches) }
 finally { storage.testEncryptedStore.update=update }
 assert.equal(updates,1)
 assert.equal((await storage.readCoachOfflineReadiness(liveProfile.id,recoveryContext)).journals.length,21)
 assert.deepEqual(await storage.readCoachMatchDayOutbox(liveProfile.id,recoveryContext,matches[0].id),pending)
 for(const index of [1,9,20]) assert.deepEqual((await storage.readCoachMatchDayOutbox(liveProfile.id,recoveryContext,matches[index].id)).baseMatch,matches[index])
 const before=[...globalThis.offlineCiphertext.entries()]
 await storage.saveCoachPreparedMatchDays(liveProfile.id,recoveryContext,[{...matches[1],homeScore:99}],()=>false)
 assert.deepEqual([...globalThis.offlineCiphertext.entries()],before)
 await assert.rejects(storage.saveCoachPreparedMatchDays(liveProfile.id,recoveryContext,[{...matches[1],homeScore:99},{...matches[2],clubId:'foreign'}]),/does not match this workspace/)
 assert.deepEqual([...globalThis.offlineCiphertext.entries()],before)
})
const sessionResources = {
  sessions: Array.from({ length: 3 }, (_, id) => ({ id: `session-${id}`, title: 'Passing practice', notes: 'Caf\u00e9 \ud83c\udfc6' })),
  sessionPlayers: Array.from({ length: 23 }, (_, id) => ({ id: `player-${id}`, notes: 'Synthetic detail '.repeat(50) })),
  trainingEvents: [], trainingLocations: ['Training ground'],
}
const requireExistingDocument = { requireExistingDocument: true }

test('Invites repairs a decrypted document without a profile and retains pending work', async () => {
  await freshRecoveryAccount()
  await storage.coachOfflineProfileStore.write(liveProfile)
  await storage.updateCoachMatchDayOutbox(liveProfile.id, recoveryContext, 'match', () => ({
    baseMatch: { id: 'match', clubId: recoveryContext.clubId, teamId: recoveryContext.teamId },
    pending: [{ id: 'pending-goal', operation: 'goal' }], verifiedAt: new Date().toISOString(),
  }))
  await storage.saveLocalCoachDevelopmentDraft(liveProfile.id, recoveryContext, { playerId: 'player', formId: 'form', values: { score: 4 }, notes: 'Pending draft' })
  const journal = await storage.readCoachMatchDayOutbox(liveProfile.id, recoveryContext, 'match')
  const drafts = await storage.readCoachDevelopmentDrafts(liveProfile.id, recoveryContext)
  await storage.testEncryptedStore.update(liveProfile.id, document => ({ ...document, profile: null }))
  await storage.createCoachOfflineResourceSaver(liveProfile, recoveryContext, requireExistingDocument)({ 'phase31e:invites': { match: [{ id: 'invite' }] } })
  assert.deepEqual(await storage.readCoachMatchDayOutbox(liveProfile.id, recoveryContext, 'match'), journal)
  assert.deepEqual(await storage.readCoachDevelopmentDrafts(liveProfile.id, recoveryContext), drafts)
  assert.equal((await storage.readCoachOfflineResources(liveProfile.id, recoveryContext)).resources['phase31e:invites'].match[0].id, 'invite')
})

for (const damage of ['empty', 'missing-key', 'corrupt-generation']) {
  test(`Invites cannot initialise a fresh document after ${damage}`, async () => {
    await freshRecoveryAccount()
    if (damage !== 'empty') {
      await storage.coachOfflineProfileStore.write(liveProfile)
      if (damage === 'missing-key') globalThis.offlineKeys.clear()
      else for (const key of globalThis.offlineCiphertext.keys()) {
        if (key.includes('.g.')) globalThis.offlineCiphertext.set(key, '{damaged')
      }
    }
    const save = storage.createCoachOfflineResourceSaver(liveProfile, recoveryContext, requireExistingDocument)
    await assert.rejects(save({ 'phase31e:invites': { match: [{ id: 'invite' }] } }), /offline_profile_scope_mismatch|offline_storage_recovery_required/)
    assert.equal((await storage.inspectCoachOfflineState(liveProfile.id)).hasDocument, false)
    assert.equal([...globalThis.offlineCiphertext.keys()].some(key => key.includes('.g.')), damage !== 'empty')
  })
}

async function freshRecoveryAccount() {
  globalThis.offlineNativeFailure = null
  try { await storage.clearCoachOfflineState() } catch (error) {
    if (!/recovery_required/.test(error.message)) throw error
    // Synthetic fixture cleanup only. Real recoverable phone data is not cleared.
    globalThis.offlineCiphertext.clear(); globalThis.offlineKeys.clear()
    await storage.clearCoachOfflineState()
  }
  await storage.coachOfflineProfileStore.read(liveProfile.id)
}

test('a captured assessment saver cannot recreate drafts after sign-out and the same account returns', async () => {
  await freshRecoveryAccount()
  await storage.coachOfflineProfileStore.write(liveProfile)
  const save = storage.createCoachDevelopmentDraftSaver(liveProfile.id, recoveryContext)
  await storage.clearCoachOfflineState()
  await storage.coachOfflineProfileStore.read(liveProfile.id)
  await storage.coachOfflineProfileStore.write(liveProfile)
  assert.throws(() => save({ playerId: 'old-player', formId: 'form', values: { score: 6 }, notes: 'Old pending work' }), /offline_scope_invalidated/)
  assert.deepEqual(await storage.readCoachDevelopmentDrafts(liveProfile.id, recoveryContext), {})
})

test('a captured assessment saver rechecks current authority before writing a delayed edit', async () => {
  await freshRecoveryAccount()
  await storage.coachOfflineProfileStore.write(liveProfile)
  const save = storage.createCoachDevelopmentDraftSaver(liveProfile.id, recoveryContext)
  await storage.coachOfflineProfileStore.write({ ...liveProfile, coachContexts: [] })
  await assert.rejects(save({ playerId: 'player', formId: 'form', values: { score: 6 } }), /belong to a different workspace/)
  assert.equal(await storage.countPendingCoachDevelopmentDrafts(liveProfile.id), 0)
})

test('a captured assessment saver retains the correct player when navigation changes selection', async () => {
  await freshRecoveryAccount()
  await storage.coachOfflineProfileStore.write(liveProfile)
  const save = storage.createCoachDevelopmentDraftSaver(liveProfile.id, recoveryContext)
  await save({ playerId: 'first-player', formId: 'form', values: { score: 6 }, notes: 'First player' })
  await save({ playerId: 'second-player', formId: 'form', values: { score: 8 }, notes: 'Second player' })
  const drafts = await storage.readCoachDevelopmentDrafts(liveProfile.id, recoveryContext)
  assert.equal(drafts[JSON.stringify(['first-player', 'form'])].notes, 'First player')
  assert.equal(drafts[JSON.stringify(['second-player', 'form'])].notes, 'Second player')
})

for (const failure of ['key-write', 'data-write']) {
  test(`Sessions repairs a missing initial profile after a transient ${failure} failure`, async () => {
    await freshRecoveryAccount()
    globalThis.offlineNativeFailure = failure
    await assert.rejects(storage.coachOfflineProfileStore.write(liveProfile), /unavailable/)
    globalThis.offlineNativeFailure = null
    // Reproduce the old sticky path: resource-only retries cannot seed a profile.
    await assert.rejects(storage.saveCoachOfflineResources(liveProfile.id, recoveryContext, sessionResources), /offline_profile_scope_mismatch/)
    await assert.rejects(storage.saveCoachOfflineResources(liveProfile.id, recoveryContext, sessionResources), /offline_profile_scope_mismatch/)
    const save = storage.createCoachOfflineResourceSaver(liveProfile, recoveryContext)
    await save(sessionResources)
    const saved = await storage.readCoachOfflineResources(liveProfile.id, recoveryContext)
    assert.deepEqual(saved.resources, sessionResources)
    assert.equal((await storage.inspectCoachOfflineState(liveProfile.id)).status, 'ready')
    assert.ok(![...globalThis.offlineCiphertext.values()].join('').includes('Synthetic detail'))
  })
}

for (const damage of ['missing-generation', 'corrupt-generation', 'missing-key']) {
  test(`Sessions preserves storage for recovery after ${damage}`, async () => {
    await freshRecoveryAccount()
    await storage.coachOfflineProfileStore.write(liveProfile)
    await storage.saveCoachOfflineResources(liveProfile.id, recoveryContext, sessionResources)
    const save = storage.createCoachOfflineResourceSaver(liveProfile, recoveryContext)
    if (damage === 'missing-key') globalThis.offlineKeys.clear()
    else for (const key of globalThis.offlineCiphertext.keys()) {
      if (!key.includes('.g.')) continue
      if (damage === 'missing-generation') globalThis.offlineCiphertext.delete(key)
      else globalThis.offlineCiphertext.set(key, '{damaged')
    }
    const savedEntries = () => [...globalThis.offlineCiphertext.entries()].filter(([key]) => !key.startsWith('fp.coach.recovery.'))
    const before = savedEntries()
    await assert.rejects(storage.saveCoachOfflineResources(liveProfile.id, recoveryContext, sessionResources), /offline_storage_recovery_required/)
    await assert.rejects(save(sessionResources), /offline_storage_recovery_required/)
    assert.deepEqual(savedEntries(), before)
    assert.ok([...globalThis.offlineCiphertext.keys()].some(key => key.startsWith('fp.coach.recovery.')))
  })
}

test('a Sessions cache save preserves pending Match Day actions and Development drafts', async () => {
  await freshRecoveryAccount()
  await storage.coachOfflineProfileStore.write(liveProfile)
  await storage.updateCoachMatchDayOutbox(liveProfile.id, recoveryContext, 'match', () => ({
    baseMatch: { id: 'match', clubId: recoveryContext.clubId, teamId: recoveryContext.teamId },
    pending: [{ id: 'pending-goal', operation: 'goal' }], verifiedAt: new Date().toISOString(),
  }))
  await storage.saveLocalCoachDevelopmentDraft(liveProfile.id, recoveryContext, { playerId: 'player', formId: 'form', values: { score: 4 }, notes: 'Unsynced work' })
  const journal = await storage.readCoachMatchDayOutbox(liveProfile.id, recoveryContext, 'match')
  const drafts = await storage.readCoachDevelopmentDrafts(liveProfile.id, recoveryContext)
  await storage.createCoachOfflineResourceSaver(liveProfile, recoveryContext)(sessionResources)
  assert.deepEqual(await storage.readCoachMatchDayOutbox(liveProfile.id, recoveryContext, 'match'), journal)
  assert.deepEqual(await storage.readCoachDevelopmentDrafts(liveProfile.id, recoveryContext), drafts)
})

test('offline profiles, wrong contexts and revoked existing authority cannot reseed a Sessions cache', async () => {
  await freshRecoveryAccount()
  await assert.rejects(storage.createCoachOfflineResourceSaver({ ...liveProfile, isOfflineProfile: true }, recoveryContext)(sessionResources), /offline_profile_scope_mismatch/)
  await assert.rejects(storage.createCoachOfflineResourceSaver(liveProfile, { ...recoveryContext, teamId: 'other-team' })(sessionResources), /offline_context_scope_mismatch/)
  assert.equal((await storage.inspectCoachOfflineState(liveProfile.id)).hasDocument, false)
  const inFlightSave = storage.createCoachOfflineResourceSaver(liveProfile, recoveryContext)
  await storage.coachOfflineProfileStore.write({ ...liveProfile, coachContexts: [] })
  await assert.rejects(inFlightSave(sessionResources), /offline_context_scope_mismatch/)
  assert.deepEqual((await storage.coachOfflineProfileStore.read(liveProfile.id)).coachContexts, [])
})

test('a delayed Sessions response cannot revive cleared storage or another login, including the same account', async () => {
  for (const nextAccount of [null, 'other-coach', liveProfile.id]) {
    await freshRecoveryAccount()
    const save = storage.createCoachOfflineResourceSaver(liveProfile, recoveryContext)
    await storage.clearCoachOfflineState()
    if (nextAccount) await storage.coachOfflineProfileStore.read(nextAccount)
    await assert.rejects(save(sessionResources), /offline_scope_invalidated/)
    assert.equal([...globalThis.offlineCiphertext.keys()].some(key => key.includes('.g.')), false)
  }
})

test('encrypted Sessions cache retains older reads below 500 MB without losing unsynced work', async () => {
  await freshRecoveryAccount()
  await storage.coachOfflineProfileStore.write(liveProfile)
  await storage.saveCoachOfflineResources(liveProfile.id, recoveryContext, { chat: { messages: [{ body: 'Old server message '.repeat(755_000) }] } })
  await storage.updateCoachMatchDayOutbox(liveProfile.id, recoveryContext, 'match', () => ({ baseMatch: { id: 'match', clubId: recoveryContext.clubId, teamId: recoveryContext.teamId }, pending: [{ id: 'pending-goal', operation: 'goal' }], verifiedAt: new Date().toISOString() }))
  await storage.saveLocalCoachDevelopmentDraft(liveProfile.id, recoveryContext, { playerId: 'player', formId: 'form', values: { score: 4 }, notes: 'Unsynced recovery work' })
  const journal = await storage.readCoachMatchDayOutbox(liveProfile.id, recoveryContext, 'match')
  const drafts = await storage.readCoachDevelopmentDrafts(liveProfile.id, recoveryContext)
  const fresh = { ...sessionResources, sessions: Array.from({ length: 180 }, (_, id) => ({ id: `session-${id}`, notes: 'New session plan '.repeat(240) })) }
  await storage.createCoachOfflineResourceSaver(liveProfile, recoveryContext)(fresh)
  const saved = await storage.readCoachOfflineResources(liveProfile.id, recoveryContext)
  assert.deepEqual(saved.resources.sessions, fresh.sessions)
  assert.equal(saved.resources.chat.messages[0].body, 'Old server message '.repeat(755_000))
  assert.deepEqual(await storage.readCoachMatchDayOutbox(liveProfile.id, recoveryContext, 'match'), journal)
  assert.deepEqual(await storage.readCoachDevelopmentDrafts(liveProfile.id, recoveryContext), drafts)
  assert.ok(![...globalThis.offlineCiphertext.values()].join('').includes('Unsynced recovery work'))
  assert.equal((await storage.inspectCoachOfflineState(liveProfile.id)).status, 'ready')
})

test('real encrypted record writes reject a combined media budget overflow without changing pending work', async () => {
  await freshRecoveryAccount()
  await storage.coachOfflineProfileStore.write(liveProfile)
  await storage.updateCoachMatchDayOutbox(liveProfile.id, recoveryContext, 'protected-match', () => ({ baseMatch:{id:'protected-match',clubId:recoveryContext.clubId,teamId:recoveryContext.teamId}, pending:[{id:'unsent-goal'}] }))
  await storage.saveLocalCoachDevelopmentDraft(liveProfile.id,recoveryContext,{playerId:'protected-player',formId:'form',values:{score:7},notes:'Keep this draft'})
  const outbox=await storage.readCoachMatchDayOutbox(liveProfile.id,recoveryContext,'protected-match')
  const drafts=await storage.readCoachDevelopmentDrafts(liveProfile.id,recoveryContext)
  const before=[...globalThis.offlineCiphertext.entries()]
  storage.registerCoachOfflineMediaHooks({measureBytes:async()=>500_000_000,clearAccount:async()=>{},verifyInventory:async()=>false})
  try {
    await assert.rejects(storage.saveCoachOfflineResources(liveProfile.id,recoveryContext,{players:[{id:'fresh-player'}]}),/not enough offline storage/)
    await assert.rejects(storage.updateCoachMatchDayOutbox(liveProfile.id,recoveryContext,'protected-match', previous=>({...previous,pending:[...previous.pending,{id:'not-saved'}]})),/not enough offline storage/)
    assert.deepEqual([...globalThis.offlineCiphertext.entries()],before)
    assert.deepEqual(await storage.readCoachMatchDayOutbox(liveProfile.id,recoveryContext,'protected-match'),outbox)
    assert.deepEqual(await storage.readCoachDevelopmentDrafts(liveProfile.id,recoveryContext),drafts)
  } finally { storage.registerCoachOfflineMediaHooks({measureBytes:async()=>0,clearAccount:async()=>{},verifyInventory:async()=>false}) }
})

test('background Development check reads one committed snapshot and selects only authorised pending teams', async () => {
  await storage.clearCoachOfflineState()
  const userId = 'draft-scan-coach'
  const teams = ['queued', 'synced', 'finalising', 'discarding', 'revoked', 'empty'].map(id => ({
    id, teamId: id, clubId: 'club', role: 'coach', authorityId: id, authoritySource: 'team_staff',
  }))
  await storage.coachOfflineProfileStore.read(userId)
  await storage.coachOfflineProfileStore.write({ id: userId, coachContexts: teams })
  const [queued, synced, finalising, discarding, revoked] = teams
  for (const [team, draft] of [
    [queued, { status: 'pending' }], [synced, { status: 'synced' }],
    [finalising, { status: 'synced', finalisation: {} }],
    [discarding, { status: 'synced', discardRequested: true }],
    [revoked, { status: 'pending' }],
  ]) {
    await storage.updateCoachDevelopmentDraft(userId, team, 'draft', () => ({ ...draft, id: team.id }))
  }
  const read = storage.testDevelopmentStore.read
  const readSnapshot = storage.testDevelopmentStore.readSnapshot
  let selections = 0
  storage.testDevelopmentStore.read = () => assert.fail('Background check must not use a full transactional read')
  storage.testDevelopmentStore.readSnapshot = (...args) => { selections++; return readSnapshot(...args) }
  try {
    const contexts = teams.map(team => team === revoked ? { ...team, authorityId: 'changed' } : team)
    assert.deepEqual(await storage.getPendingCoachDevelopmentContexts(userId, contexts), ['queued', 'finalising', 'discarding'])
    assert.equal(selections, 1)
  } finally {
    storage.testDevelopmentStore.read = read
    storage.testDevelopmentStore.readSnapshot = readSnapshot
    await storage.clearCoachOfflineState()
  }
})

test('encrypted Coach cache strips legacy player stats atomically when the separate stats read is denied', async () => {
  await storage.clearCoachOfflineState()
  const userId = 'player-stats-denial-coach'
  const playerId = '00000000-0000-4000-8000-000000000005'
  const context = { id: 'team', teamId: 'team', clubId: 'club', role: 'coach', authorityId: 'assignment', authoritySource: 'team_staff' }
  const profileKey = 'playerDetail:' + playerId
  const statsKey = 'playerStats:' + playerId
  const matchStats = { season: { startDate: '2026-07-01', endDate: '2027-06-30' }, goals: 9 }
  try {
    await storage.coachOfflineProfileStore.read(userId)
    await storage.coachOfflineProfileStore.write({ id: userId, coachContexts: [context] })
    const profile = { player: { id: playerId }, evaluations: [{ id: 'saved-evaluation' }] }
    await storage.saveCoachOfflineResources(userId, context, { [profileKey]: profile })
    // Seed the pre-upgrade document directly: the previous app kept stats inside the profile.
    await storage.testEncryptedStore.update(userId, document => {
      const team = document.contexts.team
      return { ...document, contexts: { ...document.contexts, team: {
        ...team, resources: { ...team.resources, [profileKey]: { ...profile, matchStats } },
      } } }
    })
    const old = (await storage.testEncryptedStore.read(userId)).document.contexts.team.resources
    assert.equal(old[statsKey], undefined)
    assert.equal(old[profileKey].matchStats.goals, 9)
    await storage.saveCoachOfflineResources(userId, context, { [profileKey]: profile })
    const before = (await storage.testEncryptedStore.read(userId)).document.contexts.team.resources
    assert.deepEqual(before[statsKey], { playerId, stats: matchStats })
    await storage.saveCoachOfflineResources(userId, context, { [statsKey]: { playerId, denied: true } })
    const committed = (await storage.testEncryptedStore.read(userId)).document.contexts.team.resources
    assert.deepEqual(committed[statsKey], { playerId, denied: true })
    assert.equal(committed[profileKey].matchStats, null)
    assert.deepEqual(committed[profileKey].evaluations, [{ id: 'saved-evaluation' }])
    await storage.saveCoachOfflineResources(userId, context, { [profileKey]: { ...profile, matchStats } })
    const afterPreparation = (await storage.testEncryptedStore.read(userId)).document.contexts.team.resources
    assert.deepEqual(afterPreparation[statsKey], { playerId, denied: true })
    assert.equal(afterPreparation[profileKey].matchStats, null)
    await storage.saveCoachOfflineResources(userId, context, { [statsKey]: null })
    const cleared = (await storage.readCoachOfflineResources(userId, context, [profileKey, statsKey])).resources
    assert.equal(cleared[profileKey].matchStats, null)
    assert.equal(cleared[statsKey], null)
  } finally {
    await storage.clearCoachOfflineState()
  }
})

test('Development imports old drafts once and saves, cancels and edits templates while the team archive is busy', async () => {
  await storage.clearCoachOfflineState()
  const id = 'journal-coach'
  const context = { id: 'team', authorityId: 'staff', authoritySource: 'team_staff', clubId: 'club', role: 'coach', teamId: 'team' }
  const profile = { id, coachContexts: [context] }
  const authority = JSON.stringify(['team', 'staff', 'team_staff', 'club', 'coach', 'team'])
  await storage.coachOfflineProfileStore.read(id)
  await storage.coachOfflineProfileStore.write(profile)
  await storage.saveCoachOfflineResources(id, context, { developmentTemplateDraft: { draft: { name: 'Legacy template' } },
    'phase31e:development': { drafts: [{ id: 'legacy' }] } })
  await storage.testEncryptedStore.update(id, doc => ({ ...doc, developmentDrafts: {
    team: { authority, items: { test: { id: 'legacy', notes: 'Keep private', status: 'pending' } } },
  } }))
  const archive = storage.testEncryptedStore
  const peek = archive.peekSnapshot, read = archive.readSnapshot
  let release, calls = 0
  const delayed = new Promise(resolve => { release = resolve })
  archive.peekSnapshot = () => undefined
  archive.readSnapshot = async (...args) => { calls++; await delayed; return read(...args) }
  try {
    await assert.rejects(storage.readCoachDevelopmentDrafts(id, context), /Older drafts are still opening/)
    assert.equal((await storage.testDevelopmentStore.inspect(id)).status, 'missing')
    const retry = storage.readCoachDevelopmentDrafts(id, context)
    await new Promise(resolve => setTimeout(resolve, 100))
    release()
    assert.equal((await retry).test.notes, 'Keep private')
    assert.equal(calls, 1)
  } finally { archive.peekSnapshot = peek; archive.readSnapshot = read }
  assert.equal((await storage.readCoachDevelopmentDrafts(id, context)).test.notes, 'Keep private')
  const readTemplate = async () => (await storage.readCoachOfflineResources(id, context, ['developmentTemplateDraft'])).resources.developmentTemplateDraft
  assert.equal((await readTemplate()).draft.name, 'Legacy template')
  archive.readSnapshot = () => assert.fail('Warm first save must not open the legacy archive')
  const saveTemplate = storage.createCoachOfflineResourceSaver(profile, context)
  let unblock, entered
  const busy = new Promise(resolve => { entered = resolve })
  const pause = new Promise(resolve => { unblock = resolve })
  const pending = storage.testEncryptedStore.update(id, async doc => { entered(); await pause; return doc })
  await busy
  try {
    await saveTemplate({ developmentTemplateDraft: { draft: { name: 'Team assessment test', fields: [{ label: 'Testing' }] } } })
    assert.equal((await readTemplate()).draft.fields[0].label, 'Testing')
    await storage.updateCoachDevelopmentDraft(id, context, 'test', old => ({ ...old, discardRequested: true }))
    await storage.updateCoachDevelopmentDraft(id, context, 'test', () => null)
    assert.deepEqual(await storage.readCoachDevelopmentDrafts(id, context), {})
    assert.equal(await storage.countPendingCoachDevelopmentDrafts(id), 0)
  } finally { archive.readSnapshot = read; unblock(); await pending }
  assert.deepEqual((await storage.readCoachOfflineResources(id, context, ['phase31e:development'])).resources['phase31e:development'].drafts, [])
  assert.equal((await readTemplate()).draft.fields.length, 1)
  assert.ok(![...globalThis.offlineCiphertext.values()].join('').includes('Team assessment test'))
  await storage.clearCoachOfflineState()
})
