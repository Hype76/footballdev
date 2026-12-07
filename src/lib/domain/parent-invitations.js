import { excludeDeletedParentOccurrences, excludeStaleParentTrainingRequests, expandCancelledParentSeries } from '../parent-cancelled-series.js'
import { supabase } from '../supabase-client.js'

const ATTENDANCE_RESPONSE_OPTIONS = [
  { value: 'available', label: 'Available' },
  { value: 'unavailable', label: 'Unavailable' },
  { value: 'maybe', label: 'Maybe' },
]

const TRAINING_RESPONSE_OPTIONS = [
  { value: 'available', label: 'Attending' },
  { value: 'unavailable', label: 'Not attending' },
  { value: 'maybe', label: 'Maybe' },
]

const ROLE_RESPONSE_OPTIONS = [
  { value: 'yes', label: 'Accept offer' },
  { value: 'no', label: 'Decline offer' },
]

const ACTION_REQUIRED_RESPONSES = new Set(['awaiting_response', 'no_response'])
const ACCEPTED_RESPONSES = new Set(['accepted', 'available', 'yes'])
const DECLINED_RESPONSES = new Set(['declined', 'unavailable', 'no'])
const PLAYER_INVITATION_TYPES = new Set(['calendar_attendance', 'training_attendance', 'match_attendance'])
const CLOSED_INVITATION_STATES = new Set(['cancelled', 'closed', 'expired', 'withdrawn'])
const CLOSED_EVENT_STATES = new Set(['cancelled', 'postponed', 'full_time', 'concluded', 'closed'])
const COMPLETED_EVENT_STATES = new Set(['full_time', 'concluded'])

export const PARENT_INVITATION_VIEWS = Object.freeze({
  pending: 'pending',
  upcoming: 'upcoming',
  history: 'history',
})

export const PARENT_CALENDAR_VISUAL_STATES = Object.freeze({
  accepted: 'accepted',
  declined: 'declined',
  actionRequired: 'action_required',
  informational: 'informational',
  past: 'past',
  cancelledOrPostponed: 'cancelled_or_postponed',
})

export const PARENT_PLAYER_PARTICIPATION_STATES = Object.freeze({
  accepted: 'accepted',
  available: 'available',
  declined: 'declined',
  unavailable: 'unavailable',
  responseRequired: 'response_required',
  noResponseRequired: 'no_response_required',
  selected: 'selected',
  confirmed: 'confirmed',
  closed: 'closed',
})

export const PARENT_VOLUNTEER_STATES = Object.freeze({
  noOffer: 'no_offer',
  responseRequired: 'response_required',
  accepted: 'accepted',
  declined: 'declined',
  selected: 'selected',
  confirmed: 'confirmed',
  withdrawn: 'withdrawn',
  locked: 'locked',
  closed: 'closed',
})

function normalizeText(value) {
  return String(value ?? '').trim()
}

function normalizeBoolean(value) {
  return value === true || value === 'true'
}

function normalizeInvitationType(value) {
  const normalizedValue = normalizeText(value).toLowerCase()
  return ['calendar_attendance', 'training_attendance', 'match_attendance', 'match_role'].includes(normalizedValue)
    ? normalizedValue
    : 'calendar_attendance'
}

