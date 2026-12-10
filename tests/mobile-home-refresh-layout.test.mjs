import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { isMatchdayPlan, isMobileRouteAllowed } from '../apps/mobile-core/src/matchdayPolicyCore.js'
import { createMobileResourceCache, mobileResourceKey } from '../apps/mobile-core/src/mobileResourceCache.js'
import { parse } from '@babel/parser'
import { buildCoachChatSummary, countPendingCoachAvailability, preserveCoachAvailabilitySummary, preserveCoachChatSummary, preserveCoachDevelopmentSummary, updateCoachHomeSourceState } from '../apps/mobile-core/src/coachPhase31GCore.js'
import { mergeUnfinishedDevelopmentDrafts } from '../apps/mobile-core/src/developmentOfflineCore.js'
import { normalizeCoachInvite } from '../apps/mobile-core/src/coachPhase31ECore.js'
import { createParentHomePreferences } from '../apps/parent-mobile/src/parentHomePreferencesCore.js'
import { createCoachHomeTrace } from '../apps/coach-mobile/src/coachPerformanceDiagnosticsCore.js'

const source = await readFile(new URL('../apps/coach-mobile/App.js', import.meta.url), 'utf8')
const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
function find(node, predicate) {
  if (!node || typeof node !== 'object') return null
  if (predicate(node)) return node
  for (const value of Object.values(node)) {
    const result = Array.isArray(value) ? value.map(item => find(item, predicate)).find(Boolean) : find(value, predicate)
    if (result) return result
  }
  return null
}
const callback = find(ast, node => node.type === 'VariableDeclarator' && node.id.name === 'loadHome').init.arguments[0]
const effect = find(ast, node => node.type === 'CallExpression' && node.callee.name === 'useEffect' && source.slice(node.arguments[0].start, node.arguments[0].end).includes('const returnedHome')).arguments[0]
const evaluate = (node, dependencies) => new Function(...Object.keys(dependencies), `return (${source.slice(node.start, node.end)})`)(...Object.values(dependencies))
test('Coach leaves full Home and notification history reads idle while checking saved sign-in', () => {
  const startup = find(ast, node => node.type === 'CallExpression' && node.callee.name === 'useEffect'
    && source.slice(node.arguments[0].start, node.arguments[0].end).includes('void writeCoachContextMarker')).arguments[0]
  const notifications = find(ast, node => node.type === 'CallExpression' && node.callee.name === 'useEffect'
    && source.slice(node.arguments[0].start, node.arguments[0].end).includes('void loadCoachNotificationHistory')).arguments[0]
  const calls = []
  const dependencies = {
    activeContext: { id: 'team', clubId: 'club' }, user: { id: 'coach' }, contextOwnedByCurrentUser: true,
    selectedMobileUser: { id: 'coach', isOfflineProfile: true }, startupAuthorityPending: false,
    verifyingSavedProfile: true, homeStateRef: { current: { hasSnapshot: false } },
    loadHome: () => calls.push('home'),
    writeCoachContextMarker: async () => calls.push('marker'),
    contextAuthorityReadyRef: { current: true },
    AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
    InteractionManager: { runAfterInteractions: callback => { callback(); return { cancel() {} } } },
    Notifications: { addNotificationReceivedListener: () => ({ remove() {} }) },
    loadCoachNotificationHistory: async (_user, _context, options) => calls.push(['notifications', options.warm]),
    loadMobileClubKits: async () => calls.push('kits'),
  }
  evaluate(startup, dependencies)()
  evaluate(notifications, dependencies)()
  assert.deepEqual(calls, [], 'cold signed-in verification must not open the full archive')

  dependencies.verifyingSavedProfile = false
  evaluate(startup, dependencies)()
  evaluate(notifications, dependencies)()
  assert.deepEqual(calls, ['marker', 'home'], 'finished offline verification can recover Home')

  dependencies.selectedMobileUser = { ...dependencies.selectedMobileUser, isOfflineProfile: false }
  evaluate(notifications, dependencies)()()
  assert.deepEqual(calls, ['marker', 'home', ['notifications', true], 'kits'])
})

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
const invite = (id, extra = {}) => ({ id, kind: 'match', eventId: 'match', playerId: id, status: 'awaiting', sentAt: '2026-01-01', eventAt: new Date(Date.now() + 86400000).toISOString(), ...extra })
function harness(initial = { pendingAvailability: 107, unreadChat: 2, errors: ['polls:unavailable'] }) {
  let state = initial
  const reads = []
  const invalidated = []
  const offlineWrites = []
  const dependencies = {
    isMatchdayPlan, isMobileRouteAllowed,
    HOME_REFRESH_MIN_INTERVAL_MS: 180000,
    selectedMobileUser: { id: 'coach', clubId: 'club', activeTeamId: 'team' },
    requestIdRef: { current: 1 }, chatRefreshIdRef: { current: 0 }, availabilityRefreshIdRef: { current: 0 },
    homePrimaryRequestRef: { current: null }, homeTraceRef: { current: null }, createCoachHomeTrace, mobileResourceKey,
    developmentRefreshIdRef: { current: 0 }, homeStateRef: { current: state },
    homeDeniedScopeRef: { current: false }, contextAuthorityReadyRef: { current: true },
    readCoachDevelopmentDrafts: async () => ({}), mergeUnfinishedDevelopmentDrafts, preserveCoachDevelopmentSummary,
    setHomeState: update => { state = typeof update === 'function' ? update(state) : update; dependencies.homeStateRef.current = state },
    readMobileResource: async (user, key, loader, options) => { reads.push({ user, key, options }); return loader() },
    invalidateMobileResource: (_user, key) => { invalidated.push(key) },
    getCoachInvitesAndAvailability: async () => ({ all: [invite('one'), invite('two', { status: 'available' })] }),
    getCoachHomeChatSummary: async () => [], countPendingCoachAvailability, buildCoachChatSummary, preserveCoachAvailabilitySummary, preserveCoachChatSummary, updateCoachHomeSourceState,
    setIsRefreshing() {}, setHomeSectionRetries() {}, withMobileAsyncTimeout: async loader => loader(),
    peekMobileResource: () => undefined, readCoachOfflineResources: async () => null, readCoachHomeOfflineView: async () => ({ cache: null, developmentDrafts: {} }),
    activeContext: {}, user: { id: 'coach' }, getCoachPhase31GPrimaryHomeSnapshot: async () => ({ pendingAvailability: 0 }),
    setLastUpdatedAt() {}, lastHomeRefreshAtRef: { current: 0 }, saveCoachOfflineResources: async (_user, _context, value) => { offlineWrites.push(value) },
    InteractionManager: { runAfterInteractions() {} },
    readCoachStartupHome: async () => null, peekCoachWorkspaceDenied: () => false, saveCoachStartupHome: async () => {},
    getCoachPhase31GAttentionSnapshot: async () => ({ pendingAvailability: 107, errors: [] }),
    mergeCoachPhase31GHomeSnapshots: (primary, attention) => ({ ...primary, ...attention }),
    getCoachFriendlyError: () => 'Unavailable',
    recordCoachPerformanceSample() {},
  }
  return { dependencies, reads, invalidated, offlineWrites, state: () => state, load: () => evaluate(callback, dependencies) }
}

