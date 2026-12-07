import { normalizeFormationBoardShirtKit } from '../formation-board-shirt.js'
import { validateMotmExpiryHours } from '../expiry-duration.js'
import { supabase } from '../supabase-client.js'
import { clearViewCaches, invalidateMemoryCacheByPrefix } from './cache-store.js'
import { blockDemoMutation } from './demo-guards.js'
import { createAuditLog } from './audit.js'
import { getEntryUserId, getEntryUserName } from './core-normalizers.js'
import { buildMatchDayParentVisibility } from '../matchday-parent-visibility.js'
import { assertValidMatchDayEventMinute } from '../matchday-event-minute.js'
import { validateMatchDayEventUndoInput } from '../matchday-event-undo.js'
import { isFinalMatchReportAvailable, validateFinalMatchReportNotes } from '../matchday-final-report.js'
import {
  normalizeRequiredDate,
  normalizeRequiredTime,
  validateFixtureDateTime,
} from '../calendar-datetime-integrity.js'
import {
  assertNewMatchHomeAway,
  assertMatchDayShirtChoice,
  assertValidMatchClockMode,
  assertValidMatchDurationMinutes,
  DEFAULT_MATCH_DURATION_MINUTES,
  MATCH_CLOCK_MODE_OPTIONS,
  MATCH_DAY_HOME_AWAY_OPTIONS,
  MATCH_DAY_SHIRT_CHOICE_OPTIONS,
  normalizeLegacyMatchHomeAway,
  normalizeMatchDayShirtChoice,
  normalizeMatchClockMode,
  normalizeMatchDurationMinutes,
} from '../matchday-model.js'
import { normalizeMatchDaySquadDecision } from '../matchday-squad-selection.js'
import {
  assertValidMatchDayFixtureType,
  normalizeMatchDayFixtureType,
} from '../matchday-fixture-type.js'
import {
  normalizeExtraTimeHalfMinutes,
  normalizeExtraTimePeriodCount,
  normalizeMatchDayConclusionRule,
} from '../matchday-extended-ops.js'
import { normalizeTeamNotificationDisplayName } from '../team-notification-display.js'
import { assertValidPitchType, normalizePitchType } from '../pitch-type.js'
export { sortMatchDayPresentation } from '../matchday-presentation.js'

export { getMatchDayDisplayName, getMatchDayDisplayParts, getMatchDayDisplayScore } from '../matchday-display.js'
export { buildMatchDayParentVisibility } from '../matchday-parent-visibility.js'

export const MATCH_DAY_STATUS_OPTIONS = [
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'scorer_request', label: 'Scorer request' },
  { value: 'live', label: 'Live' },
  { value: 'half_time', label: 'Half time' },
  { value: 'second_half', label: 'Second half' },
  { value: 'extra_time', label: 'Extra time' },
  { value: 'penalties', label: 'Penalties' },
  { value: 'full_time', label: 'Full time' },
  { value: 'postponed', label: 'Postponed' },
  { value: 'cancelled', label: 'Cancelled' },
]

export { MATCH_CLOCK_MODE_OPTIONS, MATCH_DAY_HOME_AWAY_OPTIONS, MATCH_DAY_SHIRT_CHOICE_OPTIONS }

export const MATCH_DAY_ARRIVAL_OPTIONS = [
  { value: '15', label: '15 mins before kick off' },
  { value: '30', label: '30 mins before kick off' },
  { value: '45', label: '45 mins before kick off' },
  { value: '60', label: '60 mins before kick off' },
  { value: 'custom', label: 'Custom arrival time' },
]

const MATCH_DAY_PARENT_AUDIENCES = ['none', 'involved_players', 'all_team_parents', 'all_club_parents']
const MATCH_DAY_EVENT_LOG_TYPES = new Set([
  'match_day_created',
  'match_day_updated',
  'player_selected',
  'player_deselected',
  'player_availability_changed',
  'player_squad_decision_changed',
  'match_role_assigned',
  'match_role_removed',
  'scorer_updated',
  'linesman_updated',
  'invite_prepared',
  'invite_queued',
  'note_updated',
  'yellow_card',
  'red_card',
  'substitution',
  'water_break',
  'previous_game_deleted',
])

const MATCH_DAY_STAFF_EVENT_TYPES = new Set([
  'yellow_card',
  'red_card',
  'substitution',
])
const MATCH_DAY_TIMER_ACTIONS = new Set(['start', 'pause', 'half_time', 'hydration', 'resume', 'full_time', 'conclude'])
const MATCH_DAY_TIMER_STATUSES = new Set(['not_started', 'running', 'paused', 'half_time', 'hydration', 'full_time'])
const MATCH_DAY_FIXTURE_TIMING_EDITABLE_STATUSES = new Set(['scheduled', 'scorer_request', 'postponed'])

function normalizeText(value) {
  return String(value ?? '').trim()
}

function createMatchDayRequestId(requestId = '') {
  const normalizedRequestId = normalizeText(requestId)

  if (normalizedRequestId) {
    return normalizedRequestId
  }

  if (typeof globalThis.crypto?.randomUUID !== 'function') {
    throw new Error('This browser cannot create a safe Match Day request id. Refresh or update the browser before retrying.')
  }

  return globalThis.crypto.randomUUID()
}

function normalizeTime(value) {
  return normalizeRequiredTime(value)
}

function normalizeDateOnly(value) {
  return normalizeRequiredDate(value)
}

export function getTodayMatchDayDateValue(now = new Date()) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    return ''
  }

  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

export function isPastMatchDayDate(matchDate, now = new Date()) {
  const normalizedMatchDate = normalizeDateOnly(matchDate)

  if (!normalizedMatchDate) {
    return false
  }

  return normalizedMatchDate < getTodayMatchDayDateValue(now)
}

export function isPastMatchDayDateTime(matchDate, kickoffTime, now = new Date()) {
  const normalizedMatchDate = normalizeDateOnly(matchDate)

  if (!normalizedMatchDate) {
    return false
  }

  const today = getTodayMatchDayDateValue(now)

  if (normalizedMatchDate < today) {
    return true
  }

  if (normalizedMatchDate > today) {
    return false
  }

  const normalizedKickoffTime = normalizeTime(kickoffTime)

  if (!normalizedKickoffTime || !(now instanceof Date) || Number.isNaN(now.getTime())) {
    return false
  }

  const fixtureDateTime = new Date(`${normalizedMatchDate}T${normalizedKickoffTime}`)

  if (Number.isNaN(fixtureDateTime.getTime())) {
    return false
  }

  const currentMinute = new Date(now)
  currentMinute.setSeconds(0, 0)

  return fixtureDateTime.getTime() < currentMinute.getTime()
}

function assertMatchDayDateTimeIsCurrentOrFuture(matchDate, kickoffTime) {
  if (isPastMatchDayDateTime(matchDate, kickoffTime)) {
    throw new Error('Fixture date and time cannot be in the past.')
  }
}

function normalizeParentAudience(value) {
  const normalizedValue = normalizeText(value)
  return MATCH_DAY_PARENT_AUDIENCES.includes(normalizedValue) ? normalizedValue : 'none'
}

function normalizeBoolean(value) {
  return value === true
}

function shouldRequestScorer(match = {}) {
  if (match.requestScorer !== undefined) {
    return normalizeBoolean(match.requestScorer)
  }

  return normalizeText(match.scorerRequestMessage) !== '' || normalizeText(match.status) === 'scorer_request'
}

export function calculateArrivalTime(kickoffTime, offsetMinutes) {
  const normalizedKickoffTime = normalizeTime(kickoffTime)
  const minutesBeforeKickoff = Number(offsetMinutes ?? 0)

  if (!normalizedKickoffTime || !Number.isFinite(minutesBeforeKickoff) || minutesBeforeKickoff <= 0) {
    return ''
  }

  const [hours, minutes] = normalizedKickoffTime.split(':').map(Number)
  const kickoffMinutes = hours * 60 + minutes
  const arrivalMinutes = (kickoffMinutes - minutesBeforeKickoff + 1440) % 1440
  const arrivalHours = Math.floor(arrivalMinutes / 60)
  const arrivalMinutePart = arrivalMinutes % 60

  return `${String(arrivalHours).padStart(2, '0')}:${String(arrivalMinutePart).padStart(2, '0')}`
}

function normalizeMatchDayEvent(row) {
  const recordedTeamSide = normalizeText(row.team_side ?? row.teamSide)

  return {
    id: row.id ?? '',
    matchDayId: row.match_day_id ?? row.matchDayId ?? '',
    eventType: normalizeText(row.event_type ?? row.eventType) || 'goal',
    teamSide: recordedTeamSide || 'club',
    teamSideRecorded: row.team_side_recorded === false || row.teamSideRecorded === false
      ? false
      : Boolean(recordedTeamSide),
    minute: row.minute ?? null,
    scorerPlayerId: row.scorer_player_id ?? row.scorerPlayerId ?? '',
    assistPlayerId: row.assist_player_id ?? row.assistPlayerId ?? '',
    participantIdentityVersion: row.participant_identity_version ?? row.participantIdentityVersion ?? null,
    scorerName: normalizeText(row.scorer_name ?? row.scorerName),
    scorerInitials: normalizeText(row.scorer_initials ?? row.scorerInitials),
    scorerShirtNumber: normalizeText(row.scorer_shirt_number ?? row.scorerShirtNumber),
    assistName: normalizeText(row.assist_name ?? row.assistName),
    assistInitials: normalizeText(row.assist_initials ?? row.assistInitials),
    assistShirtNumber: normalizeText(row.assist_shirt_number ?? row.assistShirtNumber),
    homeScore: Number(row.home_score ?? row.homeScore ?? 0),
    awayScore: Number(row.away_score ?? row.awayScore ?? 0),
    notes: normalizeText(row.notes),
    isPenaltyGoal: row.is_penalty_goal === true || row.isPenaltyGoal === true,
    isOwnGoal: row.is_own_goal === true || row.isOwnGoal === true,
    eventStatus: normalizeText(row.event_status ?? row.eventStatus) || 'active',
    correctedAt: row.corrected_at ?? row.correctedAt ?? '',
    correctedByName: normalizeText(row.corrected_by_name ?? row.correctedByName),
    voidedAt: row.voided_at ?? row.voidedAt ?? '',
    voidedByName: normalizeText(row.voided_by_name ?? row.voidedByName),
    correctionReason: normalizeText(row.correction_reason ?? row.correctionReason),
    eventTeamId: row.event_team_id ?? row.eventTeamId ?? '',
    eventTeamName: normalizeText(row.event_team_name ?? row.eventTeamName ?? row.team_label ?? row.teamLabel),
    matchPhase: normalizeText(row.match_phase ?? row.matchPhase ?? row.event_phase ?? row.eventPhase ?? row.phase),
    phaseOrder: row.phase_order ?? row.phaseOrder ?? row.match_phase_order ?? row.matchPhaseOrder ?? null,
    stoppageMinute: row.stoppage_minute ?? row.stoppageMinute ?? row.stoppage_time ?? row.stoppageTime ?? null,
    eventSequence: row.event_sequence ?? row.eventSequence ?? row.sequence ?? null,
    correctionMetadata: row.correction_metadata && typeof row.correction_metadata === 'object'
      ? row.correction_metadata
      : row.correctionMetadata && typeof row.correctionMetadata === 'object'
        ? row.correctionMetadata
        : {},
    createdByName: normalizeText(row.created_by_name ?? row.createdByName),
    createdAt: row.created_at ?? row.createdAt ?? '',
  }
}

function normalizeMatchDayShootoutKick(row) {
  return {
    id: row.id ?? '',
    matchDayId: row.match_day_id ?? row.matchDayId ?? '',
    teamSide: normalizeText(row.team_side ?? row.teamSide) === 'opponent' ? 'opponent' : 'club',
    outcome: normalizeText(row.outcome) === 'missed' ? 'missed' : 'scored',
    kickNumber: normalizeNonNegativeInteger(row.kick_number ?? row.kickNumber),
    playerName: normalizeText(row.player_name ?? row.playerName),
    notes: normalizeText(row.notes),
    eventStatus: normalizeText(row.event_status ?? row.eventStatus) || 'active',
    voidedAt: row.voided_at ?? row.voidedAt ?? '',
    voidedByName: normalizeText(row.voided_by_name ?? row.voidedByName),
    voidReason: normalizeText(row.void_reason ?? row.voidReason),
    homeShootoutScore: normalizeNonNegativeInteger(row.home_shootout_score ?? row.homeShootoutScore),
    awayShootoutScore: normalizeNonNegativeInteger(row.away_shootout_score ?? row.awayShootoutScore),
    createdByName: normalizeText(row.created_by_name ?? row.createdByName),
    createdAt: row.created_at ?? row.createdAt ?? '',
  }
}