export function normalizeParentInvitation(row = {}) {
  const invitationType = normalizeInvitationType(row.invitation_type ?? row.invitationType)
  const eventId = row.event_id ?? row.eventId ?? ''
  const childId = row.child_id ?? row.childId ?? ''

  return {
    invitationId: normalizeText(row.invitation_id ?? row.invitationId),
    invitationType,
    sourceRecordId: row.source_record_id ?? row.sourceRecordId ?? '',
    sourceType: normalizeText(row.source_type ?? row.sourceType),
    eventId,
    eventKey: `${normalizeText(row.source_event_type ?? row.sourceEventType)}:${eventId}:${childId}`,
    eventType: normalizeText(row.event_type ?? row.eventType) || 'general',
    eventTitle: normalizeText(row.event_title ?? row.eventTitle) || 'Club event',
    eventDate: normalizeText(row.event_date ?? row.eventDate),
    eventStart: row.event_start ?? row.eventStart ?? '',
    eventEnd: row.event_end ?? row.eventEnd ?? '',
    eventLocation: normalizeText(row.event_location ?? row.eventLocation),
    teamName: normalizeText(row.team_name ?? row.teamName),
    kickoffTimeTbc: normalizeBoolean(row.kickoff_time_tbc ?? row.kickoffTimeTbc),
    childId,
    childName: normalizeText(row.child_name ?? row.childName) || 'Linked player',
    parentLinkId: row.parent_link_id ?? row.parentLinkId ?? '',
    roleType: normalizeText(row.role_type ?? row.roleType).toLowerCase(),
    invitationState: normalizeText(row.invitation_state ?? row.invitationState).toLowerCase() || 'active',
    cancellationReason: normalizeText(row.cancellation_reason ?? row.cancellationReason),
    responseState: normalizeText(row.response_state ?? row.responseState).toLowerCase() || 'awaiting_response',
    selectionState: normalizeText(row.selection_state ?? row.selectionState).toLowerCase() || 'not_applicable',
    canRespond: normalizeBoolean(row.can_respond ?? row.canRespond),
    canChangeResponse: normalizeBoolean(row.can_change_response ?? row.canChangeResponse),
    lockReason: normalizeText(row.lock_reason ?? row.lockReason),
    responseDeadline: row.response_deadline ?? row.responseDeadline ?? '',
    lastRespondedAt: row.last_responded_at ?? row.lastRespondedAt ?? '',
    isPending: normalizeBoolean(row.is_pending ?? row.isPending),
  }
}

export function isParentInvitationPending(invitation = {}) {
  return invitation.isPending === true
}

export function getParentInvitationView(invitation = {}, options = {}) {
  if (isParentInvitationPending(invitation)) {
    return PARENT_INVITATION_VIEWS.pending
  }

  const now = parseTimestamp(options.now) ?? Date.now()
  const eventEnd = getEventEndTimestamp(invitation)
  const isClosed = CLOSED_INVITATION_STATES.has(normalizeText(invitation.invitationState).toLowerCase())

  if (isClosed || (eventEnd !== null && eventEnd < now)) {
    return PARENT_INVITATION_VIEWS.history
  }

  return PARENT_INVITATION_VIEWS.upcoming
}

export function splitParentInvitationsForViews(invitations = [], options = {}) {
  const views = {
    [PARENT_INVITATION_VIEWS.pending]: [],
    [PARENT_INVITATION_VIEWS.upcoming]: [],
    [PARENT_INVITATION_VIEWS.history]: [],
  }

  const normalizedInvitations = Array.isArray(invitations) ? invitations : []

  normalizedInvitations.forEach((invitation) => {
    views[getParentInvitationView(invitation, options)].push(invitation)
  })

  const ascending = (left, right) =>
    String(left.eventStart || left.eventDate || '').localeCompare(String(right.eventStart || right.eventDate || ''))
    || left.eventTitle.localeCompare(right.eventTitle)
  const descending = (left, right) => -ascending(left, right)

  views[PARENT_INVITATION_VIEWS.pending].sort(ascending)
  views[PARENT_INVITATION_VIEWS.upcoming].sort(ascending)
  views[PARENT_INVITATION_VIEWS.history].sort(descending)

  return views
}

export function getParentInvitationTypeLabel(invitation = {}) {
  if (invitation.invitationType === 'match_role') {
    const roleLabels = {
      scorer: 'Scorer offer',
      referee: 'Referee offer',
      linesman: 'Linesman offer',
    }
    return roleLabels[invitation.roleType] || 'Match Day role offer'
  }

  if (invitation.invitationType === 'training_attendance') {
    return 'Training attendance'
  }

  if (invitation.invitationType === 'match_attendance') {
    return 'Match availability'
  }

  return 'Event invitation'
}

