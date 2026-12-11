import assert from 'node:assert/strict'
import test from 'node:test'
import { selectCoachMatchDayDisplayMatch } from '../apps/coach-mobile/src/coachMatchDayDisplayCore.js'

const before = { id: 'fixture', status: 'full_time', homeScore: 1, awayScore: 0, updatedAt: '2026-10-01T09:00:00Z', concludedAt: '' }
const concluded = { ...before, updatedAt: '2026-10-01T09:01:00Z', concludedAt: '2026-10-01T09:01:00Z' }

test('a confirmed conclusion wins over an older empty offline journal', () => {
  assert.equal(selectCoachMatchDayDisplayMatch(concluded, before), concluded)
  assert.equal(selectCoachMatchDayDisplayMatch({ ...concluded, updatedAt: before.updatedAt }, before).concludedAt, concluded.concludedAt)
})

test('a newer synced journal wins over an older screen fetch', () => {
  assert.equal(selectCoachMatchDayDisplayMatch(before, concluded), concluded)
})

test('unsynced actions keep their projected score and events', () => {
  const projected = { ...before, homeScore: 2, events: [{ id: 'pending-goal' }] }
  assert.equal(selectCoachMatchDayDisplayMatch(concluded, projected, 1), projected)
})

test('the live scorer snapshot wins over a pending kickoff from pre-match', () => {
  const live = { ...concluded, status: 'live', timerStatus: 'running', awayScore: 1, concludedAt: '' }
  const projected = { ...live, updatedAt: before.updatedAt, awayScore: 0 }
  const command = { kind: 'timer', payload: { action: 'start' } }
  assert.equal(selectCoachMatchDayDisplayMatch(live, projected, 1, command), live)
  assert.equal(selectCoachMatchDayDisplayMatch(concluded, projected, 1, command), concluded)
  assert.equal(selectCoachMatchDayDisplayMatch({ ...live, status: 'scheduled' }, projected, 1, command), projected)
})
test('missing, invalid and other-fixture snapshots do not hide authoritative state', () => {
  assert.equal(selectCoachMatchDayDisplayMatch(concluded, null), concluded)
  assert.equal(selectCoachMatchDayDisplayMatch(concluded, { ...before, id: 'other-fixture' }, 1), concluded)
  assert.equal(selectCoachMatchDayDisplayMatch(concluded, { ...before, updatedAt: undefined }), concluded)
  assert.equal(selectCoachMatchDayDisplayMatch(null, before), before)
  assert.equal(selectCoachMatchDayDisplayMatch(null, null), null)
})

test('a goal whose reply was lost is counted once when the live fixture already includes its request', () => {
  const confirmedEvent = { id: 'server-goal', requestId: 'first-goal', eventType: 'goal' }
  const server = { ...concluded, concludedAt: '', status: 'live', homeScore: 4, events: [confirmedEvent] }
  const first = { id: 'first-goal', matchId: server.id, kind: 'event', payload: { eventType: 'goal', teamSide: 'club' } }
  const next = { ...first, id: 'next-goal', previousCommandId: first.id }
  const projected = { ...before, homeScore: 3 }
  const display = selectCoachMatchDayDisplayMatch(server, projected, 2, first, [first, next])
  assert.equal(display.homeScore, 5)
  assert.deepEqual(display.events.map(event => event.id), ['server-goal', 'next-goal'])
  assert.equal(selectCoachMatchDayDisplayMatch(concluded, projected, 2, first, [first, next]), projected)
})
