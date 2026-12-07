import { supabase } from '../supabase-client.js'
import { createAuditLog } from './audit.js'
import { clearViewCaches, getCachedResource, invalidateMemoryCacheByPrefix } from './cache-store.js'
import { blockDemoMutation } from './demo-guards.js'
import { CAPABILITIES } from '../paywall-access.js'
import { assertClubFeature } from './plan-gates.js'
import { getCalendarEventCapability } from '../calendar-event-access.js'
import {
  getEntryIdentity,
  getEntryUserId,
  normalizeDateOnly,
} from './core-normalizers.js'
import { getSessionTeamsForUser } from './team-actions.js'
import { processCalendarNotificationDelivery } from './scheduled-emails.js'
import {
  buildRequiredLocalDateTime,
  validateOrdinaryEventDateTime,
} from '../calendar-datetime-integrity.js'
import { assertValidPitchType, normalizePitchType } from '../pitch-type.js'
import { buildFootballCalendarEvents } from '../football-calendar-events.js'
import { mergeParentCalendarSeries } from '../parent-cancelled-series.js'

const USER_FACING_EVENT_TYPES = ['general', 'training', 'match', 'meeting', 'tournament', 'social', 'other']
const LEGACY_EVENT_TYPES = ['availability_deadline', 'parent_cutoff']
const EVENT_TYPES = [...USER_FACING_EVENT_TYPES, ...LEGACY_EVENT_TYPES]
const RECURRENCE_FREQUENCIES = ['none', 'weekly', 'fortnightly', 'monthly']
const PARENT_AUDIENCES = ['none', 'involved_players', 'all_team_parents', 'all_club_parents']

function normalizeText(value) {
  return String(value ?? '').trim()
}

function normalizeEventType(value) {
  const normalizedValue = normalizeText(value)
  return EVENT_TYPES.includes(normalizedValue) ? normalizedValue : 'general'
}

function assertUserFacingEventType(value) {
  const normalizedValue = normalizeText(value)

  if (!USER_FACING_EVENT_TYPES.includes(normalizedValue)) {
    throw new Error('Choose a supported user-facing event type.')
  }

  return normalizedValue
}

function normalizeRecurrenceFrequency(value) {
  const normalizedValue = normalizeText(value)
  return RECURRENCE_FREQUENCIES.includes(normalizedValue) ? normalizedValue : 'none'
}

function normalizeParentAudience(value) {
  const normalizedValue = normalizeText(value)
  return PARENT_AUDIENCES.includes(normalizedValue) ? normalizedValue : 'none'
}

function normalizeDateTime(value) {
  const normalizedValue = normalizeText(value)

  if (!normalizedValue) {
    return ''
  }

  const parsedDate = new Date(normalizedValue)
  return Number.isNaN(parsedDate.getTime()) ? '' : parsedDate.toISOString()
}

export function normalizeCalendarEvent(row, options = {}) {
  const teamId = row.team_id ?? row.teamId ?? ''
  const isClubWide = !normalizeText(teamId)

  return {
    id: row.id ?? '',
    clubId: row.club_id ?? row.clubId ?? '',
    teamId,
    eventType: normalizeEventType(row.event_type ?? row.eventType),
    title: normalizeText(row.title),
    startsAt: row.starts_at ?? row.startsAt ?? '',
    endsAt: row.ends_at ?? row.endsAt ?? '',
    location: normalizeText(row.location),
    pitchType: normalizePitchType(row.pitch_type ?? row.pitchType),
    notes: normalizeText(row.notes),
    recurrenceFrequency: normalizeRecurrenceFrequency(row.recurrence_frequency ?? row.recurrenceFrequency),
    recurrenceUntil: normalizeDateOnly(row.recurrence_until ?? row.recurrenceUntil),
    deletedOccurrenceDates: (row.deleted_occurrence_dates ?? row.deletedOccurrenceDates ?? []).map(normalizeDateOnly).filter(Boolean),
    pausedOccurrenceReasons: row.paused_occurrence_reasons ?? {},
    parentOccurrenceExclusions: row.parent_occurrence_exclusions ?? [],
    authoritativeSeries: row.authoritative_series === true,
    parentVisible: row.parent_visible === true || row.parentVisible === true,
    parentAudience: normalizeParentAudience(row.parent_audience ?? row.parentAudience),
    cancelledAt: row.cancelled_at ?? row.cancelledAt ?? '',
    cancellationReason: normalizeText(row.cancellation_reason ?? row.cancellationReason),
    createdBy: row.created_by ?? row.createdBy ?? '',
    createdByName: normalizeText(row.created_by_name ?? row.createdByName),
    createdByEmail: normalizeText(row.created_by_email ?? row.createdByEmail),
    updatedBy: row.updated_by ?? row.updatedBy ?? '',
    updatedByName: normalizeText(row.updated_by_name ?? row.updatedByName),
    updatedByEmail: normalizeText(row.updated_by_email ?? row.updatedByEmail),
    createdAt: row.created_at ?? row.createdAt ?? '',
    updatedAt: row.updated_at ?? row.updatedAt ?? '',
    notificationRevision: Number(row.notification_revision ?? row.notificationRevision ?? 1),
    canEdit: options.canEdit ?? true,
    isClubWide,
    isInheritedClubEvent: Boolean(options.isInheritedClubEvent),
  }
}