export function getParentInvitationStatus(invitation = {}) {
  if (invitation.invitationType === 'match_role' && invitation.selectionState === 'selected') {
    return {
      label: 'Selected by Coaches',
      detail: invitation.lockReason || 'Coaches have confirmed this Match Day role.',
      tone: 'selected',
    }
  }

  if (invitation.invitationType === 'match_role' && invitation.selectionState === 'selected_elsewhere') {
    return {
      label: 'Not selected',
      detail: invitation.lockReason || 'Another volunteer has been selected for this role.',
      tone: 'closed',
    }
  }

  if (['cancelled', 'closed', 'expired', 'withdrawn'].includes(invitation.invitationState)) {
    return {
      label: invitation.invitationState === 'cancelled' ? 'Cancelled' : 'Closed',
      detail: invitation.lockReason || 'This invitation can no longer be changed.',
      tone: 'closed',
    }
  }

  const isTrainingAttendance = invitation.invitationType === 'training_attendance'
  const responseLabels = {
    accepted: invitation.invitationType === 'match_attendance'
      ? 'Available'
      : isTrainingAttendance ? 'Attending' : 'Accepted',
    available: isTrainingAttendance ? 'Attending' : 'Available',
    declined: invitation.invitationType === 'match_attendance'
      ? 'Unavailable'
      : isTrainingAttendance ? 'Not attending' : 'Declined',
    unavailable: isTrainingAttendance ? 'Not attending' : 'Unavailable',
    maybe: 'Maybe',
    yes: 'Accepted',
    no: 'Declined',
    awaiting_response: 'Awaiting response',
    no_response: 'Awaiting response',
    not_required: 'No response required',
    recorded: 'Response recorded',
  }

  const label = responseLabels[invitation.responseState] || 'Awaiting response'
  const availableDetail = invitation.invitationType === 'match_attendance' && label === 'Available'
    ? 'Availability submitted. The coaching team will confirm the final squad.'
    : ''
  return {
    label,
    detail: invitation.lockReason || availableDetail || (invitation.canChangeResponse ? 'You can change this response while the invitation remains open.' : ''),
    tone: ['Available', 'Attending'].includes(label)
      ? 'accepted'
      : ['Unavailable', 'Not attending'].includes(label)
        ? 'declined'
        : label === 'Awaiting response'
          ? 'waiting'
          : 'quiet',
  }
}

export function getParentSquadDecisionStatus(invitation = {}) {
  const state = normalizeText(invitation.selectionState).toLowerCase()

  if (state === 'selected') {
    return {
      label: 'Selected',
      detail: 'The coaching team has selected your player for this match squad.',
      tone: 'selected',
    }
  }

  if (state === 'waiting') {
    return {
      label: 'Waiting for squad decision',
      detail: 'Your player is waiting while the coaching team finalises the squad.',
      tone: 'waiting',
    }
  }

  if (['not_selected', 'selected_elsewhere'].includes(state)) {
    return {
      label: 'Not selected',
      detail: 'Your player is not currently selected for this match squad.',
      tone: 'closed',
    }
  }

  return {
    label: 'Squad not yet decided',
    detail: 'Availability does not confirm squad selection. The coaching team will confirm the final squad.',
    tone: 'quiet',
  }
}

export function getParentInvitationCategory(invitation = {}) {
  const status = getParentInvitationStatus(invitation)

  if (invitation.canRespond && ['awaiting_response', 'no_response'].includes(invitation.responseState)) {
    return 'needs_response'
  }

  if (invitation.invitationType === 'match_role' && invitation.selectionState === 'selected') {
    return 'selected'
  }

  if (['Available', 'Attending', 'Maybe'].includes(status.label)) {
    return 'accepted'
  }

  if (['Unavailable', 'Not attending'].includes(status.label)) {
    return 'declined'
  }

  if (['cancelled', 'closed', 'expired', 'withdrawn'].includes(invitation.invitationState) || invitation.selectionState === 'selected_elsewhere') {
    return 'closed'
  }

  return 'information'
}

function parseTimestamp(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.getTime()
  }

  const normalizedValue = normalizeText(value)
  if (!normalizedValue) {
    return null
  }

  const parsedDate = new Date(normalizedValue)
  return Number.isNaN(parsedDate.getTime()) ? null : parsedDate.getTime()
}

function getEventEndTimestamp(event = {}) {
  const explicitEnd = parseTimestamp(event.eventEnd ?? event.endsAt ?? event.end)
  if (explicitEnd !== null) {
    return explicitEnd
  }

  const dateOnly = normalizeText(event.eventDate ?? event.date)
  const dateMatch = dateOnly.match(/^(\d{4}-\d{2}-\d{2})/)
  if (dateMatch) {
    return parseTimestamp(`${dateMatch[1]}T23:59:59.999`)
  }

  const start = parseTimestamp(event.eventStart ?? event.startsAt ?? event.start)
  if (start === null) {
    return null
  }

  const startDate = new Date(start)
  startDate.setHours(23, 59, 59, 999)
  return startDate.getTime()
}

