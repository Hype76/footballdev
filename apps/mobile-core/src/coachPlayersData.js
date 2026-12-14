import * as Crypto from 'expo-crypto'
import { CAPABILITIES } from '../../../src/lib/paywall-access.js'
import { normalizeClubPlayerType, attachPlayerTypeRules } from '../../../src/lib/player-participation.js'
import {
  buildCoachPlayerPayload,
  getCoachPlayerSensitiveFieldPolicy,
  normalizeCoachPlayer,
  normalizeCoachPlayerEvaluation,
  normalizeCoachPlayerField,
} from './coachPlayersCore'
import {
  assertCoachCapability,
  assertCoachOperationalMutation,
  assertCoachOperationalRead,
  getCoachEntryIdentity,
  recordCoachOperationalAudit,
} from './coachOperationalData'
import { supabase } from './supabase'
import { getCoachParentLinks } from './coachParentContactsData'

function normalize(value) {
  return String(value ?? '').trim()
}

function normalizePlayerForUser(row, user) {
  return normalizeCoachPlayer(row, {
    canViewContacts: getCoachPlayerSensitiveFieldPolicy(user).canViewContactDetails,
  })
}

async function getCoachPlayerRows(user) {
  const { data: rpcData, error: rpcError } = await supabase.rpc('get_team_players', {
    team_id_value: user.activeTeamId,
  })
  if (!rpcError) return rpcData || []
  if (!['42883', 'PGRST202'].includes(rpcError.code)) throw rpcError
  const { data, error } = await supabase
    .from('players')
    .select('*')
    .eq('club_id', user.clubId)
    .eq('team_id', user.activeTeamId)
    .neq('status', 'archived')
    .order('section', { ascending: true })
    .order('player_name', { ascending: true })
    .limit(250)
  if (error) throw error
  return data || []
}

async function getCoachParentAppInstallationStatus(user) {
  const { data, error } = await supabase.rpc('get_team_parent_app_installation_status', {
    team_id_value: user.activeTeamId,
  })
  if (error) return null
  return data || []
}

export async function getCoachPlayerList(user) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  const [playerRows, installationRows, playerTypes] = await Promise.all([
    getCoachPlayerRows(user),
    getCoachParentAppInstallationStatus(user),
    getCoachClubPlayerTypes(user),
  ])
  const statusAvailable = Array.isArray(installationRows)
  const installationByPlayer = new Map(
    (installationRows || []).map((row) => [normalize(row.player_id ?? row.playerId), row]),
  )
  return attachPlayerTypeRules(playerRows.map((row) => {
    const installation = installationByPlayer.get(normalize(row.id)) || {}
    return {
      ...row,
      ...installation,
      parent_app_installation_status_available: statusAvailable && Boolean(installation.player_id ?? installation.playerId),
      section: row.section || 'Trial',
    }
  }), playerTypes).map((row) => normalizePlayerForUser(row, user))
}

export async function getCoachClubPlayerTypes(user) {
  const { data, error } = await supabase.from('club_player_types')
    .select('*').eq('club_id', user.clubId).order('name')
  if (error) throw error
  return (data || []).map(normalizeClubPlayerType)
}

