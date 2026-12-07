import assert from 'node:assert/strict'
import test from 'node:test'
import { buildMatchMinutes, buildPlayerMatchStatsRows, describeMatchMinutesIssue } from '../src/lib/matchday-player-stats-model.js'
import { buildCompletedReportPdf } from '../src/lib/matchday-report-export.js'

const roster = [{ id: 'a', name: 'Player Alpha' }, { id: 'b', name: 'Player Bravo' }, { id: 'c', name: 'Player Charlie' }]
const lineup = { match_day_id: 'fixture-1', player_ids: ['a'] }
const fixture = { id: 'fixture-1', status: 'full_time', timerElapsedSeconds: 70 * 60, squadDecisions: [{ playerId: 'c', status: 'selected' }] }
const substitution = (minute, off, on, extra = {}) => ({
  match_day_id: fixture.id, event_type: 'substitution', team_side: 'club',
  scorer_player_id: off, assist_player_id: on, minute, ...extra,
})
const events = [
  substitution(42, 'b', 'a'),
  substitution(17, 'a', 'b'),
  substitution(55, 'a', 'c', { event_status: 'voided' }),
  substitution(57, 'a', 'c', { team_side: 'opponent' }),
  substitution(70, 'a', 'c', { match_phase: 'penalties' }),
]
const mins = match => match.rows.map(row => [row.id, row.minutes, row.starts])

test('match minutes use chronological rolling substitutions and show unused selected players', () => {
  const report = buildMatchMinutes({ ...fixture, events }, lineup, roster)
  assert.equal(report.status, 'recorded')
  assert.deepEqual(mins(report), [['a', 45, true], ['b', 25, false], ['c', 0, false]])
})

test('a historical lineup correction recalculates time or flags a conflict', () => {
  const match = { ...fixture, events }
  assert.equal(buildMatchMinutes(match, null, roster).status, 'no-lineup')
  assert.equal(buildMatchMinutes({ ...match, timerElapsedSeconds: 0 }, lineup, roster).status, 'no-clock')
  assert.equal(buildMatchMinutes(match, { player_ids: ['b'] }, roster).status, 'lineup-conflict')
  assert.deepEqual(mins(buildMatchMinutes(match, { player_ids: ['a', 'c'] }, roster)),
    [['a', 45, true], ['b', 25, false], ['c', 70, true]])
})

test('match minutes explain the first substitution conflict and distinguish missing event details', () => {
  const repeatEntry = buildMatchMinutes({ ...fixture, events: [
    substitution(21, 'a', 'd'),
    substitution(41, 'b', 'a'),
    substitution(43, 'd', 'a'),
  ] }, { player_ids: ['a', 'b'] }, roster)
  assert.equal(repeatEntry.status, 'lineup-conflict')
  assert.equal(describeMatchMinutesIssue(repeatEntry),
    'At 43 min, Player Alpha was recorded as coming on but was already on the pitch. Check the starting lineup and substitutions.')
  assert.ok(repeatEntry.rows.every(row => row.minutes === null))

  const missingMinute = buildMatchMinutes({ ...fixture, events: [substitution(null, 'a', 'b')] }, lineup, roster)
  assert.equal(describeMatchMinutesIssue(missingMinute), 'A recorded substitution is missing its match minute.')

  const missingPlayer = buildMatchMinutes({ ...fixture, events: [substitution(18, 'a', null)] }, lineup, roster)
  assert.equal(describeMatchMinutesIssue(missingPlayer), 'At 18 min, a recorded substitution is missing a player. Check the match timeline.')
})

test('legacy substitution names resolve only when unique and modern explicit unlinked identities stay unavailable', () => {
  const legacy = substitution(18, null, null, { scorerName: 'Player Alpha', assistName: 'Player Bravo' })
  const match = { ...fixture, events: [legacy] }
  assert.deepEqual(mins(buildMatchMinutes(match, lineup, roster)), [['a', 18, true], ['b', 52, false], ['c', 0, false]])
  assert.equal(buildMatchMinutes(match, lineup, [...roster, { id: 'd', name: 'Player Bravo' }]).status, 'incomplete-events')
  assert.equal(buildMatchMinutes({ ...match, events: [{ ...legacy, participant_identity_version: 1 }] }, lineup, roster).status, 'incomplete-events')
})