function getScopedPlayerInvitations(invitations = [], childId = '') {
  const normalizedChildId = normalizeText(childId)
  const playerInvitations = (Array.isArray(invitations) ? invitations : [])
    .filter((invitation) => PLAYER_INVITATION_TYPES.has(invitation.invitationType))

  if (!normalizedChildId) {
    return playerInvitations
  }

  return playerInvitations.filter((invitation) => normalizeText(invitation.childId) === normalizedChildId)
}

export function getParentPlayerParticipationState(invitations = [], options = {}) {
  const playerInvitations = getScopedPlayerInvitations(invitations, options.childId)
  const actionableInvitations = playerInvitations.filter((invitation) =>
    invitation.canRespond === true && ACTION_REQUIRED_RESPONSES.has(invitation.responseState))

  if (actionableInvitations.length > 0) {
    return {
      participationState: PARENT_PLAYER_PARTICIPATION_STATES.responseRequired,
      state: PARENT_CALENDAR_VISUAL_STATES.actionRequired,
      label: actionableInvitations.length > 1 ? `${actionableInvitations.length} player responses needed` : 'Player response needed',
      actionCount: actionableInvitations.length,
    }
  }

  if (playerInvitations.some((invitation) => DECLINED_RESPONSES.has(invitation.responseState))) {
    return {
      participationState: PARENT_PLAYER_PARTICIPATION_STATES.unavailable,
      state: PARENT_CALENDAR_VISUAL_STATES.declined,
      label: 'Player unavailable',
      actionCount: 0,
    }
  }

  if (playerInvitations.some((invitation) => ACCEPTED_RESPONSES.has(invitation.responseState))) {
    return {
      participationState: PARENT_PLAYER_PARTICIPATION_STATES.available,
      state: PARENT_CALENDAR_VISUAL_STATES.accepted,
      label: 'Player available',
      actionCount: 0,
    }
  }

  if (playerInvitations.some((invitation) => invitation.responseState === 'maybe')) {
    return {
      participationState: PARENT_PLAYER_PARTICIPATION_STATES.noResponseRequired,
      state: PARENT_CALENDAR_VISUAL_STATES.informational,
      label: 'Player response: Maybe',
      actionCount: 0,
    }
  }

  if (playerInvitations.length > 0 && playerInvitations.every((invitation) => CLOSED_INVITATION_STATES.has(invitation.invitationState))) {
    return {
      participationState: PARENT_PLAYER_PARTICIPATION_STATES.closed,
      state: PARENT_CALENDAR_VISUAL_STATES.informational,
      label: 'Player availability closed',
      actionCount: 0,
    }
  }

  return {
    participationState: PARENT_PLAYER_PARTICIPATION_STATES.noResponseRequired,
    state: PARENT_CALENDAR_VISUAL_STATES.informational,
    label: 'Information only',
    actionCount: 0,
  }
}

function getVolunteerRoleLabel(invitation = {}) {
  const roleLabels = {
    scorer: 'Scorer',
    referee: 'Referee',
    linesman: 'Linesman',
  }

  return roleLabels[invitation.roleType] || 'Volunteer role'
}

