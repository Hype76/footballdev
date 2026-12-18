import { formatUkDate } from '../../src/lib/date-format.js'
import { hasCalendarSourceChanged, resolveCalendarChangeAction } from '../../src/lib/calendar-change-classification.js'
import { buildCalendarEditReview } from '../../src/lib/calendar-edit-review.js'
import { getMatchDayDisplayName } from '../../src/lib/matchday-display.js'
import process from 'node:process'
import webpush from 'web-push'
import { randomUUID } from 'node:crypto'
import {
  buildCalendarNotificationHtml,
  buildCalendarNotificationLocalDateTime,
  CALENDAR_NOTIFICATION_PARENT_PORTAL_URL,
  formatCalendarNotificationDateTime,
} from '../../src/lib/calendar-notification-email.js'
import { resolveMatchDayNotificationTeamName, resolveTeamNotificationDisplayName } from '../../src/lib/team-notification-display.js'
import { loadActiveAuthorityProfile } from './lib/_authority-profile.js'
import { createFromAddress, sendEmail } from './lib/_email-provider.js'
import { sendExpoPushMessages } from './lib/_expo-push.js'
import { buildScopedNotificationTitle } from './lib/_notification-scope.js'
import { getParentCommunicationChannels, allowsParentAppNotifications, allowsParentEmail } from './lib/_parent-communication-preferences.js'
import { writeParentNotificationInbox } from './lib/_parent-notification-inbox.js'
import { sendPlayerResourceNotifications } from './lib/_player-resource-notifications.js'
import { supabaseAdmin } from './lib/_supabase.js'
import { getTrainingChangeParentLinkIds } from './lib/_training-change-recipients.js'
import { queueCalendarCancellationEmails } from './lib/_calendar-cancellation-email.js'
import { getCurrentCancellationRecipients } from './lib/_cancelled-change-recipients.js'

const SOURCE_TYPES = new Set(['calendar', 'match-day', 'session', 'assessment-reminder'])
const CHANGE_ACTIONS = new Set(['rescheduled', 'cancelled', 'deleted'])

function normalizeText(value) {
  return String(value ?? '').trim()
}

function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }
}

function failureResponse(statusCode, message) {
  return jsonResponse(statusCode, { success: false, message })
}

function getBearerToken(event) {
  const header = event.headers.authorization || event.headers.Authorization || ''
  return header.startsWith('Bearer ') ? header.slice(7) : ''
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(normalizeText(value))
}

function relation(value) {
  return Array.isArray(value) ? value[0] : value
}

function unique(values) {
  return [...new Set((Array.isArray(values) ? values : []).map(normalizeText).filter(Boolean))]
}

async function getAuthUser(event) {
  const token = getBearerToken(event)
  if (!token) throw Object.assign(new Error('Login is required.'), { statusCode: 401 })
  const { data, error } = await supabaseAdmin.auth.getUser(token)
  if (error || !data?.user) throw Object.assign(new Error('Login is required.'), { statusCode: 401 })
  return data.user
}

async function getStaffProfile(authUser) {
  const profile = await loadActiveAuthorityProfile(supabaseAdmin, authUser, {
    select: 'id, email, display_name, name, role, role_rank, club_id, status',
  })
  if (!profile || normalizeText(profile.role) === 'parent_portal' || Number(profile.role_rank || 0) < 20) {
    throw Object.assign(new Error('Coach or manager access is required.'), { statusCode: 403 })
  }
  return {
    clubId: normalizeText(profile.club_id),
    displayName: normalizeText(profile.display_name || profile.name || profile.email),
    id: normalizeText(profile.id),
    roleRank: Number(profile.role_rank || 0),
  }
}

async function assertTeamAuthority(profile, teamId) {
  const normalizedTeamId = normalizeText(teamId)
  if (profile.roleRank >= 50) return
  if (!normalizedTeamId) {
    throw Object.assign(new Error('Club-wide Calendar changes require Club Admin access.'), { statusCode: 403 })
  }
  const { data, error } = await supabaseAdmin
    .from('team_staff')
    .select('team_id')
    .eq('team_id', normalizedTeamId)
    .eq('user_id', profile.id)
    .maybeSingle()
  if (error || !data) {
    throw Object.assign(new Error('You cannot change this Team Calendar item.'), { statusCode: 403 })
  }
}

async function maybeSingle(query, message) {
  const { data, error } = await query.maybeSingle()
  if (error) throw error
  if (!data && message) throw Object.assign(new Error(message), { statusCode: 404 })
  return data
}