function normalizeMatchDayFinalReport(row) {
  if (!row || typeof row !== 'object') {
    return null
  }

  return {
    matchDayId: row.match_day_id ?? row.matchDayId ?? '',
    staffNotes: normalizeText(row.staff_notes ?? row.staffNotes),
    createdByName: normalizeText(row.created_by_name ?? row.createdByName),
    createdAt: row.created_at ?? row.createdAt ?? '',
    updatedByName: normalizeText(row.updated_by_name ?? row.updatedByName),
    updatedAt: row.updated_at ?? row.updatedAt ?? '',
  }
}

function normalizeScorerInterest(row) {
  const player = Array.isArray(row.parent_player_links?.players)
    ? row.parent_player_links.players[0]
    : row.parent_player_links?.players

  return {
    id: row.id ?? '',
    matchDayId: row.match_day_id ?? '',
    parentLinkId: row.parent_link_id ?? '',
    authUserId: row.auth_user_id ?? '',
    parentName: normalizeText(row.parent_name),
    parentEmail: normalizeText(row.parent_email),
    playerName: normalizeText(player?.player_name),
    message: normalizeText(row.message),
    status: normalizeText(row.status) || 'interested',
    createdAt: row.created_at ?? '',
  }
}

function normalizeScorerAssignment(row) {
  return {
    id: row.id ?? '',
    matchDayId: row.match_day_id ?? '',
    parentLinkId: row.parent_link_id ?? '',
    authUserId: row.auth_user_id ?? '',
    assignedByName: normalizeText(row.assigned_by_name),
    createdAt: row.created_at ?? '',
  }
}

function normalizeRoleAssignment(row) {
  const parentLink = Array.isArray(row.parent_player_links) ? row.parent_player_links[0] : row.parent_player_links
  const player = Array.isArray(parentLink?.players) ? parentLink.players[0] : parentLink?.players

  return {
    id: row.id ?? '',
    matchDayId: row.match_day_id ?? row.matchDayId ?? '',
    role: normalizeText(row.role),
    parentLinkId: row.parent_link_id ?? row.parentLinkId ?? '',
    authUserId: row.auth_user_id ?? row.authUserId ?? parentLink?.auth_user_id ?? '',
    parentEmail: normalizeText(row.parent_email ?? row.parentEmail ?? parentLink?.email),
    playerName: normalizeText(row.player_name ?? row.playerName ?? player?.player_name),
    assignedByName: normalizeText(row.assigned_by_name ?? row.assignedByName),
    isCurrentParent: row.is_current_parent === true || row.isCurrentParent === true,
    createdAt: row.created_at ?? row.createdAt ?? '',
    updatedAt: row.updated_at ?? row.updatedAt ?? '',
  }
}

function normalizeVolunteerResponse(value) {
  const normalizedValue = normalizeText(value)
  return ['yes', 'no', 'no_response'].includes(normalizedValue) ? normalizedValue : 'no_response'
}

function normalizeNonNegativeInteger(value) {
  const normalizedValue = Number.parseInt(value ?? 0, 10)

  if (!Number.isFinite(normalizedValue) || normalizedValue < 0) {
    return 0
  }

  return normalizedValue
}

function normalizeOptionalNonNegativeInteger(value) {
  return value === null || value === undefined || value === ''
    ? null
    : normalizeNonNegativeInteger(value)
}

function normalizeAvailabilityRequest(row) {
  const player = Array.isArray(row.players) ? row.players[0] : row.players
  const parentLink = Array.isArray(row.parent_player_links) ? row.parent_player_links[0] : row.parent_player_links
  const parentPlayer = Array.isArray(parentLink?.players) ? parentLink.players[0] : parentLink?.players
  const transportCanOfferLift = row.transport_can_offer_lift === true || row.transportCanOfferLift === true

  return {
    id: row.id ?? '',
    matchDayId: row.match_day_id ?? row.matchDayId ?? '',
    parentLinkId: row.parent_link_id ?? row.parentLinkId ?? '',
    authUserId: row.auth_user_id ?? parentLink?.auth_user_id ?? '',
    scorerEligible: row.scorer_eligible === true || row.scorerEligible === true,
    scorerEligibilityReason: normalizeText(row.scorer_eligibility_reason ?? row.scorerEligibilityReason),
    playerId: row.player_id ?? row.playerId ?? '',
    playerName: normalizeText(row.player_name ?? row.playerName ?? player?.player_name ?? parentPlayer?.player_name),
    recipientName: normalizeText(row.recipient_name ?? row.recipientName),
    recipientEmail: normalizeText(row.recipient_email ?? row.recipientEmail ?? parentLink?.email),
    recipientType: normalizeText(row.recipient_type ?? row.recipientType) || 'parent',
    status: normalizeText(row.status) || 'pending',
    respondedAt: row.responded_at ?? row.respondedAt ?? '',
    expiresAt: row.expires_at ?? row.expiresAt ?? '',
    sentAt: row.sent_at ?? row.sentAt ?? '',
    tokenRevokedAt: row.token_revoked_at ?? row.tokenRevokedAt ?? '',
    volunteerScorerResponse: normalizeVolunteerResponse(row.volunteer_scorer_response ?? row.volunteerScorerResponse),
    volunteerLinesmanResponse: normalizeVolunteerResponse(row.volunteer_linesman_response ?? row.volunteerLinesmanResponse),
    volunteerRefereeResponse: normalizeVolunteerResponse(row.volunteer_referee_response ?? row.volunteerRefereeResponse),
    volunteerRespondedAt: row.volunteer_responded_at ?? row.volunteerRespondedAt ?? '',
    transportNeedsLift: row.transport_needs_lift === true || row.transportNeedsLift === true,
    transportCanOfferLift,
    transportSeatsOffered: transportCanOfferLift
      ? normalizeNonNegativeInteger(row.transport_seats_offered ?? row.transportSeatsOffered)
      : 0,
    transportRespondedAt: row.transport_responded_at ?? row.transportRespondedAt ?? '',
    createdAt: row.created_at ?? row.createdAt ?? '',
    updatedAt: row.updated_at ?? row.updatedAt ?? '',
  }
}

function normalizeMatchDayInvite(row) {
  const player = Array.isArray(row.players) ? row.players[0] : row.players

  return {
    id: row.id ?? '',
    matchDayId: row.match_day_id ?? row.matchDayId ?? '',
    playerId: row.player_id ?? row.playerId ?? '',
    playerName: normalizeText(row.player_name ?? row.playerName ?? player?.player_name),
    inviteStatus: normalizeText(row.invite_status ?? row.inviteStatus) || 'active',
    notifyRequested: row.notify_requested === true || row.notifyRequested === true,
    responseRequirement: normalizeText(row.response_requirement ?? row.responseRequirement),
    invitedAt: row.invited_at ?? row.invitedAt ?? '',
    respondedAt: row.responded_at ?? row.respondedAt ?? '',
    cancelledAt: row.cancelled_at ?? row.cancelledAt ?? '',
    createdAt: row.created_at ?? row.createdAt ?? '',
    updatedAt: row.updated_at ?? row.updatedAt ?? '',
  }
}

function normalizePlayerAvailability(row) {
  return {
    id: row.id ?? '',
    matchDayId: row.match_day_id ?? row.matchDayId ?? '',
    playerId: row.player_id ?? row.playerId ?? '',
    playerName: normalizeText(row.player_name ?? row.playerName),
    status: normalizeText(row.status) || 'pending',
    selectedByParentLinkId: row.selected_by_parent_link_id ?? row.selectedByParentLinkId ?? '',
    selectedByRequestId: row.selected_by_request_id ?? row.selectedByRequestId ?? '',
    selectedByName: normalizeText(row.selected_by_name ?? row.selectedByName),
    selectedByEmail: normalizeText(row.selected_by_email ?? row.selectedByEmail),
    selectedAt: row.selected_at ?? row.selectedAt ?? '',
    createdAt: row.created_at ?? row.createdAt ?? '',
    updatedAt: row.updated_at ?? row.updatedAt ?? '',
  }
}

function normalizePlayerSquadDecision(row) {
  return {
    id: row.id ?? '',
    matchDayId: row.match_day_id ?? row.matchDayId ?? '',
    clubId: row.club_id ?? row.clubId ?? '',
    teamId: row.team_id ?? row.teamId ?? '',
    playerId: row.player_id ?? row.playerId ?? '',
    status: normalizeMatchDaySquadDecision(row.status),
    decidedBy: row.decided_by ?? row.decidedBy ?? '',
    decidedByName: normalizeText(row.decided_by_name ?? row.decidedByName),
    decidedAt: row.decided_at ?? row.decidedAt ?? '',
    createdAt: row.created_at ?? row.createdAt ?? '',
    updatedAt: row.updated_at ?? row.updatedAt ?? '',
  }
}

function normalizeAvailabilityHistory(row) {
  return {
    id: row.id ?? '',
    matchDayId: row.match_day_id ?? row.matchDayId ?? '',
    playerId: row.player_id ?? row.playerId ?? '',
    requestId: row.request_id ?? row.requestId ?? '',
    parentLinkId: row.parent_link_id ?? row.parentLinkId ?? '',
    playerName: normalizeText(row.player_name ?? row.playerName),
    previousStatus: normalizeText(row.previous_status ?? row.previousStatus),
    status: normalizeText(row.status) || 'pending',
    selectedByName: normalizeText(row.selected_by_name ?? row.selectedByName),
    selectedByEmail: normalizeText(row.selected_by_email ?? row.selectedByEmail),
    notificationQueueId: row.notification_queue_id ?? row.notificationQueueId ?? '',
    notificationWarning: normalizeText(row.notification_warning ?? row.notificationWarning),
    createdAt: row.created_at ?? row.createdAt ?? '',
  }
}

function normalizeMatchDayEventLogEntry(row) {
  const player = Array.isArray(row.players) ? row.players[0] : row.players

  return {
    id: row.id ?? '',
    clubId: row.club_id ?? row.clubId ?? '',
    teamId: row.team_id ?? row.teamId ?? '',
    matchDayId: row.match_day_id ?? row.matchDayId ?? '',
    playerId: row.player_id ?? row.playerId ?? '',
    playerName: normalizeText(row.player_name ?? row.playerName ?? player?.player_name),
    actorUserId: row.actor_user_id ?? row.actorUserId ?? '',
    actorDisplayName: normalizeText(row.actor_display_name ?? row.actorDisplayName),
    actorRole: normalizeText(row.actor_role ?? row.actorRole),
    eventType: normalizeText(row.event_type ?? row.eventType),
    eventLabel: normalizeText(row.event_label ?? row.eventLabel),
    previousValue: row.previous_value ?? row.previousValue ?? null,
    newValue: row.new_value ?? row.newValue ?? null,
    metadata: row.metadata && typeof row.metadata === 'object' ? row.metadata : {},
    createdAt: row.created_at ?? row.createdAt ?? '',
  }
}