function getVolunteerDetail(invitation = {}) {
  const roleLabel = getVolunteerRoleLabel(invitation)
  const roleName = roleLabel.toLowerCase()

  if (invitation.selectionState === 'selected') {
    return { key: invitation.invitationId || roleName, roleType: invitation.roleType, state: PARENT_VOLUNTEER_STATES.selected, label: `Selected as ${roleName}` }
  }

  if (invitation.selectionState === 'selected_elsewhere') {
    return { key: invitation.invitationId || roleName, roleType: invitation.roleType, state: PARENT_VOLUNTEER_STATES.closed, label: `${roleLabel} not selected` }
  }

  if (CLOSED_INVITATION_STATES.has(invitation.invitationState)) {
    const state = invitation.invitationState === 'withdrawn'
      ? PARENT_VOLUNTEER_STATES.withdrawn
      : PARENT_VOLUNTEER_STATES.closed
    const stateLabel = invitation.invitationState === 'cancelled' ? 'cancelled' : invitation.invitationState === 'withdrawn' ? 'withdrawn' : 'closed'
    return { key: invitation.invitationId || roleName, roleType: invitation.roleType, state, label: `${roleLabel} ${stateLabel}` }
  }

  if (ACTION_REQUIRED_RESPONSES.has(invitation.responseState)) {
    const state = invitation.canRespond === true ? PARENT_VOLUNTEER_STATES.responseRequired : PARENT_VOLUNTEER_STATES.locked
    const label = invitation.canRespond === true ? `${roleLabel} response needed` : `${roleLabel} response locked`
    return { key: invitation.invitationId || roleName, roleType: invitation.roleType, state, label }
  }

  if (ACCEPTED_RESPONSES.has(invitation.responseState)) {
    return { key: invitation.invitationId || roleName, roleType: invitation.roleType, state: PARENT_VOLUNTEER_STATES.accepted, label: `${roleLabel} accepted` }
  }

  if (DECLINED_RESPONSES.has(invitation.responseState)) {
    return { key: invitation.invitationId || roleName, roleType: invitation.roleType, state: PARENT_VOLUNTEER_STATES.declined, label: `${roleLabel} declined` }
  }

  return { key: invitation.invitationId || roleName, roleType: invitation.roleType, state: PARENT_VOLUNTEER_STATES.locked, label: `${roleLabel} response recorded` }
}

export function getParentVolunteerState(invitations = [], options = {}) {
  const childId = normalizeText(options.childId)
  const roleInvitations = (Array.isArray(invitations) ? invitations : [])
    .filter((invitation) => invitation.invitationType === 'match_role'
      && (!childId || normalizeText(invitation.childId) === childId))
  const details = roleInvitations.map(getVolunteerDetail)
  const statePriority = [
    PARENT_VOLUNTEER_STATES.responseRequired,
    PARENT_VOLUNTEER_STATES.selected,
    PARENT_VOLUNTEER_STATES.confirmed,
    PARENT_VOLUNTEER_STATES.accepted,
    PARENT_VOLUNTEER_STATES.declined,
    PARENT_VOLUNTEER_STATES.withdrawn,
    PARENT_VOLUNTEER_STATES.locked,
    PARENT_VOLUNTEER_STATES.closed,
  ]
  const state = statePriority.find((candidate) => details.some((detail) => detail.state === candidate))
    || PARENT_VOLUNTEER_STATES.noOffer

  return {
    state,
    details,
    actionCount: details.filter((detail) => detail.state === PARENT_VOLUNTEER_STATES.responseRequired).length,
  }
}

export function getParentCalendarVisualState(event = {}, options = {}) {
  const invitations = Array.isArray(event.invitations) ? event.invitations : []
  const childId = normalizeText(options.childId ?? event.childId ?? event.data?.childId)
  const playerState = getParentPlayerParticipationState(invitations, { childId })
  const volunteerState = getParentVolunteerState(invitations, { childId })
  const matchAttendanceInvitation = getScopedPlayerInvitations(invitations, childId)
    .find((invitation) => invitation.invitationType === 'match_attendance')
  const squadDecision = getParentSquadDecisionStatus(matchAttendanceInvitation || {})
  const supplementaryState = {
    playerState: playerState.participationState,
    squadDecisionLabel: squadDecision.label,
    squadDecisionState: normalizeText(matchAttendanceInvitation?.selectionState).toLowerCase() || 'undecided',
    volunteerState: volunteerState.state,
    volunteerDetails: volunteerState.details,
    volunteerActionCount: volunteerState.actionCount,
  }
  const eventStatus = normalizeText(event.eventStatus ?? event.status).toLowerCase()
  const playerInvitations = getScopedPlayerInvitations(invitations, childId)
  const invitationCancelled = playerInvitations.length > 0 && playerInvitations.every((invitation) => invitation.invitationState === 'cancelled')
  const cancelled = Boolean(event.cancelledAt) || eventStatus === 'cancelled' || invitationCancelled
  const postponed = eventStatus === 'postponed'
  const now = parseTimestamp(options.now) ?? Date.now()
  const eventEnd = getEventEndTimestamp(event)
  const isPast = COMPLETED_EVENT_STATES.has(eventStatus) || (eventEnd !== null && eventEnd < now)

  if (isPast) {
    const historicalLabel = cancelled
      ? 'Cancelled'
      : postponed
        ? 'Postponed'
        : playerState.label

    return {
      state: PARENT_CALENDAR_VISUAL_STATES.past,
      label: historicalLabel === 'Information only' ? 'Past' : `Past, ${historicalLabel}`,
      historicalLabel,
      actionCount: 0,
      isPast: true,
      isActionable: false,
      ...supplementaryState,
    }
  }

  if (cancelled || postponed) {
    const label = postponed ? 'Postponed' : 'Cancelled'
    return {
      state: PARENT_CALENDAR_VISUAL_STATES.cancelledOrPostponed,
      label,
      historicalLabel: label,
      actionCount: 0,
      isPast: false,
      isActionable: false,
      ...supplementaryState,
    }
  }

  if (CLOSED_EVENT_STATES.has(eventStatus)) {
    return {
      state: PARENT_CALENDAR_VISUAL_STATES.informational,
      label: playerState.label === 'Information only' ? 'Closed' : playerState.label,
      historicalLabel: playerState.label,
      actionCount: 0,
      isPast: false,
      isActionable: false,
      ...supplementaryState,
    }
  }

  return {
    ...playerState,
    historicalLabel: playerState.label,
    isPast: false,
    isActionable: playerState.state === PARENT_CALENDAR_VISUAL_STATES.actionRequired,
    ...supplementaryState,
  }
}