test('player stats use recorded player IDs, fixture scope, and distinguish no minutes from unknown minutes', () => {
  const squad = [{ match_day_id: fixture.id }]
  const event = values => ({ match_day_id: fixture.id, team_side: 'club', event_type: 'goal', ...values })
  const timeline = [...events,
    event({ scorer_player_id: 'a', scorer_name: 'Prior name' }),
    event({ assist_player_id: 'a', event_status: 'corrected' }),
    event({ scorer_name: 'Player Alpha', participant_identity_version: 1 }),
    event({ scorer_player_id: 'a', is_own_goal: true }),
    event({ scorer_player_id: 'a', voided_at: '2026-12-07' }),
    event({ scorer_player_id: 'a', team_side: 'opponent' }),
    event({ scorer_player_id: 'a', event_type: 'yellow_card' }),
  ]
  const [row] = buildPlayerMatchStatsRows([fixture], [lineup], timeline, [], 'a', roster)
  assert.deepEqual([row.appeared, row.seconds, row.goals, row.assists, row.yellowCards, row.redCards], [true, 45 * 60, 1, 1, 1, 0])
  assert.equal(buildPlayerMatchStatsRows([fixture], [lineup], timeline, squad, 'c', roster)[0].seconds, 0)
  assert.equal(buildPlayerMatchStatsRows([fixture], [], timeline, squad, 'c', roster)[0].seconds, null)
  assert.equal(buildPlayerMatchStatsRows([fixture], [], timeline, [], 'unrelated', roster).length, 0)
})

test('a recorded goal or assist without pitch time does not appear as zero minutes', () => {
  const match = { ...fixture, events: [...events, { event_type: 'goal', team_side: 'club', scorer_name: 'Player Charlie' }] }
  const minutes = buildMatchMinutes(match, lineup, roster)
  assert.equal(minutes.status, 'recorded')
  assert.deepEqual(mins(minutes), [['a', 45, true], ['b', 25, false], ['c', null, false]])
  const staffPdf = Buffer.from(buildCompletedReportPdf({ ...match, matchMinutes: minutes }, { audience: 'staff' })).toString()
  assert.match(staffPdf, /Unavailable/)
})

test('a club own-goal scorer appeared without gaining a goal or assist', () => {
  const ownGoal = { match_day_id: fixture.id, event_type: 'goal', team_side: 'opponent', is_own_goal: true, scorer_player_id: 'c' }
  const [row] = buildPlayerMatchStatsRows([fixture], [], [ownGoal], [], 'c', roster)
  assert.deepEqual([row.appeared, row.seconds, row.goals, row.assists], [true, null, 0, 0])
  const minutes = buildMatchMinutes({ ...fixture, events: [...events, ownGoal] }, lineup, roster)
  assert.deepEqual(mins(minutes), [['a', 45, true], ['b', 25, false], ['c', null, false]])
  assert.equal(buildPlayerMatchStatsRows([fixture], [], [{ ...ownGoal, team_side: 'club' }], [], 'c', roster).length, 0)
})

test('staff PDF uses the same match minutes and keeps the lineup out of parent exports', () => {
  const match = { ...fixture, events, opponent: 'Town FC' }
  const matchMinutes = buildMatchMinutes(match, lineup, roster)
  const pdfText = audience => Buffer.from(buildCompletedReportPdf({ ...match, matchMinutes }, { audience })).toString()
  assert.match(pdfText('staff'), /Match minutes/)
  assert.match(pdfText('staff'), /45 min/)
  assert.match(pdfText('staff'), /Player Alpha/)
  assert.doesNotMatch(pdfText('parent'), /Match minutes|Player Alpha/)
})