function assertCalendarAccess(user) {
  if (!user?.clubId || user.role === 'parent_portal' || user.role === 'super_admin' || Number(user.roleRank ?? 0) < 20) {
    throw new Error('Coach or manager access is required for calendar changes.')
  }
}

function buildCalendarPayload({ user, event }) {
  const hasStructuredDateTime = event?.date !== undefined
    || event?.startTime !== undefined
    || event?.endTime !== undefined
  const structuredDateTime = hasStructuredDateTime
    ? validateOrdinaryEventDateTime({
      date: event?.date,
      endTime: event?.endTime,
      startTime: event?.startTime,
    })
    : null
  const startsAt = normalizeDateTime(structuredDateTime
    ? buildRequiredLocalDateTime(structuredDateTime.date, structuredDateTime.startTime)
    : event?.startsAt)
  const endsAt = normalizeDateTime(structuredDateTime
    ? buildRequiredLocalDateTime(structuredDateTime.date, structuredDateTime.endTime)
    : event?.endsAt)
  const eventTypeValue = normalizeText(event?.eventType)
  const eventType = assertUserFacingEventType(eventTypeValue)
  const recurrenceFrequency = normalizeRecurrenceFrequency(event?.recurrenceFrequency)
  const recurrenceUntil = normalizeDateOnly(event?.recurrenceUntil) || null
  const requestedTeamId = normalizeText(event?.teamId)
  const isClubLevelAllowed = user?.role === 'admin'
  const safeTeamId = isClubLevelAllowed ? requestedTeamId : requestedTeamId || normalizeText(user?.activeTeamId)
  const title = normalizeText(event?.title)

  if (!eventTypeValue) {
    throw new Error('Choose an event type.')
  }

  if (!title) {
    throw new Error('Add an event title.')
  }

  if (!startsAt) {
    throw new Error('Enter an event date and start time.')
  }

  if (!endsAt) {
    throw new Error('Enter an end time.')
  }

  if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
    throw new Error('End time must be after start time.')
  }

  if (!isClubLevelAllowed && !safeTeamId) {
    throw new Error('Choose a team for this event.')
  }

  if (recurrenceFrequency !== 'none' && !recurrenceUntil) {
    throw new Error('Add a repeat until date for recurring events.')
  }

  const parentVisible = event?.parentVisible === true
  const parentAudience = parentVisible ? normalizeParentAudience(event?.parentAudience) : 'none'

  if (parentVisible && parentAudience === 'none') {
    throw new Error('Choose who can see this event in the parent portal.')
  }

  if (parentVisible && parentAudience === 'all_team_parents' && !safeTeamId) {
    throw new Error('Choose a team before sharing with all parents in the team.')
  }

  return {
    club_id: user.clubId,
    team_id: safeTeamId || null,
    event_type: eventType,
    title,
    starts_at: startsAt,
    ends_at: endsAt,
    location: normalizeText(event?.location),
    pitch_type: assertValidPitchType(event?.pitchType),
    notes: normalizeText(event?.notes),
    recurrence_frequency: recurrenceFrequency,
    recurrence_until: recurrenceFrequency === 'none' ? null : recurrenceUntil,
    parent_visible: parentVisible,
    parent_audience: parentAudience,
  }
}