test('Coach Home keeps same-scope data while refreshing without replacing it from storage', async () => {
  const h = harness({ savedAt: '2026-01-01', hasSnapshot: true, loading: false, pendingAvailability: 23, errors: [] })
  const primary = deferred(); let diskReads = 0
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = () => primary.promise
  h.dependencies.readCoachHomeOfflineView = async () => { diskReads++; return { cache: { resources: { home: { pendingAvailability: 3 } } } } }
  const refresh = h.load()()
  await Promise.resolve()
  assert.equal(h.state().pendingAvailability, 23)
  assert.equal(h.state().loading, false)
  assert.equal(diskReads, 0)
  primary.resolve({ pendingAvailability: 4 })
  await refresh
})

test('Coach Home publishes expired scoped cache while fetching live data', async () => {
  const h = harness({ loading: true, savedAt: '', error: '', pendingAvailability: 0, errors: [] })
  const primary = deferred(); let options
  h.dependencies.peekMobileResource = (_user, _key, value) => { options = value; return { nextMatch: { id: 'cached' } } }
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = () => primary.promise
  const refresh = h.load()()
  await Promise.resolve()
  assert.deepEqual(options, { allowStale: true })
  assert.equal(h.state().nextMatch.id, 'cached')
  assert.equal(h.state().stale, true)
  assert.equal(h.state().loading, false)
  primary.resolve({ nextMatch: null })
  await refresh
  assert.equal(h.state().nextMatch, null)
})

