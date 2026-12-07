import { loadFanMatches } from './_fan-schedule.js'
import { calculateMatchPlayingTime } from '../../../src/lib/domain/player-playing-time.js'
import { normalizeMatchDayFixtureType } from '../../../src/lib/matchday-fixture-type.js'

const normalizeName = (value) => String(value || '').replace(/^Other:\s*/i, '').trim().toLocaleLowerCase('en-GB')

async function rows(query) {
  const { data, error } = await query
  if (error) throw error
  return data || []
}

const fixtureTypes = ['cup', 'league', 'friendly']

function emptyPlayerStats() {
  return { matches: 0, goals: 0, assists: 0, playerOfTheMatch: 0, playingSeconds: 0, playingTimeMatches: 0 }
}

function finalizePlayerStats({ playingSeconds, ...stats }) {
  return { ...stats, playingMinutes: stats.playingTimeMatches ? Math.round(playingSeconds / 60) : null }
}

export function buildPlayerStats({ matches = [], selections = [], startingSquads = [], events = [], votes = [], polls = [], player }) {
  const completed = matches.filter(match => match.status === 'full_time' && match.team_id === player.team_id)
  const selectedIds = new Set(selections.filter(row => row.player_id === player.id && row.status === 'selected').map(row => row.match_day_id))
  const lineups = new Map(startingSquads.map(lineup => [lineup.match_day_id, lineup]))
  const timelines = new Map()
  for (const event of events) {
    const timeline = timelines.get(event.match_day_id) || []
    timeline.push(event)
    timelines.set(event.match_day_id, timeline)
  }
  const now = Date.now()
  const closedPolls = new Set(polls.filter(poll => poll.status === 'closed' || (poll.closes_at && Date.parse(poll.closes_at) <= now)).map(poll => poll.id))
  const votesByPoll = new Map()
  for (const vote of votes) {
    if (!closedPolls.has(vote.poll_id)) continue
    const totals = votesByPoll.get(vote.poll_id) || new Map()
    totals.set(vote.option_id, (totals.get(vote.option_id) || 0) + 1)
    votesByPoll.set(vote.poll_id, totals)
  }

  const playerName = normalizeName(player.player_name)
  const credits = (event, role) => event[`${role}_player_id`] === player.id
    || (Boolean(playerName) && !event[`${role}_player_id`] && event.participant_identity_version == null && normalizeName(event[`${role}_name`]) === playerName)
  const record = { won: 0, lost: 0, drawn: 0 }
  const personal = emptyPlayerStats()
  const matchesByFixtureType = Object.fromEntries(fixtureTypes.map(type => [type, { won: 0, lost: 0, drawn: 0 }]))
  const personalByFixtureType = Object.fromEntries(fixtureTypes.map(type => [type, emptyPlayerStats()]))

  for (const match of completed) {
    const type = normalizeMatchDayFixtureType(match.fixture_type)
    const teamRecord = matchesByFixtureType[type]
    const playerRecord = personalByFixtureType[type]
    const home = Number(match.home_score)
    const away = Number(match.away_score)
    if (match.home_score != null && match.away_score != null && Number.isFinite(home) && Number.isFinite(away)) {
      const club = match.home_away === 'away' ? away : home
      const opponent = match.home_away === 'away' ? home : away
      const outcome = club === opponent ? 'drawn' : club > opponent ? 'won' : 'lost'
      record[outcome] += 1
      if (teamRecord) teamRecord[outcome] += 1
    }
    const timeline = timelines.get(match.id) || []
    const totals = emptyPlayerStats()
    totals.matches = Number(selectedIds.has(match.id))
    for (const event of timeline) {
      if (event.event_type !== 'goal' || event.team_side !== 'club' || !['active', 'corrected'].includes(event.event_status || 'active')
        || event.voided_at || event.is_own_goal) continue
      if (credits(event, 'scorer')) totals.goals += 1
      if (credits(event, 'assist')) totals.assists += 1
    }
    const pollVotes = votesByPoll.get(match.motm_poll_id)
    const playerVotes = pollVotes?.get(player.id) || 0
    if (playerVotes && playerVotes === Math.max(...pollVotes.values())) totals.playerOfTheMatch = 1
    const playingTime = calculateMatchPlayingTime(match, lineups.get(match.id), timeline)
    if (playingTime.status === 'recorded' && playingTime.seconds.has(player.id)) {
      totals.playingSeconds = playingTime.seconds.get(player.id)
      totals.playingTimeMatches = 1
    }
    for (const key of Object.keys(totals)) {
      personal[key] += totals[key]
      if (playerRecord) playerRecord[key] += totals[key]
    }
  }

  return {
    period: 'Last 12 months',
    matches: record,
    matchesByFixtureType,
    personal: finalizePlayerStats(personal),
    personalByFixtureType: Object.fromEntries(fixtureTypes.map(type => [type, finalizePlayerStats(personalByFixtureType[type])])),
  }
}

export async function loadFanPlayerStats(client, scope) {
  if (!['player', 'parent'].includes(scope.fan.relationship_type)) throw Object.assign(new Error('Linked player access is required.'), { statusCode: 403 })
  const matches = (await loadFanMatches(client, scope, '', { limit: 500 })).filter(match => match.status === 'full_time' && match.team_id === scope.player.team_id)
  const matchIds = matches.map(match => match.id)
  if (!matchIds.length) return buildPlayerStats({ player: scope.player })
  const pollIds = [...new Set(matches.map(match => match.motm_poll_id).filter(Boolean))]
  const [selections, startingSquads, events, polls, votes] = await Promise.all([
    rows(client.from('match_day_player_squad_decisions').select('match_day_id,player_id,status').eq('club_id', scope.fan.club_id).eq('player_id', scope.player.id).in('match_day_id', matchIds)),
    rows(client.from('match_day_starting_squads').select('match_day_id,player_ids').eq('club_id', scope.fan.club_id).eq('team_id', scope.player.team_id).in('match_day_id', matchIds)),
    rows(client.from('match_day_events').select('match_day_id,event_type,team_side,event_status,voided_at,is_own_goal,scorer_name,assist_name,scorer_player_id,assist_player_id,participant_identity_version,minute,stoppage_minute,match_phase,event_sequence,created_at').in('match_day_id', matchIds).in('event_type', ['goal', 'substitution', 'red_card'])),
    pollIds.length ? rows(client.from('polls').select('id,status,closes_at').in('id', pollIds)) : [],
    pollIds.length ? rows(client.from('poll_votes').select('poll_id,option_id').in('poll_id', pollIds)) : [],
  ])
  return buildPlayerStats({ matches, selections, startingSquads, events, polls, votes, player: scope.player })
}