async function loadSource(sourceType, sourceId, clubId, { required = true } = {}) {
  if (sourceType === 'calendar') {
    const source = await maybeSingle(
      supabaseAdmin.from('calendar_events')
        .select('id, club_id, team_id, event_type, title, starts_at, ends_at, location, notes, parent_visible, parent_audience, recurrence_frequency, recurrence_until, cancelled_at, cancellation_reason, updated_at')
        .eq('id', sourceId).eq('club_id', clubId),
      required ? 'Calendar event could not be found.' : '',
    )
    if (!source) return null
    const [
      { data: links, error: linksError },
      { data: invites, error: invitesError },
      { data: availability, error: availabilityError },
    ] = await Promise.all([
      supabaseAdmin.from('resource_library_links')
        .select('resource_id, calendar_occurrence_date, resource_library_items(title)')
        .eq('club_id', clubId).eq('linked_type', 'calendar_event').eq('linked_id', sourceId).is('removed_at', null),
      supabaseAdmin.from('calendar_event_invites')
        .select('player_id, players:player_id(player_name)').eq('club_id', clubId).eq('calendar_event_id', sourceId).neq('invite_status', 'cancelled'),
      supabaseAdmin.from('training_availability_settings')
        .select('enabled, send_days_before').eq('calendar_event_id', sourceId).maybeSingle(),
    ])
    if (linksError || invitesError || availabilityError) throw linksError || invitesError || availabilityError
    return {
      ...source,
      resource_links: (links || []).map((link) => ({
        id: normalizeText(link.resource_id),
        date: normalizeText(link.calendar_occurrence_date),
        title: normalizeText(relation(link.resource_library_items)?.title),
      })).sort((a, b) => `${a.date}:${a.id}`.localeCompare(`${b.date}:${b.id}`)),
      invited_player_ids: unique((invites || []).map((invite) => invite.player_id)).sort(),
      player_names: Object.fromEntries((invites || []).map((invite) => [normalizeText(invite.player_id), normalizeText(relation(invite.players)?.player_name)])),
      training_availability_enabled: availability?.enabled === true,
      training_availability_send_days_before: availability?.send_days_before ?? 2,
    }
  }
  if (sourceType === 'match-day') {
    const source = await maybeSingle(
      supabaseAdmin.from('match_days')
        .select('id, club_id, team_id, notification_team_name, opponent, match_date, kickoff_time, kickoff_time_tbc, arrival_time, home_away, fixture_type, shirt_choice, pitch_type, match_duration_minutes, match_conclusion_rule, extra_time_half_minutes, extra_time_period_count, venue_name, venue_address, carpool_enabled, notes, parent_visible, parent_audience, request_scorer, request_linesman, request_referee, status, deleted_at, cancellation_reason, updated_at')
        .eq('id', sourceId).eq('club_id', clubId),
      required ? 'Match Day fixture could not be found.' : '',
    )
    if (!source) return null
    const { data: requests, error } = await supabaseAdmin.from('match_day_availability_requests')
      .select('player_id').eq('club_id', clubId).eq('match_day_id', sourceId)
    if (error) throw error
    return { ...source, invited_player_ids: unique((requests || []).map((row) => row.player_id)).sort() }
  }
  if (sourceType === 'session') {
    const source = await maybeSingle(
      supabaseAdmin.from('assessment_sessions')
        .select('id, club_id, team_id, team, opponent, session_type, session_date, start_time, end_time, location, notes, title, status, cancellation_reason, updated_at')
        .eq('id', sourceId).eq('club_id', clubId),
      required ? 'Session could not be found.' : '',
    )
    if (!source) return null
    const { data: invites, error } = await supabaseAdmin.from('calendar_event_invites')
      .select('player_id').eq('club_id', clubId).eq('assessment_session_id', sourceId).neq('invite_status', 'cancelled')
    if (error) throw error
    return { ...source, invited_player_ids: unique((invites || []).map((row) => row.player_id)).sort() }
  }
  return maybeSingle(
    supabaseAdmin.from('communication_logs')
      .select('id, club_id, player_id, evaluation_id, metadata, created_at')
      .eq('id', sourceId).eq('club_id', clubId)
      .eq('channel', 'reminder').eq('action', 'next_assessment_reminder_set'),
    required ? 'Development reminder could not be found.' : '',
  )
}

async function getPlayerTeam(playerId, clubId) {
  if (!playerId) return null
  return maybeSingle(
    supabaseAdmin.from('players').select('id, team_id, player_name').eq('id', playerId).eq('club_id', clubId),
    '',
  )
}

async function getParentLinkIdsForPlayers(clubId, playerIds) {
  const ids = unique(playerIds)
  if (ids.length === 0) return []
  const { data, error } = await supabaseAdmin.from('parent_player_links')
    .select('id').eq('club_id', clubId).eq('status', 'active').in('player_id', ids)
  if (error) throw error
  return unique((data || []).map((row) => row.id))
}

async function getParentLinkIdsForScope({ clubId, source, sourceId, sourceType, teamId }) {
  if (sourceType === 'assessment-reminder') {
    return getParentLinkIdsForPlayers(clubId, [source.player_id])
  }

  const audience = normalizeText(source.parent_audience)
  if (audience === 'all_club_parents') {
    const { data, error } = await supabaseAdmin.from('parent_player_links')
      .select('id').eq('club_id', clubId).eq('status', 'active')
    if (error) throw error
    return unique((data || []).map((row) => row.id))
  }
  if (audience === 'all_team_parents') {
    const { data, error } = await supabaseAdmin.from('parent_player_links')
      .select('id').eq('club_id', clubId).eq('team_id', teamId).eq('status', 'active')
    if (error) throw error
    return unique((data || []).map((row) => row.id))
  }

  if (sourceType === 'calendar' || sourceType === 'session') {
    const column = sourceType === 'calendar' ? 'calendar_event_id' : 'assessment_session_id'
    const { data, error } = await supabaseAdmin.from('calendar_event_invites')
      .select('parent_link_id, player_id').eq('club_id', clubId).eq(column, sourceId).neq('invite_status', 'cancelled')
    if (error) throw error
    const directIds = unique((data || []).map((row) => row.parent_link_id))
    const fallbackIds = await getParentLinkIdsForPlayers(clubId, (data || []).map((row) => row.player_id))
    if (sourceType === 'session') {
      const { data: sessionPlayers, error: playerError } = await supabaseAdmin.from('assessment_session_players')
        .select('player_id').eq('session_id', sourceId)
      if (playerError) throw playerError
      return unique([...directIds, ...fallbackIds, ...await getParentLinkIdsForPlayers(clubId, (sessionPlayers || []).map((row) => row.player_id))])
    }
    const trainingIds = sourceType === 'calendar' && source.event_type === 'training' && source.parent_visible === true && audience === 'involved_players'
      ? await getTrainingChangeParentLinkIds(supabaseAdmin, { clubId, teamId, eventId: sourceId })
      : []
    return unique([...directIds, ...fallbackIds, ...trainingIds])
  }

  const { data, error } = await supabaseAdmin.from('match_day_availability_requests')
    .select('parent_link_id, player_id').eq('club_id', clubId).eq('match_day_id', sourceId)
  if (error) throw error
  return unique([
    ...(data || []).map((row) => row.parent_link_id),
    ...await getParentLinkIdsForPlayers(clubId, (data || []).map((row) => row.player_id)),
  ])
}

