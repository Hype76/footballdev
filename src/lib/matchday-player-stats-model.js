import { calculateMatchPlayingTime, getMatchEventPlayerIds, isRecordedClubEvent } from './domain/player-playing-time.js'

function playerNameKey(name) {
  return String(name || '').trim().toLowerCase()
}

export function needsLegacyMatchParticipants(event) {
  const type = event.event_type ?? event.eventType
  const { playerId, otherPlayerId } = getMatchEventPlayerIds(event)
  return isRecordedClubEvent(event)
    && (event.participant_identity_version ?? event.participantIdentityVersion) == null
    && (
      (['substitution', 'red_card'].includes(type) && (!playerId || (type === 'substitution' && !otherPlayerId)))
      || (type === 'goal' && ((!playerId && (event.scorer_name ?? event.scorerName)) || (!otherPlayerId && (event.assist_name ?? event.assistName))))
    )
}

function matchIdentityEvents(events, roster) {
  const idsByName = new Map()
  for (const player of roster) {
    const name = playerNameKey(player.name)
    if (name) idsByName.set(name, idsByName.has(name) ? null : player.id)
  }
  return events.map(event => {
    if (!needsLegacyMatchParticipants(event)) return event
    const { playerId, otherPlayerId } = getMatchEventPlayerIds(event)
    return {
      ...event,
      scorer_player_id: playerId || idsByName.get(playerNameKey(event.scorer_name ?? event.scorerName)),
      assist_player_id: otherPlayerId || idsByName.get(playerNameKey(event.assist_name ?? event.assistName)),
    }
  })
}

export function matchLineupParticipants(match, lineup) {
  const names = new Map()
  for (const decision of match.squadDecisions || []) {
    if (decision.status === 'selected') names.set(decision.playerId, '')
  }
  for (const id of lineup?.player_ids || []) names.set(id, '')
  for (const event of match.events || []) {
    if (!isRecordedClubEvent(event)) continue
    const { playerId, otherPlayerId } = getMatchEventPlayerIds(event)
    if (playerId) names.set(playerId, names.get(playerId) || event.scorerName || event.scorer_name || '')
    if (otherPlayerId) names.set(otherPlayerId, names.get(otherPlayerId) || event.assistName || event.assist_name || '')
  }
  return names
}

export function buildMatchMinutes(match, lineup, players, now) {
  const events = matchIdentityEvents(match.events || [], players)
  const playingTime = calculateMatchPlayingTime(match, lineup, events, now)
  const participants = matchLineupParticipants({ ...match, events }, lineup)
  for (const id of playingTime.seconds?.keys() ?? []) {
    if (!participants.has(id)) participants.set(id, '')
  }
  const nameById = new Map(players.map(player => [player.id, player.name]))
  const creditedAppearances = new Set()
  for (const event of events) {
    const type = event.event_type ?? event.eventType
    if (type !== 'goal' || !isRecordedClubEvent(event)) continue
    const { playerId, otherPlayerId } = getMatchEventPlayerIds(event)
    if (playerId) creditedAppearances.add(playerId)
    if (otherPlayerId && !(event.is_own_goal ?? event.isOwnGoal)) creditedAppearances.add(otherPlayerId)
  }
  return {
    status: playingTime.status,
    completed: playingTime.completed,
    ...(playingTime.issue ? { issue: playingTime.issue } : {}),
    rows: [...participants].filter(([id]) => id).map(([id, recordedName]) => ({
      id,
      name: nameById.get(id) || recordedName || 'Player name unavailable',
      minutes: playingTime.status === 'recorded' && (playingTime.seconds.has(id) || !creditedAppearances.has(id))
        ? Math.round((playingTime.seconds.get(id) || 0) / 60) : null,
      starts: Boolean(lineup?.player_ids.includes(id)),
    })).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
  }
}

