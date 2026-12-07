import { getOwnAdultPlayerInvitations, respondToOwnAdultPlayerInvitation } from '../../../src/lib/adult-player-invitations.js'
import { isAdultPlayerLink, readAdultPlayerWorkspaceSection, requestAdultPlayerWorkspace } from '../../mobile-core/src/adultPlayerWorkspace'
import { loadAdultPlayerInbox, updateAdultPlayerInbox } from './adultPlayerInbox.js'
import { normalizeFormationBoardShirtKit } from '../../../src/lib/formation-board-shirt.js'
import { applyParentInvitationCancellations } from '../../mobile-core/src/parentCalendarCore.js'
import { excludeDeletedParentOccurrences, excludeStaleParentTrainingRequests, expandCancelledParentSeries } from '../../../src/lib/parent-cancelled-series.js'
import { mergeMatchDayParticipantEventIdentities, normalizeMatchDayParticipantRoster } from '../../mobile-core/src/matchDayParticipantRoster.js'
import { getCalendarSubscriptionToken } from '../../mobile-core/src/calendarSubscriptionCore.js'
import { validateScorerMatchEvent } from '../../../src/lib/matchday-scorer-event.js'
import * as Crypto from 'expo-crypto'
import { prepareAttendanceChoices } from '../../mobile-core/src/attendanceCommandData'
import * as FileSystem from 'expo-file-system/legacy'
import * as Sharing from 'expo-sharing'
import * as SecureStore from 'expo-secure-store'
import { wakeChatMobileNotificationProcessor } from '../../../src/lib/chat-notification-wake'
import { getMobileRuntimeConfig } from '../../mobile-core/src/config'
import { normalizeMatchDay } from '../../mobile-core/src/data'
import { fetchJsonWithTimeout, joinApiPath } from '../../mobile-core/src/http'
import { getSelectedParentLink } from '../../mobile-core/src/parentLinks'
import { getAccessToken, supabase } from '../../mobile-core/src/supabase'
import { subscribeToMobileChatRoom } from '../../mobile-core/src/chatRealtime'
import { normalizePersonName } from '../../../src/lib/person-name.js'
import { canRemoveOwnParentAccess, validateParentAccessRemovalResult } from '../../mobile-core/src/parentAccessRemovalCore'
import { mergeParentScorerAcknowledgement } from './parentScorerOutboxCore.js'
import { withParentMatchReportBranding } from './parentMatchReportBranding.js'

export async function revokeOwnParentPlayerAccess(user, link) {
  if (!user?.id || user.isOfflineProfile || !canRemoveOwnParentAccess(link)
    || !user.parentPortalLinks?.some(candidate => candidate.id === link.id && candidate.playerId === link.playerId && canRemoveOwnParentAccess(candidate))) {
    throw new Error('Connect and choose a player linked to your Parent account.')
  }
  const { data, error } = await supabase.rpc('revoke_own_parent_player_access', { target_player_id: link.playerId })
  if (error) throw error
  return validateParentAccessRemovalResult(data, link.playerId)
}

function normalizeText(value) {
  return String(value ?? '').trim()
}

function normalizeBoolean(value) {
  return value === true || value === 'true'
}

function requireSelectedLink(user) {
  const link = getSelectedParentLink(user)
  if (!link?.id) throw new Error('Choose a linked player before continuing.')
  return link
}

async function adultPlayerChatRpc(name, args) {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  return data
}

function createRequestId(value = '') {
  const normalized = normalizeText(value)
  if (normalized) return normalized
  return Crypto.randomUUID()
}

export async function sendCoachTrainingAvailabilityResponsePushSafely({ parentLinkId, requestPlayerId, respondedAt }) {
  try {
    const config = getMobileRuntimeConfig('parent')
    const accessToken = await getAccessToken()
    if (!config.apiBaseUrl || !accessToken || !parentLinkId || !requestPlayerId || !respondedAt) return null

    const { ok, result } = await fetchJsonWithTimeout(joinApiPath(config.apiBaseUrl, '/.netlify/functions/send-coach-mobile-push'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        parentLinkId,
        requestPlayerId,
        respondedAt,
        type: 'training_availability_response',
      }),
    })
    if (!ok || result?.success === false) throw new Error(result?.message || 'Coach notification could not be sent.')
    return result
  } catch (error) {
    console.warn('Coach training availability notification failed', error)
    return null
  }
}

function isTransientChatError(error) {
  const signal = normalizeText(`${error?.code || ''} ${error?.message || error}`).toLowerCase()
  return signal.includes('network')
    || signal.includes('failed to fetch')
    || signal.includes('timed out')
    || signal.includes('timeout')
}

const PARENT_CHAT_LOAD_RETRY_DELAYS_MS = [0, 500, 1500]

function waitForChatRetry(delayMs) {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve()
}

function wakeParentChatNotifications() {
  void getAccessToken()
    .then((accessToken) => wakeChatMobileNotificationProcessor({
      accessToken,
      baseUrl: getMobileRuntimeConfig('parent').apiBaseUrl,
    }))
    .catch(() => {})
}

export function normalizeParentInvitation(row = {}) {
  const invitationType = normalizeText(row.invitation_type ?? row.invitationType).toLowerCase()
  return {
    adultPlayerLinkId: row.adult_player_link_id ?? row.adultPlayerLinkId ?? '',
    cancellationReason: normalizeText(row.cancellation_reason ?? row.cancellationReason),
    showCancelled: row.show_cancelled === true || row.showCancelled === true,
    canChangeResponse: normalizeBoolean(row.can_change_response ?? row.canChangeResponse),
    canRespond: normalizeBoolean(row.can_respond ?? row.canRespond),
    childId: row.child_id ?? row.childId ?? '',
    childName: normalizePersonName(row.child_name ?? row.childName) || 'Linked player',
    eventDate: normalizeText(row.event_date ?? row.eventDate),
    eventEnd: row.event_end ?? row.eventEnd ?? '',
    eventId: row.event_id ?? row.eventId ?? '',
    eventLocation: normalizeText(row.event_location ?? row.eventLocation),
    eventStart: row.event_start ?? row.eventStart ?? '',
    eventTitle: normalizeText(row.event_title ?? row.eventTitle) || 'Club event',
    invitationId: normalizeText(row.invitation_id ?? row.invitationId),
    invitationState: normalizeText(row.invitation_state ?? row.invitationState).toLowerCase() || 'active',
    invitationType: ['calendar_attendance', 'training_attendance', 'match_attendance', 'match_role'].includes(invitationType)
      ? invitationType
      : 'calendar_attendance',
    isPending: normalizeBoolean(row.is_pending ?? row.isPending),
    kickoffTimeTbc: normalizeBoolean(row.kickoff_time_tbc ?? row.kickoffTimeTbc),
    lastRespondedAt: row.last_responded_at ?? row.lastRespondedAt ?? '',
    lockReason: normalizeText(row.lock_reason ?? row.lockReason),
    parentLinkId: row.parent_link_id ?? row.parentLinkId ?? '',
    responseDeadline: row.response_deadline ?? row.responseDeadline ?? '',
    responseState: normalizeText(row.response_state ?? row.responseState).toLowerCase() || 'awaiting_response',
    roleType: normalizeText(row.role_type ?? row.roleType).toLowerCase(),
    selectionState: normalizeText(row.selection_state ?? row.selectionState).toLowerCase() || 'not_applicable',
    shirtChoice: normalizeText(row.shirt_choice ?? row.shirtChoice).toLowerCase() || 'home',
    sourceRecordId: row.source_record_id ?? row.sourceRecordId ?? '',
    sourceEventType: normalizeText(row.source_event_type ?? row.sourceEventType).toLowerCase(),
    sourceType: normalizeText(row.source_type ?? row.sourceType),
    teamName: normalizeText(row.team_name ?? row.teamName),
    transportCanOfferLift: normalizeBoolean(row.transport_can_offer_lift ?? row.transportCanOfferLift),
    transportNeedsLift: normalizeBoolean(row.transport_needs_lift ?? row.transportNeedsLift),
    transportRespondedAt: row.transport_responded_at ?? row.transportRespondedAt ?? '',
    transportSeatsOffered: Math.max(0, Number(row.transport_seats_offered ?? row.transportSeatsOffered ?? 0)),
    carpoolEnabled: (row.carpool_enabled ?? row.carpoolEnabled) === true,
  }
}

