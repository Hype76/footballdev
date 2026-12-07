import { formatFootballSeasonLabel, getCurrentFootballSeasonDateRange } from './football-season.js'
import { buildMatchMinutes, buildPlayerMatchStatsRows, matchLineupParticipants, needsLegacyMatchParticipants } from './matchday-player-stats-model.js'

const playerColumns = 'id,player_name,status,archived_at'
const lineupColumns = 'match_day_id,player_ids,submitted_at'
const pageSize = 250
const batchSize = 30

async function readRows(query) {
  const rows = []
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await query().range(offset, offset + pageSize - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < pageSize) return rows
  }
}

export async function readMatchStartingLineup(supabase, match) {
  const { data, error } = await supabase.from('match_day_starting_squads').select(lineupColumns)
    .eq('club_id', match.clubId).eq('team_id', match.teamId).eq('match_day_id', match.id).maybeSingle()
  if (error) throw error
  return data
}

export async function saveMatchStartingLineup(supabase, match, playerIds, submittedAt) {
  const { data, error } = await supabase.rpc('save_match_day_starting_lineup', {
    target_match_day_id: match.id,
    starting_player_ids: playerIds,
    expected_submitted_at: submittedAt ?? null,
  })
  if (error) throw error
  return data
}

export async function readMatchLineupPlayers(supabase, match, lineup, { includeTeam = false } = {}) {
  const names = matchLineupParticipants(match, lineup)
  const ids = [...names.keys()].filter(Boolean)
  const historical = async () => {
    const players = []
    for (let start = 0; start < ids.length; start += batchSize) {
      const { data, error } = await supabase.from('players').select(playerColumns)
        .eq('club_id', match.clubId).in('id', ids.slice(start, start + batchSize))
      if (error) throw error
      players.push(...data)
    }
    return players
  }
  const [team, past] = await Promise.all([
    includeTeam || (match.events || []).some(needsLegacyMatchParticipants)
      ? readRows(() => supabase.from('players').select(playerColumns)
        .eq('club_id', match.clubId).eq('team_id', match.teamId)
        .order('id'))
      : [],
    historical(),
  ])
  const players = new Map(ids.map(id => [id, { id, name: names.get(id) || '' }]))
  for (const player of [...team, ...past]) {
    const eligible = ids.includes(player.id) || (!player.archived_at && player.status !== 'archived')
    players.set(player.id, { id: player.id, name: player.player_name, eligible })
  }
  return [...players.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

export async function readCompletedMatchMinutes(supabase, match) {
  if (!match.id || !match.clubId || !match.teamId) return null
  const lineup = await readMatchStartingLineup(supabase, match)
  const players = lineup ? await readMatchLineupPlayers(supabase, match, lineup) : []
  return buildMatchMinutes(match, lineup, players)
}

export async function readPlayerMatchStats(supabase, { clubId, teamId, playerId }) {
  const season = getCurrentFootballSeasonDateRange()
  const matches = await readRows(() => supabase.from('match_days').select('id,opponent,match_date,status,concluded_at,timer_elapsed_seconds')
    .eq('club_id', clubId).eq('team_id', teamId).is('deleted_at', null)
    .gte('match_date', season.startDate).lte('match_date', season.endDate)
    .not('status', 'in', '(cancelled,postponed)').or('status.eq.full_time,concluded_at.not.is.null')
    .order('match_date', { ascending: false }).order('id'))
  if (!matches.length) return { seasonLabel: formatFootballSeasonLabel(season), rows: [] }
  const team = await readRows(() => supabase.from('players').select('id,player_name')
    .eq('club_id', clubId).eq('team_id', teamId).order('id'))
  const roster = team.map(player => ({ id: player.id, name: player.player_name }))
  const rows = []

  for (let start = 0; start < matches.length; start += batchSize) {
    const batch = matches.slice(start, start + batchSize)
    const ids = batch.map(match => match.id)
    const [lineups, events, decisions] = await Promise.all([
      readRows(() => supabase.from('match_day_starting_squads').select(lineupColumns)
        .eq('club_id', clubId).eq('team_id', teamId).in('match_day_id', ids).order('match_day_id')),
      readRows(() => supabase.from('match_day_events')
        .select('id,match_day_id,event_type,event_status,team_side,scorer_player_id,assist_player_id,scorer_name,assist_name,minute,stoppage_minute,match_phase,event_sequence,created_at,is_own_goal,voided_at,participant_identity_version')
        .eq('club_id', clubId).eq('team_id', teamId).in('match_day_id', ids)
        .or('team_side.eq.club,and(team_side.eq.opponent,event_type.eq.goal,is_own_goal.eq.true)')
        .in('event_type', ['goal', 'substitution', 'yellow_card', 'red_card']).is('voided_at', null).order('id')),
      readRows(() => supabase.from('match_day_player_squad_decisions').select('match_day_id')
        .in('match_day_id', ids).eq('player_id', playerId).eq('status', 'selected').order('match_day_id')),
    ])
    rows.push(...buildPlayerMatchStatsRows(batch, lineups, events, decisions, playerId, roster))
  }
  return { seasonLabel: formatFootballSeasonLabel(season), rows }
}