async function assertCalendarTeamAccess({ user, teamId }) {
  if (user?.role === 'admin') {
    return
  }

  const normalizedTeamId = normalizeText(teamId)

  if (!normalizedTeamId) {
    throw new Error('Choose your assigned team before saving this calendar event.')
  }

  const teams = await getSessionTeamsForUser(user)
  const allowedTeamIds = teams.map((team) => normalizeText(team.id)).filter(Boolean)

  if (!allowedTeamIds.includes(normalizedTeamId)) {
    throw new Error('Team Coaches can only save events against their assigned team.')
  }
}

async function assertCalendarFeatureAccess({ user, payload }) {
  const teamId = normalizeText(payload?.team_id)
  const calendarUser = {
    ...user,
    activeTeamId: teamId || normalizeText(user?.activeTeamId),
    teamId: teamId || normalizeText(user?.activeTeamId),
  }

  if (teamId) {
    await assertClubFeature({
      user: calendarUser,
      clubId: user?.clubId,
      featureName: CAPABILITIES.teamCalendar,
    })
  } else {
    await assertClubFeature({
      user: calendarUser,
      clubId: user?.clubId,
      featureName: CAPABILITIES.clubWideEvents,
    })
  }

  if (normalizeText(payload?.recurrence_frequency) !== 'none') {
    await assertClubFeature({
      user: calendarUser,
      clubId: user?.clubId,
      featureName: CAPABILITIES.recurringEvents,
    })
  }

  if (payload?.parent_visible === true) {
    await assertClubFeature({
      user: calendarUser,
      clubId: user?.clubId,
      featureName: CAPABILITIES.parentPortal,
    })
  }
}

export async function getCalendarEvents({ user, clubWideOnly = false } = {}) {
  if (!user?.clubId || user.role === 'parent_portal' || user.role === 'super_admin') {
    return []
  }

  const activeTeamId = clubWideOnly ? '' : normalizeText(user.activeTeamId)
  const cacheScope = clubWideOnly ? 'club-wide-only' : activeTeamId || 'club-wide'
  const cacheKey = `calendar-events:${user.clubId}:${user.id}:${user.roleRank}:${cacheScope}`

  return getCachedResource(cacheKey, async () => {
    let query = supabase
      .from('calendar_events')
      .select('*')
      .eq('club_id', user.clubId)
      .or('cancelled_at.is.null,cancellation_reason.not.is.null')
      .order('starts_at', { ascending: true })

    if (clubWideOnly) {
      query = query.is('team_id', null)
    } else if (activeTeamId) {
      query = query.or(`team_id.eq.${activeTeamId},team_id.is.null`)
    } else {
      query = query.is('team_id', null)
    }

    const { data, error } = await query

    if (error) {
      console.error(error)
      throw error
    }

    return (data ?? []).map((row) => {
      const rowTeamId = normalizeText(row.team_id)
      const isInheritedClubEvent = Boolean(activeTeamId) && !rowTeamId

      return normalizeCalendarEvent(row, {
        canEdit: user.role === 'admin' || !isInheritedClubEvent,
        isInheritedClubEvent,
      })
    })
  })
}

export async function getParentPortalSharedCalendarEvents({ parentLinkId } = {}) {
  const normalizedParentLinkId = normalizeText(parentLinkId)

  if (!normalizedParentLinkId) {
    return []
  }

  const args = { parent_link_id_value: normalizedParentLinkId }
  const [shared, cancelled, series] = await Promise.all([
    supabase.rpc('get_parent_portal_shared_calendar_events', args),
    supabase.rpc('get_parent_portal_cancelled_shared_calendar_events', args),
    supabase.rpc('get_parent_portal_calendar_series', args),
  ])
  if (shared.error) throw shared.error
  if (cancelled.error) throw cancelled.error
  if (series.error) throw series.error
  return [...mergeParentCalendarSeries(shared.data, series.data), ...(cancelled.data ?? [])].map(normalizeCalendarEvent)
}