test('Coach Home live result does not wait for a slow phone read and ignores its late result', async () => {
  const h = harness({ loading: true, savedAt: '', error: '', errors: [] }), disk = deferred()
  h.dependencies.readCoachHomeOfflineView = () => disk.promise
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = async () => ({ nextMatch: { id: 'live' } })
  await h.load()()
  assert.equal(h.state().nextMatch.id, 'live')
  disk.resolve({ cache: { resources: { home: { nextMatch: { id: 'old' } } } }, developmentDrafts: {} })
  await Promise.resolve()
  assert.equal(h.state().nextMatch.id, 'live')
})

test('Coach Home cold timing keeps one trace when the saved profile changes to a live profile', async () => {
  const h = harness({ loading: true, errors: [] })
  const samples = []
  h.dependencies.recordCoachPerformanceSample = sample => samples.push(sample)
  h.dependencies.selectedMobileUser.isOfflineProfile = true
  h.dependencies.readCoachStartupHome = async () => ({ nextMatch: { id: 'saved' }, developmentRecords: 0 })
  let fullCacheReads = 0
  h.dependencies.readCoachHomeOfflineView = async () => { fullCacheReads++; return null }
  await h.load()()
  const offlineTrace = h.dependencies.homeTraceRef.current
  assert.ok(offlineTrace)
  assert.equal(h.state().nextMatch.id, 'saved')
  assert.equal(fullCacheReads, 0)

  h.dependencies.selectedMobileUser.isOfflineProfile = false
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = async (_user, _progress, _timing, observe) => {
    await observe('matchRequest', async () => ({ data: [] }))
    return { nextMatch: { id: 'fresh' }, sourceStates: { matches: 'ready' }, errors: [] }
  }
  await h.load()()
  assert.equal(h.dependencies.homeTraceRef.current, offlineTrace)
  assert.equal(h.state().nextMatch.id, 'fresh')
  const stages = samples.filter(sample => sample.name.startsWith('home.phase.'))
  assert.ok(stages.some(sample => sample.name === 'home.phase.savedHomeCompact'))
  assert.ok(stages.some(sample => sample.name === 'home.phase.matchRequest'))
  assert.equal(new Set(stages.map(sample => sample.runId)).size, 1)
})

test('An offline Home snapshot miss still reads the full authorised fallback', async () => {
  const h = harness({ loading: true, errors: [] })
  h.dependencies.selectedMobileUser.isOfflineProfile = true
  h.dependencies.readCoachStartupHome = async () => null
  let reads = 0
  h.dependencies.readCoachHomeOfflineView = async () => {
    reads++
    return { cache: { resources: { home: { nextMatch: { id: 'legacy-saved' } } } } }
  }
  await h.load()()
  assert.equal(reads, 1)
  assert.equal(h.state().nextMatch.id, 'legacy-saved')
})

test('offline saved Home paints first, then recovers committed drafts only for the current allowed scope', async () => {
  for (const deniedBeforeFrame of [false, true]) {
    const h = harness({ loading: true, errors: [] })
    const work = []
    let draftReads = 0
    h.dependencies.selectedMobileUser.isOfflineProfile = true
    h.dependencies.readCoachStartupHome = async () => ({ nextMatch: { id: 'saved' }, developmentRecords: 0 })
    h.dependencies.InteractionManager = { runAfterInteractions: callback => work.push(callback) }
    h.dependencies.requestAnimationFrame = callback => work.push(callback)
    h.dependencies.readCoachDevelopmentDrafts = async () => {
      draftReads++
      return { draft: { id: 'saved-draft', playerId: 'demo', formId: 'form', status: 'pending' } }
    }
    await h.load()()
    assert.equal(h.state().nextMatch.id, 'saved')
    assert.equal(draftReads, 0)
    assert.equal(h.state().developmentRecords, 0)
    if (deniedBeforeFrame) h.dependencies.homeDeniedScopeRef.current = true
    while (work.length) work.shift()()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(draftReads, deniedBeforeFrame ? 0 : 1)
    assert.equal(h.state().developmentRecords, deniedBeforeFrame ? 0 : 1)
  }
})

