import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyQuickCommand, quickElapsedMs } from '../netlify/functions/lib/_quick-match-core.js'

let sequence = 0
const command = (type, fields = {}) => ({ id: `12345678-1234-4123-8123-${String(++sequence).padStart(12, '0')}`, type, ...fields })
const apply = (state, type, now, fields, players) => applyQuickCommand(state, command(type, fields), now, players)
const start = (mode = 'match', now = 1000) => apply(null, 'start', now, { mode })
const freeze = (value) => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}
const rejects = (callback) => assert.throws(callback, (error) => error instanceof Error && error.statusCode === 400)

test('start needs no match fields and normalizes optional opponent and label', () => {
  const state = apply(null, 'start', 1000)
  assert.deepEqual(state, { mode: 'match', status: 'active', games: [{ opponent: 'Opposition', label: '', phase: 'first', elapsedMs: 0, runningSinceMs: 1000, goals: [], kicks: [] }] })
  assert.equal(apply(null, 'start', 1000, { opponent: '   ' }).games[0].opponent, 'Opposition')
  const named = apply(null, 'start', 1000, { mode: 'tournament', opponent: '  Tigers  ', label: '  Group B  ' })
  assert.equal(named.games[0].opponent, 'Tigers')
  assert.equal(named.games[0].label, 'Group B')
})

test('server count-up excludes half time and stops only on manual full time', () => {
  let state = start()
  assert.equal(quickElapsedMs(state.games[0], 181000), 180000)
  state = apply(state, 'half', 181000)
  assert.equal(quickElapsedMs(state.games[0], 999000), 180000)
  state = apply(state, 'resume', 1000000)
  assert.equal(quickElapsedMs(state.games[0], 1020000), 200000)
  state = apply(state, 'full', 1020000)
  assert.equal(state.games[0].phase, 'full')
  assert.equal(quickElapsedMs(state.games[0], 2000000), 200000)
  assert.equal(quickElapsedMs(start().games[0], 0), 0)
  assert.equal(apply(apply(start(), 'half', 5000), 'full', 9000).games[0].elapsedMs, 4000)
  assert.equal(apply(start(), 'full', 2701000).games[0].elapsedMs, 2700000)
})

test('goals need no scorer, allow validated squad attribution and selected undo', () => {
  let state = start()
  state = apply(state, 'goal', 2000, { side: 'us' })
  const selectedId = state.games[0].goals[0].id
  state = apply(state, 'goal', 3000, { side: 'opposition' })
  state = apply(state, 'goal', 4000, { side: 'us', scorerId: 'p1', assistId: 'p2' }, ['p1', 'p2'])
  assert.deepEqual(state.games[0].goals[2], { id: state.games[0].goals[2].id, side: 'us', scorerId: 'p1', assistId: 'p2', elapsedMs: 3000 })
  state = apply(apply(state, 'full', 5000), 'undo_goal', 6000, { goalId: selectedId })
  assert.deepEqual(state.games[0].goals.map((goal) => goal.side), ['opposition', 'us'])
  rejects(() => apply(state, 'undo_goal', 6000, { goalId: selectedId }))
  rejects(() => apply(start(), 'goal', 2000, { side: 'us', scorerId: 'other-team' }, ['p1']))
  rejects(() => apply(start(), 'goal', 2000, { side: 'opposition', scorerId: 'p1' }, ['p1']))
  rejects(() => apply(start(), 'goal', 2000, { side: 'us', scorerId: 'p1', assistId: 'p1' }, ['p1']))
})

test('shootout stays separate from goals and accepts scored, missed and undo without choosing winner', () => {
  let state = apply(start('tournament'), 'goal', 2000, { side: 'us' })
  state = apply(apply(state, 'full', 3000), 'shootout', 4000)
  state = apply(state, 'kick', 5000, { side: 'opposition', scored: false })
  state = apply(state, 'kick', 6000, { side: 'us', scored: true })
  state = apply(state, 'undo_kick', 7000)
  assert.deepEqual(state.games[0].kicks, [{ side: 'opposition', scored: false }])
  assert.equal(state.games[0].goals.length, 1)
  assert.equal(state.status, 'active')
  assert.equal(state.games[0].elapsedMs, 2000)
  rejects(() => apply(state, 'next', 8000))
  rejects(() => apply(state, 'finish', 8000))
  state = apply(state, 'end_shootout', 8000)
  assert.equal(state.games[0].phase, 'full')
  assert.equal(state.status, 'active')
  state = apply(state, 'finish', 9000)
  assert.equal(state.status, 'finished')
})