export function prepareParentInvitations(rows = []) {
  return (Array.isArray(rows) ? rows : [])
    .map(normalizeParentInvitation)
    .sort((left, right) => {
      if (left.isPending !== right.isPending) {
        return left.isPending ? -1 : 1
      }

      return String(left.eventStart || left.eventDate || '').localeCompare(String(right.eventStart || right.eventDate || ''))
        || left.eventTitle.localeCompare(right.eventTitle)
        || left.invitationType.localeCompare(right.invitationType)
    })
}

export function getInvitationResponseOptions(invitation = {}) {
  if (invitation.invitationType === 'match_role') {
    return [{ label: 'Accept offer', value: 'yes' }, { label: 'Decline offer', value: 'no' }]
  }
  if (invitation.invitationType === 'training_attendance' || (invitation.adultPlayerLinkId && invitation.invitationType === 'calendar_attendance')) {
    return [{ label: 'Attending', value: 'available' }, { label: 'Not attending', value: 'unavailable' }, { label: 'Maybe', value: 'maybe' }]
  }
  if (invitation.invitationType === 'match_attendance') {
    return [{ label: 'Available', value: 'available' }, { label: 'Unavailable', value: 'unavailable' }, { label: 'Maybe', value: 'maybe' }]
  }
  return []
}

export function getParentVolunteerRoleLabel(invitation = {}) {
  const roleType = normalizeText(invitation.roleType ?? invitation.role_type)
    .toLowerCase()
    .replace(/^volunteer_/, '')
    .replaceAll('-', '_')
  const labels = {
    linesman: 'Linesman',
    referee: 'Referee',
    scorer: 'Scorer',
  }
  return labels[roleType] || 'Match volunteer'
}

export function getParentInvitationDisplayState(invitation = {}) {
  const invitationState = normalizeText(invitation.invitationState).toLowerCase()
  return ['cancelled', 'closed', 'expired'].includes(invitationState)
    ? invitationState
    : normalizeText(invitation.invitationType).toLowerCase() || 'invitation'
}

export function isParentInvitationActionable(invitation = {}) {
  const invitationState = normalizeText(invitation.invitationState).toLowerCase()
  return ['active', 'offered'].includes(invitationState)
    && (invitation.canRespond === true || invitation.canChangeResponse === true)
}

export function normalizeParentChatRoom(row = {}) {
  return {
    canPost: Boolean(row.can_post ?? row.canPost),
    childNames: Array.isArray(row.child_names ?? row.childNames) ? (row.child_names ?? row.childNames).map(normalizePersonName).filter(Boolean) : [],
    clubName: normalizeText(row.club_name ?? row.clubName),
    fixtureStatus: normalizeText(row.fixture_status ?? row.fixtureStatus),
    homeAway: normalizeText(row.home_away ?? row.homeAway),
    id: row.id ?? '',
    kickoffTime: row.kickoff_time ?? row.kickoffTime ?? '',
    kickoffTimeTbc: Boolean(row.kickoff_time_tbc ?? row.kickoffTimeTbc),
    latestMessage: normalizeText(row.latest_message ?? row.latestMessage),
    latestMessageAt: row.latest_message_at ?? row.latestMessageAt ?? '',
    matchDate: row.match_date ?? row.matchDate ?? '',
    matchDayId: row.match_day_id ?? row.matchDayId ?? '',
    notificationsMuted: Boolean(row.notifications_muted ?? row.notificationsMuted),
    opponent: normalizeText(row.opponent),
    playerName: normalizePersonName(row.player_name ?? row.playerName),
    status: normalizeText(row.status) || 'active',
    teamName: normalizeText(row.team_name ?? row.teamName),
    title: normalizeText(row.title) || 'Parent Chat',
    type: normalizeText(row.room_type ?? row.type),
    unreadCount: Number(row.unread_count ?? row.unreadCount ?? 0),
  }
}

export function normalizeParentChatMessage(row = {}, user = {}) {
  const isCurrentUser = normalizeText(row.sender_id ?? row.senderId) === normalizeText(user.id)
  return {
    body: normalizeText(row.body),
    canDelete: Boolean(row.can_delete ?? row.canDelete),
    createdAt: row.created_at ?? row.createdAt ?? '',
    deletedAt: row.deleted_at ?? row.deletedAt ?? '',
    id: row.id ?? '',
    roomId: row.room_id ?? row.roomId ?? '',
    senderKind: normalizeText(row.sender_kind ?? row.senderKind),
    senderName: normalizeText(isCurrentUser ? user.displayName || user.name : '') || normalizeText(row.sender_name ?? row.senderName) || 'Chat participant',
    senderRole: normalizeText(row.sender_role ?? row.senderRole),
    updatedAt: row.updated_at ?? row.updatedAt ?? '',
  }
}

export function normalizeParentResource(row = {}) {
  return {
    assignedAt: row.assigned_at ?? row.assignedAt ?? '',
    createdAt: row.created_at ?? row.createdAt ?? '',
    eventDate: row.event_date ?? row.eventDate ?? row.match_date ?? row.matchDate ?? '',
    category: normalizeText(row.category) || 'Shared resource',
    description: normalizeText(row.description),
    externalUrl: normalizeText(row.external_url ?? row.externalUrl),
    fileName: normalizeText(row.file_name ?? row.fileName),
    id: row.id ?? '',
    linkId: row.link_id ?? row.linkId ?? '',
    mimeType: normalizeText(row.mime_type ?? row.mimeType),
    resourceType: normalizeText(row.resource_type ?? row.resourceType),
    shareDescription: normalizeText(row.share_description ?? row.shareDescription),
    title: normalizeText(row.title) || 'Shared resource',
  }
}

function normalizeParentMatchEvent(row = {}) {
  return {
    scorerPlayerId: normalizeText(row.scorer_player_id ?? row.scorerPlayerId),
    assistPlayerId: normalizeText(row.assist_player_id ?? row.assistPlayerId),
    participantIdentityVersion: row.participant_identity_version ?? row.participantIdentityVersion ?? null,
    assistName: normalizePersonName(row.assist_name ?? row.assistName),
    assistShirtNumber: normalizeText(row.assist_shirt_number ?? row.assistShirtNumber),
    awayScore: Number(row.away_score ?? row.awayScore ?? 0),
    createdAt: row.created_at ?? row.createdAt ?? '',
    eventSequence: Number(row.event_sequence ?? row.eventSequence ?? 0),
    eventStatus: normalizeText(row.event_status ?? row.eventStatus) || (row.voided_at || row.voidedAt ? 'voided' : 'active'),
    eventType: normalizeText(row.event_type ?? row.eventType) || 'goal',
    homeScore: Number(row.home_score ?? row.homeScore ?? 0),
    id: row.id ?? '',
    requestId: normalizeText(row.request_id ?? row.requestId),
    pendingSync: row.pendingSync === true,
    isPenaltyGoal: row.is_penalty_goal === true || row.isPenaltyGoal === true,
    isOwnGoal: row.is_own_goal === true || row.isOwnGoal === true,
    matchPhase: normalizeText(row.match_phase ?? row.matchPhase),
    minute: row.minute ?? null,
    notes: normalizeText(row.notes),
    phaseOrder: Number(row.phase_order ?? row.phaseOrder ?? 0),
    playerName: normalizePersonName(row.player_name ?? row.playerName),
    playerOnName: normalizePersonName(row.player_on_name ?? row.playerOnName),
    scorerName: normalizePersonName(row.scorer_name ?? row.scorerName),
    scorerShirtNumber: normalizeText(row.scorer_shirt_number ?? row.scorerShirtNumber),
    stoppageMinute: row.stoppage_minute ?? row.stoppageMinute ?? null,
    teamSide: normalizeText(row.team_side ?? row.teamSide) || 'club',
    voidedAt: row.voided_at ?? row.voidedAt ?? '',
  }
}