test('Coach Home traces the first online reads even when saved content is already ready', async () => {
  const h = harness({ hasSnapshot: true, savedAt: '2026-12-08T12:00:00.000Z', errors: [] })
  const samples = []
  h.dependencies.recordCoachPerformanceSample = sample => samples.push(sample)
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = async (_user, _progress, _timing, observe) => {
    await observe('matchRequest', async () => ({ data: [] }))
    return { sourceStates: { matches: 'ready' }, errors: [] }
  }
  await h.load()()
  assert.ok(samples.some(sample => sample.name === 'home.phase.matchRequest'))
})

test('the first online refresh defers committed drafts until the primary Home results are ready', async () => {
  const h = harness({ hasSnapshot: true, savedAt: '2026-12-08T12:00:00.000Z', errors: [] })
  const primary = deferred()
  const attentionStarted = deferred()
  let draftReads = 0
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = () => primary.promise
  h.dependencies.readCoachDevelopmentDrafts = async () => { draftReads++; return {} }
  h.dependencies.getCoachPhase31GAttentionSnapshot = async (_user, options) => {
    attentionStarted.resolve()
    await options.readLocalDevelopmentDrafts()
    return { errors: [] }
  }
  const loading = h.load()()
  await attentionStarted.promise
  assert.equal(draftReads, 0)
  primary.resolve({ sourceStates: { matches: 'ready' }, errors: [] })
  await loading
  assert.equal(draftReads, 1)
})

test('an earlier manual Home timing is kept separate from the first automatic online trace', async () => {
  const h = harness({ loading: true, errors: [] })
  const samples = []
  h.dependencies.recordCoachPerformanceSample = sample => samples.push(sample)
  h.dependencies.selectedMobileUser.isOfflineProfile = true
  await h.load()({ diagnostics: true, diagnosticRunId: 'manual-test' })
  const manual = h.dependencies.homeTraceRef.current
  assert.equal(manual.automatic, false)
  h.dependencies.selectedMobileUser.isOfflineProfile = false
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = async (_user, _progress, _timing, observe) => {
    await observe('matchRequest', async () => ({ data: [] }))
    return { errors: [] }
  }
  await h.load()()
  assert.notEqual(h.dependencies.homeTraceRef.current, manual)
  assert.equal(samples.find(sample => sample.name === 'home.phase.matchRequest').source, 'automatic')
})

test('cold Coach Home publishes its first usable primary row before starting attention reads', async () => {
  const h = harness({ loading: true, errors: [] })
  const primary = deferred(), attentionStarted = deferred()
  let publishPrimary
  let reads = 0
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = (_user, publish) => {
    publishPrimary = publish
    return primary.promise
  }
  h.dependencies.getCoachPhase31GAttentionSnapshot = async () => {
    reads++
    attentionStarted.resolve(h.state().nextCalendar?.id)
    return { errors: [] }
  }
  const loading = h.load()()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(reads, 0)
  const calendar = { nextCalendar: { id: 'next-training' }, sourceStates: { calendar: 'ready', matches: 'pending' } }
  publishPrimary(calendar)
  assert.equal(await attentionStarted.promise, 'next-training')
  primary.resolve(calendar)
  await loading
})

test('duplicate automatic Coach Home loads retain the first request and its progress', async () => {
  const h = harness({ loading: true, errors: [] })
  const cache = createMobileResourceCache()
  h.dependencies.readMobileResource = (_user, key, loader, options) => cache.read(key, loader, options)
  const primary = deferred()
  let publishPrimary
  let reads = 0
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = (_user, publish) => {
    reads++
    publishPrimary = publish
    return primary.promise
  }
  const loading = h.load()()
  const duplicate = h.load()()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(reads, 1)
  const calendar = { nextCalendar: { id: 'first-calendar-item' }, sourceStates: { calendar: 'ready', matches: 'pending' } }
  publishPrimary(calendar)
  assert.equal(h.state().nextCalendar?.id, 'first-calendar-item')
  primary.resolve(calendar)
  await Promise.all([loading, duplicate])
})