test('next tournament match resets live match and preserves earlier records without inferred progression', () => {
  let state = apply(start('tournament'), 'goal', 2000, { side: 'opposition' })
  const goalId = state.games[0].goals[0].id
  state = apply(apply(state, 'full', 4000), 'shootout', 5000)
  state = apply(state, 'kick', 6000, { side: 'us', scored: true })
  state = apply(state, 'end_shootout', 7000)
  const previous = structuredClone(state.games[0])
  state = apply(freeze(state), 'next', 8000, { opponent: 'Robins', label: 'Friendly' })
  assert.deepEqual(state.games[0], previous)
  assert.deepEqual(state.games[1], { opponent: 'Robins', label: 'Friendly', phase: 'first', elapsedMs: 0, runningSinceMs: 8000, goals: [], kicks: [] })
  rejects(() => apply(state, 'undo_goal', 9000, { goalId }))
  rejects(() => apply(state, 'undo_kick', 9000))
  rejects(() => apply(state, 'knocked_out', 9000))
  state = apply(apply(state, 'full', 9000), 'knocked_out', 10000)
  assert.equal(state.status, 'knocked_out')
  rejects(() => apply(state, 'next', 11000))
})

test('single matches finish manually at full time with no next match or knockout command', () => {
  rejects(() => apply(start(), 'finish', 2000))
  let state = apply(start(), 'full', 3000)
  rejects(() => apply(state, 'next', 4000))
  rejects(() => apply(state, 'knocked_out', 4000))
  state = apply(state, 'finish', 4000)
  assert.equal(state.status, 'finished')
  for (const type of ['goal', 'undo_goal', 'half', 'resume', 'full', 'shootout', 'kick', 'undo_kick', 'end_shootout', 'finish']) {
    rejects(() => apply(state, type, 5000))
  }
})

test('invalid transitions are safe errors and valid transitions never mutate their input', () => {
  const initial = freeze(start())
  const originalCommand = freeze(command('goal', { side: 'us' }))
  const scored = applyQuickCommand(initial, originalCommand, 2000, freeze([]))
  assert.equal(initial.games[0].goals.length, 0)
  assert.equal(scored.games[0].goals.length, 1)
  const half = apply(freeze(scored), 'half', 3000)
  assert.equal(scored.games[0].phase, 'first')
  rejects(() => apply(half, 'goal', 4000, { side: 'us' }))
  rejects(() => apply(half, 'half', 4000))
  rejects(() => apply(initial, 'resume', 4000))
  rejects(() => apply(initial, 'start', 4000))
  rejects(() => apply(initial, 'shootout', 4000))
  rejects(() => apply(initial, 'kick', 4000, { side: 'us', scored: true }))
  rejects(() => apply(initial, 'end_shootout', 4000))
  rejects(() => apply(initial, 'undo_kick', 4000))
  const full = apply(initial, 'full', 4000)
  rejects(() => apply(full, 'full', 5000))
  rejects(() => apply(full, 'goal', 5000, { side: 'us' }))
})

test('reject malformed commands, spoofed clock/score, invalid time and invalid state', () => {
  for (const invalid of [null, [], {}, { type: 'start', id: 'invalid' }, command('substitution'), command('card'), command('goal', { score: 99 }), command('goal', { runningSinceMs: 0 })]) {
    rejects(() => applyQuickCommand(null, invalid, 1000))
  }
  for (const time of [NaN, Infinity, -1, 1.5, '1000', Number.MAX_SAFE_INTEGER + 1]) {
    rejects(() => applyQuickCommand(null, command('start'), time))
  }
  for (const fields of [{ mode: 'league' }, { opponent: {} }, { label: 'a'.repeat(121) }]) {
    rejects(() => apply(null, 'start', 1000, fields))
  }
  rejects(() => apply(null, 'goal', 1000, { side: 'us' }))
  rejects(() => apply({}, 'half', 1000))
  rejects(() => applyQuickCommand(start(), command('goal', { side: 'us' }), 2000, 'p1'))
  rejects(() => apply(start(), 'goal', 2000, { side: 'away' }))
  const shootout = apply(apply(start(), 'full', 2000), 'shootout', 3000)
  rejects(() => apply(shootout, 'kick', 4000, { side: 'us', scored: 'yes' }))
  rejects(() => apply(shootout, 'undo_kick', 4000))
  rejects(() => quickElapsedMs({ elapsedMs: -1, runningSinceMs: null }, 1000))
})