export function getInitialsFromFullName(value) {
  return normalizeText(value)
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

export function normalizeMatchDay(row) {
  const team = Array.isArray(row.teams) ? row.teams[0] : row.teams
  const interests = Array.isArray(row.match_day_scorer_interest)
    ? row.match_day_scorer_interest.map(normalizeScorerInterest)
    : []
  const assignments = Array.isArray(row.match_day_scorer_assignments)
    ? row.match_day_scorer_assignments.map(normalizeScorerAssignment)
    : []
  const rawRoleAssignments = Array.isArray(row.match_day_role_assignments)
    ? row.match_day_role_assignments
    : Array.isArray(row.role_assignments)
      ? row.role_assignments
      : row.roleAssignments
  const roleAssignments = Array.isArray(rawRoleAssignments)
    ? rawRoleAssignments.map(normalizeRoleAssignment)
    : []
  const rawEvents = Array.isArray(row.match_day_events) ? row.match_day_events : row.events
  const events = Array.isArray(rawEvents) ? rawEvents.map(normalizeMatchDayEvent) : []
  const rawAvailabilityRequests = Array.isArray(row.match_day_availability_requests)
    ? row.match_day_availability_requests
    : row.availabilityRequests
  const availabilityRequests = Array.isArray(rawAvailabilityRequests)
    ? rawAvailabilityRequests.map(normalizeAvailabilityRequest)
    : []
  const invitedPlayers = Array.isArray(row.calendar_event_invites)
    ? row.calendar_event_invites.map(normalizeMatchDayInvite)
    : []
  const playerAvailability = Array.isArray(row.match_day_player_availability)
    ? row.match_day_player_availability.map(normalizePlayerAvailability)
    : []
  const squadDecisions = Array.isArray(row.match_day_player_squad_decisions)
    ? row.match_day_player_squad_decisions.map(normalizePlayerSquadDecision)
    : []
  const availabilityHistory = Array.isArray(row.match_day_player_availability_history)
    ? row.match_day_player_availability_history.map(normalizeAvailabilityHistory)
    : []
  const eventLog = Array.isArray(row.match_day_event_log)
    ? row.match_day_event_log.map(normalizeMatchDayEventLogEntry)
    : []
  const rawFinalReport = Array.isArray(row.match_day_final_reports)
    ? row.match_day_final_reports[0]
    : row.match_day_final_reports ?? row.finalReport
  const rawShootoutEvents = Array.isArray(row.match_day_shootout_kicks)
    ? row.match_day_shootout_kicks
    : row.shootout_events ?? row.shootoutEvents
  const shootoutEvents = Array.isArray(rawShootoutEvents)
    ? rawShootoutEvents.map(normalizeMatchDayShootoutKick)
    : []

  return {
    id: row.id ?? '',
    clubId: row.club_id ?? row.clubId ?? '',
    teamId: row.team_id ?? row.teamId ?? '',
    teamName: normalizeText(team?.name ?? row.team_name ?? row.teamName),
    clubName: normalizeText(row.club_name ?? row.clubName),
    notificationTeamName: normalizeTeamNotificationDisplayName(
      row.notification_team_name ?? row.notificationTeamName,
    ),
    opponent: normalizeText(row.opponent),
    title: normalizeText(row.title),
    fixtureType: normalizeMatchDayFixtureType(row.fixture_type ?? row.fixtureType),
    conclusionRule: normalizeMatchDayConclusionRule(row.match_conclusion_rule ?? row.conclusionRule),
    currentMatchPhase: normalizeText(row.current_match_phase ?? row.currentMatchPhase) || 'pre_match',
    extraTimeHalfMinutes: normalizeExtraTimeHalfMinutes(row.extra_time_half_minutes ?? row.extraTimeHalfMinutes),
    extraTimePeriodCount: normalizeExtraTimePeriodCount(row.extra_time_period_count ?? row.extraTimePeriodCount),
    matchDate: row.match_date ?? row.matchDate ?? '',
    kickoffTime: row.kickoff_time ?? row.kickoffTime ?? '',
    kickoffTimeTbc: row.kickoff_time_tbc === true || row.kickoffTimeTbc === true,
    arrivalTime: row.arrival_time ?? row.arrivalTime ?? '',
    homeAway: normalizeLegacyMatchHomeAway(row.home_away ?? row.homeAway),
    shirtChoice: normalizeMatchDayShirtChoice(row.shirt_choice ?? row.shirtChoice),
    clockMode: normalizeMatchClockMode(row.match_clock_mode ?? row.clockMode),
    matchDurationMinutes: normalizeMatchDurationMinutes(row.match_duration_minutes ?? row.matchDurationMinutes),
    venueName: normalizeText(row.venue_name ?? row.venueName),
    venueAddress: normalizeText(row.venue_address ?? row.venueAddress),
    pitchType: normalizePitchType(row.pitch_type ?? row.pitchType),
    notes: normalizeText(row.notes),
    scorerRequestMessage: normalizeText(row.scorer_request_message ?? row.scorerRequestMessage),
    requestScorer: normalizeBoolean(row.request_scorer ?? row.requestScorer ?? row.status === 'scorer_request'),
    requestLinesman: normalizeBoolean(row.request_linesman ?? row.requestLinesman),
    requestReferee: normalizeBoolean(row.request_referee ?? row.requestReferee),
    autoSelectAvailablePlayers: row.auto_select_available_players === true || row.autoSelectAvailablePlayers === true,
    parentVisible: row.parent_visible === true || row.parentVisible === true,
    parentAudience: normalizeParentAudience(row.parent_audience ?? row.parentAudience),
    notificationRevision: Number(row.notification_revision ?? row.notificationRevision ?? 1),
    cancellationReason: normalizeText(row.cancellation_reason ?? row.cancellationReason),
    showCancelled: row.showCancelled ?? (row.cancellation_reason != null || row.cancellationReason != null),
    status: normalizeText(row.status) || 'scheduled',
    homeScore: Number(row.home_score ?? row.homeScore ?? 0),
    awayScore: Number(row.away_score ?? row.awayScore ?? 0),
    normalTimeHomeScore: normalizeOptionalNonNegativeInteger(row.normal_time_home_score ?? row.normalTimeHomeScore),
    normalTimeAwayScore: normalizeOptionalNonNegativeInteger(row.normal_time_away_score ?? row.normalTimeAwayScore),
    extraTimeHomeScore: normalizeOptionalNonNegativeInteger(row.extra_time_home_score ?? row.extraTimeHomeScore),
    extraTimeAwayScore: normalizeOptionalNonNegativeInteger(row.extra_time_away_score ?? row.extraTimeAwayScore),
    homeShootoutScore: normalizeNonNegativeInteger(row.home_shootout_score ?? row.homeShootoutScore),
    awayShootoutScore: normalizeNonNegativeInteger(row.away_shootout_score ?? row.awayShootoutScore),
    shootoutWinner: normalizeText(row.shootout_winner ?? row.shootoutWinner),
    phaseStartedAt: row.phase_started_at ?? row.phaseStartedAt ?? '',
    timerStartedAt: row.timer_started_at ?? row.timerStartedAt ?? '',
    timerPausedAt: row.timer_paused_at ?? row.timerPausedAt ?? '',
    timerElapsedSeconds: normalizeNonNegativeInteger(row.timer_elapsed_seconds ?? row.timerElapsedSeconds),
    timerStatus: normalizeTimerStatus(row.timer_status ?? row.timerStatus),
    fullTimeResumeStatus: normalizeText(row.full_time_resume_status ?? row.fullTimeResumeStatus),
    concludedAt: row.concluded_at ?? row.concludedAt ?? '',
    concludedBy: row.concluded_by ?? row.concludedBy ?? '',
    enableMotmPoll: Boolean(row.enable_motm_poll ?? row.enableMotmPoll ?? true),
    motmNotifyResultsOnClose: Boolean(row.motm_notify_results_on_close ?? row.motmNotifyResultsOnClose ?? false),
    motmPollExpiryHours: Number(row.motm_poll_expiry_hours ?? row.motmPollExpiryHours ?? 2),
    motmPollId: row.motm_poll_id ?? row.motmPollId ?? '',
    previousHiddenAt: row.previous_hidden_at ?? row.previousHiddenAt ?? '',
    deletedAt: row.deleted_at ?? row.deletedAt ?? '',
    deletedBy: row.deleted_by ?? row.deletedBy ?? '',
    isToday: row.is_today === true || row.isToday === true,
    presentationPriority: Number(row.presentation_priority ?? row.presentationPriority ?? 99),
    scheduledKickoffAt: row.scheduled_kickoff_at ?? row.scheduledKickoffAt ?? '',
    isBeforeKickoff: row.is_before_kickoff === true || row.isBeforeKickoff === true,
    serverLocalDate: row.server_local_date ?? row.serverLocalDate ?? '',
    serverLocalTime: row.server_local_time ?? row.serverLocalTime ?? '',
    availabilityStatus: normalizeText(row.availability_status ?? row.availabilityStatus),
    availabilityRespondedAt: row.availability_responded_at ?? row.availabilityRespondedAt ?? '',
    volunteerScorerResponse: normalizeVolunteerResponse(row.volunteer_scorer_response ?? row.volunteerScorerResponse),
    volunteerLinesmanResponse: normalizeVolunteerResponse(row.volunteer_linesman_response ?? row.volunteerLinesmanResponse),
    volunteerRefereeResponse: normalizeVolunteerResponse(row.volunteer_referee_response ?? row.volunteerRefereeResponse),
    volunteerRespondedAt: row.volunteer_responded_at ?? row.volunteerRespondedAt ?? '',
    hasInterest: Boolean(row.has_interest ?? row.hasInterest),
    isScorer: Boolean(row.is_scorer ?? row.isScorer),
    createdByName: normalizeText(row.created_by_name ?? row.createdByName),
    createdAt: row.created_at ?? row.createdAt ?? '',
    updatedAt: row.updated_at ?? row.updatedAt ?? '',
    scorerInterests: interests,
    scorerAssignments: assignments,
    roleAssignments,
    availabilityRequests,
    invitedPlayers,
    playerAvailability,
    squadDecisionState: normalizeMatchDaySquadDecision(row.squad_decision_state ?? row.squadDecisionState),
    squadDecisionUpdatedAt: row.squad_decision_updated_at ?? row.squadDecisionUpdatedAt ?? '',
    confirmedTeam: Array.isArray(row.selected_player_names ?? row.selectedPlayerNames ?? row.confirmedTeam)
      ? (row.selected_player_names ?? row.selectedPlayerNames ?? row.confirmedTeam)
        .map((name) => normalizeText(name))
        .filter(Boolean)
      : [],
    squadDecisions,
    availabilityHistory,
    eventLog,
    events,
    shootoutEvents,
    finalReport: normalizeMatchDayFinalReport(rawFinalReport),
    isHydrated: row.isHydrated === true || hasMatchDayDetails(row),
  }
}

async function attachMatchDayPresentationStates(matches) {
  const matchList = Array.isArray(matches) ? matches : []
  const matchDayIds = matchList.map((match) => normalizeText(match?.id)).filter(Boolean)

  if (matchDayIds.length === 0) {
    return matchList
  }

  const { data, error } = await supabase.rpc('get_match_day_presentation_states', {
    match_day_ids_value: matchDayIds,
  })

  if (error) {
    console.error(error)
    throw error
  }

  const stateByMatchId = new Map((data ?? []).map((row) => [String(row.match_day_id ?? row.matchDayId), row]))
  return matchList.map((match) => {
    const state = stateByMatchId.get(String(match.id)) ?? {}
    return {
      ...match,
      isToday: state.is_today === true || state.isToday === true,
      presentationPriority: Number(state.presentation_priority ?? state.presentationPriority ?? 99),
      scheduledKickoffAt: state.scheduled_kickoff_at ?? state.scheduledKickoffAt ?? '',
      isBeforeKickoff: state.is_before_kickoff === true || state.isBeforeKickoff === true,
      serverLocalDate: state.server_local_date ?? state.serverLocalDate ?? '',
      serverLocalTime: state.server_local_time ?? state.serverLocalTime ?? '',
    }
  })
}

function normalizeParentPortalMatchDay(row) {
  const match = normalizeMatchDay(row)

  delete match.availabilityHistory
  delete match.availabilityRequests
  delete match.invitedPlayers
  delete match.createdByName
  delete match.eventLog
  delete match.finalReport
  delete match.playerAvailability
  delete match.squadDecisions
  delete match.scorerAssignments
  delete match.scorerInterests

  return {
    ...match,
    roleAssignments: match.roleAssignments.map((assignment) => ({
      role: assignment.role,
      parentLinkId: assignment.parentLinkId,
      isCurrentParent: assignment.isCurrentParent,
      createdAt: assignment.createdAt,
      updatedAt: assignment.updatedAt,
    })),
    events: match.events.map((event) => {
        const parentEvent = { ...event }

        delete parentEvent.correctionMetadata
        delete parentEvent.correctedByName
      delete parentEvent.createdByName
      delete parentEvent.voidedByName

      return parentEvent
    }),
  }
}

function assertStaffMatchDayAccess(user) {
  if (
    !user?.clubId ||
    !user.activeTeamId ||
    user.role === 'adult_player' ||
    user.role === 'parent_portal' ||
    user.role === 'super_admin' ||
    Number(user.roleRank ?? 0) < 20
  ) {
    throw new Error('Coach or manager access is required for Match Day.')
  }
}

function assertMatchInActiveTeamScope(user, match) {
  const activeTeamId = normalizeText(user?.activeTeamId)
  const matchTeamId = normalizeText(match?.teamId ?? match?.team_id)

  if (activeTeamId && matchTeamId && matchTeamId !== activeTeamId) {
    throw new Error('This match day is not linked to your active team.')
  }
}

function scopeMatchDayQueryToActiveTeam(query, user) {
  const activeTeamId = normalizeText(user?.activeTeamId)

  if (!activeTeamId) {
    return query.eq('team_id', '__no_active_team__')
  }

  return query.or(`team_id.is.null,team_id.eq.${activeTeamId}`)
}

async function assertMatchDayRecordInActiveTeamScope(user, matchId) {
  const normalizedMatchId = normalizeText(matchId)

  if (!normalizedMatchId) {
    throw new Error('Choose a match day first.')
  }

  let query = supabase
    .from('match_days')
    .select('id')
    .eq('id', normalizedMatchId)
    .eq('club_id', user.clubId)
    .is('deleted_at', null)

  query = scopeMatchDayQueryToActiveTeam(query, user)

  const { data, error } = await query.maybeSingle()

  if (error) {
    console.error(error)
    throw error
  }

  if (!data?.id) {
    throw new Error('This match day is not linked to your active team.')
  }
}

function normalizeStatus(value) {
  const normalizedStatus = normalizeText(value)
  return MATCH_DAY_STATUS_OPTIONS.some((option) => option.value === normalizedStatus) ? normalizedStatus : 'scheduled'
}

function normalizeTimerStatus(value) {
  const normalizedStatus = normalizeText(value)
  return MATCH_DAY_TIMER_STATUSES.has(normalizedStatus) ? normalizedStatus : 'not_started'
}

function assertMatchDayHasStarted(match) {
  const timerStatus = normalizeTimerStatus(match?.timerStatus ?? match?.timer_status)
  const status = normalizeText(match?.status)

  if (timerStatus === 'not_started' && ['scheduled', 'scorer_request'].includes(status)) {
    throw new Error('Start the match before recording goals or events.')
  }
}

function buildMatchSelect() {
  return '*, teams:team_id (name)'
}

function buildMatchDayListSelect() {
  return `
    id,
    club_id,
    team_id,
    notification_team_name,
    title,
    opponent,
    fixture_type,
    match_conclusion_rule,
    current_match_phase,
    extra_time_half_minutes,
    extra_time_period_count,
    match_date,
    kickoff_time,
    kickoff_time_tbc,
    arrival_time,
    home_away,
    shirt_choice,
    match_clock_mode,
    match_duration_minutes,
    venue_name,
    venue_address,
    pitch_type,
    notes,
    scorer_request_message,
    request_scorer,
    request_linesman,
    request_referee,
    auto_select_available_players,
    parent_visible,
    parent_audience,
    notification_revision,
    status,
    home_score,
    away_score,
    normal_time_home_score,
    normal_time_away_score,
    extra_time_home_score,
    extra_time_away_score,
    home_shootout_score,
    away_shootout_score,
    shootout_winner,
    phase_started_at,
    timer_started_at,
    timer_paused_at,
    timer_elapsed_seconds,
    timer_status,
    full_time_resume_status,
    concluded_at,
    concluded_by,
    enable_motm_poll,
    motm_notify_results_on_close,
    motm_poll_expiry_hours,
    motm_poll_id,
    previous_hidden_at,
    created_by_name,
    created_at,
    updated_at,
    teams:team_id (name)
  `
}

function hasMatchDayDetails(row) {
  return [
    'match_day_scorer_interest',
    'match_day_scorer_assignments',
    'match_day_role_assignments',
    'match_day_player_availability',
    'match_day_player_squad_decisions',
    'match_day_player_availability_history',
    'match_day_availability_requests',
    'calendar_event_invites',
    'match_day_event_log',
    'match_day_events',
    'match_day_shootout_kicks',
    'match_day_final_reports',
  ].some((key) => Object.prototype.hasOwnProperty.call(row ?? {}, key))
}

function normalizeTeamIdForMatch(user, match) {
  if (user.activeTeamId) {
    return user.activeTeamId
  }

  return normalizeText(match?.teamId) || null
}

function getActorRole(user) {
  return normalizeText(user?.roleLabel || user?.role)
}

function normalizeEventLogType(eventType) {
  const normalizedEventType = normalizeText(eventType)
  return MATCH_DAY_EVENT_LOG_TYPES.has(normalizedEventType) ? normalizedEventType : 'match_day_updated'
}

function getMatchDayEventLogLabel(eventType, fallbackLabel = '') {
  const label = normalizeText(fallbackLabel)

  if (label) {
    return label
  }

  switch (eventType) {
    case 'match_day_created':
      return 'Fixture created'
    case 'player_selected':
      return 'Player selected'
    case 'player_deselected':
      return 'Player deselected'
    case 'player_availability_changed':
      return 'Availability changed'
    case 'player_squad_decision_changed':
      return 'Squad decision changed'
    case 'match_role_assigned':
      return 'Volunteer role assigned'
    case 'match_role_removed':
      return 'Volunteer role removed'
    case 'scorer_updated':
      return 'Scorer updated'
    case 'linesman_updated':
      return 'Linesman updated'
    case 'invite_prepared':
      return 'Invite prepared'
    case 'invite_queued':
      return 'Invite queued'
    case 'note_updated':
      return 'Note updated'
    case 'yellow_card':
      return 'Yellow card'
    case 'red_card':
      return 'Red card'
    case 'substitution':
      return 'Substitution'
    case 'water_break':
      return 'Hydration break'
    case 'previous_game_deleted':
      return 'Previous game deleted'
    case 'match_day_updated':
    default:
      return 'Fixture updated'
  }
}

function sanitizeEventLogObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  const nextValue = {}
  Object.entries(value).forEach(([key, itemValue]) => {
    if (itemValue === undefined) {
      return
    }

    nextValue[key] = itemValue
  })

  return Object.keys(nextValue).length > 0 ? nextValue : null
}