function sourceScheduleKey(sourceType, source) {
  if (!source) return ''
  if (sourceType === 'calendar') return `${source.starts_at || ''}|${source.ends_at || ''}`
  if (sourceType === 'match-day') return `${source.match_date || ''}|${source.kickoff_time || ''}|${source.kickoff_time_tbc === true}`
  if (sourceType === 'session') return `${source.session_date || ''}|${source.start_time || ''}|${source.end_time || ''}`
  return normalizeText(source.metadata?.dueDate)
}

async function verifyChange(preparation) {
  const sourceType = preparation.source_type
  const sourceId = preparation.source_id
  const current = await loadSource(sourceType, sourceId, preparation.club_id, { required: false })
  const action = preparation.change_action

  if (action === 'deleted') return { changed: !current || sourceType === 'match-day' && Boolean(current?.deleted_at), current }
  if (action === 'cancelled') {
    const changed = sourceType === 'calendar'
      ? Boolean(current?.cancelled_at)
      : sourceType === 'match-day'
        ? normalizeText(current?.status) === 'cancelled' || Boolean(current?.deleted_at)
        : sourceType === 'session'
          ? normalizeText(current?.status) === 'cancelled'
          : false
    return { changed, current }
  }
  if (sourceType === 'assessment-reminder') {
    const { data, error } = await supabaseAdmin.from('communication_logs')
      .select('id, club_id, player_id, evaluation_id, metadata, created_at')
      .eq('club_id', preparation.club_id)
      .eq('channel', 'reminder')
      .eq('action', 'next_assessment_reminder_set')
      .eq('metadata->>rescheduledFromReminderId', sourceId)
      .order('created_at', { ascending: false }).limit(1)
    if (error) throw error
    return { changed: Boolean(data?.[0]), current: data?.[0] || current }
  }
  const before = preparation.source_snapshot || {}
  // In-flight fixture preparations from earlier releases have fewer fields.
  const comparable = sourceType === 'match-day' && current
    ? Object.fromEntries(Object.entries(current).filter(([key]) => Object.hasOwn(before, key)))
    : current
  return {
    changed: Boolean(current) && (sourceScheduleKey(sourceType, current) !== sourceScheduleKey(sourceType, before)
      || hasCalendarSourceChanged(before, comparable)),
    current,
  }
}

function getSourcePresentation(sourceType, source, clubName = '') {
  if (sourceType === 'calendar') {
    return { endsAt: source.ends_at, eventType: source.event_type || 'Event', location: source.location, notes: source.notes, startsAt: source.starts_at, title: source.title || 'Calendar event' }
  }
  if (sourceType === 'match-day') {
    const startsAt = source.kickoff_time_tbc || !source.kickoff_time
      ? source.match_date
      : buildCalendarNotificationLocalDateTime(source.match_date, source.kickoff_time)
    return { endsAt: '', eventType: 'Match', location: source.venue_name, notes: source.notes, startsAt, title: getMatchDayDisplayName({ ...source, clubName }) }
  }
  if (sourceType === 'session') {
    const startsAt = source.start_time
      ? buildCalendarNotificationLocalDateTime(source.session_date, source.start_time)
      : source.session_date
    return { endsAt: '', eventType: source.session_type || 'Session', location: source.location, notes: source.notes, startsAt, title: source.title || 'Session' }
  }
  return { endsAt: '', eventType: 'Development review', location: '', notes: '', startsAt: source.metadata?.dueDate || '', title: 'Development review' }
}

