import assert from 'node:assert/strict'
import { mobileResourceKey } from '../apps/mobile-core/src/mobileResourceCache.js'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { buildCoachChatSummary, buildCoachHomeOperationalSnapshot, countPendingCoachAvailability, preserveCoachAvailabilitySummary, preserveCoachChatSummary, preserveCoachDevelopmentSummary, updateCoachHomeSourceState, mergeCoachHomeOperationalSnapshots } from '../apps/mobile-core/src/coachPhase31GCore.js'
import { mergeUnfinishedDevelopmentDrafts } from '../apps/mobile-core/src/developmentOfflineCore.js'
import { isMatchdayPlan, isMobileRouteAllowed } from '../apps/mobile-core/src/matchdayPolicyCore.js'
import { createCoachHomeTrace } from '../apps/coach-mobile/src/coachPerformanceDiagnosticsCore.js'

// Execute the real host callback with synthetic loaders, never live user data.
const source = process.env.COACH_HOME_BASELINE
  ? execFileSync('git', ['show', `${process.env.COACH_HOME_BASELINE}:apps/coach-mobile/App.js`], { encoding: 'utf8' })
  : readFileSync('apps/coach-mobile/App.js', 'utf8')
const body = source.slice(source.indexOf('async ({ refresh = false, chatOnly = false, availabilityOnly = false'), source.indexOf('\n  }, [activeContext, selectedMobileUser, user?.id])') + 4)
assert.ok(body.startsWith('async') && body.endsWith('}'))
const baselineCore = process.env.COACH_HOME_BASELINE
  ? execFileSync('git', ['show', `${process.env.COACH_HOME_BASELINE}:apps/mobile-core/src/coachPhase31GCore.js`], { encoding: 'utf8' })
  : ''
const baselinePreserveAvailability = baselineCore
  ? new Function(`${baselineCore.slice(baselineCore.indexOf('export function preserveCoachAvailabilitySummary('), baselineCore.indexOf('export function buildCoachHomeOperationalSnapshot(')).replace('export ', '')}; return preserveCoachAvailabilitySummary`)()
  : preserveCoachAvailabilitySummary
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const healthy = () => ({ errors: [], partial: false, pendingAvailability: 0, chatRooms: [], unreadChat: 0, activePolls: 3, developmentRecords: 4, matches: [{ id: 'synthetic-match' }], loading: false, stale: false })

function harness(errors = []) {
  let state = { ...healthy(), pendingAvailability: 9, chatRooms: [{ id: 'saved-room', unreadCount: 2 }], unreadChat: 2, errors, partial: errors.length > 0 }
  const reads = [], attentionOptions = [], refreshing = []
  let retries = {}
  const deps = {
    HOME_REFRESH_MIN_INTERVAL_MS: 180000,
    selectedMobileUser: { id: 'synthetic-coach', clubId: 'synthetic-club', activeTeamId: 'synthetic-team' },
    isMobileRouteAllowed, isMatchdayPlan,
    requestIdRef: { current: 0 }, chatRefreshIdRef: { current: 0 }, availabilityRefreshIdRef: { current: 0 },
    homePrimaryRequestRef: { current: null }, homeTraceRef: { current: null }, createCoachHomeTrace, mobileResourceKey,
    developmentRefreshIdRef: { current: 0 }, homeStateRef: { current: state },
    homeDeniedScopeRef: { current: false }, contextAuthorityReadyRef: { current: true },
    readCoachDevelopmentDrafts: async () => ({}), mergeUnfinishedDevelopmentDrafts, preserveCoachDevelopmentSummary,
    setHomeState: update => { state = typeof update === 'function' ? update(state) : update },
    readMobileResource: async (user, key, loader, options) => { reads.push({ key, options }); return loader() },
    getCoachInvitesAndAvailability: async () => ({ all: [] }), getCoachHomeChatSummary: async () => [{ id: 'fresh-room', unreadCount: 5 }],
    buildCoachChatSummary, countPendingCoachAvailability, preserveCoachAvailabilitySummary: baselinePreserveAvailability, preserveCoachChatSummary, updateCoachHomeSourceState,
    setIsRefreshing: value => { refreshing.push(value) },
    setHomeSectionRetries: update => { retries = typeof update === 'function' ? update(retries) : update },
    withMobileAsyncTimeout: async run => run(),
    peekMobileResource: () => undefined, invalidateMobileResource() {}, readCoachOfflineResources: async () => null,
    readCoachHomeOfflineView: async (userId, context) => ({
      cache: await deps.readCoachOfflineResources(userId, context),
      developmentDrafts: await deps.readCoachDevelopmentDrafts(userId, context),
    }),
    user: { id: 'synthetic-coach' }, activeContext: { id: 'synthetic-context' },
    getCoachPhase31GPrimaryHomeSnapshot: async (_user, progress) => { progress(healthy()); return healthy() },
    getCoachPhase31GAttentionSnapshot: async (_user, options) => { attentionOptions.push(options); return healthy() },
    mergeCoachPhase31GHomeSnapshots: mergeCoachHomeOperationalSnapshots,
    setLastUpdatedAt() {}, lastHomeRefreshAtRef: { current: 0 }, saveCoachStartupHome: async () => {}, readCoachStartupHome: async () => null, peekCoachWorkspaceDenied: () => false,
    saveCoachOfflineResources: async () => {},
    InteractionManager: { runAfterInteractions() {} }, getCoachFriendlyError: () => 'Unavailable',
    recordCoachPerformanceSample() {},
  }
  return { deps, reads, attentionOptions, refreshing, retries: () => retries, state: () => state, load: options => new Function(...Object.keys(deps), `return (${body})`)(...Object.values(deps))(options) }
}
const targets = [
  { source: 'invites', options: { availabilityOnly: true }, loader: 'getCoachInvitesAndAvailability', value: { all: [] }, field: 'pendingAvailability', expected: 0 },
  { source: 'chatRooms', options: { chatOnly: true }, loader: 'getCoachHomeChatSummary', value: [{ id: 'fresh-room', unreadCount: 5 }], field: 'unreadChat', expected: 5 },
]