export async function getCoachPlayerDetail(user, playerId, { onPlayerReady } = {}) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  const normalizedPlayerId = normalize(playerId)
  if (!normalizedPlayerId) throw new Error('Choose a Player.')
  const [playerResult, evaluationsResult, fieldsResult, sessionsResult, linksResult] = await Promise.all([
    supabase
      .from('players')
      .select('*')
      .eq('id', normalizedPlayerId)
      .eq('club_id', user.clubId)
      .eq('team_id', user.activeTeamId)
      .maybeSingle()
      .then(async result => {
        if (result.error) throw result.error
        // A secondary membership exists on the roster but not in players.team_id.
        // Verify it through the scoped roster and expose membership actions only.
        if (!result.data && Number(user.roleRank) >= 50) {
          const member = (await getCoachPlayerRows(user)).find(row => row.id === normalizedPlayerId
            && row.club_id === user.clubId && row.team_id === user.activeTeamId && row.status === 'active')
          if (member) {
            const { id, club_id, team_id, team, player_name, section, status } = member
            return { membershipOnly: true, player: normalizeCoachPlayer({ id, club_id, team_id, team, player_name, section, status }) }
          }
        }
        if (!result.data) throw new Error('The selected player could not be verified.')
        const player = normalizePlayerForUser(result.data, user)
        onPlayerReady?.(player)
        return { player }
      }),
    supabase
      .from('evaluations')
      .select('id, player_id, date, session, status, average_score, scores, form_responses, feedback_form_name, feedback_form_snapshot, comments, created_at')
      .eq('club_id', user.clubId)
      .eq('player_id', normalizedPlayerId)
      .order('date', { ascending: false })
      .limit(30),
    supabase
      .from('form_fields')
      .select('id, label, type, options, required, is_enabled, order_index, team_id')
      .eq('club_id', user.clubId)
      .or(`team_id.eq.${user.activeTeamId},team_id.is.null`)
      .eq('is_enabled', true)
      .order('order_index', { ascending: true }),
    supabase
      .from('assessment_session_players')
      .select('id, notes, session_id, assessment_sessions:session_id(id, title, session_date, session_type, status, team_id)')
      .eq('player_id', normalizedPlayerId)
      .order('created_at', { ascending: false })
      .limit(30),
    getCoachParentLinks(user, normalizedPlayerId)
      .then(links => ({ links, error: '' }))
      .catch(() => ({ links: [], error: 'Parent access status could not be loaded. Refresh before sending an invite or changing contacts.' })),
  ])
  if (playerResult.membershipOnly) return Object.freeze({ ...playerResult, evaluations: [], fields: [], parentLinks: [], sessions: [] })
  const firstError = evaluationsResult.error || fieldsResult.error || sessionsResult.error
  if (firstError) throw firstError
  const sessions = (sessionsResult.data || [])
    .map((row) => {
      const session = Array.isArray(row.assessment_sessions) ? row.assessment_sessions[0] : row.assessment_sessions
      return ({
      id: normalize(session?.id || row.session_id),
      notes: normalize(row.notes),
      sessionDate: normalize(session?.session_date),
      sessionType: normalize(session?.session_type),
      status: normalize(session?.status),
      title: normalize(session?.title) || 'Session',
      })
    })
    .filter((session) => session.id)
  return Object.freeze({
    evaluations: (evaluationsResult.data || []).map(normalizeCoachPlayerEvaluation),
    fields: (fieldsResult.data || []).map(normalizeCoachPlayerField),
    player: playerResult.player,
    parentLinks: linksResult.links,
    parentLinksError: linksResult.error,
    sessions,
  })
}

function removalTarget(user, player, scope) {
  assertCoachOperationalMutation(user, { requiresTeam: true, minimumRank: 50 })
  assertCoachCapability(user, CAPABILITIES.players)
  if (user.isOfflineProfile || user.isDemo || ['parent_portal', 'adult_player', 'super_admin'].includes(user.role)
    || !player?.id || player.clubId !== user.clubId || player.teamId !== user.activeTeamId || player.status !== 'active'
    || !['team_only', 'team_and_future_events'].includes(scope)) {
    throw new Error('Refresh the player and check your team access before removing them.')
  }
  return { player_id_value: player.id, team_id_value: user.activeTeamId, scope_value: scope }
}

function matchesRemoval(data, target, user) {
  return data?.playerId === target.player_id_value && data.teamId === target.team_id_value
    && data.clubId === user.clubId && data.scope === target.scope_value
    && data.playerRecordPreserved === true && data.otherTeamMembershipsPreserved === true
    && data.historicalRecordsPreserved === true
}

