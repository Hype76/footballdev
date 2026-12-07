import { supabase } from './supabase-client.js'
import * as data from './matchday-player-stats-data.js'

export const readMatchStartingLineup = match => data.readMatchStartingLineup(supabase, match)
export const saveMatchStartingLineup = (match, ids, revision) => data.saveMatchStartingLineup(supabase, match, ids, revision)
export const readMatchLineupPlayers = (match, lineup, options) => data.readMatchLineupPlayers(supabase, match, lineup, options)
export const readCompletedMatchMinutes = match => data.readCompletedMatchMinutes(supabase, match)
export const readPlayerMatchStats = player => data.readPlayerMatchStats(supabase, player)