test('attention requests start while primary data is pending without publishing before primary authority succeeds', async () => {
  const h = harness()
  const primary = deferred(), attentionStarted = deferred(), attention = deferred()
  h.deps.getCoachPhase31GPrimaryHomeSnapshot = () => primary.promise
  h.deps.getCoachPhase31GAttentionSnapshot = () => { attentionStarted.resolve(); return attention.promise }
  const before = h.state()
  const running = h.load({ refresh: true })
  await attentionStarted.promise
  attention.resolve({ ...healthy(), unreadChat: 42, chatRooms: [{ id: 'new-room', unreadCount: 42 }] })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.state().unreadChat, before.unreadChat)
  primary.resolve(healthy())
  await running
  assert.equal(h.state().unreadChat, 42)
})

test('early attention rejection is handled while primary is pending and cannot erase authorised saved values', async () => {
  const h = harness()
  const primary = deferred(), attentionStarted = deferred()
  h.deps.getCoachPhase31GPrimaryHomeSnapshot = () => primary.promise
  h.deps.getCoachPhase31GAttentionSnapshot = async () => { attentionStarted.resolve(); throw Error('Attention unavailable') }
  const before = h.state()
  const running = h.load({ refresh: true })
  await attentionStarted.promise
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.state().unreadChat, before.unreadChat)
  primary.resolve(healthy())
  await running
  assert.equal(h.state().unreadChat, before.unreadChat)
  assert.ok(h.state().errors.some(error => error.startsWith('chatRooms:')))
})

for (const attentionFirst of [false, true]) test(`primary denial prevents attention publication and saving when attention finishes ${attentionFirst ? 'first' : 'last'}`, async () => {
  const h = harness(), primary = deferred(), attention = deferred(), writes = []
  h.deps.getCoachPhase31GPrimaryHomeSnapshot = () => primary.promise
  h.deps.getCoachPhase31GAttentionSnapshot = () => attention.promise
  h.deps.saveCoachOfflineResources = async (_user, _context, value) => { writes.push(value) }
  const running = h.load({ refresh: true })
  await new Promise(resolve => setImmediate(resolve))
  if (attentionFirst) {
    attention.resolve({ ...healthy(), unreadChat: 42, chatRooms: [{ id: 'private-room', unreadCount: 42 }] })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(h.state().unreadChat, 2)
  }
  primary.reject(Object.assign(new Error('Permission denied'), { code: '42501' }))
  await running
  if (!attentionFirst) attention.resolve({ ...healthy(), unreadChat: 42 })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.state().unreadChat, 0)
  assert.equal(h.deps.homeDeniedScopeRef.current, true)
  assert.deepEqual(writes, [{ home: null }])
})