export async function createCalendarEvent({ user, event }) {
  await blockDemoMutation(user)
  assertCalendarAccess(user)

  const payload = {
    ...buildCalendarPayload({ user, event }),
    created_by: getEntryUserId(user),
    ...getEntryIdentity(user),
    updated_by: getEntryUserId(user),
    ...getEntryIdentity(user, 'updated_by'),
  }
  await assertCalendarTeamAccess({ user, teamId: payload.team_id })
  await assertCalendarFeatureAccess({ user, payload })
  await assertClubFeature({ user: { ...user, activeTeamId: payload.team_id || user?.activeTeamId }, clubId: user?.clubId, featureName: getCalendarEventCapability(payload.event_type) })

  const { data, error } = await supabase
    .from('calendar_events')
    .insert(payload)
    .select('*')
    .single()

  if (error) {
    console.error(error)
    throw error
  }

  clearViewCaches()
  invalidateMemoryCacheByPrefix(`calendar-events:${user.clubId}:`)
  await createAuditLog({
    user,
    action: 'calendar_event_created',
    entityType: 'calendar_event',
    entityId: data.id,
    metadata: {
      eventType: payload.event_type,
      pitchType: payload.pitch_type,
      startsAt: payload.starts_at,
      teamId: payload.team_id,
      title: payload.title,
    },
  })

  return normalizeCalendarEvent(data)
}

export async function updateCalendarEvent({ user, eventId, event }) {
  await blockDemoMutation(user)
  assertCalendarAccess(user)

  const payload = {
    ...buildCalendarPayload({ user, event }),
    updated_by: getEntryUserId(user),
    ...getEntryIdentity(user, 'updated_by'),
    updated_at: new Date().toISOString(),
  }
  await assertCalendarTeamAccess({ user, teamId: payload.team_id })
  await assertCalendarFeatureAccess({ user, payload })
  await assertClubFeature({ user: { ...user, activeTeamId: payload.team_id || user?.activeTeamId }, clubId: user?.clubId, featureName: getCalendarEventCapability(payload.event_type) })

  const { data, error } = await supabase
    .from('calendar_events')
    .update(payload)
    .eq('id', eventId)
    .eq('club_id', user.clubId)
    .select('*')
    .single()

  if (error) {
    console.error(error)
    throw error
  }

  clearViewCaches()
  invalidateMemoryCacheByPrefix(`calendar-events:${user.clubId}:`)
  await createAuditLog({
    user,
    action: 'calendar_event_updated',
    entityType: 'calendar_event',
    entityId: eventId,
    metadata: {
      eventType: payload.event_type,
      pitchType: payload.pitch_type,
      startsAt: payload.starts_at,
      teamId: payload.team_id,
      title: payload.title,
    },
  })

  return normalizeCalendarEvent(data)
}