export const matchMinutesMessages = {
  offline: 'Reconnect to include verified playing time in the report.',
  'no-lineup': 'Submit a starting lineup to calculate match minutes.',
  'no-clock': 'Minutes are unavailable until match time is recorded.',
  'incomplete-events': 'Minutes are unavailable because a substitution or dismissal is missing a player or match minute.',
  'lineup-conflict': 'Check the starting lineup and recorded substitutions. They disagree about who was on the pitch.',
}

export function describeMatchMinutesIssue(report) {
  const { issue } = report
  if (!issue) return matchMinutesMessages[report.status]

  const player = report.rows.find(row => row.id === issue.playerId)?.name
  const who = player && player !== 'Player name unavailable' ? player : 'a player'
  const event = issue.type === 'red_card' ? 'dismissal' : 'substitution'
  const at = `At ${issue.minute} min`
  switch (issue.reason) {
    case 'missing-minute': return `A recorded ${event} is missing its match minute.`
    case 'missing-player': return `${at}, a recorded ${event} is missing a player. Check the match timeline.`
    case 'player-off-not-on-pitch': return `${at}, ${who} was recorded as coming off but wasn't on the pitch. Check the starting lineup and substitutions.`
    case 'player-on-already-on-pitch': return `${at}, ${who} was recorded as coming on but was already on the pitch. Check the starting lineup and substitutions.`
    case 'player-on-dismissed': return `${at}, ${who} was recorded as coming on after being sent off. Check the match timeline.`
    case 'same-player': return `${at}, the same player was recorded as coming on and going off. Check the substitution.`
    default: return matchMinutesMessages[report.status]
  }
}

export function buildPlayerMatchStatsRows(matches, lineups, events, decisions, playerId, roster = []) {
  const playerName = roster.find(player => player.id === playerId)?.name
  const name = playerNameKey(playerName)
  const legacyName = name && roster.filter(player => playerNameKey(player.name) === name).length === 1 ? name : ''
  const matchesWithPlayerSelected = new Set(decisions.map(decision => decision.match_day_id))
  return matches.flatMap(match => {
    const lineup = lineups.find(row => row.match_day_id === match.id)
    const timeline = matchIdentityEvents(events.filter(event => event.match_day_id === match.id && isRecordedClubEvent(event)), roster)
    const playingTime = calculateMatchPlayingTime(match, lineup, timeline)
    const starts = Boolean(lineup?.player_ids.includes(playerId))
    const selected = matchesWithPlayerSelected.has(match.id)
    const subbedOn = timeline.some(event => event.event_type === 'substitution' && event.assist_player_id === playerId)
    const row = {
      id: match.id, opponent: match.opponent, date: match.match_date, starts, selected,
      appeared: starts || subbedOn,
      seconds: playingTime.status === 'recorded' ? (playingTime.seconds.get(playerId) || 0) : null,
      goals: 0, assists: 0, yellowCards: 0, redCards: 0,
    }
    for (const event of timeline) {
      const isPlayer = (id, name) => id ? id === playerId
        : event.participant_identity_version == null && Boolean(legacyName && legacyName === playerNameKey(name))
      const primary = isPlayer(event.scorer_player_id, event.scorer_name)
      if (event.event_type === 'goal') {
        if (primary) row.appeared = true
        if (!event.is_own_goal) {
          if (primary) row.goals += 1
          if (isPlayer(event.assist_player_id, event.assist_name)) row.assists += 1
        }
      }
      if (event.event_type === 'yellow_card' && primary) row.yellowCards += 1
      if (event.event_type === 'red_card' && primary) row.redCards += 1
    }
    if (row.goals || row.assists || timeline.some(event => event.event_type === 'substitution' && event.scorer_player_id === playerId)) row.appeared = true
    if (row.appeared && !playingTime.seconds?.has(playerId)) row.seconds = null
    return row.selected || row.appeared || row.yellowCards || row.redCards ? [row] : []
  })
}
