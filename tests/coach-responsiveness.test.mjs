
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { fetchJsonWithTimeout, withMobileAsyncTimeout } from '../apps/mobile-core/src/http.js'
import { createMobileResourceCache, mobileResourceKey } from '../apps/mobile-core/src/mobileResourceCache.js'
import { filterCoachMatchDays } from '../apps/mobile-core/src/coachMatchDayCore.js'
import { createCoachPreparationRunner } from '../apps/coach-mobile/src/coachOfflinePreparation.js'

const deferred = () => {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}
const extract = (url, name, next, bindings) => {
  const source = readFileSync(new URL(url, import.meta.url), 'utf8')
  const body = source.slice(source.indexOf('export async function ' + name), source.indexOf(next)).replace(/^export /, '')
  return new Function(...Object.keys(bindings), body + '; return ' + name)(...Object.values(bindings))
}

test('offline preparation defers a redundant successful account check after a short background visit', async () => {
  let now = 10_000
  let runs = 0
  const runner = createCoachPreparationRunner({ now: () => now, isActive: () => true,
    refreshAfterSuccess: false, resumeDelayMs: 300_000, run: async () => { runs++ } })
  await runner.refresh()
  runner.pause()
  now += 30_000
  await runner.refresh()
  assert.equal(runs, 1)
  now += 270_000
  await runner.refresh()
  assert.equal(runs, 2)
})

test('the deadline cancels a timed-out Home read and leaves normal callers unchanged', async () => {
  let aborted = false
  const pending = withMobileAsyncTimeout(signal => new Promise(() => {
    signal.addEventListener('abort', () => { aborted = true }, { once: true })
  }), { abort: true, timeoutMs: 10 })
  await assert.rejects(pending, /timed out/)
  assert.equal(aborted, true)
  assert.equal(await withMobileAsyncTimeout((...args) => args.length), 0)
})

test('fixture overview waits for scoped fixture and presentation, then opens before volunteer eligibility', async () => {
  const eligibility = deferred()
  const appeared = deferred()
  const states = deferred()
  const rosterStarted = deferred()
  const match = { id: 'fixture', status: 'scheduled' }
  const getDetail = extract('../apps/mobile-core/src/coachMatchDayData.js', 'getCoachMatchDayDetail', 'async function prepareMutation', {
    assertCoachMatchDayAccess: () => {}, normalize: value => String(value ?? ''), getMobileRuntimeConfig: () => ({ apiBaseUrl: 'https://example.invalid' }),
    getAccessToken: async () => 'test-only', withMobileAsyncTimeout, joinApiPath: () => 'https://example.invalid',
    fetchJsonWithTimeout: () => eligibility.promise, isMatchDayParticipantRosterCurrent: () => true,
    normalizeCoachMatchDay: value => value,
    normalizeMatchDayParticipantRoster: data => data,
    mergeMatchDayParticipantEventIdentities: () => [],
    supabase: { rpc: async (name, params) => {
      if (name === 'get_staff_match_day_detail') return { data: match }
      if (name === 'get_match_day_presentation_states') return states.promise
      if (name === 'get_match_day_event_participants') {
        rosterStarted.resolve(params)
        return { data: ['player'] }
      }
      return { data: [] }
    } },
  })
  const full = getDetail({ roleRank: 20, activeTeamId: 'team' }, 'fixture', { onOverviewReady: appeared.resolve })
  const result = Promise.race([appeared.promise, sleep(1).then(() => 'still waiting')])
  assert.equal(await result, 'still waiting')
  states.resolve({ data: [{ score: 1 }] })
  assert.equal((await appeared.promise).score, 1)
  assert.equal((await rosterStarted.promise).match_day_id_value, match.id)
  assert.equal(await Promise.race([full, sleep(1).then(() => 'still waiting')]), 'still waiting')
  eligibility.resolve({ ok: true, result: { success: true, eligibleParents: [{ id: 'eligible' }] } })
  const detail = await full
  assert.equal(detail.eligibleParents[0].id, 'eligible')
  assert.deepEqual(detail.eventParticipants, ['player'])
})