async function getPlannedParentLinkIds(profile, body, teamId) {
  const audience = normalizeText(body.parentAudience)
  if (!audience || audience === 'none') return []
  if (!['involved_players', 'all_team_parents', 'all_club_parents'].includes(audience)) {
    throw Object.assign(new Error('Choose a valid parent audience.'), { statusCode: 400 })
  }
  if (audience === 'all_club_parents' && profile.roleRank < 50) {
    throw Object.assign(new Error('Club parent notifications require Club Admin access.'), { statusCode: 403 })
  }
  if (audience !== 'all_club_parents' && !teamId) {
    throw Object.assign(new Error('Choose a team before notifying parents.'), { statusCode: 400 })
  }
  if (audience !== 'involved_players') {
    let query = supabaseAdmin.from('parent_player_links').select('id')
      .eq('club_id', profile.clubId).eq('status', 'active')
    if (audience === 'all_team_parents') query = query.eq('team_id', teamId)
    const { data, error } = await query
    if (error) throw error
    return unique((data || []).map((row) => row.id))
  }
  const playerIds = unique(body.playerIds)
  if (!playerIds.length) return []
  if (playerIds.length > 500 || playerIds.some((id) => !isUuid(id))) {
    throw Object.assign(new Error('Choose valid involved Players.'), { statusCode: 400 })
  }
  const { data: players, error } = await supabaseAdmin.from('players')
    .select('id').eq('club_id', profile.clubId).eq('team_id', teamId).in('id', playerIds)
  if (error) throw error
  if (players?.length !== playerIds.length) {
    throw Object.assign(new Error('Selected Players must belong to this team.'), { statusCode: 403 })
  }
  return getParentLinkIdsForPlayers(profile.clubId, playerIds)
}

async function getNotificationScope(profile, body) {
  const sourceType = normalizeText(body.sourceType).toLowerCase()
  const sourceId = normalizeText(body.sourceId)
  if (!SOURCE_TYPES.has(sourceType) || !isUuid(sourceId)) {
    throw Object.assign(new Error('Choose a valid Calendar item.'), { statusCode: 400 })
  }
  let source = await loadSource(sourceType, sourceId, profile.clubId)
  let teamId = normalizeText(source.team_id)
  if (sourceType === 'assessment-reminder') {
    const player = await getPlayerTeam(source.player_id, profile.clubId)
    teamId = normalizeText(player?.team_id)
    source = { ...source, player_name: player?.player_name || '' }
  }
  await assertTeamAuthority(profile, teamId)
  let previous = await getParentLinkIdsForScope({ clubId: profile.clubId, source, sourceId, sourceType, teamId })
  if (normalizeText(body.changeAction) === 'cancelled') {
    previous = await getCurrentCancellationRecipients(supabaseAdmin, { clubId: profile.clubId, teamId, sourceId, sourceType, source, preparedIds: previous })
  }
  const planned = sourceType === 'assessment-reminder'
    ? []
    : await getPlannedParentLinkIds(profile, body, teamId)
  const parentLinkIds = unique([...previous, ...planned])
  let recipientCount = 0
  if (parentLinkIds.length) {
    const { data: links, error } = await supabaseAdmin.from('parent_player_links')
      .select('auth_user_id, email').eq('club_id', profile.clubId).eq('status', 'active').in('id', parentLinkIds)
    if (error) throw error
    recipientCount = unique((links || []).map((link) => link.auth_user_id || normalizeText(link.email).toLowerCase())).length
  }
  return { parentLinkIds, previousParentLinkIds: previous, recipientCount, source, sourceId, sourceType, teamId }
}

function getLondonParts(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return { date: '', time: '' }
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', hour: '2-digit', hourCycle: 'h23', minute: '2-digit', month: '2-digit',
    timeZone: 'Europe/London', year: 'numeric',
  }).formatToParts(date).map((part) => [part.type, part.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }
}

function getConfirmedEditReview(sourceType, before, after) {
  if (!after) return null
  const project = (source) => {
    if (sourceType === 'match-day') return {
      date: source?.match_date,
      invitedPlayerIds: source?.invited_player_ids,
      location: source?.venue_name,
      notes: source?.notes,
      opponent: source?.opponent,
      parentAudience: source?.parent_audience,
      requestLinesman: source?.request_linesman,
      requestReferee: source?.request_referee,
      requestScorer: source?.request_scorer,
      shareWithParents: source?.parent_visible,
      startTime: source?.kickoff_time_tbc ? 'Time TBC' : source?.kickoff_time,
    }
    if (sourceType === 'session') return {
      date: source?.session_date,
      endTime: source?.end_time,
      invitedPlayerIds: source?.invited_player_ids,
      location: source?.location,
      notes: source?.notes,
      startTime: source?.start_time,
      title: source?.title,
    }
    if (sourceType === 'assessment-reminder') return { date: source?.metadata?.dueDate, title: 'Development review' }
    const resourceLinks = Array.isArray(source?.resource_links) ? source.resource_links : []
    const start = getLondonParts(source?.starts_at)
    const end = getLondonParts(source?.ends_at)
    return {
      date: start.date,
      endTime: end.time,
      eventType: source?.event_type,
      invitedPlayerIds: source?.invited_player_ids,
      location: source?.location,
      notes: source?.notes,
      parentAudience: source?.parent_audience,
      recurrenceFrequency: source?.recurrence_frequency,
      recurrenceUntil: source?.recurrence_until,
      requestTrainingAvailability: source?.training_availability_enabled,
      resourceIds: resourceLinks.map((link) => `${link.date}:${link.id}`),
      shareWithParents: source?.parent_visible,
      startTime: start.time,
      title: source?.title,
      trainingAvailabilitySendDaysBefore: source?.training_availability_send_days_before,
    }
  }
  const names = Object.fromEntries([...(before?.resource_links || []), ...(after?.resource_links || [])]
    .map((link) => [`${link.date}:${link.id}`, link.title]))
  return buildCalendarEditReview({
    before: project(before), after: project(after), resourceNames: names,
    playerNames: { ...before?.player_names, ...after?.player_names },
  })
}