test('Coach Home retains a live source denial when either saved view arrives later', async () => {
  for (const compact of [true, false]) {
    const h = harness({ loading: true, errors: [] })
    const saved = deferred()
    const primary = deferred()
    h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = (_user, publish) => {
      publish({ sourceStates: { matches: 'denied', calendar: 'pending' } })
      return primary.promise
    }
    if (compact) h.dependencies.readCoachStartupHome = () => saved.promise
    else h.dependencies.readCoachHomeOfflineView = () => saved.promise
    const loading = h.load()()
    const home = { nextMatch: { id: 'old' }, sourceStates: { matches: 'ready' } }
    saved.resolve(compact ? home : { cache: { resources: { home } }, developmentDrafts: {} })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(h.state().hasSnapshot, true)
    assert.equal(h.state().sourceStates.matches, 'denied')
    primary.resolve({ sourceStates: { matches: 'denied', calendar: 'ready' }, nextMatch: null })
    await loading
  }
})

test('Coach Home permission denial clears retained data and prevents cached rehydration', async () => {
  const h = harness({ savedAt: '2026-01-01', hasSnapshot: true, loading: false, nextMatch: { id: 'protected' }, errors: [] })
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = async () => { throw Object.assign(new Error('permission denied'), { code: '42501' }) }
  await h.load()({ refresh: true })
  assert.equal(h.state().nextMatch, undefined)
  assert.equal(h.dependencies.homeDeniedScopeRef.current, true)
  assert.deepEqual(h.invalidated, ['coach:home-primary'])
  assert.deepEqual(h.offlineWrites, [{ home: null }])
  let readOptions
  h.dependencies.readMobileResource = async (_user, _key, loader, options) => { readOptions = options; return loader() }
  h.dependencies.peekMobileResource = () => ({ nextMatch: { id: 'old' } })
  const pending = deferred()
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = () => pending.promise
  const retry = h.load()()
  await Promise.resolve()
  assert.equal(h.state().nextMatch, undefined)
  assert.equal(readOptions.force, true)
  pending.resolve({ nextMatch: null })
  await retry
})

test('an older Coach Home success cannot clear a newer permission denial', async () => {
  const h = harness({ savedAt: '2026-01-01', hasSnapshot: true, loading: false, nextMatch: { id: 'protected' }, errors: [] })
  const pending = deferred()
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = () => pending.promise
  const older = h.load()({ refresh: true })
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = async () => { throw Object.assign(new Error('restricted'), { status: 403 }) }
  await h.load()({ refresh: true })
  assert.equal(h.dependencies.homeDeniedScopeRef.current, true)
  pending.resolve({ nextMatch: { id: 'obsolete' } })
  await older
  assert.equal(h.dependencies.homeDeniedScopeRef.current, true)
  assert.equal(h.state().nextMatch, undefined)
})

test('Coach operational permission classifiers recognise HTTP 403 without message text', async () => {
  for (const [file, name] of [
    ['CoachOperationalScreens.js', 'operationalAccessDenied'],
    ['CoachFormationScreen.js', 'isFormationAccessDenied'],
    ['CoachMatchDayScreen.js', 'isMatchDayAccessDenied'],
  ]) {
    const input = await readFile(new URL(`../apps/coach-mobile/src/${file}`, import.meta.url), 'utf8')
    const node = parse(input, { sourceType: 'module', plugins: ['jsx'] }).program.body.find(item => item.type === 'FunctionDeclaration' && item.id.name === name)
    const classify = new Function(`${input.slice(node.start, node.end)}; return ${name}`)()
    assert.equal(classify({ status: 403 }), true, file)
    assert.equal(classify({ statusCode: 403 }), true, file)
    assert.equal(classify({ status: 500 }), false, file)
  }
})

test('Coach Home retains known source values on partial network failure but clears successful empty results', async () => {
  const h = harness({ savedAt: '2026-01-01', hasSnapshot: true, loading: false, nextMatch: { id: 'saved-match' }, pendingAvailability: 8, homeSources: { invites: true }, errors: [] })
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = async () => ({ nextMatch: null, matches: [], errors: ['matches:network unavailable'], partial: true })
  h.dependencies.getCoachPhase31GAttentionSnapshot = async () => ({ pendingAvailability: 0, errors: ['invites:network unavailable'] })
  await h.load()({ refresh: true })
  assert.equal(h.state().nextMatch.id, 'saved-match')
  assert.equal(h.state().homeSavedSources.matches, true)
  assert.equal(h.state().pendingAvailability, 8)
  assert.equal(h.state().homeSources.invites, true)
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = async () => ({ nextMatch: null, matches: [], errors: [] })
  h.dependencies.getCoachPhase31GAttentionSnapshot = async () => ({ pendingAvailability: 0, errors: [] })
  await h.load()({ refresh: true })
  assert.equal(h.state().nextMatch, null)
  assert.equal(h.state().pendingAvailability, 0)
})