function normalizeParentFormationPlayer(row = {}) {
  const displayName = normalizePersonName(row.display_name ?? row.displayName ?? row.player_name ?? row.playerName ?? row.name)
  if (!displayName) return null
  const x = Number(row.x)
  const y = Number(row.y)
  const positionGroup = normalizeText(row.position_group ?? row.positionGroup).toLowerCase()
  return {
    displayName,
    playerId: normalizeText(row.player_id ?? row.playerId),
    shirtNumber: normalizeText(row.shirt_number ?? row.shirtNumber),
    ...(['goalkeeper', 'defender', 'midfielder', 'forward'].includes(positionGroup) ? { positionGroup } : {}),
    x: Number.isFinite(x) ? x : 0.5,
    y: Number.isFinite(y) ? y : 0.5,
  }
}

function normalizeParentFormationPlayers(value) {
  return (Array.isArray(value) ? value : []).map(normalizeParentFormationPlayer).filter(Boolean)
}

export function normalizeParentMatchFormationPlan(row = {}) {
  const publicationId = normalizeText(row.publication_id ?? row.publicationId ?? row.id)
  if (!publicationId) return null
  const boardId = normalizeText(row.board_id ?? row.boardId ?? row.formation_board_id ?? row.formationBoardId)
  const formationPresetKey = normalizeText(row.formation_preset_key ?? row.formationPresetKey)
  return {
    bench: normalizeParentFormationPlayers(row.bench),
    boardId,
    formation: normalizeText(row.formation ?? row.formation_name ?? row.formationName) || formationPresetKey,
    formationPresetKey,
    gameFormat: normalizeText(row.game_format ?? row.gameFormat),
    id: publicationId,
    pitchOrientation: normalizeText(row.pitch_orientation ?? row.pitchOrientation) || 'portrait',
    shirtKit: normalizeFormationBoardShirtKit(row.shirt_kit ?? row.shirtKit),
    placements: normalizeParentFormationPlayers(row.placements),
    publicationNumber: Number(row.publication_number ?? row.publicationNumber ?? 0),
    publishedAt: row.published_at ?? row.publishedAt ?? '',
    title: normalizeText(row.board_title_snapshot ?? row.boardTitleSnapshot ?? row.title),
  }
}

export function normalizeParentMatchDay(row = {}) {
  const match = normalizeMatchDay(row)
  const formationPlans = (Array.isArray(row.formationPlans ?? row.formation_plans)
    ? (row.formationPlans ?? row.formation_plans)
    : row.formationPlan ? [row.formationPlan] : [])
    .map(normalizeParentMatchFormationPlan)
    .filter(Boolean)
  return {
    ...match,
    squadTransport: (Array.isArray(row.squad_transport ?? row.squadTransport) ? (row.squad_transport ?? row.squadTransport) : []).map(player => ({
      playerId: player.player_id ?? player.playerId,
      playerName: normalizePersonName(player.player_name ?? player.playerName),
      needsLift: (player.needs_lift ?? player.needsLift) === true,
      canOfferLift: (player.can_offer_lift ?? player.canOfferLift) === true,
    })),
    scorerReviewRequestedAt: row.scorer_review_requested_at ?? row.scorerReviewRequestedAt ?? '',
    isScorer: match.isScorer && !(row.scorer_review_requested_at ?? row.scorerReviewRequestedAt),
    clockMode: normalizeText(row.match_clock_mode ?? row.clockMode) || 'fixed',
    conclusionRule: normalizeText(row.match_conclusion_rule ?? row.conclusionRule) || 'normal_time',
    ...(Array.isArray(row.eventParticipants) ? { eventParticipants: row.eventParticipants } : {}),
    ...(Array.isArray(row.substitutionParticipants) ? { substitutionParticipants: row.substitutionParticipants } : {}),
    confirmedTeam: Array.isArray(row.selected_player_names ?? row.selectedPlayerNames)
      ? (row.selected_player_names ?? row.selectedPlayerNames).map(normalizePersonName).filter(Boolean)
      : [],
    currentMatchPhase: normalizeText(row.current_match_phase ?? row.currentMatchPhase) || 'pre_match',
    events: Array.isArray(row.events) ? row.events.map(normalizeParentMatchEvent) : match.events,
    formationPlans,
    formationPlan: formationPlans[0] || null,
    formationPlanError: normalizeText(row.formationPlanError),
    homeShootoutScore: Number(row.home_shootout_score ?? row.homeShootoutScore ?? 0),
    awayShootoutScore: Number(row.away_shootout_score ?? row.awayShootoutScore ?? 0),
    shootoutWinner: normalizeText(row.shootout_winner ?? row.shootoutWinner),
    matchDurationMinutes: Number(row.match_duration_minutes ?? row.matchDurationMinutes ?? 90),
    shootoutEvents: Array.isArray(row.shootout_events ?? row.shootoutEvents)
      ? (row.shootout_events ?? row.shootoutEvents).map((kick) => ({
          createdAt: kick.created_at ?? kick.createdAt ?? '',
          id: kick.id ?? '',
          kickNumber: Number(kick.kick_number ?? kick.kickNumber ?? 0),
          outcome: normalizeText(kick.outcome),
          playerName: normalizePersonName(kick.player_name ?? kick.playerName),
          teamSide: normalizeText(kick.team_side ?? kick.teamSide),
          eventStatus: normalizeText(kick.event_status ?? kick.eventStatus) || 'active',
          homeShootoutScore: Number(kick.home_shootout_score ?? kick.homeShootoutScore ?? 0),
          awayShootoutScore: Number(kick.away_shootout_score ?? kick.awayShootoutScore ?? 0),
          voidedAt: kick.voided_at ?? kick.voidedAt ?? '',
        }))
      : [],
    timerElapsedSeconds: Number(row.timer_elapsed_seconds ?? row.timerElapsedSeconds ?? 0),
    timerPausedAt: row.timer_paused_at ?? row.timerPausedAt ?? '',
    timerStartedAt: row.timer_started_at ?? row.timerStartedAt ?? '',
    timerStatus: normalizeText(row.timer_status ?? row.timerStatus) || 'not_started',
  }
}