export function getParentInvitationResponseOptions(invitation = {}) {
  if (invitation.invitationType === 'match_role') {
    return ROLE_RESPONSE_OPTIONS
  }

  if (invitation.invitationType === 'training_attendance') {
    return TRAINING_RESPONSE_OPTIONS
  }

  if (invitation.invitationType === 'match_attendance') {
    return ATTENDANCE_RESPONSE_OPTIONS
  }

  return []
}

export function groupParentInvitationsByEvent(invitations = []) {
  const groups = new Map()

  invitations.forEach((invitation) => {
    const key = invitation.invitationState === 'cancelled' ? `${invitation.eventKey}:${String(invitation.eventStart).slice(0, 10)}` : invitation.eventKey
    const current = groups.get(key)

    if (current) {
      current.invitations.push(invitation)
      current.eventStart = current.eventStart || invitation.eventStart
      current.eventEnd = current.eventEnd || invitation.eventEnd
      current.eventDate = current.eventDate || invitation.eventDate
      current.kickoffTimeTbc = current.kickoffTimeTbc || invitation.kickoffTimeTbc
      current.eventLocation = current.eventLocation || invitation.eventLocation
      if (invitation.invitationState === 'cancelled') {
        current.eventStatus = 'cancelled'
        current.cancellationReason = current.cancellationReason || invitation.cancellationReason
      }
      return
    }

    groups.set(key, {
      key,
      eventId: invitation.eventId,
      sourceEventType: invitation.eventKey.split(':')[0],
      eventType: invitation.eventType,
      eventTitle: invitation.eventTitle,
      eventDate: invitation.eventDate,
      eventStart: invitation.eventStart,
      eventEnd: invitation.eventEnd,
      eventLocation: invitation.eventLocation,
      teamName: invitation.teamName,
      kickoffTimeTbc: invitation.kickoffTimeTbc,
      childId: invitation.childId,
      childName: invitation.childName,
      eventStatus: invitation.invitationState === 'cancelled' ? 'cancelled' : '',
      cancellationReason: invitation.cancellationReason,
      invitations: [invitation],
    })
  })

  return [...groups.values()]
    .map((group) => ({
      ...group,
      invitations: [...group.invitations].sort((left, right) =>
        left.invitationType.localeCompare(right.invitationType) || left.roleType.localeCompare(right.roleType)),
    }))
    .sort((left, right) =>
      String(left.eventStart || left.eventDate || '').localeCompare(String(right.eventStart || right.eventDate || ''))
      || left.eventTitle.localeCompare(right.eventTitle))
}