test('Coach Home primary reports pending, ready and denied sources and preserves typed total failure', async () => {
  const data = await readFile(new URL('../apps/mobile-core/src/coachPhase31GData.js', import.meta.url), 'utf8')
  const start = data.indexOf('export async function getCoachPhase31GPrimaryHomeSnapshot(')
  const end = data.indexOf('export async function getCoachPhase31GAttentionSnapshot(', start)
  const body = data.slice(start, end).replace('export async function', 'async function')
  const matches = deferred(), sessions = deferred(), calendar = deferred(), progress = []
  const create = new Function('getCoachMatchDays', 'getCoachSessions', 'getCoachCalendarResources', 'withMobileAsyncTimeout', 'isMobileRouteAllowed', 'buildCoachHomeOperationalSnapshot', 'sourceError', 'createCoachHomeReadClient', `${body}; return getCoachPhase31GPrimaryHomeSnapshot`)
  const sourceError = (name, result) => result.status === 'rejected' ? `${name}:${result.reason.message}` : ''
  const load = create(() => matches.promise, () => sessions.promise, () => calendar.promise, fn => fn(), () => true, value => ({ ...value }), sourceError, () => ({}))
  const request = load({}, value => progress.push(value))
  matches.resolve([])
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(progress.at(-1).sourceStates, { matches: 'ready', sessions: 'pending', calendar: 'pending' })
  sessions.resolve([]); calendar.resolve([])
  const result = await request
  assert.deepEqual(result.sourceStates, { matches: 'ready', sessions: 'ready', calendar: 'ready' })
  const denied = Object.assign(new Error('access refused'), { code: '42501' })
  const fail = create(async () => { throw new Error('network') }, async () => { throw denied }, async () => { throw new Error('network') }, fn => fn(), () => true, value => value, sourceError, () => ({}))
  await assert.rejects(fail({}, value => progress.push(value)), error => error === denied)
  assert.equal(progress.at(-1).sourceStates.sessions, 'denied')
  const forbidden = Object.assign(new Error('restricted'), { status: 403 })
  const fail403 = create(async () => { throw new Error('network') }, async () => { throw forbidden }, async () => { throw new Error('network') }, fn => fn(), () => true, value => value, sourceError, () => ({}))
  await assert.rejects(fail403({}, value => progress.push(value)), error => error === forbidden)
  assert.equal(progress.at(-1).sourceStates.sessions, 'denied')
})

test('Coach Home source errors preserve code-only and HTTP permission denials', async () => {
  const data = await readFile(new URL('../apps/mobile-core/src/coachPhase31GData.js', import.meta.url), 'utf8')
  const start = data.indexOf('function sourceError(')
  const end = data.indexOf('export async function getCoachPhase31GHomeSnapshot(', start)
  const sourceError = new Function(`${data.slice(start, end)}; return sourceError`)()
  assert.equal(sourceError('invites', { status: 'rejected', reason: { code: '42501' } }), 'invites:permission denied')
  assert.equal(sourceError('chatRooms', { status: 'rejected', reason: { status: 403 } }), 'chatRooms:permission denied')
  assert.equal(sourceError('development', { status: 'rejected', reason: { statusCode: 403 } }), 'development:permission denied')
  assert.equal(sourceError('polls', { status: 'rejected', reason: { message: 'network unavailable' } }), 'polls:network unavailable')
})

test('actual Coach targeted refresh replaces 107 with current responses without reloading other domains', async () => {
  const h = harness()
  await h.load()({ availabilityOnly: true })
  assert.equal(h.state().pendingAvailability, 1)
  assert.equal(h.state().unreadChat, 2)
  assert.deepEqual(h.state().errors, ['polls:unavailable'])
  assert.deepEqual(h.reads.map(read => [read.key, read.options.force]), [['coach:home-availability-summary', true]])
})