export async function getParentPortalMatchDays(user, adultWorkspace) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) {
    return (await readAdultPlayerWorkspaceSection(user, adultWorkspace, 'matches')).map(row => normalizeParentMatchDay({ ...row, is_scorer: false, isScorer: false }))
  }
  const [baseResult, extendedResult, teamResult, scorerResult, shirtResult, reviewResult, transportResult, formationPlanResult] = await Promise.all([
    supabase.rpc('get_parent_portal_match_days', { parent_link_id_value: link.id }),
    supabase.rpc('get_parent_portal_match_day_extended_state', { parent_link_id_value: link.id }),
    supabase.rpc('get_parent_portal_confirmed_teams', { parent_link_id_value: link.id }),
    supabase.rpc('get_parent_scorer_game_mode_match_ids', { parent_link_id_value: link.id }),
    supabase.rpc('get_parent_portal_match_shirt_choices', { parent_link_id_value: link.id }),
    supabase.rpc('get_parent_match_day_review_requests', { parent_link_id_value: link.id }),
    link.linkType === 'parent' ? supabase.rpc('get_parent_portal_match_squad_transport', { parent_link_id_value: link.id }) : Promise.resolve({ data: [] }),
    Promise.resolve({ data: [], error: null }),
  ])
  for (const result of [baseResult, extendedResult, teamResult, scorerResult, shirtResult, reviewResult, transportResult]) {
    if (result.error) throw result.error
  }
  const extendedById = new Map((extendedResult.data || []).map((row) => [String(row.match_day_id ?? row.matchDayId), row]))
  const teamById = new Map((teamResult.data || []).map((row) => [String(row.match_day_id ?? row.matchDayId), row.selected_player_names ?? row.selectedPlayerNames ?? []]))
  const transportById = new Map((transportResult.data || []).map(row => [String(row.match_day_id), row.squad_players || []]))
  const reviewById = new Map((reviewResult.data || []).map((row) => [String(row.match_day_id), row.scorer_review_requested_at]))
  const scorerIds = new Set((scorerResult.data || []).map((row) => String(row.match_day_id ?? row.matchDayId)))
  const shirtsById = new Map((shirtResult.data || []).map((row) => [String(row.match_day_id ?? row.matchDayId), row.shirt_choice ?? row.shirtChoice]))
  const formationPlansByMatchId = new Map()
  for (const row of (formationPlanResult.error ? [] : (formationPlanResult.data || []))) {
    const plan = normalizeParentMatchFormationPlan(row)
    if (!plan) continue
    const matchId = String(row.match_day_id ?? row.matchDayId ?? '')
    const plans = formationPlansByMatchId.get(matchId) || []
    plans.push(plan)
    formationPlansByMatchId.set(matchId, plans)
  }
  const formationPlanError = formationPlanResult.error ? 'The match plan could not be refreshed. Try again later.' : ''
  const participantsById = new Map()
  const substitutionsById = new Map()
  const identitiesById = new Map()
  await Promise.all([...scorerIds].map(async matchId => {
    const base = (baseResult.data || []).find(row => String(row.id) === matchId)
    if (!base || reviewById.get(matchId)) return
    const match = normalizeParentMatchDay(base)
    const roster = await supabase.rpc('get_match_day_event_participants', { match_day_id_value: matchId, parent_link_id_value: link.id })
    if (roster.error) throw roster.error
    participantsById.set(matchId, normalizeMatchDayParticipantRoster(roster.data, match))
    substitutionsById.set(matchId, normalizeMatchDayParticipantRoster(roster.data, match, 'substitutionPlayers'))
    identitiesById.set(matchId, roster.data)
  }))
  return (baseResult.data || []).map((row) => {
    const extended = extendedById.get(String(row.id)) || {}
    const eventContext = new Map((extended.event_contexts ?? extended.eventContexts ?? []).map((event) => [String(event.id), event]))
    return withParentMatchReportBranding(normalizeParentMatchDay({
      ...row,
      ...extended,
      club_name: String(extended.club_name ?? extended.clubName ?? row.club_name ?? row.clubName ?? '').trim(),
      events: (identitiesById.has(String(row.id)) ? mergeMatchDayParticipantEventIdentities(row.events || [], identitiesById.get(String(row.id)), normalizeParentMatchDay(row)) : row.events || []).map((event) => ({ ...event, ...(eventContext.get(String(event.id)) || {}) })),
      is_scorer: scorerIds.has(String(row.id)),
      scorer_review_requested_at: reviewById.get(String(row.id)) || '',
      shirt_choice: shirtsById.get(String(row.id)),
      ...(participantsById.has(String(row.id)) ? { eventParticipants: participantsById.get(String(row.id)) } : {}),
      ...(substitutionsById.has(String(row.id)) ? { substitutionParticipants: substitutionsById.get(String(row.id)) } : {}),
      selected_player_names: teamById.get(String(row.id)) || [],
      squad_transport: transportById.get(String(row.id)) || [],
      formationPlans: formationPlansByMatchId.get(String(row.id)) || [],
      formationPlanError,
    }), link)
  })
}

export async function getParentPortalMatchDayPlayers(user, adultWorkspace) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) {
    return (await readAdultPlayerWorkspaceSection(user, adultWorkspace, 'players'))
  }
  const { data, error } = await supabase.rpc('get_parent_portal_match_day_players', { parent_link_id_value: link.id })
  if (error) throw error
  return (data || []).map((row) => ({
    id: row.id ?? '',
    playerName: normalizePersonName(row.player_name ?? row.playerName),
    shirtNumber: normalizeText(row.shirt_number ?? row.shirtNumber),
    status: normalizeText(row.status) || 'active',
  }))
}

export async function getParentInvitations(user) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) {
    const invitations = await getOwnAdultPlayerInvitations(supabase)
    return prepareParentInvitations(invitations.map(invitation => ({
      ...invitation,
      adultPlayerLinkId: link.id,
      childId: link.playerId,
      childName: link.playerName,
      canChangeResponse: invitation.canRespond && invitation.responseState !== 'awaiting_response',
      isPending: invitation.canRespond && invitation.responseState === 'awaiting_response',
      sourceEventType: invitation.eventType === 'match_day' ? 'match_day' : 'calendar_event',
    })))
  }
  const [invitationResult, shirtResult, transportResult, sessionResult, calendarInviteResult] = await Promise.all([
    supabase.rpc('get_parent_portal_invitation_summary', { parent_link_id_value: link.id }),
    supabase.rpc('get_parent_portal_match_shirt_choices', { parent_link_id_value: link.id }),
    supabase.rpc('get_parent_portal_match_transport_states_v2', { parent_link_id_value: link.id }),
    supabase.rpc('get_parent_portal_invited_sessions', { parent_link_id_value: link.id }),
    supabase.rpc('get_parent_portal_invited_calendar_events', { parent_link_id_value: link.id }),
  ])
  if (invitationResult.error) throw invitationResult.error
  if (shirtResult.error) throw shirtResult.error
  if (transportResult.error) throw transportResult.error
  if (sessionResult.error) throw sessionResult.error
  if (calendarInviteResult.error) throw calendarInviteResult.error
  const shirtsById = new Map((shirtResult.data || []).map((row) => [String(row.match_day_id ?? row.matchDayId), row.shirt_choice ?? row.shirtChoice]))
  const transportByRequestId = new Map((transportResult.data || []).map((row) => [String(row.request_id ?? row.requestId), row]))
  const calendarInvites = calendarInviteResult.data || []
  const invitationRows = excludeStaleParentTrainingRequests(excludeDeletedParentOccurrences(invitationResult.data || [], calendarInvites), calendarInvites)
  const occurrences = expandCancelledParentSeries((calendarInviteResult.data || []).filter(event => event.cancelled_at && event.cancellation_reason != null).map(event => ({
    ...event, startsAt: event.starts_at, endsAt: event.ends_at, cancelledAt: event.cancelled_at,
    recurrenceFrequency: event.recurrence_frequency, recurrenceUntil: event.recurrence_until,
  })))
  for (const event of occurrences) {
    if (!event.occurrenceKey || invitationRows.some(row => row.event_id === event.id && String(row.event_start).slice(0, 10) === event.occurrenceKey)) continue
    const related = invitationRows.find(row => row.event_id === event.id) || {}
    invitationRows.push({ ...related, invitation_id: `cancelled:${event.id}:${event.occurrenceKey}`, invitation_type: 'calendar_attendance', source_event_type: 'calendar_event', event_id: event.id, event_title: event.title, event_type: event.event_type, event_start: event.startsAt, event_end: event.endsAt, event_location: event.location, parent_link_id: link.id, invitation_state: 'cancelled', cancellation_reason: event.cancellation_reason, is_pending: false, can_respond: false, can_change_response: false })
  }
  const cancellationsApplied = applyParentInvitationCancellations(invitationRows, calendarInviteResult.data || [], sessionResult.data || [])
  const invitations = prepareParentInvitations(cancellationsApplied.map((row) => ({
    ...row,
    ...(transportByRequestId.get(String(row.source_record_id ?? row.sourceRecordId)) || {}),
    shirt_choice: normalizeText(row.source_event_type ?? row.sourceEventType).toLowerCase() === 'match_day'
      ? shirtsById.get(String(row.event_id ?? row.eventId))
      : undefined,
  })))
  const preparations = await prepareAttendanceChoices(invitations.map(invitation => {
    if (!isParentInvitationActionable(invitation) || !['match_attendance', 'training_attendance'].includes(invitation.invitationType)) return null
    return { route: invitation.invitationType === 'match_attendance' ? 'parent_match' : 'parent_training',
      target: invitation.invitationType === 'match_attendance'
        ? { parentLinkId: link.id, requestId: invitation.sourceRecordId }
        : { parentLinkId: link.id, requestPlayerId: invitation.sourceRecordId } }
  }))
  return invitations.map((invitation, index) => ({ ...invitation, attendancePreparation: preparations[index] }))
}