function buildMatchDaySnapshot(row) {
  if (!row) {
    return null
  }

  return sanitizeEventLogObject({
    title: normalizeText(row.title),
    opponent: normalizeText(row.opponent),
    fixtureType: normalizeMatchDayFixtureType(row.fixture_type ?? row.fixtureType),
    matchDate: row.match_date ?? null,
    kickoffTime: row.kickoff_time ?? null,
    kickoffTimeTbc: row.kickoff_time_tbc === true,
    arrivalTime: row.arrival_time ?? null,
    homeAway: normalizeText(row.home_away),
    shirtChoice: normalizeMatchDayShirtChoice(row.shirt_choice),
    clockMode: normalizeMatchClockMode(row.match_clock_mode),
    matchDurationMinutes: normalizeMatchDurationMinutes(row.match_duration_minutes),
    venueName: normalizeText(row.venue_name),
    venueAddress: normalizeText(row.venue_address),
    pitchType: normalizePitchType(row.pitch_type),
    notes: normalizeText(row.notes),
    scorerRequestMessage: normalizeText(row.scorer_request_message),
    requestScorer: row.request_scorer === true,
    requestLinesman: row.request_linesman === true,
    requestReferee: row.request_referee === true,
    autoSelectAvailablePlayers: row.auto_select_available_players === true,
    enableMotmPoll: row.enable_motm_poll !== false,
    motmPollExpiryHours: Number(row.motm_poll_expiry_hours ?? 2),
    motmNotifyResultsOnClose: row.motm_notify_results_on_close === true,
    parentVisible: row.parent_visible === true,
    parentAudience: normalizeText(row.parent_audience),
    status: normalizeText(row.status),
    concludedAt: row.concluded_at ?? null,
    homeScore: Number(row.home_score ?? 0),
    awayScore: Number(row.away_score ?? 0),
  })
}

function buildMatchDaySnapshotFromMatch(match) {
  if (!match) {
    return null
  }

  return sanitizeEventLogObject({
    title: normalizeText(match.title),
    opponent: normalizeText(match.opponent),
    fixtureType: normalizeMatchDayFixtureType(match.fixtureType),
    matchDate: match.matchDate || null,
    kickoffTime: match.kickoffTime || null,
    kickoffTimeTbc: match.kickoffTimeTbc === true,
    arrivalTime: match.arrivalTime || null,
    homeAway: normalizeText(match.homeAway),
    shirtChoice: normalizeMatchDayShirtChoice(match.shirtChoice),
    clockMode: normalizeMatchClockMode(match.clockMode),
    matchDurationMinutes: normalizeMatchDurationMinutes(match.matchDurationMinutes),
    venueName: normalizeText(match.venueName),
    venueAddress: normalizeText(match.venueAddress),
    pitchType: normalizePitchType(match.pitchType),
    notes: normalizeText(match.notes),
    scorerRequestMessage: normalizeText(match.scorerRequestMessage),
    requestScorer: match.requestScorer === true,
    requestLinesman: match.requestLinesman === true,
    requestReferee: match.requestReferee === true,
    autoSelectAvailablePlayers: match.autoSelectAvailablePlayers === true,
    enableMotmPoll: match.enableMotmPoll !== false,
    motmPollExpiryHours: Number(match.motmPollExpiryHours ?? 2),
    motmNotifyResultsOnClose: match.motmNotifyResultsOnClose === true,
    parentVisible: match.parentVisible === true,
    parentAudience: normalizeText(match.parentAudience),
    status: normalizeText(match.status),
    concludedAt: match.concludedAt || null,
    homeScore: Number(match.homeScore ?? 0),
    awayScore: Number(match.awayScore ?? 0),
  })
}

function buildChangedSnapshot(previousValue, newValue) {
  const previousChanges = {}
  const newChanges = {}
  const keys = new Set([
    ...Object.keys(previousValue ?? {}),
    ...Object.keys(newValue ?? {}),
  ])

  keys.forEach((key) => {
    const previousItem = previousValue?.[key] ?? null
    const newItem = newValue?.[key] ?? null

    if (JSON.stringify(previousItem) !== JSON.stringify(newItem)) {
      previousChanges[key] = previousItem
      newChanges[key] = newItem
    }
  })

  return {
    previousValue: sanitizeEventLogObject(previousChanges),
    newValue: sanitizeEventLogObject(newChanges),
  }
}

async function getMatchDayEventLogSnapshot({ user, matchId }) {
  const normalizedMatchId = normalizeText(matchId)

  if (!normalizedMatchId) {
    return null
  }

  let query = supabase
    .from('match_days')
    .select('opponent, fixture_type, match_date, kickoff_time, kickoff_time_tbc, arrival_time, home_away, shirt_choice, match_clock_mode, match_duration_minutes, venue_name, venue_address, pitch_type, notes, scorer_request_message, request_scorer, request_linesman, request_referee, enable_motm_poll, motm_poll_expiry_hours, motm_notify_results_on_close, parent_visible, parent_audience, status, concluded_at, home_score, away_score')
    .eq('id', normalizedMatchId)
    .eq('club_id', user.clubId)
    .is('deleted_at', null)

  query = scopeMatchDayQueryToActiveTeam(query, user)

  const { data, error } = await query.maybeSingle()

  if (error) {
    console.warn('Match Day event log snapshot could not be loaded', error)
    return null
  }

  return buildMatchDaySnapshot(data)
}

export async function createMatchDayEventLogEntry({
  eventLabel = '',
  eventType = 'match_day_updated',
  match,
  metadata = {},
  newValue = null,
  playerId = null,
  previousValue = null,
  user,
} = {}) {
  const normalizedEventType = normalizeEventLogType(eventType)
  const matchDayId = normalizeText(match?.id ?? match?.matchDayId)
  const teamId = normalizeText(match?.teamId ?? match?.team_id ?? user?.activeTeamId)

  if (!user?.clubId || !matchDayId || !teamId) {
    return null
  }

  const { data, error } = await supabase
    .from('match_day_event_log')
    .insert({
      club_id: user.clubId,
      team_id: teamId,
      match_day_id: matchDayId,
      player_id: normalizeText(playerId) || null,
      actor_user_id: getEntryUserId(user) || null,
      actor_display_name: getEntryUserName(user),
      actor_role: getActorRole(user),
      event_type: normalizedEventType,
      event_label: getMatchDayEventLogLabel(normalizedEventType, eventLabel),
      previous_value: sanitizeEventLogObject(previousValue),
      new_value: sanitizeEventLogObject(newValue),
      metadata: sanitizeEventLogObject(metadata) || {},
    })
    .select('*')
    .single()

  if (error) {
    console.warn('Match Day event log write failed', error)
    return null
  }

  return normalizeMatchDayEventLogEntry(data)
}