export async function previewCoachTeamRemoval(user, player, scope) {
  const target = removalTarget(user, player, scope)
  const { data, error } = await supabase.rpc('coach_player_removal', target)
  if (error) throw error
  if (!matchesRemoval(data, target, user) || data.teamMembershipAffected !== 1 || !['archive', 'remove'].includes(data.playerAction)
    || ![data.upcomingStandaloneEventsAffected, data.recurringOccurrencesAffected, data.unsentInvitationsSuppressed]
      .every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error('Unable to verify the change. Refresh player details.')
  return { ...data, token: Crypto.randomUUID() }
}

export async function removeCoachTeamMember(user, player, preview) {
  const target = removalTarget(user, player, preview?.scope)
  if (!matchesRemoval(preview, target, user) || !preview.token || !['archive', 'remove'].includes(preview.playerAction)) throw new Error('Check the team removal details again.')
  const { data, error } = await supabase.rpc('coach_player_removal', {
    ...target, expected_action: preview.playerAction, request_token_value: preview.token,
  })
  if (error) throw error
  if (data?.playerAction !== preview.playerAction) throw new Error('Refresh the squad to check the player status.')
  if (data.playerAction === 'archive') {
    if (data.status !== 'archived' || data.playerId !== player.id || data.clubId !== user.clubId || data.teamId !== user.activeTeamId
      || data.playerRecordPreserved !== true || data.historyPreserved !== true || data.pastEventsPreserved !== true
      || data.parentLinkRecordsPreserved !== true || data.futureParticipationRemoved !== true) {
      throw new Error('Archive could not be confirmed. Refresh the squad to check.')
    }
    return data
  }
  if (!matchesRemoval(data, target, user) || data.status !== 'completed' || data.teamMembershipStatus !== 'inactive') {
    throw new Error('Removal could not be confirmed. Refresh the squad to check.')
  }
  return data
}

export async function saveCoachPlayer(user, form, existingPlayer = null) {
  assertCoachOperationalMutation(user, { requiresTeam: true })
  assertCoachCapability(user, CAPABILITIES.players)
  if (existingPlayer?.status === 'archived') throw new Error('Archived Players are read-only in Coach mobile.')
  const payload = buildCoachPlayerPayload({ context: user, form })
  if (payload.section === 'Trial') assertCoachCapability(user, CAPABILITIES.trialPlayers)
  const identity = getCoachEntryIdentity(user, 'updated')
  let query
  let action
  if (existingPlayer?.id) {
    const links = await getCoachParentLinks(user, existingPlayer.id)
    const nextEmails = new Set(payload.parent_contacts.map((contact) => contact.email))
    const previousEmails = new Set((existingPlayer.parentContacts || []).map((contact) => contact.email))
    if (links.some((link) => previousEmails.has(String(link.email).trim().toLowerCase()) && !nextEmails.has(String(link.email).trim().toLowerCase()))) {
      throw new Error('Remove Parent access from the player profile before removing that contact or changing their email.')
    }
    query = supabase
      .from('players')
      .update({ ...payload, ...identity, updated_by: user.id })
      .eq('id', existingPlayer.id)
      .eq('club_id', user.clubId)
      .eq('team_id', user.activeTeamId)
    if (existingPlayer.updatedAt) query = query.eq('updated_at', existingPlayer.updatedAt)
    action = 'player_updated'
  } else {
    const { data: existingRows, error: existingError } = await supabase
      .from('players')
      .select('id, status')
      .eq('club_id', user.clubId)
      .eq('team_id', user.activeTeamId)
      .eq('section', payload.section)
      .eq('player_name', payload.player_name)
      .limit(1)
    if (existingError) throw existingError
    const existing = existingRows?.[0]
    if (existing?.status === 'archived') {
      throw new Error('An archived Player already has this name. Restore that record in the governed web workflow.')
    }
    if (existing?.id) throw new Error('A Player with this name already exists. Open their profile to edit their contacts.')
    query = supabase.from('players').insert({
        ...payload,
        ...getCoachEntryIdentity(user),
        ...identity,
        created_by: user.id,
        status: 'active',
        updated_by: user.id,
      })
    action = 'player_created'
  }
  // This editor submits every contact. The legacy native client marker merges
  // omitted contacts back in to protect older single-contact app versions.
  const { data, error } = await query.select('*').single().setHeader('x-client-info', 'footballplayer-coach-full-contact-editor/2')
  if (error) throw error
  await recordCoachOperationalAudit({
    action,
    entityId: data.id,
    entityType: 'player',
    metadata: { playerName: data.player_name, section: data.section, teamId: data.team_id },
    user,
  })
  return normalizePlayerForUser(data, user)
}

export function getCoachPlayerMobileExclusions() {
  return Object.freeze([
    Object.freeze({ capability: 'hard_delete', classification: 'web_only_governance', reason: 'Destructive retention and confirmation workflow.' }),
    Object.freeze({ capability: 'cross_team_transfer', classification: 'web_only_governance', reason: 'Canonical transfer preserves membership history and requires a dedicated governed workflow.' }),
    Object.freeze({ capability: 'archive_restore', classification: 'web_only_governance', reason: 'Retention, limits, family-link revocation, and recovery belong in the governed web workflow.' }),
  ])
}