for (const target of targets) {
  test(`${target.source} recovery clears its last warning`, async () => {
    const h = harness([`${target.source}:unavailable`])
    await h.load(target.options)
    assert.deepEqual(h.state().errors, [])
    assert.equal(h.state().partial, false)
    assert.equal(h.state()[target.field], target.expected)
    assert.equal(h.reads.length, 1)
    assert.equal(h.reads[0].options.force, true)
  })
  test(`${target.source} recovery retains other-source warnings and healthy data`, async () => {
    const h = harness([`${target.source}:unavailable`, 'calendar:unavailable', 'polls:unavailable'])
    const before = h.state()
    await h.load(target.options)
    assert.deepEqual(h.state().errors, ['calendar:unavailable', 'polls:unavailable'])
    assert.equal(h.state().partial, true)
    assert.equal(h.state().matches, before.matches)
    assert.equal(h.state().activePolls, before.activePolls)
    assert.equal(h.state().developmentRecords, before.developmentRecords)
  })
  test(`${target.source} failure marks partial and retains previous healthy data`, async () => {
    const h = harness(), before = h.state()
    h.deps[target.loader] = async () => { throw new Error('Synthetic outage') }
    await h.load(target.options)
    await h.load(target.options)
    assert.deepEqual(h.state().errors, [`${target.source}:unavailable`])
    assert.equal(h.state().partial, true)
    assert.equal(h.state()[target.field], before[target.field])
    assert.equal(h.state().matches, before.matches)
  })
  for (const failure of [false, true]) test(`${target.source} newer targeted ${failure ? 'failure' : 'recovery'} survives slower full attention`, async () => {
    const h = harness([`${target.source}:old`]), attention = deferred(), started = deferred()
    h.deps.getCoachPhase31GAttentionSnapshot = () => { started.resolve(); return attention.promise }
    const full = h.load({ refresh: true })
    await started.promise
    assert.ok(h.state().errors.includes(`${target.source}:old`), 'primary progress retains source health')
    h.deps[target.loader] = failure ? async () => { throw new Error('Synthetic outage') } : async () => target.value
    await h.load(target.options)
    attention.resolve({ ...healthy(), errors: failure ? [] : [`${target.source}:older-full-failure`], partial: !failure })
    await full
    assert.deepEqual(h.state().errors, failure ? [`${target.source}:unavailable`] : [])
    assert.equal(h.state().partial, failure)
    assert.equal(h.state()[target.field], failure ? (target.source === 'invites' ? 9 : 2) : target.expected)
  })
  for (const change of ['newer-target', 'full-refresh', 'context']) test(`${target.source} late failure cannot overwrite ${change}`, async () => {
    const h = harness(), slow = deferred()
    h.deps[target.loader] = () => slow.promise
    const old = h.load(target.options)
    h.deps[target.loader] = async () => target.value
    if (change === 'newer-target') await h.load(target.options)
    if (change === 'full-refresh') await h.load({ refresh: true })
    if (change === 'context') { h.deps.requestIdRef.current++; h.deps.setHomeState(healthy()) }
    const current = h.state()
    slow.reject(new Error('Synthetic late outage'))
    await old
    assert.equal(h.state(), current)
  })
}

test('overlapping targeted sources recover independently in either completion order', async () => {
  for (const order of [targets, [...targets].reverse()]) {
    const h = harness(['invites:unavailable', 'chatRooms:unavailable']), pending = targets.map(() => deferred())
    targets.forEach((target, i) => { h.deps[target.loader] = () => pending[i].promise })
    const loads = targets.map(target => h.load(target.options))
    for (const target of order) { const i = targets.indexOf(target); pending[i].resolve(target.value); await loads[i] }
    assert.deepEqual(h.state().errors, [])
    assert.equal(h.state().partial, false)
  }
})

test('full forced retry clears every source failure and forces primary and attention reads', async () => {
  const h = harness(['matches:unavailable', 'calendar:unavailable', 'sessions:unavailable', 'development:unavailable', 'polls:unavailable', 'invites:unavailable', 'chatRooms:unavailable'])
  await h.load({ refresh: true })
  assert.deepEqual(h.state().errors, [])
  assert.equal(h.state().partial, false)
  assert.equal(h.reads[0].options.force, true)
  assert.equal(h.attentionOptions.length, 1)
  assert.equal(h.attentionOptions[0].force, true)
  if (!process.env.COACH_HOME_BASELINE) assert.equal(typeof h.attentionOptions[0].readLocalDevelopmentDrafts, 'function')
  assert.ok(source.includes(process.env.COACH_HOME_BASELINE ? 'homeState.partial && !homeState.stale ? <Pressable' : 'overviewFailed && !homeState.stale ? <Pressable'))
  assert.ok(source.includes('onPress={() => reloadHome({ refresh: true })}'))
})