export async function getMatchDays({ user } = {}) {
  assertStaffMatchDayAccess(user)

  let query = supabase
    .from('match_days')
    .select(buildMatchDayListSelect())
    .eq('club_id', user.clubId)
    .is('deleted_at', null)
    .order('match_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })

  if (user.activeTeamId) {
    query = query.or(`team_id.is.null,team_id.eq.${user.activeTeamId}`)
  }

  const { data, error } = await query

  if (error) {
    console.error(error)
    throw error
  }

  return attachMatchDayPresentationStates((data ?? []).map((row) => normalizeMatchDay({ ...row, clubName: user.clubName })))
}

export async function getMatchDay({ user, matchDayId, includeScorerEligibility = false, accessToken = '' } = {}) {
  assertStaffMatchDayAccess(user)

  const normalizedMatchDayId = normalizeText(matchDayId)

  if (!normalizedMatchDayId) {
    throw new Error('Choose a match day first.')
  }

  const { data, error } = await supabase.rpc('get_staff_match_day_detail', {
    active_team_id_value: user.activeTeamId,
    target_match_day_id_value: normalizedMatchDayId,
  })

  if (error) {
    console.error(error)
    throw error
  }

  if (!data?.id) {
    throw new Error('This match day is not linked to your active team.')
  }

  if (!includeScorerEligibility) {
    const [match] = await attachMatchDayPresentationStates([normalizeMatchDay({ ...data, clubName: user.clubName })])
    return match
  }

  let resolvedAccessToken = normalizeText(accessToken || user?.accessToken)

  if (!resolvedAccessToken) {
    const { data: sessionData } = await supabase.auth.getSession()
    resolvedAccessToken = sessionData?.session?.access_token || ''
  }

  if (!resolvedAccessToken) {
    throw new Error('Login is required.')
  }

  const eligibilityResponse = await fetch(
    `/.netlify/functions/select-match-day-volunteer?matchDayId=${encodeURIComponent(normalizedMatchDayId)}`,
    { headers: { Authorization: `Bearer ${resolvedAccessToken}` } },
  )
  const eligibilityResult = await eligibilityResponse.json().catch(() => ({}))

  if (!eligibilityResponse.ok || eligibilityResult?.success !== true) {
    throw new Error(eligibilityResult?.message || 'Scorer eligibility could not be loaded.')
  }

  const scorerEligibility = Array.isArray(eligibilityResult.eligibility) ? eligibilityResult.eligibility : []

  const scorerEligibilityByRequestId = new Map((scorerEligibility ?? []).map((eligibility) => [
    String(eligibility.request_id || ''),
    eligibility,
  ]))
  const matchWithEligibility = {
    ...data,
    match_day_availability_requests: (data.match_day_availability_requests ?? []).map((request) => {
      const eligibility = scorerEligibilityByRequestId.get(String(request.id || ''))
      return {
        ...request,
        scorer_eligible: eligibility?.eligible === true,
        scorer_eligibility_reason: eligibility?.reason || '',
        parent_link_id: eligibility?.parent_link_id || eligibility?.confirmed_parent_link_id || request.parent_link_id,
        auth_user_id: eligibility?.auth_user_id || eligibility?.confirmed_auth_user_id || request.auth_user_id,
        recipient_email: eligibility?.recipient_email || request.recipient_email,
        recipient_name: eligibility?.recipient_name || request.recipient_name,
      }
    }),
  }
  const [match] = await attachMatchDayPresentationStates([normalizeMatchDay({ ...matchWithEligibility, clubName: user.clubName })])
  return match
}

export async function setMatchDayPlayerSquadDecision({ matchDayId, playerId, decision, expectedDecidedAt = null }) {
  const normalizedMatchDayId = normalizeText(matchDayId)
  const normalizedPlayerId = normalizeText(playerId)
  const normalizedDecision = normalizeMatchDaySquadDecision(decision)

  if (!normalizedMatchDayId || !normalizedPlayerId) {
    throw new Error('Choose a fixture and player before changing the squad decision.')
  }

  const { data, error } = await supabase.rpc('set_match_day_player_squad_decision_v2', {
    match_day_id_value: normalizedMatchDayId,
    player_id_value: normalizedPlayerId,
    decision_value: normalizedDecision,
    expected_decided_at_value: expectedDecidedAt || null,
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  const row = Array.isArray(data) ? data[0] : data
  return normalizePlayerSquadDecision(row || {
    match_day_id: normalizedMatchDayId,
    player_id: normalizedPlayerId,
    status: normalizedDecision,
  })
}

export async function getMatchLocations({ user } = {}) {
  assertStaffMatchDayAccess(user)

  let usageQuery = supabase
    .from('match_days')
    .select('location_id, venue_name, venue_address')
    .eq('club_id', user.clubId)
    .is('deleted_at', null)

  usageQuery = scopeMatchDayQueryToActiveTeam(usageQuery, user)

  const { data: usageRows, error: usageError } = await usageQuery

  if (usageError) {
    console.error(usageError)
    throw usageError
  }

  const { data: savedRows = [], error: savedLocationsError } = await supabase
    .from('match_locations')
    .select('id, name, address, notes, archived_at')
    .eq('club_id', user.clubId)
    .order('name', { ascending: true })

  if (savedLocationsError) {
    console.error(savedLocationsError)
    throw savedLocationsError
  }

  const archivedIdentities = new Set(
    savedRows
      .filter((row) => row.archived_at)
      .map((row) => `${normalizeText(row.name).toLocaleLowerCase()}|${normalizeText(row.address).toLocaleLowerCase()}`),
  )

  const usedRows = (usageRows ?? [])
    .filter((row) => !archivedIdentities.has(
      `${normalizeText(row.venue_name).toLocaleLowerCase()}|${normalizeText(row.venue_address).toLocaleLowerCase()}`,
    ))
    .map((row) => ({
      id: normalizeText(row.location_id)
        || `used:${normalizeText(row.venue_name).toLocaleLowerCase()}:${normalizeText(row.venue_address).toLocaleLowerCase()}`,
      name: row.venue_name,
      address: row.venue_address,
      notes: '',
    }))

  return normalizeMatchLocations([
    ...savedRows.filter((row) => !row.archived_at),
    ...usedRows,
  ])
}

export async function archiveMatchLocation({ location, teamId, user } = {}) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)

  const locationName = normalizeText(location?.name)
  const locationAddress = normalizeText(location?.address)
  const locationId = normalizeText(location?.id)
  const savedLocationId = locationId && !locationId.startsWith('used:') ? locationId : null
  const targetTeamId = normalizeText(teamId || user?.activeTeamId)

  if (!targetTeamId || !locationName) {
    throw new Error('Choose a saved location to delete.')
  }

  const { data, error } = await supabase.rpc('archive_match_location_for_team', {
    p_address: locationAddress,
    p_location_id: savedLocationId,
    p_name: locationName,
    p_team_id: targetTeamId,
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  return data
}

export function normalizeMatchLocations(rows = []) {
  const locationsByIdentity = new Map()

  for (const row of rows ?? []) {
    const name = normalizeText(row.name)
    const address = normalizeText(row.address)

    if (!name || !address) {
      continue
    }

    const identity = `${name.toLocaleLowerCase()}|${address.toLocaleLowerCase()}`

    if (!locationsByIdentity.has(identity)) {
      locationsByIdentity.set(identity, {
        id: row.id,
        name,
        address,
        label: `${name} · ${address}`,
        notes: normalizeText(row.notes),
      })
    }
  }

  return [...locationsByIdentity.values()].sort((left, right) => (
    left.label.localeCompare(right.label, undefined, { sensitivity: 'base' })
  ))
}

export async function createMatchDay({ user, match }) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)

  const opponent = normalizeText(match?.opponent)
  const fixtureType = assertValidMatchDayFixtureType(match?.fixtureType)
  const venueName = normalizeText(match?.venueName)
  const venueAddress = normalizeText(match?.venueAddress)
  const teamId = normalizeTeamIdForMatch(user, match)
  const { parentVisible, parentAudience } = buildMatchDayParentVisibility(match)
  const requestScorer = shouldRequestScorer(match)
  const requestLinesman = normalizeBoolean(match?.requestLinesman)
  const requestReferee = normalizeBoolean(match?.requestReferee)
  const homeAway = assertNewMatchHomeAway(match?.homeAway)
  const shirtChoice = assertMatchDayShirtChoice(match?.shirtChoice ?? 'home')
  const notificationTeamName = normalizeTeamNotificationDisplayName(match?.notificationTeamName)
  const clockMode = assertValidMatchClockMode(match?.clockMode ?? 'fixed')
  const matchDurationMinutes = assertValidMatchDurationMinutes(match?.matchDurationMinutes)
  const conclusionRule = normalizeMatchDayConclusionRule(match?.conclusionRule)
  const extraTimeHalfMinutes = normalizeExtraTimeHalfMinutes(match?.extraTimeHalfMinutes)
  const extraTimePeriodCount = normalizeExtraTimePeriodCount(match?.extraTimePeriodCount)
  const fixtureDateTime = validateFixtureDateTime({
    kickoffTime: match?.kickoffTime,
    kickoffTimeTbc: match?.kickoffTimeTbc,
    matchDate: match?.matchDate,
  })

  if (!opponent) {
    throw new Error('Opponent is required.')
  }

  assertMatchDayDateTimeIsCurrentOrFuture(fixtureDateTime.matchDate, fixtureDateTime.kickoffTime)

  if (parentVisible && parentAudience === 'all_team_parents' && !teamId) {
    throw new Error('Choose a team before sharing this fixture with all team parents.')
  }

  const { data: locationId, error: locationError } = await supabase.rpc('upsert_match_location_for_team', {
    p_team_id: teamId,
    p_name: venueName,
    p_address: venueAddress,
    p_notes: '',
  })

  if (locationError) {
    console.error(locationError)
    throw locationError
  }

  const { data, error } = await supabase
    .from('match_days')
    .insert({
      club_id: user.clubId,
      team_id: teamId,
      notification_team_name: notificationTeamName,
      location_id: locationId || null,
      opponent,
      title: normalizeText(match?.title),
      fixture_type: fixtureType,
      match_date: fixtureDateTime.matchDate,
      kickoff_time: fixtureDateTime.kickoffTime || null,
      kickoff_time_tbc: fixtureDateTime.kickoffTimeTbc,
      arrival_time: fixtureDateTime.kickoffTimeTbc ? null : normalizeTime(match?.arrivalTime) || null,
      home_away: homeAway,
      shirt_choice: shirtChoice,
      match_clock_mode: clockMode,
      match_duration_minutes: matchDurationMinutes,
      match_conclusion_rule: conclusionRule,
      extra_time_half_minutes: extraTimeHalfMinutes,
      extra_time_period_count: extraTimePeriodCount,
      venue_name: venueName,
      venue_address: venueAddress,
      pitch_type: assertValidPitchType(match?.pitchType),
      notes: normalizeText(match?.notes),
      scorer_request_message: normalizeText(match?.scorerRequestMessage),
      request_scorer: requestScorer,
      request_linesman: requestLinesman,
      request_referee: requestReferee,
      auto_select_available_players: match?.autoSelectAvailablePlayers !== false,
      parent_visible: parentVisible,
      parent_audience: parentAudience,
      status: normalizeStatus(match?.status || (requestScorer ? 'scorer_request' : 'scheduled')),
      enable_motm_poll: Boolean(match?.enableMotmPoll ?? true),
      motm_notify_results_on_close: Boolean(match?.enableMotmPoll && match?.motmNotifyResultsOnClose),
      motm_poll_expiry_hours: validateMotmExpiryHours(match?.motmPollExpiryHours ?? 2),
      created_by: getEntryUserId(user),
      created_by_name: getEntryUserName(user),
    })
    .select(buildMatchSelect())
    .single()

  if (error) {
    console.error(error)
    throw error
  }

  clearViewCaches()
  invalidateMemoryCacheByPrefix('match-day:')
  await createAuditLog({
    user,
    action: 'match_day_created',
    entityType: 'match_day',
    entityId: data.id,
    metadata: {
      opponent,
      fixtureType,
      conclusionRule,
      teamId,
      venueName,
      pitchType: assertValidPitchType(match?.pitchType),
    },
  })
  await createMatchDayEventLogEntry({
    user,
    match: data,
    eventType: 'match_day_created',
    eventLabel: 'Fixture created',
    newValue: buildMatchDaySnapshot(data),
    metadata: {
      source: 'staff_match_day',
    },
  })

  return normalizeMatchDay({ ...data, clubName: user.clubName })
}

export function applyScorerRequestMessageUpdate(payload, updates) {
  if (!Object.prototype.hasOwnProperty.call(updates ?? {}, 'scorerRequestMessage')) {
    return payload
  }

  if (updates.scorerRequestMessage === undefined) {
    return payload
  }

  payload.scorer_request_message = normalizeText(updates.scorerRequestMessage)
  return payload
}

export async function updateMatchDay({ user, matchId, updates }) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)
  const previousSnapshot = await getMatchDayEventLogSnapshot({ user, matchId })

  const payload = {
    updated_at: new Date().toISOString(),
  }
  const updatesFixtureTiming = updates.matchDate !== undefined
    || updates.kickoffTime !== undefined
    || updates.kickoffTimeTbc !== undefined
  let nextFixtureDateTime = null

  if (updatesFixtureTiming) {
    if (!MATCH_DAY_FIXTURE_TIMING_EDITABLE_STATUSES.has(normalizeStatus(previousSnapshot?.status))) {
      throw new Error('Fixture date and kickoff time can only be changed before the match starts.')
    }

    nextFixtureDateTime = validateFixtureDateTime({
      matchDate: updates.matchDate !== undefined ? updates.matchDate : previousSnapshot?.matchDate,
      kickoffTime: updates.kickoffTime !== undefined ? updates.kickoffTime : previousSnapshot?.kickoffTime,
      kickoffTimeTbc: updates.kickoffTimeTbc !== undefined ? updates.kickoffTimeTbc : previousSnapshot?.kickoffTimeTbc,
    })
    assertMatchDayDateTimeIsCurrentOrFuture(nextFixtureDateTime.matchDate, nextFixtureDateTime.kickoffTime)
    payload.match_date = nextFixtureDateTime.matchDate
    payload.kickoff_time = nextFixtureDateTime.kickoffTime || null
    payload.kickoff_time_tbc = nextFixtureDateTime.kickoffTimeTbc

    if (nextFixtureDateTime.kickoffTimeTbc) {
      payload.arrival_time = null
    }
  }

  if (updates.title !== undefined) payload.title = normalizeText(updates.title)
  if (updates.opponent !== undefined) payload.opponent = normalizeText(updates.opponent)
  if (updates.notificationTeamName !== undefined) {
    payload.notification_team_name = normalizeTeamNotificationDisplayName(updates.notificationTeamName)
  }
  if (updates.fixtureType !== undefined) payload.fixture_type = assertValidMatchDayFixtureType(updates.fixtureType)
  if (updates.arrivalTime !== undefined) {
    const isTimeTbc = nextFixtureDateTime?.kickoffTimeTbc ?? (previousSnapshot?.kickoffTimeTbc === true)
    payload.arrival_time = isTimeTbc ? null : normalizeTime(updates.arrivalTime) || null
  }
  if (updates.homeAway !== undefined) payload.home_away = assertNewMatchHomeAway(updates.homeAway)
  if (updates.shirtChoice !== undefined) payload.shirt_choice = assertMatchDayShirtChoice(updates.shirtChoice)
  if (updates.clockMode !== undefined) payload.match_clock_mode = assertValidMatchClockMode(updates.clockMode)
  if (updates.matchDurationMinutes !== undefined) payload.match_duration_minutes = assertValidMatchDurationMinutes(updates.matchDurationMinutes)
  if (updates.conclusionRule !== undefined) payload.match_conclusion_rule = normalizeMatchDayConclusionRule(updates.conclusionRule)
  if (updates.extraTimeHalfMinutes !== undefined) payload.extra_time_half_minutes = normalizeExtraTimeHalfMinutes(updates.extraTimeHalfMinutes)
  if (updates.extraTimePeriodCount !== undefined) payload.extra_time_period_count = normalizeExtraTimePeriodCount(updates.extraTimePeriodCount)
  if (updates.venueName !== undefined) payload.venue_name = normalizeText(updates.venueName)
  if (updates.venueAddress !== undefined) payload.venue_address = normalizeText(updates.venueAddress)
  if (updates.pitchType !== undefined) payload.pitch_type = assertValidPitchType(updates.pitchType)
  if (updates.notes !== undefined) payload.notes = normalizeText(updates.notes)
  applyScorerRequestMessageUpdate(payload, updates)
  if (updates.requestScorer !== undefined) payload.request_scorer = normalizeBoolean(updates.requestScorer)
  if (updates.requestLinesman !== undefined) payload.request_linesman = normalizeBoolean(updates.requestLinesman)
  if (updates.requestReferee !== undefined) payload.request_referee = normalizeBoolean(updates.requestReferee)
  if (updates.autoSelectAvailablePlayers !== undefined) payload.auto_select_available_players = normalizeBoolean(updates.autoSelectAvailablePlayers)
  if (updates.enableMotmPoll !== undefined) payload.enable_motm_poll = normalizeBoolean(updates.enableMotmPoll)
  if (updates.motmPollExpiryHours !== undefined) {
    const expiryHours = validateMotmExpiryHours(updates.motmPollExpiryHours)
    payload.motm_poll_expiry_hours = expiryHours
  }
  if (updates.motmNotifyResultsOnClose !== undefined) payload.motm_notify_results_on_close = normalizeBoolean(updates.motmNotifyResultsOnClose)
  if (payload.enable_motm_poll === false) payload.motm_notify_results_on_close = false
  if (updates.parentVisible !== undefined) {
    payload.parent_visible = updates.parentVisible !== false
    if (updates.parentVisible === false) {
      payload.parent_audience = 'none'
    }
  }
  if (updates.parentAudience !== undefined) payload.parent_audience = updates.parentVisible === false ? 'none' : normalizeParentAudience(updates.parentAudience)
  if (updates.status !== undefined) {
    payload.status = normalizeStatus(updates.status)
    payload.cancellation_reason = payload.status === 'cancelled' ? normalizeText(updates.cancellationReason) : null
  } else if (updates.cancellationReason !== undefined) payload.cancellation_reason = normalizeText(updates.cancellationReason)
  if (updates.homeScore !== undefined) payload.home_score = Math.max(Number(updates.homeScore ?? 0), 0)
  if (updates.awayScore !== undefined) payload.away_score = Math.max(Number(updates.awayScore ?? 0), 0)
  if (updates.phaseStartedAt !== undefined) payload.phase_started_at = updates.phaseStartedAt || null

  if (payload.venue_name) {
    const { data: locationId, error: locationError } = await supabase.rpc('upsert_match_location_for_team', {
      p_team_id: previousSnapshot?.teamId || user.activeTeamId,
      p_name: payload.venue_name,
      p_address: payload.venue_address ?? '',
      p_notes: '',
    })

    if (locationError) {
      console.error(locationError)
      throw locationError
    }

    payload.location_id = locationId || null
  }

  let query = supabase
    .from('match_days')
    .update(payload)
    .eq('id', matchId)
    .eq('club_id', user.clubId)
    .is('deleted_at', null)

  query = scopeMatchDayQueryToActiveTeam(query, user)

  const { data, error } = await query
    .select(buildMatchSelect())
    .single()

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  const normalizedMatch = normalizeMatchDay({ ...data, clubName: user.clubName })
  const nextSnapshot = buildMatchDaySnapshotFromMatch(normalizedMatch)
  const { previousValue, newValue } = buildChangedSnapshot(previousSnapshot, nextSnapshot)
  const updatedFields = Object.keys(newValue ?? {})
  const eventType = updatedFields.length === 1 && updatedFields.includes('notes') ? 'note_updated' : 'match_day_updated'

  await createMatchDayEventLogEntry({
    user,
    match: normalizedMatch,
    eventType,
    eventLabel: eventType === 'note_updated' ? 'Note updated' : 'Fixture updated',
    previousValue,
    newValue,
    metadata: {
      fields: updatedFields,
      source: 'staff_match_day',
    },
  })

  return getMatchDay({ user, matchDayId: normalizedMatch.id })
}