export async function setParentMatchTransport(user, invitation, mode, seatsOffered = 0) {
  const link = requireSelectedLink(user)
  if (link.linkType !== 'parent' || invitation?.parentLinkId !== link.id || invitation?.childId !== link.playerId) throw new Error('Choose the Parent account linked to this invitation.')
  if (invitation?.invitationType !== 'match_attendance' || !invitation?.sourceRecordId) {
    throw new Error('Choose a Match attendance request before changing carpool.')
  }
  const { data, error } = await supabase.rpc('set_parent_portal_match_transport', {
    parent_link_id_value: link.id,
    request_id_value: invitation.sourceRecordId,
    transport_mode_value: normalizeText(mode),
    transport_seats_offered_value: Math.max(0, Math.min(8, Number(seatsOffered || 0))),
  })
  if (error) throw error
  return data
}

export async function respondToParentInvitation(user, invitation, responseState) {
  const link = requireSelectedLink(user)
  const response = normalizeText(responseState).toLowerCase()
  if (!invitation?.sourceRecordId) throw new Error('This invitation could not be opened.')
  if (!isParentInvitationActionable(invitation)) throw new Error('This invitation is no longer available for response.')
  if (isAdultPlayerLink(link)) {
    if (invitation.adultPlayerLinkId !== link.id || invitation.childId !== link.playerId) throw new Error('Choose your Player account to answer this invitation.')
    return respondToOwnAdultPlayerInvitation(supabase, { invitation, responseState: response })
  }
  if (invitation.invitationType === 'match_attendance' && (link.linkType !== 'parent' || invitation.parentLinkId !== link.id || invitation.childId !== link.playerId)) throw new Error('Choose the Parent account linked to this invitation.')
  if (invitation.invitationType === 'training_attendance') {
    const previousResponse = normalizeText(invitation.responseState).toLowerCase()
    const { data, error } = await supabase.rpc('respond_parent_portal_training_invitation', {
      parent_link_id_value: link.id,
      request_player_id_value: invitation.sourceRecordId,
      response_value: response,
    })
    if (error) throw error
    if (data?.changed !== false && previousResponse !== response && data?.respondedAt) {
      await sendCoachTrainingAvailabilityResponsePushSafely({
        parentLinkId: link.id,
        requestPlayerId: invitation.sourceRecordId,
        respondedAt: data.respondedAt,
      })
    }
    return data
  }
  if (['match_attendance', 'match_role'].includes(invitation.invitationType)) {
    const { data, error } = await supabase.rpc('respond_parent_portal_match_day_invitation', {
      parent_link_id_value: link.id,
      request_id_value: invitation.sourceRecordId,
      response_kind_value: invitation.invitationType === 'match_role' ? 'role' : 'attendance',
      role_type_value: invitation.invitationType === 'match_role' ? invitation.roleType : null,
      response_value: response,
    })
    if (error) throw error
    return data
  }
  throw new Error('This invitation does not require a response.')
}

export async function getParentResources(user, adultWorkspace) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) {
    return (await readAdultPlayerWorkspaceSection(user, adultWorkspace, 'resources')).map(normalizeParentResource)
  }
  const { data, error } = await supabase.rpc('get_parent_portal_player_resources', { parent_link_id_value: link.id })
  if (error) throw error
  return (data || []).map(normalizeParentResource)
}

export async function getLinkedParentPlayerStats(link) {
  if (isAdultPlayerLink(link)) {
    const result = await requestAdultPlayerWorkspace('stats', { expectedLinkId: link.id })
    return result.stats
  }
  if (link?.linkType !== 'parent' || !link.id) throw new Error('Choose a player linked to your parent account.')
  const accessToken = await getAccessToken()
  if (!accessToken) throw new Error('Sign in again to view player stats.')
  const { ok, result } = await fetchJsonWithTimeout(joinApiPath(getMobileRuntimeConfig('parent').apiBaseUrl, '/.netlify/functions/fans'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'parent_stats', parentLinkId: link.id }),
  })
  if (!ok || !result?.stats) throw new Error(result?.message || 'Player stats could not be loaded.')
  return result.stats
}

export async function getParentNotificationInbox(user, adultWorkspace) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) {
    const capabilities = adultWorkspace?.capabilities || link.capabilities || {}
    return loadAdultPlayerInbox(user.id, link.id, capabilities)
  }
  const config = getMobileRuntimeConfig('parent')
  const accessToken = await getAccessToken()
  if (!accessToken) throw new Error('Sign in again before opening notifications.')
  const { ok, response, result } = await fetchJsonWithTimeout(joinApiPath(config.apiBaseUrl, `/.netlify/functions/parent-mobile-notifications?parentLinkId=${encodeURIComponent(link.id)}`), {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!ok || result.success === false) throw parentApiError(response, result, 'Notifications could not be loaded.')
  return Array.isArray(result.notifications) ? result.notifications : []
}

export async function getParentChildNotificationBadges(user) {
  const link = requireSelectedLink(user)
  const config = getMobileRuntimeConfig('parent')
  const accessToken = await getAccessToken()
  if (!accessToken) throw new Error('Sign in again before opening notifications.')
  const { ok, result } = await fetchJsonWithTimeout(joinApiPath(config.apiBaseUrl,
    `/.netlify/functions/parent-mobile-notifications?parentLinkId=${encodeURIComponent(link.id)}&summary=children`), {
    method: 'GET', headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!ok || result.success === false) throw new Error(result.message || 'Notification counts could not be loaded.')
  return result.unreadByParentLink || {}
}

export async function markParentNotificationRead(user, notificationIds = [], action = 'read') {
  const link = requireSelectedLink(user)
  const ids = [...new Set((Array.isArray(notificationIds) ? notificationIds : [notificationIds]).map(normalizeText).filter(Boolean))]
  if (isAdultPlayerLink(link)) return updateAdultPlayerInbox(user.id, link.id, ids, action)
  const config = getMobileRuntimeConfig('parent')
  const accessToken = await getAccessToken()
  if (!accessToken) throw new Error('Sign in again before opening notifications.')
  const { ok, result } = await fetchJsonWithTimeout(joinApiPath(config.apiBaseUrl, '/.netlify/functions/parent-mobile-notifications'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ notificationIds: ids, parentLinkId: link.id, action }),
  })
  if (!ok || result.success === false) throw new Error(result.message || 'Notification state could not be saved.')
  return result
}