export function applyParentEventCancellations(rows = [], calendarEvents = [], sessions = []) {
  const cancelled = new Map()
  for (const event of calendarEvents) {
    if (event.cancelled_at && event.cancellation_reason != null) {
      cancelled.set(`calendar_event:${event.id}`, event.cancellation_reason)
    }
  }
  for (const session of sessions) {
    if (session.status === 'cancelled' && session.cancellation_reason != null) {
      cancelled.set(`assessment_session:${session.id}`, session.cancellation_reason)
    }
  }
  return rows.map((row) => {
    const key = `${row.source_event_type}:${row.event_id}`
    return cancelled.has(key) ? {
      ...row,
      invitation_state: 'cancelled',
      cancellation_reason: cancelled.get(key),
      is_pending: false,
      can_respond: false,
      can_change_response: false,
    } : row
  })
}

export async function getParentPortalInvitationState({ parentLinkId } = {}) {
  const normalizedParentLinkId = normalizeText(parentLinkId)
  if (!normalizedParentLinkId) return []

  const args = { parent_link_id_value: normalizedParentLinkId }
  const [invitations, invitedEvents, sharedEvents, sessions] = await Promise.all([
    supabase.rpc('get_parent_portal_invitation_summary', args),
    supabase.rpc('get_parent_portal_invited_calendar_events', args),
    supabase.rpc('get_parent_portal_cancelled_shared_calendar_events', args),
    supabase.rpc('get_parent_portal_invited_sessions', args),
  ])
  for (const result of [invitations, invitedEvents, sharedEvents, sessions]) {
    if (result.error) throw result.error
  }
  const calendarEvents = [...(invitedEvents.data ?? []), ...(sharedEvents.data ?? [])]
  const visibleInvitations = excludeStaleParentTrainingRequests(excludeDeletedParentOccurrences(invitations.data ?? [], calendarEvents), calendarEvents)
  const rows = applyParentEventCancellations(visibleInvitations, calendarEvents, sessions.data ?? [])
  const occurrences = expandCancelledParentSeries((invitedEvents.data ?? []).filter((event) => event.cancelled_at && event.cancellation_reason != null).map((event) => ({
    ...event, startsAt: event.starts_at, endsAt: event.ends_at, cancelledAt: event.cancelled_at,
    recurrenceFrequency: event.recurrence_frequency, recurrenceUntil: event.recurrence_until,
  })))
  for (const event of occurrences) {
    if (!event.occurrenceKey || rows.some((row) => row.event_id === event.id && String(row.event_start).slice(0, 10) === event.occurrenceKey)) continue
    const related = rows.find((row) => row.event_id === event.id) ?? {}
    rows.push({ ...related, invitation_id: `cancelled:${event.id}:${event.occurrenceKey}`, invitation_type: 'calendar_attendance', source_event_type: 'calendar_event', event_id: event.id, event_title: event.title, event_type: event.event_type, event_start: event.startsAt, event_end: event.endsAt, event_location: event.location, parent_link_id: normalizedParentLinkId, invitation_state: 'cancelled', cancellation_reason: event.cancellation_reason, is_pending: false, can_respond: false, can_change_response: false })
  }
  return rows.map(normalizeParentInvitation)
}

export async function respondToParentPortalInvitation({ parentLinkId, invitation, responseState } = {}) {
  const normalizedParentLinkId = normalizeText(parentLinkId)
  const normalizedResponse = normalizeText(responseState).toLowerCase()

  if (!normalizedParentLinkId || !invitation?.sourceRecordId) {
    throw new Error('This invitation could not be opened. Refresh the Parent Portal and try again.')
  }

  if (invitation.invitationType === 'training_attendance') {
    const { data, error } = await supabase.rpc('respond_parent_portal_training_invitation', {
      parent_link_id_value: normalizedParentLinkId,
      request_player_id_value: invitation.sourceRecordId,
      response_value: normalizedResponse,
    })

    if (error) {
      console.error(error)
      throw error
    }

    return data
  }

  if (['match_attendance', 'match_role'].includes(invitation.invitationType)) {
    const { data, error } = await supabase.rpc('respond_parent_portal_match_day_invitation', {
      parent_link_id_value: normalizedParentLinkId,
      request_id_value: invitation.sourceRecordId,
      response_kind_value: invitation.invitationType === 'match_role' ? 'role' : 'attendance',
      role_type_value: invitation.invitationType === 'match_role' ? invitation.roleType : null,
      response_value: normalizedResponse,
    })

    if (error) {
      console.error(error)
      throw error
    }

    return data
  }

  throw new Error('This invitation does not require a response.')
}