function normalizeMatchDayTimerResult(data, fallbackMatch = {}) {
  const result = data ?? {}

  return {
    id: result.id ?? result.matchDayId ?? result.match_day_id ?? fallbackMatch.id ?? '',
    status: normalizeStatus(result.status ?? fallbackMatch.status),
    phaseStartedAt: result.phaseStartedAt ?? result.phase_started_at ?? fallbackMatch.phaseStartedAt ?? '',
    timerStartedAt: result.timerStartedAt ?? result.timer_started_at ?? '',
    timerPausedAt: result.timerPausedAt ?? result.timer_paused_at ?? '',
    timerElapsedSeconds: normalizeNonNegativeInteger(result.timerElapsedSeconds ?? result.timer_elapsed_seconds),
    timerStatus: normalizeTimerStatus(result.timerStatus ?? result.timer_status),
    fullTimeResumeStatus: result.fullTimeResumeStatus ?? result.full_time_resume_status ?? fallbackMatch.fullTimeResumeStatus ?? '',
    concludedAt: result.concludedAt ?? result.concluded_at ?? fallbackMatch.concludedAt ?? '',
    concludedBy: result.concludedBy ?? result.concluded_by ?? fallbackMatch.concludedBy ?? '',
    conclusionRule: normalizeMatchDayConclusionRule(result.conclusionRule ?? result.match_conclusion_rule ?? fallbackMatch.conclusionRule),
    currentMatchPhase: normalizeText(result.currentMatchPhase ?? result.current_match_phase ?? fallbackMatch.currentMatchPhase) || 'pre_match',
    extraTimeHalfMinutes: normalizeExtraTimeHalfMinutes(result.extraTimeHalfMinutes ?? result.extra_time_half_minutes ?? fallbackMatch.extraTimeHalfMinutes),
    extraTimePeriodCount: normalizeExtraTimePeriodCount(result.extraTimePeriodCount ?? result.extra_time_period_count ?? fallbackMatch.extraTimePeriodCount),
    normalTimeHomeScore: normalizeOptionalNonNegativeInteger(result.normalTimeHomeScore ?? result.normal_time_home_score ?? fallbackMatch.normalTimeHomeScore),
    normalTimeAwayScore: normalizeOptionalNonNegativeInteger(result.normalTimeAwayScore ?? result.normal_time_away_score ?? fallbackMatch.normalTimeAwayScore),
    extraTimeHomeScore: normalizeOptionalNonNegativeInteger(result.extraTimeHomeScore ?? result.extra_time_home_score ?? fallbackMatch.extraTimeHomeScore),
    extraTimeAwayScore: normalizeOptionalNonNegativeInteger(result.extraTimeAwayScore ?? result.extra_time_away_score ?? fallbackMatch.extraTimeAwayScore),
    homeShootoutScore: normalizeNonNegativeInteger(result.homeShootoutScore ?? result.home_shootout_score ?? fallbackMatch.homeShootoutScore),
    awayShootoutScore: normalizeNonNegativeInteger(result.awayShootoutScore ?? result.away_shootout_score ?? fallbackMatch.awayShootoutScore),
    shootoutWinner: normalizeText(result.shootoutWinner ?? result.shootout_winner ?? fallbackMatch.shootoutWinner),
    updatedAt: result.updatedAt ?? result.updated_at ?? '',
  }
}

export async function setMatchDayTimerState({ user, match, matchId, action }) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)

  const normalizedMatchId = normalizeText(match?.id ?? matchId)
  const normalizedAction = normalizeText(action)

  if (!normalizedMatchId) {
    throw new Error('Choose a match day first.')
  }

  if (!MATCH_DAY_TIMER_ACTIONS.has(normalizedAction)) {
    throw new Error('Choose a supported match clock action.')
  }

  if (match?.id) {
    assertMatchInActiveTeamScope(user, match)
  }

  await assertMatchDayRecordInActiveTeamScope(user, normalizedMatchId)

  const { data, error } = await supabase.rpc('set_match_day_timer_state', {
    match_day_id_value: normalizedMatchId,
    action_value: normalizedAction,
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return normalizeMatchDayTimerResult(data, match)
}

export async function startMatchDay({ user, match, matchId } = {}) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)

  const normalizedMatchId = normalizeText(match?.id ?? matchId)
  if (!normalizedMatchId) {
    throw new Error('Choose a match to start.')
  }

  if (match?.id) {
    assertMatchInActiveTeamScope(user, match)
  }

  await assertMatchDayRecordInActiveTeamScope(user, normalizedMatchId)

  const { data, error } = await supabase.rpc('start_match_day', {
    match_day_id_value: normalizedMatchId,
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return normalizeMatchDayTimerResult(data, match)
}

export async function startParentScorerMatchDay({ match, matchId } = {}) {
  const normalizedMatchId = normalizeText(match?.id ?? matchId)
  if (!normalizedMatchId) {
    throw new Error('Choose a match to start.')
  }

  const { data, error } = await supabase.rpc('start_match_day', {
    match_day_id_value: normalizedMatchId,
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return normalizeMatchDayTimerResult(data, match)
}

export async function setMatchDayExtendedState({ user, match, matchId, action }) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)

  const normalizedMatchId = normalizeText(match?.id ?? matchId)
  const normalizedAction = normalizeText(action)
  if (!normalizedMatchId || !normalizedAction) {
    throw new Error('Choose a match and extended match action first.')
  }
  if (match?.id) assertMatchInActiveTeamScope(user, match)
  await assertMatchDayRecordInActiveTeamScope(user, normalizedMatchId)

  const { data, error } = await supabase.rpc('set_match_day_extended_state', {
    match_day_id_value: normalizedMatchId,
    action_value: normalizedAction,
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return normalizeMatchDayTimerResult(data, match)
}

export async function recordMatchDayShootoutKick({ user, match, kick }) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)
  assertMatchInActiveTeamScope(user, match)

  const { data, error } = await supabase.rpc('record_match_day_shootout_kick', {
    match_day_id_value: match.id,
    team_side_value: normalizeText(kick?.teamSide) === 'opponent' ? 'opponent' : 'club',
    outcome_value: normalizeText(kick?.outcome) === 'missed' ? 'missed' : 'scored',
    player_name_value: normalizeText(kick?.playerName),
    notes_value: normalizeText(kick?.notes),
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return normalizeMatchDayShootoutKick(data)
}

export async function voidMatchDayShootoutKick({ user, match, kickId, reason = 'Corrected shootout kick' }) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)
  assertMatchInActiveTeamScope(user, match)

  const { data, error } = await supabase.rpc('void_match_day_shootout_kick', {
    match_day_id_value: match.id,
    kick_id_value: kickId,
    reason_value: normalizeText(reason),
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return data
}

const MATCH_DAY_VOLUNTEER_ROLES = new Set(['scorer', 'linesman', 'referee'])

export async function selectMatchDayVolunteer({ user, match, volunteer, role = 'scorer', selected = true }) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)
  assertMatchInActiveTeamScope(user, match)

  const normalizedRole = normalizeText(role)

  if (!MATCH_DAY_VOLUNTEER_ROLES.has(normalizedRole)) {
    throw new Error('Choose a valid volunteer role.')
  }

  if (!match?.id || !volunteer?.requestId) {
    throw new Error('Choose a volunteer response first.')
  }

  await assertMatchDayRecordInActiveTeamScope(user, match.id)

  const { data: sessionData } = await supabase.auth.getSession()
  const accessToken = sessionData?.session?.access_token || ''

  if (!accessToken) {
    throw new Error('Login is required.')
  }

  const response = await fetch('/.netlify/functions/select-match-day-volunteer', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      matchDayId: match.id,
      confirmedByCoach: volunteer.confirmedByCoach === true,
      parentLinkId: volunteer.parentLinkId || '',
      requestId: volunteer.requestId,
      role: normalizedRole,
      selected: selected !== false,
    }),
  })
  const result = await response.json().catch(() => ({}))

  if (!response.ok || result.success === false) {
    throw new Error(result.message || 'Volunteer selection could not be updated.')
  }

  invalidateMemoryCacheByPrefix('match-day:')
  return result
}