test('Home tab return reuses fresh availability, revalidates expired data, and permits forced refresh', async () => {
  const h = harness()
  let now = 0
  let pending = 1
  let networkReads = 0
  const cache = createMobileResourceCache({ now: () => now })
  h.dependencies.readMobileResource = (_user, key, loader, options) => cache.read(key, loader, options)
  h.dependencies.getCoachInvitesAndAvailability = async () => {
    networkReads += 1
    return { all: Array.from({ length: pending }, (_, index) => invite(String(index))) }
  }
  const load = h.load()
  await load({ availabilityOnly: true })
  assert.equal(h.state().pendingAvailability, 1)

  pending = 2
  await load({ availabilityOnly: true, reuseFreshAvailability: true })
  assert.equal(h.state().pendingAvailability, 1)
  assert.equal(networkReads, 1)

  now = h.dependencies.HOME_REFRESH_MIN_INTERVAL_MS
  await load({ availabilityOnly: true, reuseFreshAvailability: true })
  assert.equal(h.state().pendingAvailability, 2)
  assert.equal(networkReads, 2)

  pending = 3
  await load({ availabilityOnly: true })
  assert.equal(h.state().pendingAvailability, 3)
  assert.equal(networkReads, 3)
})

test('late Coach reads cannot overwrite a newer response or another context', async () => {
  const h = harness(), slow = deferred()
  h.dependencies.getCoachInvitesAndAvailability = () => slow.promise
  const old = h.load()({ availabilityOnly: true })
  h.dependencies.getCoachInvitesAndAvailability = async () => ({ all: [] })
  await h.load()({ availabilityOnly: true })
  slow.resolve({ all: [invite('one')] })
  await old
  assert.equal(h.state().pendingAvailability, 0)
  const other = deferred()
  h.dependencies.getCoachInvitesAndAvailability = () => other.promise
  const changingContext = h.load()({ availabilityOnly: true })
  h.dependencies.requestIdRef.current++
  other.resolve({ all: [invite('one')] })
  await changingContext
  assert.equal(h.state().pendingAvailability, 0)
})

test('slower full Home attention cannot replace a newer targeted availability result', async () => {
  const h = harness(), attention = deferred(), started = deferred()
  h.dependencies.getCoachPhase31GAttentionSnapshot = () => { started.resolve(); return attention.promise }
  const full = h.load()({ refresh: true })
  await started.promise
  assert.equal(h.state().pendingAvailability, 107, 'primary rendering must not flash zero')
  await h.load()({ availabilityOnly: true })
  attention.resolve({ pendingAvailability: 107, errors: [] })
  await full
  assert.equal(h.state().pendingAvailability, 1)
})

test('failed refresh is unavailable, then recovers, and offline profiles make no reads', async () => {
  const h = harness()
  h.dependencies.getCoachInvitesAndAvailability = async () => { throw new Error('Offline') }
  await h.load()({ availabilityOnly: true })
  assert.ok(h.state().errors.includes('invites:unavailable'))
  h.dependencies.getCoachInvitesAndAvailability = async () => ({ all: [] })
  await h.load()({ availabilityOnly: true })
  assert.deepEqual(h.state().errors, ['polls:unavailable'])
  h.dependencies.selectedMobileUser.isOfflineProfile = true
  const before = h.reads.length
  await h.load()({ availabilityOnly: true })
  assert.equal(h.reads.length, before)
})