function getParentApiPaths(config) {
  if (config.supabaseEnvironment === 'production') {
    return {
      development: '/api/parent-development/history',
      resource: '/api/parent-resources/access',
    }
  }
  return {
    development: '/api/mobile-test/parent-development',
    resource: '/api/mobile-test/parent-resource',
  }
}

function parentApiError(response, result, fallback) {
  const error = new Error(result?.message || result?.error || fallback)
  error.status = response?.status
  if (result?.code) error.code = result.code
  return error
}

async function callParentApi(path, body) {
  const config = getMobileRuntimeConfig('parent')
  const accessToken = await getAccessToken()
  if (!accessToken) throw new Error('Sign in again before continuing.')
  const { ok, response, result } = await fetchJsonWithTimeout(joinApiPath(config.apiBaseUrl, path), {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!ok) throw parentApiError(response, result, 'The Parent service could not complete this request.')
  return result
}

function calendarFeedStorageKey(userId, linkId) {
  return `parent-calendar-feed-${userId}-${linkId}`
}

export async function getStoredParentCalendarFeedUrl(user, link) {
  if (!user?.id || !link?.id) return ''
  return (await SecureStore.getItemAsync(calendarFeedStorageKey(user.id, link.id))) || ''
}

export async function changeParentCalendarFeed(user, link, action) {
  if (!user?.id || !link?.id || user.isOfflineProfile) throw new Error('Connect and choose a linked player first.')
  if (!user.parentPortalLinks?.some((candidate) => candidate.id === link.id)) throw new Error('Choose a linked player first.')
  const token = await getAccessToken()
  if (!token) throw new Error('Sign in again before continuing.')
  const config = getMobileRuntimeConfig('parent')
  const feedPath = `/.netlify/functions/parent-calendar-feed?parentLinkId=${encodeURIComponent(link.id)}`
  const key = calendarFeedStorageKey(user.id, link.id)
  const previousUrl = await SecureStore.getItemAsync(key)
  const previousToken = previousUrl ? getCalendarSubscriptionToken(previousUrl) : ''
  const { ok, result } = await fetchJsonWithTimeout(joinApiPath(config.apiBaseUrl, feedPath), {
    method: action === 'revoke' ? 'DELETE' : 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ parentLinkId: link.id, subscriptionVersion: 2, previousToken }),
  })
  if (!ok || result?.success === false) throw new Error(result?.message || result?.error || 'Calendar subscription could not be changed.')
  if (action === 'revoke') {
    await SecureStore.deleteItemAsync(key)
    return ''
  }
  if (!/^https:\/\//i.test(result?.url || '')) throw new Error('Calendar subscription link was not returned.')
  await SecureStore.setItemAsync(key, result.url)
  return result.url
}

export async function getParentDevelopmentHistory(user, adultWorkspace) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) {
    return (await readAdultPlayerWorkspaceSection(user, adultWorkspace, 'development'))
  }
  const config = getMobileRuntimeConfig('parent')
  const result = await callParentApi(getParentApiPaths(config).development, { action: 'list', parentLinkId: link.id })
  return Array.isArray(result.reports) ? result.reports : []
}

export async function getParentCalendarEventResources(user, adultWorkspace) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) {
    return readAdultPlayerWorkspaceSection(user, adultWorkspace, 'calendarResources')
  }
  const config = getMobileRuntimeConfig('parent')
  const result = await callParentApi(getParentApiPaths(config).resource, {
    action: 'list_calendar_event_resources',
    parentLinkId: link.id,
  })

  return (Array.isArray(result.resources) ? result.resources : []).map((resource) => ({
    category: normalizeText(resource.category) || 'general',
    eventId: normalizeText(resource.eventId ?? resource.event_id),
    sourceType: normalizeText(resource.sourceType ?? resource.source_type) || 'calendar_event',
    fileSizeBytes: Math.max(0, Number(resource.fileSizeBytes ?? resource.file_size_bytes ?? 0)),
    id: normalizeText(resource.id ?? resource.resourceId ?? resource.resource_id),
    originalFilename: normalizeText(resource.originalFilename ?? resource.original_filename),
    occurrenceDate: normalizeText(resource.occurrenceDate ?? resource.occurrence_date),
    resourceType: normalizeText(resource.resourceType ?? resource.resource_type) || 'file',
    title: normalizeText(resource.title) || normalizeText(resource.originalFilename ?? resource.original_filename) || 'Event attachment',
  })).filter((resource) => resource.id && resource.eventId && resource.occurrenceDate)
}

export async function getParentCalendarEventDetails(user, adultWorkspace) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) {
    return readAdultPlayerWorkspaceSection(user, adultWorkspace, 'calendarDetails')
  }
  const { data, error } = await supabase.rpc('get_parent_portal_calendar_event_details_v2', {
    parent_link_id_value: link.id,
  })

  if (error) throw error

  return (Array.isArray(data) ? data : []).map((event) => ({
    id: normalizeText(event.id),
    notes: normalizeText(event.notes),
    notesPinned: event.notes_pinned === true,
  })).filter((event) => event.id)
}

function safeFilename(value, fallback) {
  return normalizeText(value).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-') || fallback
}

async function downloadAndShareParentFile({ fileName, mimeType, path }) {
  const config = getMobileRuntimeConfig('parent')
  const accessToken = await getAccessToken()
  if (!accessToken) throw new Error('Sign in again before opening this file.')
  const localUri = `${FileSystem.cacheDirectory}${safeFilename(fileName, `parent-file-${Date.now()}`)}`
  const remoteUrl = /^https:\/\//i.test(path) ? path : joinApiPath(config.apiBaseUrl, path)
  const result = await FileSystem.downloadAsync(remoteUrl, localUri, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (result.status < 200 || result.status >= 300) throw new Error('This file could not be downloaded.')
  try {
    if (!await Sharing.isAvailableAsync()) throw new Error('File sharing is not available on this device.')
    await Sharing.shareAsync(result.uri, { dialogTitle: 'Open Parent file', mimeType })
  } finally {
    await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(() => {})
  }
}

export async function openParentDevelopmentReport(user, reportId) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) {
    const result = await requestAdultPlayerWorkspace('openReport', { userId: user.id, expectedLinkId: link.id, reportId })
    if (!/^https:\/\//i.test(result.accessUrl || '')) throw new Error('This report could not be opened safely.')
    return { externalUrl: result.accessUrl }
  }
  const config = getMobileRuntimeConfig('parent')
  const developmentPath = getParentApiPaths(config).development
  await downloadAndShareParentFile({
    fileName: `development-report-${reportId}.pdf`,
    mimeType: 'application/pdf',
    path: `${developmentPath}?parentLinkId=${encodeURIComponent(link.id)}&reportId=${encodeURIComponent(reportId)}`,
  })
  return { shared: true }
}