export async function selectMatchDayScorer({ user, match, interest }) {
  assertMatchInActiveTeamScope(user, match)
  return selectMatchDayVolunteer({ user, match, volunteer: interest, role: 'scorer', selected: true })
}

export async function addStaffMatchDayGoal({ user, match, goal, requestId = '' }) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)
  assertMatchInActiveTeamScope(user, match)
  assertMatchDayHasStarted(match)

  const teamSide = normalizeText(goal?.teamSide) === 'opponent' ? 'opponent' : 'club'
  const { data, error } = await supabase.rpc('record_match_day_goal_v2', {
    match_day_id_value: match.id,
    parent_link_id_value: null,
    team_side_value: teamSide,
    scorer_name_value: normalizeText(goal?.scorerName),
    scorer_shirt_number_value: normalizeText(goal?.scorerShirtNumber),
    assist_name_value: normalizeText(goal?.assistName),
    assist_shirt_number_value: normalizeText(goal?.assistShirtNumber),
    minute_value: assertValidMatchDayEventMinute(goal?.minute),
    notes_value: normalizeText(goal?.notes),
    is_penalty_goal_value: goal?.isPenaltyGoal === true,
    request_id_value: createMatchDayRequestId(requestId),
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return normalizeMatchDayEvent(data)
}

export async function updateStaffMatchDayScore({ user, match, homeScore, awayScore, requestId = '' }) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)
  assertMatchInActiveTeamScope(user, match)
  assertMatchDayHasStarted(match)

  const { error } = await supabase.rpc('record_match_day_score_correction_v2', {
    match_day_id_value: match.id,
    parent_link_id_value: null,
    home_score_value: Number(homeScore ?? 0),
    away_score_value: Number(awayScore ?? 0),
    notes_value: 'Score corrected by Coaches',
    request_id_value: createMatchDayRequestId(requestId),
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return getMatchDay({ user, matchDayId: match.id })
}

export async function resetPreviousMatchDayResults({ user, teamId = '' } = {}) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)

  let query = supabase
    .from('match_days')
    .update({
      previous_hidden_at: new Date().toISOString(),
      previous_hidden_by: getEntryUserId(user),
      updated_at: new Date().toISOString(),
    })
    .eq('club_id', user.clubId)
    .not('concluded_at', 'is', null)
    .is('previous_hidden_at', null)
    .is('deleted_at', null)

  const normalizedTeamId = normalizeText(teamId) || user.activeTeamId || ''

  if (normalizedTeamId && normalizedTeamId !== user.activeTeamId) {
    throw new Error('This match day is not linked to your active team.')
  }

  if (normalizedTeamId) {
    query = query.eq('team_id', normalizedTeamId)
  }

  const { error } = await query

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
}

export async function deleteMatchDayFixture({ user, match } = {}) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)
  assertMatchInActiveTeamScope(user, match)
  const matchDayId = normalizeText(match?.id)
  const teamId = normalizeText(match?.teamId)
  if (!matchDayId || !teamId) throw new Error('Choose a fixture and team to delete.')
  const { data, error } = await supabase.rpc('delete_match_day_fixture_for_team', {
    p_match_day_id: matchDayId,
    p_team_id: teamId,
  })
  if (error) throw error
  if (data?.deleted !== true) throw new Error('Fixture deletion could not be confirmed. Refresh Calendar before retrying.')
  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  clearViewCaches()
  return data
}