export async function notifyCalendarEventParents({
  user,
  eventId,
  eventSource = 'calendar',
  eventAction,
  requestToken,
} = {}) {
  await blockDemoMutation(user)
  assertCalendarAccess(user)

  const normalizedEventId = normalizeText(eventId)
  const normalizedEventSource = normalizeText(eventSource).toLowerCase()
  const normalizedAction = normalizeText(eventAction).toLowerCase()
  const normalizedRequestToken = normalizeText(requestToken)
  if (!normalizedEventId) {
    throw new Error('Save the Calendar event before notifying parents.')
  }

  if (!['calendar', 'match-day'].includes(normalizedEventSource)) {
    throw new Error('Choose a supported Calendar event source before notifying parents.')
  }

  if (!['creation', 'update'].includes(normalizedAction)) {
    throw new Error('Choose a valid Calendar notification action.')
  }

  if (!normalizedRequestToken) {
    throw new Error('Start a new Notify parents request before saving.')
  }

  let data = null
  let error = null

  if (normalizedEventSource === 'match-day') {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
    const accessToken = sessionData?.session?.access_token || ''

    if (sessionError || !accessToken) {
      throw sessionError || new Error('Sign in again before sending updated invitations.')
    }

    const response = await fetch('/.netlify/functions/send-match-day-availability-requests', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        matchDayId: normalizedEventId,
        notificationRequestToken: normalizedRequestToken,
        source: 'calendar_edit',
      }),
    })
    data = await response.json().catch(() => ({}))

    if (!response.ok || data?.success === false) {
      error = new Error(data?.message || 'Updated actionable invitations could not be prepared.')
    }
  } else {
    const rpcResult = await supabase.rpc('notify_calendar_event_parents', {
      calendar_event_id_value: normalizedEventId,
      event_action_value: normalizedAction,
      match_day_id_value: null,
      notification_request_token_value: normalizedRequestToken,
      player_ids_value: [],
    })
    data = rpcResult.data
    error = rpcResult.error
  }

  if (error) {
    console.error(error)
    throw error
  }

  let deliveryResult = null
  let deliveryError = ''

  if (normalizeText(data?.notificationCommandId) && Number(data?.eligibleRecipientCount ?? 0) > 0) {
    try {
      deliveryResult = await processCalendarNotificationDelivery({
        commandId: data.notificationCommandId,
        user,
      })
    } catch (processingError) {
      console.error(processingError)
      deliveryError = processingError?.message || 'Immediate email delivery could not be confirmed.'
    }
  }

  clearViewCaches()
  invalidateMemoryCacheByPrefix(`calendar-events:${user.clubId}:`)

  return {
    eventId: normalizeText(data?.eventId),
    eventSource: normalizeText(data?.eventSource),
    eventRevision: Number(data?.eventRevision ?? 0),
    notificationCommandId: normalizeText(data?.notificationCommandId),
    notificationType: normalizeText(data?.notificationType),
    eventActionType: normalizeText(data?.eventActionType),
    portalState: normalizeText(data?.portalState),
    portalCreatedCount: Number(data?.portalCreatedCount ?? 0),
    portalUpdatedCount: Number(data?.portalUpdatedCount ?? 0),
    portalRecordCount: Number(data?.portalRecordCount ?? 0),
    responseRequirement: normalizeText(data?.responseRequirement),
    actionReconciliationState: normalizeText(data?.actionReconciliationState),
    authoritativePlayerCount: Number(data?.authoritativePlayerCount ?? 0),
    actionablePlayerCount: Number(data?.actionablePlayerCount ?? 0),
    missingPlayerLinkCount: Number(data?.missingPlayerLinkCount ?? 0),
    playerRequestCreatedCount: Number(data?.playerRequestCreatedCount ?? 0),
    playerRequestPreservedCount: Number(data?.playerRequestPreservedCount ?? 0),
    playerRequestClosedCount: Number(data?.playerRequestClosedCount ?? 0),
    volunteerConfiguredRoleCount: Number(data?.volunteerConfiguredRoleCount ?? 0),
    volunteerOpenRoleCount: Number(data?.volunteerOpenRoleCount ?? 0),
    volunteerRequestCreatedCount: Number(data?.volunteerRequestCreatedCount ?? 0),
    volunteerRequestPreservedCount: Number(data?.volunteerRequestPreservedCount ?? 0),
    volunteerRequestClosedCount: Number(data?.volunteerRequestClosedCount ?? 0),
    acceptedVolunteerAssignmentCount: Number(data?.acceptedVolunteerAssignmentCount ?? 0),
    eligibleRecipientCount: Number(data?.eligibleRecipientCount ?? 0),
    queuedCount: Number(data?.queuedCount ?? 0),
    deliveredCount: Number(deliveryResult?.deliveredCount ?? 0),
    processingCount: Number(deliveryResult?.processingCount ?? (deliveryError ? data?.queuedCount : 0) ?? 0),
    failedCount: Number(deliveryResult?.failedCount ?? data?.failedCount ?? 0),
    skippedCount: Number(deliveryResult?.skippedCount ?? 0),
    duplicateCount: Number(data?.duplicateCount ?? 0),
    deliveryError,
    idempotencyPrefix: normalizeText(data?.idempotencyPrefix),
    finalState: normalizeText(data?.finalState),
  }
}

export async function syncCalendarEventParentScope({
  user,
  eventId,
  eventSource = 'calendar',
  includeTrialPlayers = false,
  playerIds = [],
  selectionMode = 'manual',
} = {}) {
  await blockDemoMutation(user)
  assertCalendarAccess(user)

  const normalizedEventId = normalizeText(eventId)
  const normalizedEventSource = normalizeText(eventSource).toLowerCase()
  const normalizedPlayerIds = [...new Set(
    (Array.isArray(playerIds) ? playerIds : [])
      .map((playerId) => normalizeText(playerId))
      .filter(Boolean),
  )]

  if (!normalizedEventId) {
    throw new Error('Save the Calendar event before sharing it with parents.')
  }

  if (!['calendar', 'match-day'].includes(normalizedEventSource)) {
    throw new Error('Choose a supported Calendar event source before sharing it with parents.')
  }

  const normalizedSelectionMode = normalizeText(selectionMode).toLowerCase()

  if (!['manual', 'whole_squad'].includes(normalizedSelectionMode)) {
    throw new Error('Choose a supported Calendar parent selection mode.')
  }

  const { data, error } = await supabase.rpc('sync_calendar_event_parent_scope_v2', {
    calendar_event_id_value: normalizedEventSource === 'calendar' ? normalizedEventId : null,
    include_trial_players_value: includeTrialPlayers === true,
    match_day_id_value: normalizedEventSource === 'match-day' ? normalizedEventId : null,
    player_ids_value: normalizedSelectionMode === 'whole_squad' ? [] : normalizedPlayerIds,
    selection_mode_value: normalizedSelectionMode,
  })

  if (error) {
    console.error(error)
    throw error
  }

  clearViewCaches()
  invalidateMemoryCacheByPrefix(`calendar-events:${user.clubId}:`)

  return {
    eventId: normalizeText(data?.eventId),
    eventSource: normalizeText(data?.eventSource),
    parentAudience: normalizeText(data?.parentAudience),
    parentVisible: data?.parentVisible === true,
    portalState: normalizeText(data?.portalState),
    portalCreatedCount: Number(data?.portalCreatedCount ?? 0),
    portalUpdatedCount: Number(data?.portalUpdatedCount ?? 0),
    portalRecordCount: Number(data?.portalRecordCount ?? 0),
    responseRequirement: normalizeText(data?.responseRequirement),
  }
}

