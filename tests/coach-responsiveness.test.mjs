
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { withMobileAsyncTimeout } from '../apps/mobile-core/src/http.js'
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
  const match = { id: 'fixture', status: 'scheduled' }
  const getDetail = extract('../apps/mobile-core/src/coachMatchDayData.js', 'getCoachMatchDayDetail', 'async function prepareMutation', {
    assertCoachMatchDayAccess: () => {}, normalize: value => String(value ?? ''), getMobileRuntimeConfig: () => ({ apiBaseUrl: 'https://example.invalid' }),
    getAccessToken: async () => 'test-only', joinApiPath: () => 'https://example.invalid',
    fetchJsonWithTimeout: () => eligibility.promise, isMatchDayParticipantRosterCurrent: () => false,
    normalizeCoachMatchDay: value => value,
    supabase: { rpc: async name => name === 'get_staff_match_day_detail' ? { data: match }
      : name === 'get_match_day_presentation_states' ? states.promise : { data: [] } },
  })
  const full = getDetail({ roleRank: 20, activeTeamId: 'team' }, 'fixture', { onOverviewReady: appeared.resolve })
  const result = Promise.race([appeared.promise, sleep(1).then(() => 'still waiting')])
  assert.equal(await result, 'still waiting')
  states.resolve({ data: [{ score: 1 }] })
  assert.equal((await appeared.promise).score, 1)
  assert.equal(await Promise.race([full, sleep(1).then(() => 'still waiting')]), 'still waiting')
  eligibility.resolve({ ok: true, result: { success: true, eligibleParents: [{ id: 'eligible' }] } })
  assert.equal((await full).eligibleParents[0].id, 'eligible')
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