export async function openParentResource(user, resourceId, { calendarEventId = '', calendarOccurrenceDate = '', calendarSourceType = 'calendar_event' } = {}) {
  const link = requireSelectedLink(user)
  const config = getMobileRuntimeConfig('parent')
  if (isAdultPlayerLink(link)) {
    const result = await requestAdultPlayerWorkspace('openResource', { userId: user.id, expectedLinkId: link.id, resourceId, calendarEventId, calendarOccurrenceDate, calendarSourceType })
    if (!/^https:\/\//i.test(result.accessUrl || '')) throw new Error('This resource could not be opened safely.')
    return { externalUrl: result.accessUrl }
  }
  const resourcePath = getParentApiPaths(config).resource
  const result = await callParentApi(resourcePath, {
    calendarEventId: normalizeText(calendarEventId) || undefined,
    calendarSourceType: normalizeText(calendarSourceType) || 'calendar_event',
    calendarOccurrenceDate: normalizeText(calendarOccurrenceDate) || undefined,
    parentLinkId: link.id,
    resourceId,
  })
  if (result.accessType === 'formation_board') throw new Error('This resource is not available. Ask your Coach to share a PDF.')
  if (result.accessType === 'external_link') return { externalUrl: normalizeText(result.accessUrl) }
  if (config.supabaseEnvironment === 'production') {
    const accessUrl = normalizeText(result.accessUrl)
    if (!/^https:\/\//i.test(accessUrl)) throw new Error('This resource could not be opened safely.')
    return { externalUrl: accessUrl }
  }
  await downloadAndShareParentFile({
    fileName: result.fileName || `resource-${resourceId}`,
    mimeType: result.mimeType || 'application/octet-stream',
    path: `${resourcePath}?parentLinkId=${encodeURIComponent(link.id)}&resourceId=${encodeURIComponent(resourceId)}`,
  })
  return { shared: true }
}

export async function getParentChatRooms(user, childOnly = true) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) {
    await adultPlayerChatRpc('prepare_own_adult_player_chat')
    const rows = await adultPlayerChatRpc('get_own_adult_player_chat_rooms')
    return (rows || []).map(normalizeParentChatRoom)
  }
  const roomArgs = {
    child_only_value: Boolean(childOnly),
    parent_link_id_value: link.id,
  }
  const { data, error } = await supabase.rpc('get_parent_portal_chat_rooms_with_preferences', roomArgs)
  if (error) throw error
  return (data || []).map(normalizeParentChatRoom)
}

export async function setParentChatRoomNotifications(user, roomId, notificationsMuted, childOnly = true) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) {
    return Boolean(await adultPlayerChatRpc('set_own_adult_player_chat_notification_preference', {
      target_room_id: roomId,
      notifications_muted_value: notificationsMuted === true,
    }))
  }
  const { data, error } = await supabase.rpc('set_parent_portal_chat_room_notifications', {
    child_only_value: Boolean(childOnly),
    notifications_muted_value: notificationsMuted === true,
    parent_link_id_value: link.id,
    target_room_id: roomId,
  })
  if (error) throw error
  return Boolean(data)
}

export async function getParentChatMessages(user, roomId, childOnly = true) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) {
    const rows = await adultPlayerChatRpc('get_own_adult_player_chat_messages', { target_room_id: roomId })
    return (rows || []).map(row => normalizeParentChatMessage(row, user))
  }
  let lastError
  for (const delayMs of PARENT_CHAT_LOAD_RETRY_DELAYS_MS) {
    await waitForChatRetry(delayMs)
    const { data, error } = await supabase.rpc('get_parent_portal_chat_messages', {
      child_only_value: Boolean(childOnly),
      parent_link_id_value: link.id,
      target_room_id: roomId,
    })
    if (!error) return (data || []).map((row) => normalizeParentChatMessage(row, user))
    lastError = error
    if (!isTransientChatError(error)) break
  }
  throw lastError
}

export function subscribeToParentChatRoom(user, roomId, options = {}) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) {
    if (!roomId || typeof options.onChange !== 'function') return () => {}
    const refresh = setInterval(() => { void Promise.resolve(options.onChange()).catch(() => {}) }, 6000)
    return () => clearInterval(refresh)
  }
  return subscribeToMobileChatRoom({
    kind: 'parent',
    onChange: options.onChange,
    onStatusChange: options.onStatusChange,
    roomId,
  })
}

export async function getParentChatHistory(user, childOnly = true) {
  const rooms = await getParentChatRooms(user, childOnly)
  const results = await Promise.all(rooms.map(async (room) => {
    const messages = await getParentChatMessages(user, room.id, childOnly)
    return messages.map((message) => ({ ...message, roomId: room.id }))
  }))
  return results.flat()
}

export async function sendParentChatMessage(user, roomId, body, childOnly = true, clientRequestId = '') {
  const link = requireSelectedLink(user)
  const normalizedBody = normalizeText(body)
  if (!roomId || !normalizedBody) throw new Error('Choose a Chat room and add a message before sending.')
  if (normalizedBody.length > 2000) throw new Error('Chat messages must be 2000 characters or fewer.')
  const requestId = createRequestId(clientRequestId)
  if (isAdultPlayerLink(link)) {
    const receipt = await adultPlayerChatRpc('send_own_adult_player_chat_message', {
      target_room_id: roomId,
      body_value: normalizedBody,
      client_request_id_value: requestId,
    })
    wakeParentChatNotifications()
    return receipt
  }
  let lastError
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { data, error } = await supabase.rpc('send_parent_portal_chat_message', {
      body_value: normalizedBody,
      child_only_value: Boolean(childOnly),
      parent_link_id_value: link.id,
      request_id_value: requestId,
      target_room_id: roomId,
    })
    if (!error) {
      wakeParentChatNotifications()
      return data
    }
    lastError = error
    if (!isTransientChatError(error) || attempt === 1) break
  }
  throw lastError
}

export async function markParentChatRoomRead(user, roomId, childOnly = true) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) return adultPlayerChatRpc('mark_own_adult_player_chat_room_read', { target_room_id: roomId })
  const { data, error } = await supabase.rpc('mark_parent_portal_chat_room_read', {
    child_only_value: Boolean(childOnly),
    parent_link_id_value: link.id,
    target_room_id: roomId,
  })
  if (error) throw error
  return data
}

export async function deleteParentChatMessage(user, messageId, childOnly = true) {
  const link = requireSelectedLink(user)
  if (isAdultPlayerLink(link)) return adultPlayerChatRpc('delete_own_adult_player_chat_message', { target_message_id: messageId })
  const { error } = await supabase.rpc('delete_parent_portal_chat_message', {
    child_only_value: Boolean(childOnly),
    parent_link_id_value: link.id,
    target_message_id: messageId,
  })
  if (error) throw error
}

export async function expressParentScorerInterest(user, matchDayId, message = '') {
  const link = requireSelectedLink(user)
  const { data, error } = await supabase.rpc('express_match_day_scorer_interest', {
    match_day_id_value: matchDayId,
    message_value: normalizeText(message),
    parent_link_id_value: link.id,
  })
  if (error) throw error
  return data
}

async function scorerRpc(name, args) {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  return data
}

export async function applyParentScorerCommand(user, command, baseMatch) {
  const link = requireSelectedLink(user)
  if (!baseMatch || baseMatch.id !== command.matchId || baseMatch.clubId !== link.clubId || baseMatch.teamId !== link.teamId) {
    throw new Error('This saved match is outside your current Parent access.')
  }
  const result = await scorerRpc(command.payload?.participantRosterVersion === 1 ? 'apply_parent_match_day_command_v2' : 'apply_parent_match_day_command', {
    command_id_value: command.id,
    match_day_id_value: command.matchId,
    parent_link_id_value: link.id,
    kind_value: command.kind,
    payload_value: command.payload,
    captured_at_value: command.capturedAt,
    expected_updated_at_value: command.expectedUpdatedAt,
    previous_command_id_value: command.previousCommandId,
  })
  const config = getMobileRuntimeConfig('parent')
  const accessToken = await getAccessToken().catch(() => '')
  if (config.apiBaseUrl && accessToken) {
    void fetchJsonWithTimeout(joinApiPath(config.apiBaseUrl, '.netlify/functions/send-parent-scorer-command-notification'), {
      method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ commandId: command.id }),
    }).catch(() => {})
  }
  const merged = mergeParentScorerAcknowledgement(baseMatch, command, result)
  const match = normalizeParentMatchDay({ ...merged,
    isScorer: command.kind === 'request-review' ? false : baseMatch.isScorer,
    scorerReviewRequestedAt: result.scorerReviewRequestedAt || baseMatch.scorerReviewRequestedAt,
    shootoutEvents: result.shootoutEvents || baseMatch.shootoutEvents,
  })
  return { match }
}