function getChangeCopy(action, presentation) {
  if (action === 'reinstated') return {
    label: 'Match back on',
    body: `${presentation.title} is back on for ${formatCalendarNotificationDateTime(presentation.startsAt)}.`,
  }
  if (action === 'postponed') return {
    label: 'Match postponed',
    body: `${presentation.title} on ${formatCalendarNotificationDateTime(presentation.startsAt)} has been postponed.`,
  }
  const label = action === 'rescheduled' ? 'Event rescheduled' : action === 'cancelled' ? 'Event cancelled' : action === 'update' ? 'Event updated' : 'Event removed'
  const date = action === 'rescheduled' ? ` New time: ${formatCalendarNotificationDateTime(presentation.startsAt)}.` : ''
  return {
    body: `${presentation.title} was ${action === 'deleted' ? 'removed' : action === 'update' ? 'updated' : action}.${date}`,
    label,
  }
}

function configureWebPush() {
  const publicKey = normalizeText(process.env.VITE_WEB_PUSH_PUBLIC_KEY || process.env.WEB_PUSH_PUBLIC_KEY)
  const privateKey = normalizeText(process.env.WEB_PUSH_PRIVATE_KEY)
  if (!publicKey || !privateKey) return false
  webpush.setVapidDetails(normalizeText(process.env.WEB_PUSH_SUBJECT) || 'mailto:support@footballplayer.online', publicKey, privateKey)
  return true
}

async function sendWebPush(subscription, payload) {
  try {
    await webpush.sendNotification({ endpoint: subscription.endpoint, keys: { auth: subscription.auth, p256dh: subscription.p256dh } }, JSON.stringify(payload))
    return { sent: true }
  } catch (error) {
    if ([404, 410].includes(error.statusCode)) {
      await supabaseAdmin.from('parent_push_subscriptions').update({ status: 'revoked', updated_at: new Date().toISOString() }).eq('id', subscription.id)
      return { revoked: true, sent: false }
    }
    console.error('Calendar change web push failed', error)
    return { sent: false }
  }
}

