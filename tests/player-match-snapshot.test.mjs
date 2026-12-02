import assert from 'node:assert/strict'
import test from 'node:test'
import { mergePlayerMatchSnapshot, savedPlayerMatchContent } from '../src/lib/player-match-snapshot.js'

const connection = { id: 'connection-a', status: 'active', relationship_type: 'player', club_id: 'club-a',
  team_id: 'team-a', player_id: 'player-a', parent_link_id: 'parent-a', permissions: { game_day: true, schedule: true }, plan_key: 'club' }
const now = 1_800_000_000_000
const match = { id: 'match-a', status: 'scheduled', opponent: 'Visitors', updated_at: '2026-12-02T10:00:00Z' }
const snapshot = () => mergePlayerMatchSnapshot(null, connection, {}, { matches: [match] }, now)

test('an already downloaded fixture opens after the old one-minute memory window', () => {
  assert.deepEqual(savedPlayerMatchContent(snapshot(), connection, match.id, now + 120_000).matches, [match])
  assert.equal(savedPlayerMatchContent(snapshot(), connection, 'new-match', now), null)
})

test('saved matches never cross team, player, role, permission, plan or connection changes', () => {
  for (const patch of [{ id: 'b' }, { club_id: 'b' }, { team_id: 'b' }, { player_id: 'b' }, { parent_link_id: 'b' },
    { relationship_type: 'fan' }, { status: 'revoked' }, { is_owner: true }, { plan_key: 'other' },
    { plan_status: 'payment_required' }, { permissions: { game_day: false, schedule: true } }]) {
    assert.equal(savedPlayerMatchContent(snapshot(), { ...connection, ...patch }, match.id, now), null, JSON.stringify(patch))
  }
})

test('current authority retains saved details across days, while future and malformed records are rejected', () => {
  assert.equal(savedPlayerMatchContent(snapshot(), connection, '', now + 7 * 86_400_000).matches[0].id, match.id)
  assert.equal(savedPlayerMatchContent(snapshot(), connection, '', now - 1), null)
  assert.equal(savedPlayerMatchContent({ ...snapshot(), savedAt: NaN }, connection, '', now), null)
  assert.equal(savedPlayerMatchContent({ ...snapshot(), content: {} }, connection, '', now), null)
})

test('detail downloads retain other fixtures, squad names, events and kit artwork', () => {
  const first = mergePlayerMatchSnapshot(null, connection, {}, { matches: [match, { ...match, id: 'match-b' }] }, now)
  const detail = { matches: [{ ...match, selected_player_names: ['Sample Player'] }], events: [{ id: 'goal-a' }], clubKits: { away: { id: 'kit-a' } } }
  const merged = mergePlayerMatchSnapshot(first, connection, { matchId: match.id }, detail, now + 1)
  assert.deepEqual(savedPlayerMatchContent(merged, connection, match.id, now + 2), detail)
  assert.equal(savedPlayerMatchContent(merged, connection, 'match-b', now + 2).matches[0].id, 'match-b')
})

test('a refreshed list removes withdrawn matches and invalidates changed details', () => {
  const detail = { matches: [match], events: [{ id: 'old-event' }] }
  const first = mergePlayerMatchSnapshot(snapshot(), connection, { matchId: match.id }, detail, now + 1)
  const changed = { ...match, opponent: 'Updated visitors', updated_at: '2026-12-02T11:00:00Z' }
  const refreshed = mergePlayerMatchSnapshot(first, connection, {}, { matches: [changed] }, now + 2)
  assert.deepEqual(savedPlayerMatchContent(refreshed, connection, match.id, now + 3).events, [])
  assert.equal(savedPlayerMatchContent(mergePlayerMatchSnapshot(first, connection, {}, { matches: [] }, now + 2), connection, match.id, now + 3), null)
})

test('squad and formation withdrawals refresh even when the match timestamp is unchanged', () => {
  const first = mergePlayerMatchSnapshot(snapshot(), connection, { matchId: match.id }, {
    matches: [{ ...match, selected_player_names: ['Previous Player'], formation_plans: [{ publication_id: 'withdrawn-plan' }] }],
    events: [{ id: 'known-goal' }],
  }, now + 1)
  const refreshedMatch = { ...match, selected_player_names: ['Current Player'], formation_plans: [], formation_plan: null }
  const refreshed = mergePlayerMatchSnapshot(first, connection, {}, { matches: [refreshedMatch] }, now + 2)
  const detail = savedPlayerMatchContent(refreshed, connection, match.id, now + 3)
  assert.deepEqual(detail.matches, [refreshedMatch])
  assert.deepEqual(detail.events, [{ id: 'known-goal' }])
})