export async function deleteCalendarEventOccurrence({ user, eventId, occurrenceDate, scope }) {
  await blockDemoMutation(user)
  assertCalendarAccess(user)

  if (!['this_event', 'this_and_future'].includes(scope)) {
    throw new Error('Choose which repeating events to delete.')
  }

  const { data: row, error: readError } = await supabase
    .from('calendar_events')
    .select('*')
    .eq('id', eventId)
    .eq('club_id', user.clubId)
    .single()

  if (readError) throw readError
  await assertCalendarTeamAccess({ user, teamId: row.team_id })
  await assertCalendarFeatureAccess({ user, payload: row })

  const event = normalizeCalendarEvent(row)
  if (event.recurrenceFrequency === 'none') {
    throw new Error('This event is not a repeat series.')
  }

  const dates = buildFootballCalendarEvents({ calendarEvents: [event] })
    .filter((item) => item.sourceType === 'calendar')
    .map((item) => item.occurrenceDate)
  const selectedIndex = dates.indexOf(normalizeDateOnly(occurrenceDate))

  if (selectedIndex < 0) {
    throw new Error('This occurrence is no longer in the repeat series. Refresh the calendar.')
  }

  if (scope === 'this_and_future' && selectedIndex === 0) {
    const { data: cancelled, error: cancelError } = await supabase
      .from('calendar_events')
      .update({
        cancelled_at: new Date().toISOString(),
        updated_by: getEntryUserId(user),
        updated_at: new Date().toISOString(),
      })
      .eq('id', eventId)
      .eq('club_id', user.clubId)
      .eq('updated_at', row.updated_at)
      .select('id')
      .maybeSingle()
    if (cancelError) throw cancelError
    if (!cancelled) throw new Error('This series changed while you were deleting it. Refresh the calendar and try again.')
    clearViewCaches()
    invalidateMemoryCacheByPrefix(`calendar-events:${user.clubId}:`)
    await createAuditLog({
      user,
      action: 'calendar_event_occurrences_deleted',
      entityType: 'calendar_event',
      entityId: eventId,
      metadata: { occurrenceDate: dates[selectedIndex], scope },
    })
    return null
  }

  const changes = scope === 'this_event'
    ? { deleted_occurrence_dates: [...new Set([...event.deletedOccurrenceDates, dates[selectedIndex]])] }
    : { recurrence_until: dates[selectedIndex - 1] }
  const { data: updated, error: updateError } = await supabase
    .from('calendar_events')
    .update({ ...changes, updated_by: getEntryUserId(user), updated_at: new Date().toISOString() })
    .eq('id', eventId)
    .eq('club_id', user.clubId)
    .eq('updated_at', row.updated_at)
    .select('*')
    .maybeSingle()

  if (updateError) throw updateError
  if (!updated) throw new Error('This series changed while you were deleting it. Refresh the calendar and try again.')

  clearViewCaches()
  invalidateMemoryCacheByPrefix(`calendar-events:${user.clubId}:`)
  await createAuditLog({
    user,
    action: 'calendar_event_occurrences_deleted',
    entityType: 'calendar_event',
    entityId: eventId,
    metadata: { occurrenceDate: dates[selectedIndex], scope },
  })

  return normalizeCalendarEvent(updated)
}