async function deliverPreparation(preparation, currentSource) {
  const parentLinkIds = unique(preparation.parent_link_ids)
  if (parentLinkIds.length === 0) return { emailFailed: 0, emailSent: 0, inbox: 0, mobileFailed: 0, mobileSent: 0, recipientCount: 0, webSent: 0 }

  const [{ data: links, error: linksError }, { data: club, error: clubError }] = await Promise.all([
    supabaseAdmin.from('parent_player_links')
      .select('id, auth_user_id, club_id, team_id, player_id, email, status, players:player_id(player_name)')
      .eq('club_id', preparation.club_id).eq('status', 'active').in('id', parentLinkIds),
    supabaseAdmin.from('clubs').select('id, name, logo_url, theme_accent').eq('id', preparation.club_id).maybeSingle(),
  ])
  if (linksError) throw linksError
  if (clubError || !club) throw clubError || new Error('Club branding could not be loaded.')
  const team = preparation.team_id
    ? await maybeSingle(supabaseAdmin.from('teams').select('id, name, notification_display_name').eq('id', preparation.team_id).eq('club_id', preparation.club_id), '')
    : null
  const authUserIds = unique((links || []).map((link) => link.auth_user_id))
  const [{ data: parents, error: parentsError }, channels] = await Promise.all([
    authUserIds.length > 0
      ? supabaseAdmin.from('users').select('id, display_name, name, email, status').in('id', authUserIds)
      : Promise.resolve({ data: [], error: null }),
    getParentCommunicationChannels(supabaseAdmin, authUserIds),
  ])
  if (parentsError) throw parentsError
  const parentById = new Map((parents || []).map((parent) => [normalizeText(parent.id), parent]))
  const eligibleLinks = (links || []).filter((link) => {
    if (!link.auth_user_id) return Boolean(normalizeText(link.email))
    const parent = parentById.get(normalizeText(link.auth_user_id))
    return normalizeText(parent?.status || 'active') === 'active'
  })
  const appLinks = eligibleLinks.filter((link) => link.auth_user_id && allowsParentAppNotifications(channels.get(normalizeText(link.auth_user_id)) || 'both'))
  const emailLinks = eligibleLinks.filter((link) => allowsParentEmail(channels.get(normalizeText(link.auth_user_id)) || 'both') && normalizeText(link.email))
  const appAuthIds = unique(appLinks.map((link) => link.auth_user_id))
  const [{ data: devices, error: devicesError }, { data: subscriptions, error: subscriptionsError }] = await Promise.all([
    appAuthIds.length > 0
      ? supabaseAdmin.from('parent_mobile_push_installations')
        .select('installation_id, auth_user_id, expo_push_token, parent_link_id, detail_level')
        .eq('status', 'active').eq('enabled', true).neq('detail_level', 'off').in('auth_user_id', appAuthIds)
      : Promise.resolve({ data: [], error: null }),
    appLinks.length > 0
      ? supabaseAdmin.from('parent_push_subscriptions')
        .select('id, parent_link_id, endpoint, p256dh, auth').eq('status', 'active').in('parent_link_id', appLinks.map((link) => link.id))
      : Promise.resolve({ data: [], error: null }),
  ])
  if (devicesError && !['42P01', 'PGRST205'].includes(normalizeText(devicesError.code))) throw devicesError
  if (subscriptionsError) throw subscriptionsError

  const source = currentSource || preparation.source_snapshot
  const presentation = getSourcePresentation(preparation.source_type, source, club.name)
  const changeAction = resolveCalendarChangeAction(preparation.change_action,
    getSourcePresentation(preparation.source_type, preparation.source_snapshot, club.name), presentation)
  const copy = getChangeCopy(changeAction, presentation)
  const proposal = changeAction === 'postponed' && source.proposed_match_date
    ? 'Proposed date (to be confirmed): ' + formatUkDate(source.proposed_match_date) : ''
  if (proposal) copy.body += ' ' + proposal + '.'
  const cancellationReason = changeAction === 'postponed' ? normalizeText(source.postponement_reason) : changeAction === 'cancelled' ? normalizeText(currentSource?.cancellation_reason) : ''
  if (cancellationReason) copy.body += ` Reason: ${cancellationReason}`
  const editReview = ['postponed', 'reinstated', 'cancelled', 'deleted'].includes(changeAction)
    ? null
    : getConfirmedEditReview(preparation.source_type, preparation.source_snapshot, source)
  const previousResourceKeys = new Set((preparation.source_snapshot?.resource_links || []).map((link) => `${link.date}:${link.id}`))
  const currentResourceKeys = new Set((source?.resource_links || []).map((link) => `${link.date}:${link.id}`))
  const changedResourceDate = (source?.resource_links || [])
    .find((link) => !previousResourceKeys.has(`${link.date}:${link.id}`))?.date
    || (preparation.source_snapshot?.resource_links || []).find((link) => !currentResourceKeys.has(`${link.date}:${link.id}`))?.date
    || ''
  if (editReview?.changes.length) {
    copy.label = editReview.notificationTitle
    copy.body = editReview.notificationBody
  }
  const notificationTeamName = preparation.source_type === 'match-day'
    ? resolveMatchDayNotificationTeamName({ ...source, teams: team }, team?.name || '')
    : resolveTeamNotificationDisplayName(team || {}, team?.name || '')
  const title = buildScopedNotificationTitle(copy.label, { clubName: club.name, teamName: notificationTeamName })
  const notificationData = {
    app: 'parent',
    calendarChangeId: preparation.id,
    calendarEventId: preparation.change_action === 'deleted' ? '' : preparation.source_id,
    eventId: preparation.change_action === 'deleted' ? '' : preparation.source_id,
    matchDayId: preparation.source_type === 'match-day' && preparation.change_action !== 'deleted' ? preparation.source_id : '',
    occurrenceDate: changedResourceDate,
    route: preparation.source_type === 'match-day' ? 'matchday' : 'calendar',
    sourceId: preparation.source_id,
    sourceType: preparation.source_type,
    teamId: preparation.team_id || '',
    type: 'calendar_change',
  }
  const emailTargets = [...new Map(emailLinks.map((link) => [normalizeText(link.email).toLowerCase(), link])).values()]
  const buildEmailMessage = (link) => {
    const parent = parentById.get(normalizeText(link.auth_user_id))
    const player = relation(link.players)
    const html = buildCalendarNotificationHtml({
      action: changeAction,
      clubLogoUrl: club.logo_url,
      clubName: club.name,
      changes: proposal || cancellationReason ? [proposal, cancellationReason && `Reason: ${cancellationReason}`].filter(Boolean) : editReview?.changes.map((change) => change.detail) || [],
      endsAt: presentation.endsAt,
      eventTitle: presentation.title,
      eventType: presentation.eventType,
      location: presentation.location,
      notes: presentation.notes,
      parentName: parent?.display_name || parent?.name || 'Parent or guardian',
      playerName: player?.player_name || 'your player',
      portalUrl: preparation.source_type === 'match-day'
        ? `${CALENDAR_NOTIFICATION_PARENT_PORTAL_URL.replace('section=calendar', 'section=matches')}${preparation.change_action === 'deleted' ? '' : `&matchDayId=${encodeURIComponent(preparation.source_id)}`}`
        : `${CALENDAR_NOTIFICATION_PARENT_PORTAL_URL}${preparation.change_action === 'deleted' ? '' : `&eventId=${encodeURIComponent(preparation.source_id)}${changedResourceDate ? `&occurrenceDate=${encodeURIComponent(changedResourceDate)}` : ''}`}`,
      startsAt: presentation.startsAt,
      teamName: notificationTeamName || club.name,
      themeAccent: club.theme_accent,
    })
    return { link, payload: { emailAppRole: 'parent', from: createFromAddress(club.name), html, subject: `${club.name}: ${copy.label}`, to: [link.email] } }
  }
  const queueCancellation = preparation.source_type === 'calendar' && changeAction === 'cancelled'
  const emailQueued = queueCancellation
    ? await queueCalendarCancellationEmails(supabaseAdmin, preparation, source, emailTargets.map(buildEmailMessage))
    : 0
  const inbox = await writeParentNotificationInbox({ body: copy.body, client: supabaseAdmin, clubId: preparation.club_id, data: notificationData, intentType: 'calendar_update', parentLinks: appLinks, teamId: preparation.team_id, title })
  const playerDelivery = await sendPlayerResourceNotifications({ client: supabaseAdmin, preparation,
    source, parentLinkIds: eligibleLinks.map(link => link.id), teamName: notificationTeamName })
  const linkByAuth = new Map()
  for (const link of appLinks) {
    const rows = linkByAuth.get(link.auth_user_id) || []
    rows.push(link)
    linkByAuth.set(link.auth_user_id, rows)
  }
  const mobileMessages = (devices || []).flatMap((device) => {
    const deviceLinks = linkByAuth.get(device.auth_user_id) || []
    const link = deviceLinks.find((item) => item.id === device.parent_link_id) || deviceLinks[0]
    return link ? [{ to: device.expo_push_token, title, body: ['postponed','reinstated'].includes(changeAction) && device.detail_level !== 'detailed' ? 'Open Matchday for details.' : copy.body, data: { ...notificationData, parentLinkId: link.id }, sound: 'default' }] : []
  })
  const mobile = await sendExpoPushMessages(mobileMessages)
  if (mobile.invalidTokens?.length) {
    await supabaseAdmin.from('parent_mobile_push_installations').update({ enabled: false, expo_push_token: null, status: 'revoked', updated_at: new Date().toISOString() }).in('expo_push_token', mobile.invalidTokens)
  }
  const eventUrl = preparation.source_type === 'match-day'
    ? `/parent-portal?section=matches${preparation.change_action === 'deleted' ? '' : `&matchDayId=${encodeURIComponent(preparation.source_id)}`}`
    : `/parent-portal?section=calendar${preparation.change_action === 'deleted' ? '' : `&eventId=${encodeURIComponent(preparation.source_id)}${changedResourceDate ? `&occurrenceDate=${encodeURIComponent(changedResourceDate)}` : ''}`}`
  const webPayload = { badge: '/icons/favicon-48.png', body: copy.body, icon: '/icons/icon-192.png', tag: `calendar-change-${preparation.id}`, title, url: eventUrl }
  const webResults = configureWebPush() ? await Promise.all((subscriptions || []).map((subscription) => sendWebPush(subscription, webPayload))) : []

  const emailResults = queueCancellation ? [] : await Promise.allSettled(emailTargets.map(async (link) =>
    sendEmail(buildEmailMessage(link).payload, {
      context: { actorId: preparation.actor_user_id, clubId: preparation.club_id, emailType: 'calendar_change', targetEntityId: preparation.source_id, targetEntityType: preparation.source_type, teamId: preparation.team_id },
      idempotencyKey: `calendar-change/${preparation.id}/${link.id}`,
    }),
  ))
  return {
    ...playerDelivery,
    emailQueued,
    emailFailed: emailResults.filter((result) => result.status === 'rejected').length,
    emailSent: emailResults.filter((result) => result.status === 'fulfilled').length,
    inbox: inbox.inserted,
    mobileFailed: mobile.failed,
    mobileSent: mobile.sent,
    recipientCount: unique(eligibleLinks.map((link) => link.auth_user_id || normalizeText(link.email).toLowerCase())).length,
    ...(['postponed','reinstated'].includes(changeAction) ? { webFailed: webResults.filter(result => !result.sent && !result.revoked).length } : {}),
    webSent: webResults.filter((result) => result.sent).length,
  }
}