test('unclassified attention failure survives targeted recovery until a full successful retry', async () => {
  const h = harness()
  h.deps.getCoachPhase31GAttentionSnapshot = async () => { throw new Error('Synthetic attention outage') }
  await h.load({ refresh: true })
  await h.load({ availabilityOnly: true })
  await h.load({ chatOnly: true })
  assert.deepEqual(h.state().errors, process.env.COACH_HOME_BASELINE ? ['attention:unavailable'] : ['polls:unavailable', 'development:unavailable'])
  assert.equal(h.state().partial, true)
  h.deps.getCoachPhase31GAttentionSnapshot = async () => healthy()
  await h.load({ refresh: true })
  assert.equal(h.state().partial, false)
})

for (const failedSource of ['matches', 'sessions', 'calendar', 'development', 'chatRooms', 'polls', 'invites']) test(`full retry retains ${failedSource} failure until that source recovers`, async () => {
  const h = harness()
  const primarySource = ['matches', 'sessions', 'calendar'].includes(failedSource)
  const loader = primarySource ? 'getCoachPhase31GPrimaryHomeSnapshot' : 'getCoachPhase31GAttentionSnapshot'
  h.deps[loader] = async () => ({ ...healthy(), errors: [`${failedSource}:unavailable`], partial: true })
  await h.load({ refresh: true })
  assert.deepEqual(h.state().errors, [`${failedSource}:unavailable`])
  assert.equal(h.state().partial, true)
  h.deps[loader] = async () => healthy()
  await h.load({ refresh: true })
  assert.deepEqual(h.state().errors, [])
  assert.equal(h.state().partial, false)
})

for (const transition of ['newer full refresh', 'context reset']) test(`late full attention cannot replace ${transition}`, async () => {
  const h = harness(), attention = deferred(), started = deferred()
  h.deps.getCoachPhase31GAttentionSnapshot = () => { started.resolve(); return attention.promise }
  const old = h.load({ refresh: true })
  await started.promise
  if (transition === 'newer full refresh') {
    h.deps.getCoachPhase31GAttentionSnapshot = async () => healthy()
    await h.load({ refresh: true })
  } else { h.deps.requestIdRef.current++; h.deps.setHomeState(healthy()) }
  const current = h.state()
  attention.resolve({ ...healthy(), errors: ['polls:late'], partial: true })
  await old
  assert.equal(h.state(), current)
})

for (const failure of [false, true]) test(`slow offline Home hydration preserves newer Development ${failure ? 'failure' : 'count'}`, async () => {
  const h = harness(), cached = deferred(), started = deferred()
  const cold = { ...h.state(), loading: true, savedAt: '', hasSnapshot: false }
  h.deps.setHomeState(cold); h.deps.homeStateRef.current = cold
  h.deps.selectedMobileUser.isOfflineProfile = true
  h.deps.readCoachOfflineResources = () => { started.resolve(); return cached.promise }
  const full = h.load({ refresh: true })
  await started.promise
  h.deps.readCoachDevelopmentDrafts = failure
    ? async () => { throw new Error('Synthetic authority failure') }
    : async () => ({ first: { id: 'first', playerId: 'first', formId: 'form', status: 'pending' },
      second: { id: 'second', playerId: 'second', formId: 'form', status: 'pending' } })
  await h.load({ developmentOnly: true })
  const newer = h.state()
  h.deps.homeStateRef.current = newer
  cached.resolve({ savedAt: 'older', resources: { home: { ...healthy(),
    developmentDrafts: [{ id: 'old', playerId: 'old', formId: 'form', status: 'draft' }], developmentRecords: 13 } } })
  await full
  assert.equal(h.state().developmentRecords, newer.developmentRecords)
  assert.deepEqual(h.state().developmentDrafts, newer.developmentDrafts)
  assert.deepEqual(h.state().errors, newer.errors)
})

