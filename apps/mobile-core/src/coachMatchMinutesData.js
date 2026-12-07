import { supabase } from './supabase'
import { assertCoachOperationalMutation, assertCoachOperationalRead } from './coachOperationalData'
import * as data from '../../../src/lib/matchday-player-stats-data.js'

function assertFixtureScope(user, match) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  if (!match?.id || match.clubId !== user.clubId || match.teamId !== user.activeTeamId) {
    throw new Error('Open a match for your active team.')
  }
}

export async function readCoachMatchLineup(user, match) {
  assertFixtureScope(user, match)
  return data.readMatchStartingLineup(supabase, match)
}

export async function readCoachMatchLineupPlayers(user, match, lineup, options) {
  assertFixtureScope(user, match)
  return data.readMatchLineupPlayers(supabase, match, lineup, options)
}

export async function saveCoachStartingLineup(user, match, ids, revision) {
  assertFixtureScope(user, match)
  assertCoachOperationalMutation(user, { requiresTeam: true })
  return data.saveMatchStartingLineup(supabase, match, ids, revision)
}

export async function readCoachReportMinutes(user, match) {
  assertFixtureScope(user, match)
  return data.readCompletedMatchMinutes(supabase, match)
}