async function prepareNotification(profile, body) {
  const sourceType = normalizeText(body.sourceType).toLowerCase()
  const sourceId = normalizeText(body.sourceId)
  const changeAction = normalizeText(body.changeAction).toLowerCase()
  const requestToken = normalizeText(body.requestToken) || randomUUID()
  if (!SOURCE_TYPES.has(sourceType) || !isUuid(sourceId) || !CHANGE_ACTIONS.has(changeAction) || !isUuid(requestToken)) {
    throw Object.assign(new Error('Choose a valid Calendar change before notifying people.'), { statusCode: 400 })
  }
  const { source, teamId, previousParentLinkIds, recipientCount } = await getNotificationScope(profile, body)
  const row = {
    actor_user_id: profile.id,
    change_action: changeAction,
    club_id: profile.clubId,
    parent_link_ids: previousParentLinkIds,
    request_token: requestToken,
    source_id: sourceId,
    source_snapshot: source,
    source_type: sourceType,
    status: 'prepared',
    team_id: teamId || null,
    updated_at: new Date().toISOString(),
  }
  const { data, error } = await supabaseAdmin.from('calendar_change_notification_preparations')
    .upsert(row, { ignoreDuplicates: true, onConflict: 'actor_user_id,request_token' })
    .select('*').maybeSingle()
  if (error) throw error
  const preparation = data || await maybeSingle(
    supabaseAdmin.from('calendar_change_notification_preparations').select('*').eq('actor_user_id', profile.id).eq('request_token', requestToken),
    'Notification choice could not be prepared.',
  )
  return jsonResponse(200, { preparationId: preparation.id, recipientCount: recipientCount, success: true })
}

