import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import { getCoachFriendlyError } from '../apps/coach-mobile/src/coachFriendlyErrors.js'
import { getCoachOfflineRecoveryMessage, getCoachOfflineSaveWarning } from '../apps/coach-mobile/src/coachOfflineErrors.js'
import { normalizeCoachSession } from '../apps/mobile-core/src/coachSessionsCore.js'

const source = await readFile(new URL('../apps/coach-mobile/src/CoachOperationalScreens.js', import.meta.url), 'utf8')
const screen = source.slice(source.indexOf('export function CoachSessionsScreen('), source.indexOf('function SessionPlayerNotes'))
const loadStart = screen.indexOf('  const load = useCallback(async ')
const loadEnd = screen.indexOf('  }, [context, user])', loadStart)
const loadSource = screen.slice(loadStart, loadEnd)
  .replace('  const load = useCallback(async ', 'async function load')
  .replace(' = {}) => {', ' = {}) {') + '}'
const liveSessions = [{ id: 'FP TEST session', status: 'open', sessionDate: '2026-09-16' }]
const savedSessions = [{ id: 'FP TEST old session', status: 'open', sessionDate: '2026-09-15' }]

function controller({ cached = null, loadError = null, cacheError = null, slowOffline = false, offlinePromise = null, playerError = null } = {}) {
  const state = {}
  const calls = []
  const config = { loadError, cacheError }
  const scope = {
    user: { id: 'FP TEST coach' }, context: { id: 'team:FP TEST' },
    hasSessionsSnapshot: { current: false },
    sessionsDenied: { current: false },
    sessionsLoadSequence: { current: 0 },
    sessionDetailSequence: { current: 0 },
    operationalAccessDenied: error => error?.code === '42501' || /permission denied|row.level security|not authori[sz]ed/i.test(String(error?.message || '')),
    sessionDataRef: { current: { players: [], trainingEvents: [], trainingLocations: [] } },
    resolveWithOffline: async (network, offline, applyOffline) => {
      const first = await Promise.race([network.then(result => ({ result })), offline.then(cached => ({ cached }))])
      if ('result' in first) return { result: first.result, cached: null }
      applyOffline(first.cached)
      return { result: await network, cached: first.cached }
    },
    readCoachOfflineResources: async () => slowOffline ? new Promise(() => {}) : offlinePromise || cached,
    getCoachSessionList: async () => { calls.push('live read'); if (config.loadError) throw config.loadError; return config.pending ? await config.pending : liveSessions },
    getCoachPlayerList: async () => { if (playerError) throw playerError; return [] }, getCoachCalendarResources: async () => [],
    readMobileResource: (_user, _key, loader) => loader(),
    withMobileAsyncTimeout: loader => loader(),
    filterCoachCalendarEvents: rows => rows, getSavedLocationOptions: () => [],
    createCoachOfflineResourceSaver: (_user, _context) => async resources => {
      calls.push('save cache')
      if (!config.pending) assert.equal(resources.sessions, liveSessions)
      if (config.cacheError) throw config.cacheError
    },
    getCoachOfflineSaveWarning, invalidateMobileResource() {}, saveCoachOfflineResources: async () => {},
    message: getCoachFriendlyError,
  }
  for (const field of ['Error', 'CacheWarning', 'Loading', 'Sessions', 'Players', 'TrainingEvents', 'TrainingLocations', 'SavedAt', 'Stale', 'Detail', 'Form', 'TrainingForm']) {
    scope[`set${field}`] = value => { state[field] = value }
  }
  vm.createContext(scope)
  vm.runInContext(loadSource, scope)
  return { state, calls, config, load: scope.load }
}

test('a successful live read does not wait for slow offline storage', async () => {
  const run = controller({ slowOffline: true })
  await Promise.race([run.load(), new Promise((_, reject) => setTimeout(() => reject(new Error('live read waited for offline storage')), 500))])
  assert.equal(run.state.Sessions, liveSessions)
  assert.equal(run.state.Stale, false)
})

test('partial live failure keeps live Sessions and recovers only failed dependencies from storage', async () => {
  let finishOffline
  const offlinePromise = new Promise(resolve => { finishOffline = resolve })
  const run = controller({ offlinePromise, playerError: new Error('network failed') })
  const loading = run.load()
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(run.state.Sessions, liveSessions)
  assert.equal(run.state.Stale, true)
  const cachedPlayers = [{ id: 'saved-player' }]
  finishOffline({ resources: { sessions: savedSessions, sessionPlayers: cachedPlayers } })
  await loading
  assert.equal(run.state.Sessions, liveSessions)
  assert.equal(run.state.Players, cachedPlayers)
  assert.equal(run.state.Stale, true)
  assert.deepEqual(run.calls, ['live read'])
})