test('a newer Development denial is saved identically to full and compact Home', async () => {
  const h = harness(), attention = deferred(), started = deferred()
  const full = [], compact = []
  h.deps.saveCoachOfflineResources = async (_user, _context, value) => { full.push(value.home) }
  h.deps.saveCoachStartupHome = async (_user, _context, value) => { compact.push(value) }
  h.deps.getCoachPhase31GAttentionSnapshot = () => { started.resolve(); return attention.promise }
  h.deps.getCoachDevelopmentSummary = async () => { throw Object.assign(new Error('Denied'), { code: '42501' }) }
  const loading = h.load({ refresh: true })
  await started.promise
  await h.load({ developmentOnly: true })
  attention.resolve({ ...healthy(), developmentRecords: 27 })
  await loading
  assert.equal(h.state().developmentRecords, 0)
  assert.deepEqual(full, compact)
  for (const home of [...full, ...compact]) {
    assert.equal(home.developmentRecords, 0)
    assert.equal(home.homeSources.development, false)
    assert.ok(home.errors.includes('development:permission denied'))
  }
})

test('cold manual refresh stops the spinner once the first home section can be used', { skip: Boolean(process.env.COACH_HOME_BASELINE) }, async () => {
  const h = harness(), primary = deferred(), attention = deferred()
  h.deps.homeStateRef.current = { loading: true, errors: [] }
  h.deps.setHomeState(h.deps.homeStateRef.current)
  let progress
  h.deps.getCoachPhase31GPrimaryHomeSnapshot = (_user, publish) => { progress = publish; return primary.promise }
  h.deps.getCoachPhase31GAttentionSnapshot = () => attention.promise
  const running = h.load({ refresh: true })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.refreshing.at(-1), true)
  progress({ ...healthy(), sourceStates: { matches: 'ready', sessions: 'pending', calendar: 'pending' } })
  assert.equal(h.refreshing.at(-1), false)
  assert.equal(h.state().matches[0].id, 'synthetic-match')
  primary.resolve(healthy())
  attention.resolve(healthy())
  await running
})

test('cached Home stays usable and independent attention results still wait for authorised primary data', { skip: Boolean(process.env.COACH_HOME_BASELINE) }, async () => {
  const h = harness(), primary = deferred(), attention = deferred()
  const started = deferred()
  h.deps.getCoachPhase31GPrimaryHomeSnapshot = () => primary.promise
  h.deps.getCoachPhase31GAttentionSnapshot = (_user, options) => { started.resolve(options); return attention.promise }
  const running = h.load({ refresh: true })
  const { onSource } = await started.promise
  assert.equal(h.refreshing.includes(true), false)
  onSource('chatRooms', { value: [{ id: 'fresh-room', unreadCount: 6 }] })
  assert.equal(h.state().unreadChat, 2, 'Do not disclose counts before the primary authority check')
  primary.resolve(healthy())
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.state().unreadChat, 6, 'Chat updates before Availability or the aggregate finishes')
  assert.equal(h.state().pendingAvailability, 9)
  onSource('invites', { error: new Error('Temporary network outage') })
  assert.equal(h.state().pendingAvailability, 9)
  assert.ok(h.state().errors.includes('invites:unavailable'))
  assert.equal(h.refreshing.at(-1), false)
  attention.resolve({ ...healthy(), errors: ['polls:unavailable'], partial: true })
  await running
  assert.equal(h.state().unreadChat, 6)
  assert.equal(h.state().pendingAvailability, 9)
  assert.deepEqual(h.state().errors.sort(), ['invites:unavailable', 'polls:unavailable'])
})