async function commitNotification(profile, body) {
  const preparationId = normalizeText(body.preparationId)
  if (!isUuid(preparationId)) throw Object.assign(new Error('Notification preparation is required.'), { statusCode: 400 })
  const preparation = await maybeSingle(
    supabaseAdmin.from('calendar_change_notification_preparations').select('*').eq('id', preparationId).eq('actor_user_id', profile.id).eq('club_id', profile.clubId),
    'Notification preparation could not be found.',
  )
  if (preparation.status === 'committed') return jsonResponse(200, { ...preparation.delivery_result, duplicate: true, success: true })
  if (preparation.status !== 'prepared' || new Date(preparation.expires_at).getTime() <= Date.now()) {
    throw Object.assign(new Error('The notification choice expired. The Calendar change was not notified.'), { statusCode: 409 })
  }
  const verification = await verifyChange(preparation)
  if (!verification.changed) {
    throw Object.assign(new Error('The Calendar change was not confirmed, so nobody was notified.'), { statusCode: 409 })
  }
  const { data: claimed, error: claimError } = await supabaseAdmin.from('calendar_change_notification_preparations')
    .update({ status: 'committing', updated_at: new Date().toISOString() }).eq('id', preparation.id).eq('status', 'prepared').select('*').maybeSingle()
  if (claimError) throw claimError
  if (!claimed) {
    const latest = await maybeSingle(supabaseAdmin.from('calendar_change_notification_preparations').select('*').eq('id', preparation.id), '')
    if (latest?.status === 'committed') return jsonResponse(200, { ...latest.delivery_result, duplicate: true, success: true })
    throw Object.assign(new Error('Notification delivery is already being processed.'), { statusCode: 409 })
  }
  try {
    await assertTeamAuthority(profile, claimed.team_id)
    const currentTeamId = normalizeText(verification.current?.team_id || claimed.team_id)
    await assertTeamAuthority(profile, currentTeamId)
    const currentParentLinkIds = verification.current
      ? await getParentLinkIdsForScope({
          clubId: profile.clubId,
          source: verification.current,
          sourceId: claimed.source_id,
          sourceType: claimed.source_type,
          teamId: currentTeamId,
        })
      : []
    const confirmedParentLinkIds = claimed.change_action === 'cancelled'
      ? await getCurrentCancellationRecipients(supabaseAdmin, { clubId: profile.clubId, teamId: currentTeamId, sourceId: claimed.source_id, sourceType: claimed.source_type, source: verification.current, preparedIds: claimed.parent_link_ids })
      : unique([...claimed.parent_link_ids, ...currentParentLinkIds])
    const { error: scopeError } = await supabaseAdmin.from('calendar_change_notification_preparations')
      .update({ parent_link_ids: confirmedParentLinkIds, updated_at: new Date().toISOString() })
      .eq('id', claimed.id).eq('status', 'committing')
    if (scopeError) throw scopeError
    const result = await deliverPreparation({ ...claimed, parent_link_ids: confirmedParentLinkIds }, verification.current)
    await supabaseAdmin.from('calendar_change_notification_preparations').update({ committed_at: new Date().toISOString(), delivery_result: result, status: 'committed', updated_at: new Date().toISOString() }).eq('id', claimed.id).eq('status', 'committing')
    return jsonResponse(200, { ...result, success: true })
  } catch (error) {
    await supabaseAdmin.from('calendar_change_notification_preparations').update({ delivery_result: { error: normalizeText(error.message) }, status: 'failed', updated_at: new Date().toISOString() }).eq('id', claimed.id)
    throw error
  }
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') return failureResponse(405, 'Method Not Allowed')
  try {
    const authUser = await getAuthUser(event)
    const profile = await getStaffProfile(authUser)
    const body = JSON.parse(event.body || '{}')
    const operation = normalizeText(body.operation).toLowerCase()
    if (operation === 'preview') {
      const scope = await getNotificationScope(profile, body)
      return jsonResponse(200, { recipientCount: scope.recipientCount, success: true })
    }
    if (operation === 'prepare') return prepareNotification(profile, body)
    if (operation === 'commit') return commitNotification(profile, body)
    return failureResponse(400, 'Choose prepare or commit for this notification.')
  } catch (error) {
    console.error('Calendar change notification failed', error)
    return failureResponse(error.statusCode || 500, error.message || 'Calendar change notifications could not be sent.')
  }
}

export async function notifyPostponedFixture({ matchId, teamId, clubId, actorId, updatedAt, status = 'postponed' }, db = supabaseAdmin, deliver = deliverPreparation) {
  const readFixture = () => db.from('match_days')
    .select('id,team_id,club_id,notification_team_name,opponent,match_date,kickoff_time,kickoff_time_tbc,home_away,fixture_type,parent_visible,parent_audience,postponement_reason,proposed_match_date')
    .eq('id', matchId).eq('team_id', teamId).eq('club_id', clubId).eq('status', status)
    .eq('updated_at', updatedAt).is('deleted_at', null).maybeSingle()
  const { data: source, error } = await readFixture()
  if (error || !source) throw error || new Error('Fixture has changed.')
  if (!source.parent_visible || !['all_team_parents', 'all_club_parents', 'involved_players'].includes(source.parent_audience)) return { recipientCount: 0 }
  let query = db.from('parent_player_links').select('id').eq('club_id', clubId).eq('status', 'active')
  if (source.parent_audience !== 'all_club_parents') query = query.eq('team_id', teamId)
  const candidates = await query
  if (candidates.error) throw candidates.error
  const ids = await getCurrentCancellationRecipients(db, { clubId, teamId, sourceId: matchId, sourceType: 'match-day',
    source, preparedIds: candidates.data.map(link => link.id) })
  if (!ids.length) return { recipientCount: 0 }
  const current = await readFixture()
  if (current.error || !current.data) throw current.error || new Error('Fixture has changed.')
  return deliver({ id: randomUUID(), source_id: matchId, team_id: teamId, club_id: clubId, actor_user_id: actorId,
    parent_link_ids: ids, source_type: 'match-day', change_action: status === 'postponed' ? 'postponed' : 'reinstated', source_snapshot: source }, current.data)
}