test('refresh retains the current Sessions while pending, then accepts an empty server result', async () => {
  const run = controller()
  await run.load()
  let finish
  run.config.pending = new Promise(resolve => { finish = resolve })
  const refresh = run.load()
  await Promise.resolve()
  assert.equal(run.state.Sessions, liveSessions)
  assert.equal(run.state.Loading, false)
  assert.equal(run.state.Stale, true)
  finish([])
  await refresh
  assert.equal(run.state.Sessions.length, 0)
  assert.equal(run.state.Stale, false)
})

test('an older refresh cannot replace a newer Sessions result', async () => {
  const run = controller()
  await run.load()
  let finishOld, finishNew
  run.config.pending = new Promise(resolve => { finishOld = resolve })
  const oldRefresh = run.load()
  await Promise.resolve()
  run.config.pending = new Promise(resolve => { finishNew = resolve })
  const newRefresh = run.load()
  finishNew([])
  await newRefresh
  finishOld(liveSessions)
  await oldRefresh
  assert.deepEqual(run.state.Sessions, [])
  assert.equal(run.state.Stale, false)
})

for (const code of ['offline_profile_scope_mismatch', 'offline_context_scope_mismatch', 'offline_cache_payload_too_large', 'offline_storage_readback_failed']) {
  test(`successful Sessions read survives ${code} with a visible offline warning`, async () => {
    const run = controller({ cacheError: new Error(code) })
    await run.load()
    assert.equal(run.state.Sessions, liveSessions)
    assert.equal(run.state.Error, '')
    assert.equal(run.state.Stale, false)
    assert.equal(run.state.Loading, false)
    assert.match(run.state.CacheWarning, /Sessions are up to date/)
    assert.match(run.state.CacheWarning, /could not save an offline copy/)
    assert.doesNotMatch(run.state.CacheWarning, /scope_mismatch|readback|payload/)
    assert.deepEqual(run.calls, ['live read', 'save cache'])
    assert.match(screen, /cacheWarning && !error[\s\S]*accessibilityLiveRegion="polite"[\s\S]*Try saving offline again/)
  })
}

test('retry clears the offline warning only after another successful live read and cache save', async () => {
  const run = controller({ cacheError: new Error('offline_profile_scope_mismatch') })
  await run.load()
  assert.ok(run.state.CacheWarning)
  run.config.cacheError = null
  await run.load()
  assert.equal(run.state.Error, '')
  assert.equal(run.state.CacheWarning, '')
  assert.equal(run.state.Sessions, liveSessions)
  assert.deepEqual(run.calls, ['live read', 'save cache', 'live read', 'save cache'])
})

for (const cached of [null, { resources: { sessions: savedSessions } }]) {
  test(`real Sessions permission failure remains visible with ${cached ? 'saved rows' : 'no cache'}`, async () => {
    const run = controller({ cached, loadError: new Error('permission denied for relation assessment_sessions') })
    await run.load()
    assert.match(run.state.Error, /current access does not allow these Sessions/)
    assert.equal(run.state.CacheWarning, '')
    assert.equal(run.state.Loading, false)
    assert.deepEqual(run.calls, ['live read'])
    assert.equal(run.state.Sessions.length, 0)
    assert.equal(run.state.Players.length, 0)
    assert.equal(run.state.Detail, null)
    assert.equal(run.state.Form, null)
    assert.equal(run.state.TrainingForm, null)
    assert.equal(run.state.Stale, true)
  })
}

test('permission denial prevents cached Sessions returning before renewed server access', async () => {
  const run = controller({ cached: { resources: { sessions: savedSessions } }, loadError: new Error('permission denied') })
  await run.load()
  run.config.loadError = null
  let finish
  run.config.pending = new Promise(resolve => { finish = resolve })
  const retry = run.load()
  await Promise.resolve()
  assert.equal(run.state.Sessions.length, 0)
  finish(liveSessions)
  await retry
  assert.equal(run.state.Sessions, liveSessions)
})