export async function sendParentScorerMatchDayPush(user, matchDayId, type, eventId = '') {
  const link = requireSelectedLink(user)
  const config = getMobileRuntimeConfig('parent')
  const accessToken = await getAccessToken()
  if (!config.apiBaseUrl || !accessToken) return null

  const url = joinApiPath(config.apiBaseUrl, '.netlify/functions/send-match-day-push')
  const options = {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: normalizeText(eventId), matchDayId, parentLinkId: link.id, type: normalizeText(type) }),
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetchJsonWithTimeout(url, options)
      if (response.ok && response.result?.success !== false) return response.result
    } catch {
      if (attempt === 1) return null
    }
  }
  return null
}

export function requestParentScorerReview(user, matchId) {
  const link = requireSelectedLink(user)
  return scorerRpc('request_parent_match_day_review', { match_day_id_value: matchId, parent_link_id_value: link.id })
}

export function startParentScorerMatch(matchId) {
  return scorerRpc('start_match_day', { match_day_id_value: matchId })
}

export function setParentScorerTimer(matchId, action) {
  return scorerRpc('set_match_day_timer_state', { action_value: action, match_day_id_value: matchId })
}

export function setParentScorerExtendedState(matchId, action) {
  return scorerRpc('set_match_day_extended_state', { action_value: action, match_day_id_value: matchId })
}

export async function updateParentScorerScore(user, matchId, homeScore, awayScore, reason = '') {
  const link = requireSelectedLink(user)
  return scorerRpc('record_match_day_score_correction_v2', {
    away_score_value: Math.max(0, Number(awayScore || 0)),
    home_score_value: Math.max(0, Number(homeScore || 0)),
    match_day_id_value: matchId,
    notes_value: normalizeText(reason) || 'Score corrected by parent scorer',
    parent_link_id_value: link.id,
    request_id_value: createRequestId(),
  })
}

export async function addParentScorerEvent(user, matchId, input = {}) {
  const link = requireSelectedLink(user)
  const event = validateScorerMatchEvent(input)
  return scorerRpc('record_match_day_scorer_event_v1', {
    match_day_id_value: matchId, parent_link_id_value: link.id,
    event_type_value: event.eventType, team_side_value: event.teamSide === 'opponent' ? 'opponent' : 'club',
    minute_value: event.minute, stoppage_minute_value: event.stoppageMinute,
    player_name_value: event.playerName, player_shirt_number_value: normalizeText(event.playerShirtNumber),
    player_on_name_value: event.playerOnName, player_on_shirt_number_value: normalizeText(event.playerOnShirtNumber),
    notes_value: normalizeText(event.notes), request_id_value: createRequestId(event.requestId),
  })
}

export async function addParentScorerGoal(user, matchId, goal = {}) {
  const link = requireSelectedLink(user)
  return scorerRpc('record_match_day_goal_v3', {
    assist_name_value: normalizeText(goal.assistName),
    assist_shirt_number_value: normalizeText(goal.assistShirtNumber),
    is_penalty_goal_value: goal.isPenaltyGoal === true,
    is_own_goal_value: goal.isOwnGoal === true,
    stoppage_minute_value: goal.stoppageMinute ? Number(goal.stoppageMinute) : null,
    match_day_id_value: matchId,
    minute_value: goal.minute === '' || goal.minute == null ? null : Number(goal.minute),
    notes_value: normalizeText(goal.notes),
    parent_link_id_value: link.id,
    request_id_value: createRequestId(),
    scorer_name_value: normalizeText(goal.scorerName),
    scorer_shirt_number_value: normalizeText(goal.scorerShirtNumber),
    team_side_value: goal.teamSide === 'opponent' ? 'opponent' : 'club',
  })
}

export async function correctParentScorerGoal(user, match, event, goal = {}, reason = '') {
  const link = requireSelectedLink(user)
  return scorerRpc('correct_match_day_goal_v3', {
    scorer_player_id_value: normalizeText(goal.scorerPlayerId) || null,
    assist_player_id_value: goal.isOwnGoal ? null : normalizeText(goal.assistPlayerId) || null,
    is_own_goal_value: goal.isOwnGoal ?? event.isOwnGoal ?? false,
    stoppage_minute_value: goal.stoppageMinute === '' ? null : Number(goal.stoppageMinute ?? event.stoppageMinute) || null,
    assist_name_value: normalizeText(goal.assistName ?? event.assistName),
    assist_shirt_number_value: normalizeText(goal.assistShirtNumber ?? event.assistShirtNumber),
    correction_reason_value: normalizeText(reason),
    goal_event_id_value: event.id,
    match_day_id_value: match.id,
    minute_value: goal.minute === '' || goal.minute == null ? null : Number(goal.minute ?? event.minute),
    notes_value: normalizeText(goal.notes ?? event.notes),
    parent_link_id_value: link.id,
    scorer_name_value: normalizeText(goal.scorerName ?? event.scorerName),
    scorer_shirt_number_value: normalizeText(goal.scorerShirtNumber ?? event.scorerShirtNumber),
    team_side_value: (goal.teamSide ?? event.teamSide) === 'opponent' ? 'opponent' : 'club',
  })
}

export async function voidParentScorerGoal(user, matchId, eventId, reason = 'Corrected goal') {
  const link = requireSelectedLink(user)
  return scorerRpc('void_parent_match_day_goal', {
    goal_event_id_value: eventId,
    match_day_id_value: matchId,
    parent_link_id_value: link.id,
    reason_value: normalizeText(reason),
  })
}

export function recordParentScorerShootoutKick(matchId, kick = {}) {
  return scorerRpc('record_match_day_shootout_kick', {
    match_day_id_value: matchId,
    notes_value: normalizeText(kick.notes),
    outcome_value: kick.outcome === 'missed' ? 'missed' : 'scored',
    player_name_value: normalizeText(kick.playerName),
    team_side_value: kick.teamSide === 'opponent' ? 'opponent' : 'club',
  })
}

export function voidParentScorerShootoutKick(matchId, kickId, reason = 'Corrected shootout kick') {
  return scorerRpc('void_match_day_shootout_kick', {
    kick_id_value: kickId,
    match_day_id_value: matchId,
    reason_value: normalizeText(reason),
  })
}

export async function updateParentPassword(user, currentPassword, nextPassword) {
  const email = normalizeText(user?.email).toLowerCase()
  if (!email || !normalizeText(currentPassword) || normalizeText(nextPassword).length < 8) {
    throw new Error('Enter your current password and a new password of at least 8 characters.')
  }
  const { error: reauthError } = await supabase.auth.signInWithPassword({ email, password: currentPassword })
  if (reauthError) throw new Error('Your current password was not recognised.')
  const { error } = await supabase.auth.updateUser({ password: nextPassword })
  if (error) throw error
}

export async function updateParentDisplayName(displayName) {
  const nextDisplayName = normalizeText(displayName)
  if (!nextDisplayName) throw new Error('Enter the name you want shown in the app.')

  const { data, error } = await supabase.auth.updateUser({
    data: {
      display_name: nextDisplayName,
      name: nextDisplayName,
    },
  })
  if (error) throw error
  const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession()
  if (refreshError) throw refreshError
  return refreshed?.user || data?.user || null
}