test('fixture denial precedes additional calls and a hung volunteer request times out independently', async (t) => {
  const match = { id: 'fixture', teamId: 'team', status: 'scheduled' }
  const user = { roleRank: 20, activeTeamId: 'team' }
  const calls = []
  let denyFixture = true
  let aborted = false
  const fetchMock = t.mock.method(globalThis, 'fetch', async (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => {
      aborted = true
      reject(new DOMException('Aborted', 'AbortError'))
    }, { once: true })
  }))
  const getDetail = extract('../apps/mobile-core/src/coachMatchDayData.js', 'getCoachMatchDayDetail', 'async function prepareMutation', {
    assertCoachMatchDayAccess: () => {}, normalize: value => String(value ?? ''),
    getMobileRuntimeConfig: () => ({ apiBaseUrl: 'https://example.invalid' }),
    getAccessToken: async () => 'test-only', withMobileAsyncTimeout, joinApiPath: () => 'https://example.invalid',
    fetchJsonWithTimeout: (url, options) => {
      assert.ok(options.timeoutMs > 0 && options.timeoutMs <= 4000)
      return fetchJsonWithTimeout(url, { ...options, timeoutMs: 10 })
    },
    isMatchDayParticipantRosterCurrent: () => true,
    normalizeCoachMatchDay: value => value,
    normalizeMatchDayParticipantRoster: data => data,
    mergeMatchDayParticipantEventIdentities: () => [],
    supabase: { rpc: async name => {
      calls.push(name)
      if (name === 'get_staff_match_day_detail') return denyFixture
        ? { error: Object.assign(new Error('permission denied'), { code: '42501' }) }
        : { data: match }
      return { data: name === 'get_match_day_event_participants' ? ['player'] : [] }
    } },
  })
  await assert.rejects(getDetail(user, match.id), /permission denied/)
  assert.deepEqual(calls, ['get_staff_match_day_detail'])
  assert.equal(aborted, false)
  denyFixture = false
  const detail = await getDetail(user, match.id)
  assert.equal(aborted, true)
  assert.deepEqual(detail.eventParticipants, ['player'])
  assert.match(detail.volunteerEligibilityError, /timed out/)
  const withoutEligibility = await getDetail(user, match.id, { includeVolunteerEligibility: false })
  assert.equal(withoutEligibility.volunteerEligibilityError, '')
  assert.equal(fetchMock.mock.callCount(), 1)
})

test('ordinary Match Day returns reuse only recent scoped lists without today or live fixtures', async () => {
  const source = readFileSync(new URL('../apps/coach-mobile/src/CoachMatchDayScreen.js', import.meta.url), 'utf8')
  const listRead = source.slice(source.indexOf('    const recentList = reuseFreshList'), source.indexOf('    const remotePlayers ='))
  const runListRead = new Function('reuseFreshList', 'selectionBeforeLoad', 'accessDeniedRef', 'currentUser',
    'peekMobileResource', 'filterCoachMatchDays', 'readMobileResource', 'withMobileAsyncTimeout', 'getCoachMatchDayList',
    listRead + '\nreturn remoteMatches')
  const account = { id: 'coach', clubId: 'club', activeCoachContextId: 'workspace', activeTeamId: 'team' }
  const resource = 'coach:match-list'
  let now = 0
  let calendarNow = new Date('2026-06-30T22:59:50Z')
  let fetches = 0
  let next = [{ id: 'scheduled', matchDate: '2099-10-04', status: 'scheduled' }]
  const cache = createMobileResourceCache({ now: () => now })
  const peek = (user, name) => cache.peek(mobileResourceKey(user, name))
  const read = (user, name, loader, options) => cache.read(mobileResourceKey(user, name), loader, options)
  const load = (user = account, { reuse = true, selection = '', denied = false } = {}) =>
    runListRead(reuse, selection, { current: denied }, user, peek,
      (matches, filter) => filterCoachMatchDays(matches, filter, calendarNow), read,
      withMobileAsyncTimeout, async () => { fetches += 1; return next })
  await load()
  now = 29000
  assert.deepEqual((await load()).value, next)
  assert.equal(fetches, 1)
  now = 31000
  await load()
  await load({ ...account, activeCoachContextId: 'other-scope', activeTeamId: 'other-team' })
  await load({ ...account, id: 'second-coach' })
  await load(account, { reuse: false })
  await load(account, { selection: 'fixture' })
  await load(account, { denied: true })
  assert.equal(fetches, 7)
  assert.equal(load({ ...account, isOfflineProfile: true }), null)
  next = [{ id: 'live', status: 'live' }]
  await load(account, { reuse: false })
  await load()
  assert.equal(fetches, 9, 'a live fixture keeps the list refresh')
  next = [{ id: 'tonight', matchDate: '2026-07-01', status: 'scheduled' }]
  await load(account, { reuse: false })
  calendarNow = new Date('2026-06-30T23:00:10Z')
  now += 20000
  await load()
  assert.equal(fetches, 11, 'London midnight makes the previously upcoming fixture due for a fresh read')
})

test('player identity can be displayed while profile history is still pending', async () => {
  const history = deferred()
  const appeared = deferred()
  const player = { id: 'player', clubId: 'club', teamId: 'team' }
  const query = result => {
    const builder = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) }
    for (const operation of ['select', 'eq', 'single', 'order', 'limit', 'or']) builder[operation] = () => builder
    return builder
  }
  const getDetail = extract('../apps/mobile-core/src/coachPlayersData.js', 'getCoachPlayerDetail', 'export async function saveCoachPlayer', {
    assertCoachOperationalRead: () => {}, normalize: String, normalizePlayerForUser: value => value,
    normalizeCoachPlayerEvaluation: value => value, normalizeCoachPlayerField: value => value,
    getCoachParentLinks: async () => [],
    supabase: { from: table => query(table === 'players' ? { data: player } : table === 'evaluations' ? history.promise : { data: [] }) },
  })
  const full = getDetail({ clubId: 'club', activeTeamId: 'team' }, 'player', { onPlayerReady: appeared.resolve })
  assert.deepEqual(await appeared.promise, player)
  assert.equal(await Promise.race([full, sleep(1).then(() => 'still waiting')]), 'still waiting')
  history.resolve({ data: [{ id: 'evaluation' }] })
  assert.deepEqual((await full).evaluations, [{ id: 'evaluation' }])
})