export async function cancelCalendarEvent({ user, eventId, reason = '' }) {
  await blockDemoMutation(user)
  assertCalendarAccess(user)

  const { data: existingEvent, error: existingEventError } = await supabase
    .from('calendar_events')
    .select('id, team_id, recurrence_frequency, parent_visible')
    .eq('id', eventId)
    .eq('club_id', user.clubId)
    .single()

  if (existingEventError) throw existingEventError
  await assertCalendarTeamAccess({ user, teamId: existingEvent.team_id })
  await assertCalendarFeatureAccess({ user, payload: existingEvent })

  const now = new Date().toISOString()
  const { data, error } = await supabase
    .from('calendar_events')
    .update({
      cancelled_at: now,
      cancellation_reason: normalizeText(reason),
      updated_by: getEntryUserId(user),
      ...getEntryIdentity(user, 'updated_by'),
      updated_at: now,
    })
    .eq('id', eventId)
    .eq('club_id', user.clubId)
    .is('cancelled_at', null)
    .select('*')
    .single()

  if (error) throw error
  clearViewCaches()
  invalidateMemoryCacheByPrefix(`calendar-events:${user.clubId}:`)
  await createAuditLog({
    user,
    action: 'calendar_event_cancelled',
    entityType: 'calendar_event',
    entityId: eventId,
    metadata: { title: data.title, startsAt: data.starts_at },
  })
  return normalizeCalendarEvent(data)
}

export async function changeCalendarSeriesState({ user, eventId, pause }) {
  await blockDemoMutation(user)
  assertCalendarAccess(user)
  const { data: event, error: eventError } = await supabase.from('calendar_events')
    .select('id, team_id, recurrence_frequency, parent_visible, updated_at')
    .eq('id', eventId).eq('club_id', user.clubId).single()
  if (eventError) throw eventError
  await assertCalendarTeamAccess({ user, teamId: event.team_id })
  await assertCalendarFeatureAccess({ user, payload: event })

  const result = pause
    ? await supabase.rpc('pause_calendar_series', {
      event_id_value: eventId, club_id_value: user.clubId,
      from_date: pause.from, through_date: pause.through, reason_value: pause.reason,
    })
    : await supabase.from('calendar_events').update({
      cancelled_at: null, cancellation_reason: null, updated_by: getEntryUserId(user),
      ...getEntryIdentity(user, 'updated_by'),
    }).eq('id', eventId).eq('club_id', user.clubId).eq('updated_at', event.updated_at)
      .not('cancelled_at', 'is', null).select('*').maybeSingle()
  if (result.error) throw result.error
  if (!result.data) throw new Error('This event changed. Refresh the Calendar and try again.')
  clearViewCaches()
  invalidateMemoryCacheByPrefix(`calendar-events:${user.clubId}:`)
  await createAuditLog({
    user, entityType: 'calendar_event', entityId: eventId,
    action: pause ? 'calendar_series_paused' : 'calendar_event_restored',
    metadata: pause ? { from: pause.from, through: pause.through } : {},
  })
  return normalizeCalendarEvent(result.data)
}

export async function deleteCalendarEvent({ user, eventId }) {
  await blockDemoMutation(user)
  assertCalendarAccess(user)

  const { data: existingEvent, error: existingEventError } = await supabase
    .from('calendar_events')
    .select('id, team_id, recurrence_frequency, parent_visible')
    .eq('id', eventId)
    .eq('club_id', user.clubId)
    .single()

  if (existingEventError) {
    console.error(existingEventError)
    throw existingEventError
  }

  await assertCalendarTeamAccess({ user, teamId: existingEvent.team_id })
  await assertCalendarFeatureAccess({ user, payload: existingEvent })

  const { data, error } = await supabase
    .from('calendar_events')
    .delete()
    .eq('id', eventId)
    .eq('club_id', user.clubId)
    .select('id, title, event_type, starts_at')
    .single()

  if (error) {
    console.error(error)
    throw error
  }

  clearViewCaches()
  invalidateMemoryCacheByPrefix(`calendar-events:${user.clubId}:`)
  await createAuditLog({
    user,
    action: 'calendar_event_deleted',
    entityType: 'calendar_event',
    entityId: eventId,
    metadata: {
      eventType: data.event_type,
      startsAt: data.starts_at,
      title: data.title,
    },
  })
}