test('Home re-entry reuses fresh availability and cancels refreshes while switching routes', () => {
  const calls = [], timers = []
  const deferredWork = []
  let now = 60000
  let cachedAvailability
  const dependencies = {
    activeRoute: 'home', previousHomeRouteRef: { current: 'more' }, contextOwnedByCurrentUser: true,
    selectedMobileUser: { activeTeamId: 'team' }, appStateRef: { current: 'active' },
    Date: { now: () => now }, lastHomeRefreshAtRef: { current: now },
    loadHome: async options => { calls.push(options) }, HOME_REFRESH_MIN_INTERVAL_MS: 30000,
    homeStateRef: { current: { homeSources: { invites: true } } },
    peekMobileResource: () => cachedAvailability,
    refreshHomeAttention: () => { if (dependencies.appStateRef.current === 'active') calls.push('attention') },
    InteractionManager: { runAfterInteractions: callback => {
      const work = { run: callback, cancel() { this.run = () => {} } }
      deferredWork.push(work)
      return work
    } },
    setInterval: (callback, delay) => { assert.equal(delay, 30000); timers.push(callback); return 1 },
    clearInterval: id => { assert.equal(id, 1); timers.length = 0 },
  }
  let cleanup = evaluate(effect, dependencies)()
  assert.deepEqual(calls, [], 'Return renders before refresh work starts')
  cleanup()
  deferredWork.shift().run()
  assert.deepEqual(calls, [], 'Leaving Home cancels queued work')
  dependencies.previousHomeRouteRef.current = 'more'
  cleanup = evaluate(effect, dependencies)()
  cachedAvailability = []
  deferredWork.shift().run()
  assert.deepEqual(calls, [], 'Fresh displayed availability does not trigger another refresh')
  cleanup()
  dependencies.previousHomeRouteRef.current = 'more'
  cachedAvailability = undefined
  cleanup = evaluate(effect, dependencies)()
  deferredWork.shift().run()
  assert.deepEqual(calls, [{ availabilityOnly: true, reuseFreshAvailability: true }])
  timers[0]()
  assert.equal(calls.at(-1), 'attention')
  now += 30000
  timers[0]()
  assert.equal(calls.at(-1), undefined, 'Stale Home refreshes the full workspace')
  dependencies.appStateRef.current = 'background'
  timers[0]()
  assert.equal(calls.length, 3)
  cleanup()
  assert.equal(timers.length, 0)
})

test('removed participation is excluded from pending while its response and delivery history remain intact', () => {
  const removed = normalizeCoachInvite({ id: 'removed', player_id: 'one', calendar_event_id: 'training', occurrence_date: '2099-01-01', status: 'sent', email_sent_at: '2026-01-01', token_revoked_at: '2026-01-02', token_revoked_reason: 'event_participation_removed' }, 'training')
  assert.equal(removed.status, 'awaiting')
  assert.equal(removed.sentAt, '2026-01-01')
  assert.equal(countPendingCoachAvailability([removed, invite('two')]), 1)
})

test('Parent section choices persist independently and restore after a fresh app instance', async () => {
  let storage = null
  const adapter = { read: async () => storage, write: async value => { storage = value } }
  const preference = createParentHomePreferences(adapter)
  assert.deepEqual(await preference.read(), { fixtures: true, calendar: true, recentMatches: true })
  await Promise.all([preference.toggle('fixtures'), preference.toggle('calendar'), preference.toggle('fixtures')])
  assert.deepEqual(await createParentHomePreferences(adapter).read(), { fixtures: true, calendar: false, recentMatches: true })
  assert.throws(() => preference.toggle('nextUp'), /Unknown Home section/)
  assert.deepEqual(await createParentHomePreferences({ ...adapter, read: async () => 'bad json' }).read(), { fixtures: true, calendar: true, recentMatches: true })
})

test('late preference read never overrides a newer choice and failed writes can recover', async () => {
  const slow = deferred()
  let fail = true
  const preference = createParentHomePreferences({ read: () => slow.promise, write: async () => { if (fail) throw new Error('Storage unavailable') } })
  const reading = preference.read()
  await assert.rejects(preference.toggle('calendar'), /Storage unavailable/)
  slow.resolve('{"fixtures":false}')
  assert.equal((await reading).calendar, false)
  fail = false
  await preference.toggle('recentMatches')
  assert.equal(preference.peek().recentMatches, false)
})

test('compact saved Home appears before a slow account cache read and clears on denial', async () => {
  const h = harness({ loading: true, savedAt: '', error: '', errors: [] })
  let accountReads = 0
  let rejectNetwork
  const network = new Promise((_resolve, reject) => { rejectNetwork = reject })
  h.dependencies.readCoachHomeOfflineView = async () => {
    accountReads++
    return { cache: { resources: { home: { nextMatch: { id: 'stale' } } } }, developmentDrafts: {} }
  }
  h.dependencies.readCoachStartupHome = async () => ({ savedAt: '2026-11-23', nextMatch: { id: 'saved' } })
  h.dependencies.getCoachPhase31GPrimaryHomeSnapshot = () => network
  const loading = h.load()()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.state().nextMatch.id, 'saved')
  assert.equal(h.state().stale, true)
  assert.equal(accountReads, 0)
  rejectNetwork(Object.assign(new Error('permission denied'), { code: '42501' }))
  await loading
  assert.equal(h.state().nextMatch, undefined)
  assert.equal(accountReads, 0)
})