export async function deletePreviousMatchDay({ user, match } = {}) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)
  assertMatchInActiveTeamScope(user, match)

  if (Number(user?.roleRank ?? 0) < 50) {
    throw new Error('Manager or Team Admin access is required to delete a previous game.')
  }

  const matchDayId = normalizeText(match?.id)
  if (!matchDayId) {
    throw new Error('Choose a previous game to delete.')
  }

  const { data, error } = await supabase.rpc('delete_previous_match_day_v2', {
    match_day_id_value: matchDayId,
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  clearViewCaches()

  return data && typeof data === 'object'
    ? data
    : { matchDayId, deleted: true, alreadyDeleted: false }
}

export async function saveMatchDayFinalReport({ user, match, staffNotes = '' } = {}) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)
  assertMatchInActiveTeamScope(user, match)

  if (!isFinalMatchReportAvailable(match)) {
    throw new Error('The final match report is available after full time.')
  }

  const { data, error } = await supabase.rpc('save_match_day_final_report', {
    match_day_id_value: match.id,
    staff_notes_value: validateFinalMatchReportNotes(staffNotes),
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  return normalizeMatchDayFinalReport(data)
}

export async function getParentPortalMatchDays({ parentLinkId, clubName }) {
  const normalizedParentLinkId = normalizeText(parentLinkId)

  if (!normalizedParentLinkId) {
    return []
  }

  const [
    { data, error },
    { data: extendedData, error: extendedError },
    { data: confirmedTeamData, error: confirmedTeamError },
    { data: scorerGameModeData, error: scorerGameModeError },
    { data: formationPlanData, error: formationPlanError },
    { data: shirtChoiceData, error: shirtChoiceError },
    { data: cancelledData, error: cancelledError },
  ] = await Promise.all([
    supabase.rpc('get_parent_portal_match_days', { parent_link_id_value: normalizedParentLinkId }),
    supabase.rpc('get_parent_portal_match_day_extended_state', { parent_link_id_value: normalizedParentLinkId }),
    supabase.rpc('get_parent_portal_confirmed_teams', { parent_link_id_value: normalizedParentLinkId }),
    supabase.rpc('get_parent_scorer_game_mode_match_ids', { parent_link_id_value: normalizedParentLinkId }),
    Promise.resolve({ data: [], error: null }),
    supabase.rpc('get_parent_portal_match_shirt_choices', { parent_link_id_value: normalizedParentLinkId }),
    supabase.rpc('get_parent_cancelled_match_days', { parent_link_id_value: normalizedParentLinkId }),
  ])

  if (error) {
    console.error(error)
    throw error
  }

  if (extendedError) {
    console.error(extendedError)
    throw extendedError
  }

  if (confirmedTeamError) {
    console.error(confirmedTeamError)
    throw confirmedTeamError
  }

  if (scorerGameModeError) {
    console.error(scorerGameModeError)
    throw scorerGameModeError
  }

  if (formationPlanError) {
    console.error(formationPlanError)
    throw formationPlanError
  }

  if (cancelledError) throw cancelledError

  if (shirtChoiceError) {
    console.error(shirtChoiceError)
    throw shirtChoiceError
  }

  const extendedByMatchId = new Map((extendedData ?? []).map((row) => [row.match_day_id ?? row.matchDayId, row]))
  const confirmedTeamByMatchId = new Map(
    (confirmedTeamData ?? []).map((row) => [
      row.match_day_id ?? row.matchDayId,
      row.selected_player_names ?? row.selectedPlayerNames ?? [],
    ]),
  )
  const scorerGameModeMatchIds = new Set(
    (scorerGameModeData ?? []).map((row) => String(row.match_day_id ?? row.matchDayId ?? '')),
  )
  const formationPlansByMatchId = new Map()
  for (const row of (formationPlanData ?? [])) {
    const plan = {
      boardId: normalizeText(row.board_id ?? row.boardId ?? row.formation_board_id ?? row.formationBoardId),
      id: row.publication_id ?? row.publicationId ?? '',
      publicationNumber: Number(row.publication_number ?? row.publicationNumber ?? 0),
      title: normalizeText(row.board_title_snapshot ?? row.boardTitleSnapshot),
      publishedAt: row.published_at ?? row.publishedAt ?? '',
      gameFormat: normalizeText(row.game_format ?? row.gameFormat),
      formationPresetKey: normalizeText(row.formation_preset_key ?? row.formationPresetKey),
      pitchOrientation: normalizeText(row.pitch_orientation ?? row.pitchOrientation) || 'portrait',
      shirtKit: normalizeFormationBoardShirtKit(row.shirt_kit ?? row.shirtKit),
      placements: Array.isArray(row.placements) ? row.placements : [],
      bench: Array.isArray(row.bench) ? row.bench : [],
    }
    const matchId = String(row.match_day_id ?? row.matchDayId ?? '')
    formationPlansByMatchId.set(matchId, [...(formationPlansByMatchId.get(matchId) || []), plan])
  }
  const shirtChoiceByMatchId = new Map((shirtChoiceData ?? []).map((row) => [
    String(row.match_day_id ?? row.matchDayId ?? ''),
    normalizeMatchDayShirtChoice(row.shirt_choice ?? row.shirtChoice),
  ]))

  const matches = (data ?? []).map((row) => {
    const extended = extendedByMatchId.get(row.id) ?? {}
    const contextByEventId = new Map((extended.event_contexts ?? extended.eventContexts ?? []).map((context) => [context.id, context]))
    const events = (row.events ?? []).map((event) => ({
      ...event,
      ...(contextByEventId.get(event.id) ?? {}),
    }))

    return {
      ...normalizeParentPortalMatchDay({
      ...row,
      ...extended,
      clubName,
      shirt_choice: shirtChoiceByMatchId.get(String(row.id)),
      is_scorer: scorerGameModeMatchIds.has(String(row.id)),
      selected_player_names: confirmedTeamByMatchId.get(row.id) ?? [],
      events,
      }),
      formationPlans: formationPlansByMatchId.get(String(row.id)) || [],
      formationPlan: (formationPlansByMatchId.get(String(row.id)) || [])[0] || null,
    }
  })

  matches.push(...(cancelledData ?? []).map((row) => normalizeParentPortalMatchDay({ ...row, clubName })))
  return attachMatchDayPresentationStates(matches)
}

export async function getParentPortalMatchDayPlayers({ parentLinkId }) {
  const normalizedParentLinkId = normalizeText(parentLinkId)

  if (!normalizedParentLinkId) {
    return []
  }

  const { data, error } = await supabase.rpc('get_parent_portal_match_day_players', {
    parent_link_id_value: normalizedParentLinkId,
  })

  if (error) {
    console.error(error)
    throw error
  }

  return (data ?? []).map((row) => ({
    id: row.id ?? '',
    playerName: normalizeText(row.player_name ?? row.playerName),
    shirtNumber: normalizeText(row.shirt_number ?? row.shirtNumber),
    status: normalizeText(row.status) || 'active',
  }))
}

export async function expressMatchDayScorerInterest({ parentLinkId, matchDayId, message = '' }) {
  const { data, error } = await supabase.rpc('express_match_day_scorer_interest', {
    parent_link_id_value: parentLinkId,
    match_day_id_value: matchDayId,
    message_value: message,
  })

  if (error) {
    console.error(error)
    throw error
  }

  return data
}

export async function updateMatchDayScoreAsScorer({ parentLinkId, matchDayId, homeScore, awayScore, requestId = '' }) {
  const { data, error } = await supabase.rpc('record_match_day_score_correction_v2', {
    parent_link_id_value: parentLinkId,
    match_day_id_value: matchDayId,
    home_score_value: Number(homeScore ?? 0),
    away_score_value: Number(awayScore ?? 0),
    notes_value: 'Score corrected by parent scorer',
    request_id_value: createMatchDayRequestId(requestId),
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return data
}

export async function setParentScorerMatchDayTimerState({ match, matchId, action }) {
  const normalizedMatchId = normalizeText(match?.id ?? matchId)
  const normalizedAction = normalizeText(action)

  if (!normalizedMatchId) {
    throw new Error('Choose a match day first.')
  }

  if (!MATCH_DAY_TIMER_ACTIONS.has(normalizedAction)) {
    throw new Error('Choose a supported match clock action.')
  }

  const { data, error } = await supabase.rpc('set_match_day_timer_state', {
    match_day_id_value: normalizedMatchId,
    action_value: normalizedAction,
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return normalizeMatchDayTimerResult(data, match)
}

export async function setParentScorerMatchDayExtendedState({ match, matchId, action }) {
  const normalizedMatchId = normalizeText(match?.id ?? matchId)
  const normalizedAction = normalizeText(action)
  if (!normalizedMatchId || !normalizedAction) {
    throw new Error('Choose a match and extended match action first.')
  }

  const { data, error } = await supabase.rpc('set_match_day_extended_state', {
    match_day_id_value: normalizedMatchId,
    action_value: normalizedAction,
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return normalizeMatchDayTimerResult(data, match)
}

export async function recordParentScorerShootoutKick({ match, matchId, kick }) {
  const normalizedMatchId = normalizeText(match?.id ?? matchId)
  if (!normalizedMatchId) throw new Error('Choose a match first.')

  const { data, error } = await supabase.rpc('record_match_day_shootout_kick', {
    match_day_id_value: normalizedMatchId,
    team_side_value: normalizeText(kick?.teamSide) === 'opponent' ? 'opponent' : 'club',
    outcome_value: normalizeText(kick?.outcome) === 'missed' ? 'missed' : 'scored',
    player_name_value: normalizeText(kick?.playerName),
    notes_value: normalizeText(kick?.notes),
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return normalizeMatchDayShootoutKick(data)
}

export async function voidParentScorerShootoutKick({ match, matchId, kickId, reason = 'Corrected shootout kick' }) {
  const normalizedMatchId = normalizeText(match?.id ?? matchId)
  if (!normalizedMatchId || !kickId) throw new Error('Choose a match and shootout kick first.')

  const { data, error } = await supabase.rpc('void_match_day_shootout_kick', {
    match_day_id_value: normalizedMatchId,
    kick_id_value: kickId,
    reason_value: normalizeText(reason),
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return data
}

function normalizeGoalCorrectionResult(data) {
  const result = data ?? {}
  const event = result.event ? normalizeMatchDayEvent(result.event) : null

  return {
    matchDayId: result.matchDayId ?? result.match_day_id ?? event?.matchDayId ?? '',
    homeScore: Number(result.homeScore ?? result.home_score ?? event?.homeScore ?? 0),
    awayScore: Number(result.awayScore ?? result.away_score ?? event?.awayScore ?? 0),
    status: normalizeText(result.status),
    event,
  }
}

function normalizeMatchDayEventVoidResult(data) {
  const result = data ?? {}
  const event = result.event ? normalizeMatchDayEvent(result.event) : null
  const events = Array.isArray(result.events) ? result.events.map(normalizeMatchDayEvent) : []

  return {
    matchDayId: result.matchDayId ?? result.match_day_id ?? event?.matchDayId ?? '',
    homeScore: Number(result.homeScore ?? result.home_score ?? event?.homeScore ?? 0),
    awayScore: Number(result.awayScore ?? result.away_score ?? event?.awayScore ?? 0),
    status: normalizeText(result.status),
    event,
    events,
  }
}

function getSafeMatchDayEventVoidError(error) {
  const message = normalizeText(error?.message).toLowerCase()

  if (message.includes('already voided')) {
    return new Error('This timeline event is already voided. Refresh Match Day to see the latest history.')
  }

  if (message.includes('coach or manager access') || message.includes('login is required')) {
    return new Error('Coach or manager access is required to void this event.')
  }

  if (message.includes('reason') || message.includes('short note')) {
    return new Error('Choose a valid reason for undo and complete the required note.')
  }

  if (message.includes('could not be found') || message.includes('cannot be voided')) {
    return new Error('This timeline event is unavailable or cannot be voided.')
  }

  return new Error('This event could not be voided. Refresh Match Day and try again.')
}

function buildGoalCorrectionPayload({ match, event, parentLinkId = '', goal = {}, reason = '' }) {
  const sourceEvent = event || {}

  return {
    match_day_id_value: match?.id || sourceEvent.matchDayId || sourceEvent.match_day_id,
    goal_event_id_value: sourceEvent.id,
    parent_link_id_value: normalizeText(parentLinkId) || null,
    team_side_value: normalizeText(goal?.teamSide ?? sourceEvent.teamSide ?? sourceEvent.team_side) === 'opponent' ? 'opponent' : 'club',
    scorer_name_value: normalizeText(goal?.scorerName ?? sourceEvent.scorerName ?? sourceEvent.scorer_name),
    scorer_shirt_number_value: normalizeText(goal?.scorerShirtNumber ?? sourceEvent.scorerShirtNumber ?? sourceEvent.scorer_shirt_number),
    assist_name_value: normalizeText(goal?.assistName ?? sourceEvent.assistName ?? sourceEvent.assist_name),
    assist_shirt_number_value: normalizeText(goal?.assistShirtNumber ?? sourceEvent.assistShirtNumber ?? sourceEvent.assist_shirt_number),
    minute_value: goal?.minute === '' || goal?.minute === null || goal?.minute === undefined ? null : Number(goal.minute),
    notes_value: normalizeText(goal?.notes ?? sourceEvent.notes),
    correction_reason_value: normalizeText(reason),
  }
}

export async function correctStaffMatchDayGoal({ user, match, event, goal, reason = '' }) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)
  assertMatchInActiveTeamScope(user, match)

  const payload = buildGoalCorrectionPayload({
    match,
    event,
    goal,
    reason,
  })
  delete payload.parent_link_id_value
  const ownGoal = (goal?.isOwnGoal ?? event?.isOwnGoal ?? event?.is_own_goal) === true
  const { data, error } = await supabase.rpc('correct_coach_match_day_goal_v2', {
    ...payload,
    scorer_player_id_value: normalizeText(goal?.scorerPlayerId ?? event?.scorerPlayerId ?? event?.scorer_player_id) || null,
    assist_player_id_value: ownGoal ? null : normalizeText(goal?.assistPlayerId ?? event?.assistPlayerId ?? event?.assist_player_id) || null,
    is_own_goal_value: ownGoal,
    is_penalty_goal_value: !ownGoal && (goal?.isPenaltyGoal ?? event?.isPenaltyGoal ?? event?.is_penalty_goal) === true,
    stoppage_minute_value: Number(goal?.stoppageMinute ?? event?.stoppageMinute ?? event?.stoppage_minute) || null,
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  return normalizeGoalCorrectionResult(data)
}

export async function correctStaffConcludedMatchDaySubstitution({ user, match, event, details, changeId, expectedUpdatedAt }) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)
  assertMatchInActiveTeamScope(user, match)
  if (!match.concludedAt || match.status !== 'full_time' || event?.eventType !== 'substitution' || event.eventStatus === 'voided') {
    throw new Error('Choose an active substitution in a concluded match.')
  }
  const { data, error } = await supabase.rpc('save_coach_concluded_match_event', {
    match_id: match.id,
    expected_updated_at: expectedUpdatedAt,
    change_id: createMatchDayRequestId(changeId),
    event_id: event.id,
    operation: 'save',
    details: { ...details, eventType: 'substitution', teamSide: event.teamSide },
  })
  if (error) throw error
  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return normalizeMatchDayEvent(data)
}

export async function voidStaffMatchDayGoal({ user, match, event, reason = '' }) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)
  assertMatchInActiveTeamScope(user, match)

  const { data, error } = await supabase.rpc('void_coach_match_day_event_v1', {
    match_day_id_value: match?.id || event?.matchDayId || event?.match_day_id,
    event_id_value: event?.id,
    reason_code_value: 'added_by_mistake',
    note_value: normalizeText(reason),
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  return normalizeGoalCorrectionResult(data)
}

export async function voidStaffMatchDayEvent({ user, match, event, reasonCode = '', note = '' }) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)
  assertMatchInActiveTeamScope(user, match)

  const validatedUndo = validateMatchDayEventUndoInput({
    eventType: event?.eventType ?? event?.event_type,
    note,
    reasonCode,
  })

  const { data, error } = await supabase.rpc('void_coach_match_day_event_v1', {
    match_day_id_value: match?.id || event?.matchDayId || event?.match_day_id,
    event_id_value: event?.id,
    reason_code_value: validatedUndo.reasonCode,
    note_value: validatedUndo.note,
  })

  if (error) {
    console.error(error)
    throw getSafeMatchDayEventVoidError(error)
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return normalizeMatchDayEventVoidResult(data)
}

export async function addStaffMatchDayEvent({ user, match, event, requestId = '' }) {
  await blockDemoMutation(user)
  assertStaffMatchDayAccess(user)
  assertMatchInActiveTeamScope(user, match)
  assertMatchDayHasStarted(match)

  const eventType = normalizeText(event?.eventType)
  if (!MATCH_DAY_STAFF_EVENT_TYPES.has(eventType)) {
    throw new Error('Choose a supported Match Day event type.')
  }

  const teamSide = normalizeText(event?.teamSide) === 'opponent' ? 'opponent' : 'club'

  const { data, error } = await supabase.rpc('record_match_day_staff_event_v2', {
    match_day_id_value: match.id,
    event_type_value: eventType,
    team_side_value: teamSide,
    minute_value: assertValidMatchDayEventMinute(event?.minute),
    player_name_value: normalizeText(event?.playerName),
    player_shirt_number_value: normalizeText(event?.playerShirtNumber),
    player_on_name_value: normalizeText(event?.playerOnName),
    player_on_shirt_number_value: normalizeText(event?.playerOnShirtNumber),
    notes_value: normalizeText(event?.notes),
    request_id_value: createMatchDayRequestId(requestId),
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')

  return normalizeMatchDayEvent(data)
}

export async function addMatchDayGoalAsScorer({ parentLinkId, matchDayId, goal, requestId = '' }) {
  const { data, error } = await supabase.rpc('record_match_day_goal_v2', {
    parent_link_id_value: parentLinkId,
    match_day_id_value: matchDayId,
    team_side_value: normalizeText(goal?.teamSide) === 'opponent' ? 'opponent' : 'club',
    scorer_name_value: normalizeText(goal?.scorerName),
    scorer_shirt_number_value: normalizeText(goal?.scorerShirtNumber),
    assist_name_value: normalizeText(goal?.assistName),
    assist_shirt_number_value: normalizeText(goal?.assistShirtNumber),
    minute_value: assertValidMatchDayEventMinute(goal?.minute),
    notes_value: normalizeText(goal?.notes),
    is_penalty_goal_value: goal?.isPenaltyGoal === true,
    request_id_value: createMatchDayRequestId(requestId),
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('match-day:')
  invalidateMemoryCacheByPrefix('parent-match-day:')
  return data?.id || data
}

export async function correctMatchDayGoalAsScorer({ parentLinkId, match, event, goal, reason = '' }) {
  const { data, error } = await supabase.rpc('correct_match_day_goal', buildGoalCorrectionPayload({
    parentLinkId,
    match,
    event,
    goal,
    reason,
  }))

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('parent-match-day:')
  return normalizeGoalCorrectionResult(data)
}

export async function voidMatchDayGoalAsScorer({ parentLinkId, match, event, reason = '' }) {
  const { data, error } = await supabase.rpc('void_match_day_goal', {
    match_day_id_value: match?.id || event?.matchDayId || event?.match_day_id,
    goal_event_id_value: event?.id,
    parent_link_id_value: parentLinkId,
    reason_value: normalizeText(reason),
  })

  if (error) {
    console.error(error)
    throw error
  }

  invalidateMemoryCacheByPrefix('parent-match-day:')
  return normalizeGoalCorrectionResult(data)
}