test('Sessions loader keeps club/team filtering and refuses missing or insufficient Coach context', async () => {
  const data = await readFile(new URL('../apps/mobile-core/src/coachSessionsData.js', import.meta.url), 'utf8')
  const guards = await readFile(new URL('../apps/mobile-core/src/coachOperationalData.js', import.meta.url), 'utf8')
  const guard = guards.slice(guards.indexOf('export function assertCoachOperationalRead('), guards.indexOf('export function assertCoachOperationalMutation(')).replace('export ', '')
  const list = data.slice(data.indexOf('export async function getCoachSessionList('), data.indexOf('export async function getCoachSessionDetail(')).replace('export ', '')
  const calls = []
  let failure = null
  const query = {
    select: value => { calls.push(['select', value]); return query },
    eq: (key, value) => { calls.push(['eq', key, value]); return query },
    order: () => query, limit: () => query,
    then: resolve => resolve({ data: [{ id: 'FP TEST session' }], error: failure }),
  }
  const scope = { normalizeCoachSession, supabase: { from: table => { calls.push(['from', table]); return query } } }
  vm.createContext(scope)
  vm.runInContext(guard + list, scope)
  const user = { id: 'FP TEST coach', clubId: 'FP TEST club', activeTeamId: 'FP TEST team', role: 'team_admin', roleRank: 70 }
  assert.equal((await scope.getCoachSessionList(user))[0].id, 'FP TEST session')
  assert.ok(calls.some(item => item[0] === 'eq' && item[1] === 'club_id' && item[2] === user.clubId))
  assert.ok(calls.some(item => item[0] === 'eq' && item[1] === 'team_id' && item[2] === user.activeTeamId))
  failure = new Error('permission denied')
  await assert.rejects(scope.getCoachSessionList(user), /permission denied/)
  calls.length = 0
  await assert.rejects(scope.getCoachSessionList({ ...user, activeTeamId: '' }), /active Team/)
  await assert.rejects(scope.getCoachSessionList({ ...user, roleRank: 0 }), /active operational Coach/)
  assert.equal(calls.length, 0)
})


test('network refresh failure keeps saved Sessions visibly stale and never calls the cache writer', async () => {
  const run = controller({ cached: { resources: { sessions: savedSessions } }, loadError: new Error('Network request failed') })
  await run.load()
  assert.equal(run.state.Error, '')
  assert.equal(run.state.Sessions, savedSessions)
  assert.equal(run.state.Stale, true)
  assert.equal(run.state.CacheWarning, '')
  assert.deepEqual(run.calls, ['live read'])
})

test('offline save failures provide safe actionable categories without exposing raw native errors', () => {
  for (const [error, category] of [
    [new Error('offline_profile_scope_mismatch'), 'ACCESS'],
    [new Error('offline_scope_invalidated'), 'ACCESS'],
    [new Error('offline_cache_payload_too_large'), 'CACHE'],
    [{ code: 'EUNSPECIFIED', message: 'SQLite database or disk is full' }, 'SPACE'],
    [new Error('SecureStore private-native-details'), 'SECURE'],
    [new Error('offline_storage_readback_failed'), 'DEVICE'],
    [new Error('private-native-details'), 'SAVE'],
  ]) {
    const text = getCoachOfflineSaveWarning(error)
    assert.ok(text.includes(`Reference: ${category}.`))
    assert.doesNotMatch(text, /private-native|EUNSPECIFIED|offline_/)
  }
})

test('cache budget failure does not claim the phone storage is full', () => {
  const text = getCoachOfflineSaveWarning(new Error('offline_cache_payload_too_large'))
  assert.match(text, /app cache limit/)
  assert.doesNotMatch(text, /storage is full|Reference: SPACE/)
})


test('storage recovery tells the coach to retain app data and contact support', () => {
  const text = getCoachOfflineSaveWarning(new Error('offline_storage_recovery_required'))
  assert.match(text, /Keep app data and contact support/)
  assert.match(text, /Reference: RECOVERY/)
})


test('startup recovery message identifies protected storage failures without treating network errors as recovery', () => {
  assert.match(getCoachOfflineRecoveryMessage(new Error('offline_legacy_recovery_required')), /Keep app data and contact support/)
  assert.match(getCoachOfflineRecoveryMessage({ status: 'corrupt' }), /Reference: RECOVERY/)
  assert.match(getCoachOfflineRecoveryMessage(new Error('offline_storage_file_unavailable')), /Reference: RECOVERY/)
  assert.equal(getCoachOfflineRecoveryMessage(new Error('network unavailable')), '')
})