test('the real attention loader reports Availability before Chat settles', { skip: Boolean(process.env.COACH_HOME_BASELINE) }, async () => {
  const text = readFileSync('apps/mobile-core/src/coachPhase31GData.js', 'utf8')
  const sourceError = text.slice(text.indexOf('function sourceError'), text.indexOf('export async function getCoachPhase31GHomeSnapshot'))
  const aggregator = text.slice(text.indexOf('export async function getCoachPhase31GAttentionSnapshot')).replace('export ', '')
  const chat = deferred()
  const deps = {
    isMobileRouteAllowed: () => true,
    buildCoachHomeOperationalSnapshot,
    withMobileAsyncTimeout: async loader => loader(),
    readMobileResource: async (_user, _key, loader) => loader(),
    getCoachDevelopmentSummary: async () => ({ drafts: [] }),
    getCoachHomeChatSummary: () => chat.promise,
    getCoachHomePollSummary: async () => [],
    getCoachInvitesAndAvailability: async () => ({ all: [] }),
  }
  const load = new Function(...Object.keys(deps), `${sourceError}
${aggregator}
return getCoachPhase31GAttentionSnapshot`)(...Object.values(deps))
  const results = []
  const pending = load({}, { onSource: (name, result) => results.push([name, result]) })
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(results.find(([name]) => name === 'invites'), ['invites', { value: { all: [] } }])
  assert.equal(results.some(([name]) => name === 'chatRooms'), false)
  const denied = Object.assign(new Error('Membership removed'), { code: '42501' })
  chat.reject(denied)
  assert.deepEqual((await pending).errors, ['chatRooms:permission denied'])
  assert.deepEqual(results.find(([name]) => name === 'chatRooms'), ['chatRooms', { error: denied }])
})

test('Chat and Availability retries request only their own source and retain permission boundaries', { skip: Boolean(process.env.COACH_HOME_BASELINE) }, async () => {
  const h = harness(['chatRooms:unavailable', 'invites:unavailable'])
  const chat = deferred()
  h.deps.getCoachHomeChatSummary = () => chat.promise
  const retry = h.load({ chatOnly: true, retrySection: true })
  assert.equal(h.retries().chatRooms, true)
  assert.equal(h.retries().invites, undefined)
  assert.equal(h.refreshing.includes(true), false)
  assert.deepEqual(h.reads.map(read => read.key), ['coach:home-chat-summary'])
  assert.equal(h.reads[0].options.joinPending, false)
  assert.equal(h.state().unreadChat, 2)
  chat.reject(Object.assign(new Error('Membership removed'), { code: '42501' }))
  await retry
  assert.equal(h.retries().chatRooms, false)
  assert.equal(h.state().unreadChat, 0)
  assert.deepEqual(h.state().chatRooms, [])
  assert.equal(h.state().pendingAvailability, 9)
  await h.load({ availabilityOnly: true, retrySection: true })
  assert.deepEqual(h.reads.map(read => read.key), ['coach:home-chat-summary', 'coach:home-availability-summary'])
  assert.deepEqual(h.state().errors, ['chatRooms:permission denied'])
  assert.equal(h.state().pendingAvailability, 0)
})

test('only the failing Home sections render their own usable retry actions', { skip: Boolean(process.env.COACH_HOME_BASELINE) }, () => {
  const home = source.slice(source.indexOf('function HomeScreen('), source.indexOf('function FoundationRoute('))
  const { code } = transformSync(home, { loader: 'jsx', jsxFactory: 'element', jsxFragment: 'Fragment' })
  const bind = { useCoachTheme: () => ({ palette: {}, styles: {} }), resolveCoachRoute: () => true,
    element: (type, props, ...children) => ({ type, props, children }) }
  for (const component of ['View', 'Text', 'Pressable', 'Fragment', 'HomeNextRow', 'IconSection', 'IconStat', 'TeamLeagueLinkRow', 'StatePanel', 'EmptyPanel']) bind[component] = component
  Object.assign(bind, { coachSupabase: {}, coachTeamLeagueScope: () => null, formatFixtureDateTime() {} })
  const render = new Function(...Object.keys(bind), `${code}
return HomeScreen`)(...Object.values(bind))
  const clicks = []
  const collect = node => Array.isArray(node) ? node.flatMap(collect)
    : node && typeof node === 'object' ? [node, ...node.children.flatMap(collect)] : []
  const props = { context: { teamId: 'team' }, homeSectionRetries: {}, reloadHome: value => clicks.push(value), onNavigate() {} }
  const buttons = state => collect(render({ ...props, homeState: state })).filter(node => node.type === 'Pressable')
  const outages = { ...healthy(), errors: ['chatRooms:unavailable', 'invites:unavailable'] }
  assert.deepEqual(buttons(outages).map(node => node.props.accessibilityLabel), ['Retry Chat', 'Retry Availability'])
  for (const button of buttons(outages)) button.props.onPress()
  assert.deepEqual(clicks, [{ chatOnly: true, retrySection: true }, { availabilityOnly: true, retrySection: true }])
  assert.deepEqual(buttons({ ...outages, errors: ['calendar:unavailable'] }).map(node => node.props.accessibilityLabel), ['Retry unavailable overview information'])
})
