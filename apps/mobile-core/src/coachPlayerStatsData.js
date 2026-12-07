import { assertCoachOperationalRead } from './coachOperationalData'
import { supabase } from './supabase'
import { getCurrentFootballSeasonDateRange } from '../../../src/lib/football-season.js'
import { readPlayerMatchStats } from '../../../src/lib/matchday-player-stats-data.js'

export async function getCoachPlayerStats(user, playerId) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  const season = getCurrentFootballSeasonDateRange()
  const [matches, scoring] = await Promise.all([
    readPlayerMatchStats(supabase, { clubId: user.clubId, teamId: user.activeTeamId, playerId }),
    supabase.rpc('get_end_season_stats_range', {
      team_id_value: user.activeTeamId, start_date_value: season.startDate, end_date_value: season.endDate,
    }).eq('player_id', playerId),
  ])
  if (scoring.error) throw scoring.error
  const rows = matches.rows
  const appearances = rows.filter(row => row.appeared)
  const recorded = appearances.filter(row => row.seconds !== null)
  const total = key => rows.reduce((sum, row) => sum + row[key], 0)
  return {
    season,
    matchdaySquad: rows.filter(row => row.selected).length,
    appearances: appearances.length,
    goals: total('goals'),
    assists: total('assists'),
    yellowCards: total('yellowCards'),
    redCards: total('redCards'),
    playerOfTheMatch: Number(scoring.data?.[0]?.motm_votes ?? 0),
    playingMinutes: recorded.length ? Math.round(total('seconds') / 60) : null,
    playingTimeMatches: recorded.length,
    fixtures: rows,
  }
}
