import { getMatchTimerElapsedSeconds } from '../matchday-timer.js'

export function isRecordedClubEvent(event) {
  const status = event.event_status ?? event.eventStatus ?? 'active'
  const type = event.event_type ?? event.eventType
  const phase = event.match_phase ?? event.matchPhase
  const isOwnGoal = type === 'goal' && (event.is_own_goal ?? event.isOwnGoal)
  return !['penalties', 'shootout', 'penalty_shootout'].includes(phase)
    && (event.team_side ?? event.teamSide) === (isOwnGoal ? 'opponent' : 'club')
    && ['active', 'corrected'].includes(status) && !(event.voided_at ?? event.voidedAt)
}

export function getMatchEventPlayerIds(event) {
  return {
    playerId: event.scorer_player_id ?? event.scorerPlayerId,
    otherPlayerId: event.assist_player_id ?? event.assistPlayerId,
  }
}

export function calculateMatchPlayingTime(match, startingSquad, events = [], now) {
  if (!startingSquad?.player_ids?.length) return { status: 'no-lineup' }

  const completed = match.status === 'full_time' || Boolean(match.concluded_at ?? match.concludedAt)
  const matchSeconds = completed || !match.status
    ? Number(match.timer_elapsed_seconds ?? match.timerElapsedSeconds)
    : getMatchTimerElapsedSeconds(match, now)
  if (!Number.isFinite(matchSeconds) || matchSeconds <= 0) return { status: 'no-clock' }

  const changes = []
  for (const event of events) {
    const type = event.event_type ?? event.eventType
    if (!isRecordedClubEvent(event) || !['substitution', 'red_card'].includes(type)
      || (type === 'red_card' && /^Coach:\s*/i.test(event.scorer_name ?? event.scorerName ?? ''))) continue

    const { playerId, otherPlayerId } = getMatchEventPlayerIds(event)
    const minute = Number(event.minute) + Number(event.stoppage_minute ?? event.stoppageMinute ?? 0)
    if (event.minute == null || !Number.isFinite(minute) || minute < 0) {
      return { status: 'incomplete-events', issue: { reason: 'missing-minute', type } }
    }
    if (!playerId || (type === 'substitution' && !otherPlayerId)) {
      return { status: 'incomplete-events', issue: { reason: 'missing-player', type, minute } }
    }

    changes.push({
      type, playerId, otherPlayerId, minute,
      seconds: Math.min(matchSeconds, minute * 60),
      sequence: Number(event.event_sequence ?? event.eventSequence ?? Number.MAX_SAFE_INTEGER),
      createdAt: String(event.created_at ?? event.createdAt ?? ''),
    })
  }
  changes.sort((a, b) => a.seconds - b.seconds || a.sequence - b.sequence || a.createdAt.localeCompare(b.createdAt))

  const enteredAt = new Map(startingSquad.player_ids.map(id => [id, 0]))
  const dismissed = new Set()
  const seconds = new Map(startingSquad.player_ids.map(id => [id, 0]))
  let issue
  for (const change of changes) {
    const { type, playerId, otherPlayerId, seconds: at } = change
    if (enteredAt.has(playerId)) {
      seconds.set(playerId, seconds.get(playerId) + at - enteredAt.get(playerId))
      enteredAt.delete(playerId)
    } else if (type === 'substitution') {
      issue ??= { reason: 'player-off-not-on-pitch', playerId, minute: change.minute }
    }
    if (type === 'red_card') dismissed.add(playerId)
    if (type === 'substitution') {
      if (otherPlayerId === playerId) {
        issue ??= { reason: 'same-player', playerId, minute: change.minute }
      } else if (enteredAt.has(otherPlayerId)) {
        issue ??= { reason: 'player-on-already-on-pitch', playerId: otherPlayerId, minute: change.minute }
      } else if (dismissed.has(otherPlayerId)) {
        issue ??= { reason: 'player-on-dismissed', playerId: otherPlayerId, minute: change.minute }
      } else {
        enteredAt.set(otherPlayerId, at)
        if (!seconds.has(otherPlayerId)) seconds.set(otherPlayerId, 0)
      }
    }
  }
  for (const [id, start] of enteredAt) seconds.set(id, seconds.get(id) + matchSeconds - start)
  return { status: issue ? 'lineup-conflict' : 'recorded', seconds, completed, ...(issue ? { issue } : {}) }
}

export function calculatePlayerPlayingTime(matches = [], startingSquads = [], events = [], playerId = '') {
  let seconds = 0
  let recordedMatches = 0
  for (const match of matches) {
    const startingSquad = startingSquads.find(row => row.match_day_id === match.id)
    const timeline = events.filter(event => event.match_day_id === match.id)
    const playingTime = calculateMatchPlayingTime(match, startingSquad, timeline)
    if (playingTime.status !== 'recorded' || !playingTime.seconds.has(playerId)) continue
    seconds += playingTime.seconds.get(playerId)
    recordedMatches += 1
  }
  return { minutes: recordedMatches ? Math.round(seconds / 60) : null, recordedMatches }
}
