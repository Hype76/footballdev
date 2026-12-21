import { sendExpoPushMessages } from './lib/_expo-push.js'
import { loadActiveAuthorityProfile } from './lib/_authority-profile.js'
import { supabaseAdmin } from './lib/_supabase.js'
import { getMatchDayDisplayName } from '../../src/lib/matchday-display.js'
import { assertWorkspaceBillingAction } from './lib/_billing-access.js'
import { buildScopedNotificationTitle } from './lib/_notification-scope.js'
import { resolveMatchDayNotificationTeamName } from '../../src/lib/team-notification-display.js'
import { buildCoachMatchReviewPayload } from './lib/_coach-match-review-push.js'

export { buildCoachAvailabilityResponsePayload } from './lib/_coach-availability-push.js'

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

function normalizeText(value) {
  return String(value ?? '').trim()
}

async function getAuthUser(event) {
  const token = getBearerToken(event)

  if (!token) {
    throw Object.assign(new Error('Login is required.'), { statusCode: 401 })
  }

  const { data, error } = await supabaseAdmin.auth.getUser(token)

  if (error || !data?.user) {
    throw Object.assign(new Error('Login is required.'), { statusCode: 401 })
  }

  return data.user
}

async function getProfile(authUser) {
  const email = normalizeText(authUser.email).toLowerCase()
  const userProfile = await loadActiveAuthorityProfile(supabaseAdmin, authUser, {
    select: 'id, email, role, role_rank, club_id, status',
  })
  return {
    clubId: userProfile.club_id,
    email,
    id: userProfile.id,
    role: normalizeText(userProfile.role),
    roleRank: Number(userProfile.role_rank ?? 0),
  }
}

async function getMatch(matchDayId) {
  const { data, error } = await supabaseAdmin
    .from('match_days')
    .select('id, club_id, team_id, notification_team_name, opponent, teams:team_id (id, name, notification_display_name, status, archived_at), clubs:club_id (name)')
    .eq('id', matchDayId)
    .is('deleted_at', null)
    .maybeSingle()

  if (error || !data) {
    throw Object.assign(new Error('Match Day could not be found.'), {
      statusCode: 404,
    })
  }

  return data
}

async function getParentTrainingAvailabilityResponse({ authUser, parentLinkId, requestPlayerId, respondedAt }) {
  if (!parentLinkId || !requestPlayerId || !respondedAt) {
    throw Object.assign(new Error('Training response details are required.'), { statusCode: 400 })
  }

  const { data: link, error: linkError } = await supabaseAdmin
    .from('parent_player_links')
    .select('id, club_id, team_id, player_id, status')
    .eq('id', parentLinkId)
    .eq('auth_user_id', authUser.id)
    .eq('status', 'active')
    .maybeSingle()
  if (linkError) throw linkError
  if (!link?.id) throw Object.assign(new Error('This Parent link cannot notify Coaches.'), { statusCode: 403 })

  const [profileResult, playerResult, clubResult] = await Promise.all([
    supabaseAdmin.from('users').select('id, role, club_id, status').eq('id', authUser.id).maybeSingle(),
    supabaseAdmin.from('players').select('id, status, archived_at').eq('id', link.player_id).eq('club_id', link.club_id).eq('team_id', link.team_id).maybeSingle(),
    supabaseAdmin.from('clubs').select('id, status').eq('id', link.club_id).maybeSingle(),
  ])
  for (const result of [profileResult, playerResult, clubResult]) if (result.error) throw result.error
  const profile = profileResult.data
  if (!playerResult.data?.id || playerResult.data.status === 'archived' || playerResult.data.archived_at
    || !clubResult.data?.id || normalizeText(clubResult.data.status || 'active') !== 'active'
    || (profile?.status === 'suspended' && (profile.role === 'parent_portal' || profile.club_id === link.club_id))) {
    throw Object.assign(new Error('Your Parent access is not active.'), { statusCode: 403 })
  }

  const { data: requestPlayer, error: requestPlayerError } = await supabaseAdmin
    .from('training_availability_request_players')
    .select('id, request_id, club_id, team_id, calendar_event_id, player_id, player_name, status')
    .eq('id', requestPlayerId)
    .eq('club_id', link.club_id)
    .eq('team_id', link.team_id)
    .eq('player_id', link.player_id)
    .maybeSingle()
  if (requestPlayerError) throw requestPlayerError
  if (!requestPlayer?.id || requestPlayer.status !== 'responded') {
    throw Object.assign(new Error('This Training response cannot notify Coaches.'), { statusCode: 403 })
  }

  const [{ data: response, error: responseError }, { data: calendarEvent, error: calendarError }] = await Promise.all([
    supabaseAdmin
      .from('training_availability_responses')
      .select('status, responded_at')
      .eq('request_id', requestPlayer.request_id)
      .eq('player_id', requestPlayer.player_id)
      .maybeSingle(),
    supabaseAdmin
      .from('calendar_events')
      .select('id, club_id, team_id, event_type, title, cancelled_at')
      .eq('id', requestPlayer.calendar_event_id)
      .eq('club_id', requestPlayer.club_id)
      .eq('team_id', requestPlayer.team_id)
      .eq('event_type', 'training')
      .is('cancelled_at', null)
      .maybeSingle(),
  ])
  if (responseError) throw responseError
  if (calendarError) throw calendarError
  if (!response?.status || normalizeText(response.responded_at) !== respondedAt || !calendarEvent?.id) {
    throw Object.assign(new Error('This Training response is no longer current.'), { statusCode: 409 })
  }

  return {
    calendarEvent,
    playerName: requestPlayer.player_name,
    status: response.status,
  }
}

async function canNotifyCoaches({ authUser, match, profile, type }) {
  if (type === 'scorer_volunteer' && profile.role === 'parent_portal') {
    const { data, error } = await supabaseAdmin
      .from('match_day_scorer_interest')
      .select('id')
      .eq('match_day_id', match.id)
      .eq('auth_user_id', authUser.id)
      .maybeSingle()

    if (error) {
      throw error
    }

    return Boolean(data?.id)
  }

  if (profile.clubId !== match.club_id || profile.role === 'parent_portal' || profile.role === 'super_admin') return false
  const team = Array.isArray(match.teams) ? match.teams[0] : match.teams
  if (!match.team_id) return profile.role === 'admin' && profile.roleRank >= 90
  if (!team?.id || normalizeText(team.status || 'active') !== 'active' || team.archived_at) return false
  if (profile.role === 'admin' && profile.roleRank >= 90) return true

  const { data: assignment, error } = await supabaseAdmin
    .from('team_staff')
    .select('id, role_rank')
    .eq('team_id', match.team_id)
    .eq('user_id', profile.id)
    .maybeSingle()
  if (error) throw error
  return Boolean(assignment?.id && Number(assignment.role_rank ?? 0) >= 20)
}

function getTeamName(match) {
  return resolveMatchDayNotificationTeamName(match) || 'Your team'
}

function buildPayload({ detailLevel, match, type }) {
  const teamName = getTeamName(match)
  const club = Array.isArray(match.clubs) ? match.clubs[0] : match.clubs
  const clubName = normalizeText(club?.name)
  const matchName = getMatchDayDisplayName({ ...match, teamName })
  const detailed = detailLevel === 'detailed'

  if (type === 'scorer_volunteer') {
    return {
      body: detailed
        ? `A scorer volunteer is ready to review for ${matchName}.`
        : 'A scorer volunteer is ready to review.',
      data: {
        app: 'coach',
        clubName,
        contextId: match.team_id ? `team:${match.team_id}` : `club:${match.club_id}`,
        matchDayId: match.id,
        route: 'matchday',
        teamId: match.team_id || '',
        teamName,
        type,
      },
      title: buildScopedNotificationTitle('Scorer volunteer', { clubName, teamName }),
      type,
    }
  }

  return {
    body: detailed ? matchName : 'You have a new Coach update.',
    data: {
      app: 'coach',
      clubName,
      contextId: match.team_id ? `team:${match.team_id}` : `club:${match.club_id}`,
      matchDayId: match.id,
      route: 'matchday',
      teamId: match.team_id || '',
      teamName,
      type,
    },
    title: buildScopedNotificationTitle('Coach update', { clubName, teamName }),
    type,
  }
}

async function getCoachDevices(match, client = supabaseAdmin, recipientId = '') {
  let query = client
    .from('coach_mobile_push_installations')
    .select(
      'installation_id, auth_user_id, user_profile_id, club_id, team_id, context_id, expo_push_token, detail_level, platform',
    )
    .eq('status', 'active')
    .eq('enabled', true)
    .neq('detail_level', 'off')

  if (recipientId) query = query.eq('auth_user_id', recipientId)
  const { data, error } = await query

  if (error) {
    throw error
  }

  const current = await Promise.all(
    (data ?? []).map(async (device) => {
      try {
        const profile = await loadActiveAuthorityProfile(
          client,
          { id: device.auth_user_id },
          {
            select: 'id, club_id, role, role_rank, status',
          },
        )
        const [{ data: membership, error: membershipError }, { data: club, error: clubError }] = await Promise.all([
          client.from('user_club_memberships').select('auth_user_id, role, role_rank')
            .eq('auth_user_id', profile.id).eq('club_id', match.club_id).maybeSingle(),
          client.from('clubs').select('id, status').eq('id', match.club_id).maybeSingle(),
        ])
        if (membershipError || clubError) throw membershipError || clubError
        const role = normalizeText(membership?.role)
        const roleRank = Number(membership?.role_rank ?? 0)
        if (
          profile.id !== device.user_profile_id ||
          !membership?.auth_user_id ||
          !club?.id || normalizeText(club.status || 'active') !== 'active' ||
          role === 'parent_portal' ||
          role === 'super_admin' ||
          roleRank < 20
        )
          return null

        if (!match.team_id) return role === 'admin' && roleRank >= 90 ? device : null

        const { data: team, error: teamError } = await client
          .from('teams')
          .select('id, club_id, status, archived_at')
          .eq('id', match.team_id)
          .eq('club_id', match.club_id)
          .maybeSingle()
        if (teamError) throw teamError
        if (!team?.id || normalizeText(team.status || 'active') !== 'active' || team.archived_at) return null
        if (role === 'admin' && roleRank >= 90) return device

        const { data: assignment, error: assignmentError } = await client
          .from('team_staff')
          .select('id, role_rank')
          .eq('team_id', team.id)
          .eq('user_id', profile.id)
          .maybeSingle()
        if (assignmentError) throw assignmentError
        return assignment?.id && Number(assignment.role_rank ?? 0) >= 20 ? device : null
      } catch (error) {
        console.warn('Coach mobile installation authority refresh failed', {
          errorName: normalizeText(error?.name || 'Error'),
          installationId: device.installation_id,
        })
        return null
      }
    }),
  )

  return current.filter(Boolean)
}

async function logNotificationEvents({ client = supabaseAdmin, deliveries, match, status, requireSaved = false }) {
  if (deliveries.length === 0) {
    return
  }

  const now = new Date().toISOString()
  const { error } = await client.from('coach_mobile_notification_events').insert(
    deliveries.map(({ device, payload, historyPayload }) => ({
      installation_id: device.installation_id,
      auth_user_id: device.auth_user_id,
      user_profile_id: device.user_profile_id,
      club_id: match.club_id,
      data: (historyPayload || payload).data,
      intent_type: payload.type,
      title: (historyPayload || payload).title,
      body: (historyPayload || payload).body,
      sent_at: status === 'sent' ? now : null,
      status,
      team_id: match.team_id || null,
    })),
  )

  if (error) {
    if (requireSaved) throw error
    console.error('Coach notification event log failed', error)
  }
}

async function revokeMobileDeviceTokens(deviceTokens, client = supabaseAdmin) {
  const tokens = [...new Set(deviceTokens.map(normalizeText).filter(Boolean))]

  if (tokens.length === 0) {
    return
  }

  const { error } = await client
    .from('coach_mobile_push_installations')
    .update({
      expo_push_token: null,
      enabled: false,
      status: 'revoked',
      updated_at: new Date().toISOString(),
    })
    .in('expo_push_token', tokens)

  if (error) {
    console.error('Coach mobile push device revoke failed', error)
  }
}

export async function sendCoachMatchReviewPush({ match, adminClient = supabaseAdmin, sendMessages = sendExpoPushMessages, operationKey = '' } = {}) {
  if (!match?.id || !match.team_id || match.status !== 'full_time' || match.concluded_at) {
    return { failed: 0, sent: 0, skipped: true }
  }
  const devices = await getCoachDevices(match, adminClient)
  if (operationKey) {
    const { data: accepted, error } = await adminClient.from('coach_mobile_notification_events')
      .select('installation_id').eq('status', 'sent').contains('data', { reviewOperationKey: operationKey })
    if (error) throw error
    const acceptedIds = new Set((accepted || []).map(item => item.installation_id))
    const pending = devices.filter(device => !acceptedIds.has(device.installation_id))
    const settled = await Promise.allSettled(pending.map(async device => {
      const payload = buildCoachMatchReviewPayload(match)
      payload.data = { ...payload.data, reviewOperationKey: operationKey }
      const result = await sendMessages([{ to: device.expo_push_token, title: payload.title, body: payload.body, data: payload.data, sound: 'default', priority: 'high', ...(device.platform === 'android' ? { channelId: 'coach-updates' } : {}) }])
      await revokeMobileDeviceTokens(result.invalidTokens || [], adminClient)
      await logNotificationEvents({ client: adminClient, deliveries: [{ device, payload }], match, status: result.failed ? 'failed' : 'sent', requireSaved: true })
      return result
    }))
    const rejected = settled.find(result => result.status === 'rejected')
    if (rejected) throw rejected.reason
    const results = settled.map(result => result.value)
    return { sent: results.reduce((sum, result) => sum + result.sent, 0), failed: results.reduce((sum, result) => sum + result.failed, 0), skipped: pending.length === 0 }
  }
  const deliveries = devices.map((device) => ({ device, payload: buildCoachMatchReviewPayload(match) }))
  const result = await sendMessages(deliveries.map(({ device, payload }) => ({
    to: device.expo_push_token, title: payload.title, body: payload.body, data: payload.data, sound: 'default', priority: 'high', ...(device.platform === 'android' ? { channelId: 'coach-updates' } : {}),
  })))
  await revokeMobileDeviceTokens(result.invalidTokens || [], adminClient)
  await logNotificationEvents({ client: adminClient, deliveries, match, status: result.failed > 0 && result.sent === 0 ? 'failed' : 'sent' })
  return { failed: result.failed, sent: result.sent, skipped: devices.length === 0 }
}

// Only the server queue can request these sends. The legacy HTTP calls
// stay disabled so a client retry cannot create another notification.
export async function deliverInviteReply(job, client = supabaseAdmin, send = sendExpoPushMessages) {
  const training = job.kind === 'training'
  const source = training ? 'training_availability_responses' : 'match_day_player_availability'
  const fields = training ? 'player_id,calendar_event_id,response_source' : 'player_id,match_day_id,selected_by_request_id,selected_by_parent_link_id'
  const { data: row, error } = await client.from(source).select(fields).eq('id', job.response_id)
    .eq('club_id', job.club_id).eq('team_id', job.team_id).eq('status', job.answer).maybeSingle()
  if (error) throw error
  if (!row || (training ? !['parent','adult_player'].includes(row.response_source)
    : !row.selected_by_request_id && !row.selected_by_parent_link_id)) return
  const devices = await getCoachDevices(job, client, job.auth_user_id)
  const device = devices.find(item => item.installation_id === job.installation_id)
  if (!device) return
  const targetId = training ? row.calendar_event_id : row.match_day_id
  const event = await client.from(training ? 'calendar_events' : 'match_days').select(training ? 'cancelled_at,title,starts_at,event_type' : 'status,deleted_at,opponent')
    .eq('id', targetId).eq('team_id', job.team_id).eq('club_id', job.club_id).maybeSingle()
  if (event.error) throw event.error
  if (!event.data || event.data.cancelled_at || event.data.deleted_at || ['cancelled','postponed'].includes(event.data.status)) return
  if (!row.player_id || (training && event.data.event_type !== 'training')) return
  const [player, staff, preference] = await Promise.all([
    client.from('players').select('player_name').eq('id', row.player_id).eq('club_id', job.club_id)
      .eq('team_id', job.team_id).eq('status', 'active').is('archived_at', null).maybeSingle(),
    client.from('team_staff').select('role_rank').eq('team_id', job.team_id).eq('user_id', device.user_profile_id).maybeSingle(),
    client.from('mobile_notification_preferences').select('invite_replies').eq('app', 'coach').eq('auth_user_id', job.auth_user_id).maybeSingle(),
  ])
  if (player.error || staff.error || preference.error) throw player.error || staff.error || preference.error
  if (!player.data || !(staff.data?.role_rank >= 20) || !preference.data?.invite_replies) return
  const name = normalizeText(player.data.player_name) || 'A player'
  const accepted = job.answer === 'available'
  const opponent = normalizeText(event.data.opponent)
  const title = normalizeText(event.data.title)
  const day = training && event.data.starts_at
    ? new Date(event.data.starts_at).toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'long' }) : ''
  const session = title && title.toLowerCase() !== 'training' ? title : day ? day + ' training' : 'training'
  const activity = training ? session : opponent ? 'Match v ' + opponent : 'the match'
  const payload = {
    title: (training ? 'Training' : 'Match') + (accepted ? ' attendance confirmed' : ' invite declined'),
    body: name + (accepted ? ' will be attending ' : ' will not be attending ') + activity + '.',
    type: 'coach_update',
    data: { app: 'coach', type: 'availability_response', route: 'invites', targetId, teamId: job.team_id },
  }
  const result = await send([{ to: device.expo_push_token, title: payload.title, body: payload.body, data: payload.data,
    sound: 'default', priority: 'high', ...(device.platform === 'android' ? { channelId: 'coach-updates' } : {}) }],
  { client, expectedAuthUserId: job.auth_user_id })
  if (result.sent) await logNotificationEvents({ client, deliveries: [{ device, payload }], match: job, status: 'sent' }).catch(() => {})
  if (result.invalidTokens?.length) await revokeMobileDeviceTokens(result.invalidTokens, client)
  else if (result.failed) throw new Error('Push delivery failed')
}

export async function sendCoachAvailabilityResponsePush() {
  return { failed: 0, sent: 0, skipped: true }
}

export async function sendCoachSquadReminderPush({ match, recipientId, adminClient = supabaseAdmin, sendMessages = sendExpoPushMessages } = {}) {
  const devices = await getCoachDevices(match, adminClient, recipientId)
  const payload = {
    title: 'Squad selection reminder',
    body: `Choose and confirm the squad for ${normalizeText(match.opponent) || 'your upcoming match'}.`,
    data: { app: 'coach', type: 'squad_reminder', route: 'matchday', targetId: match.id, teamId: match.team_id },
  }
  const result = await sendMessages(devices.map(device => ({ to: device.expo_push_token, ...payload, sound: 'default' })))
  await revokeMobileDeviceTokens(result.invalidTokens || [], adminClient)
  return { failed: result.failed, sent: result.sent, skipped: devices.length === 0 }
}

export async function sendCoachTrainingAttendanceInvitationPush() {
  return { failed: 0, sent: 0, skipped: true }
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return failureResponse(405, 'Method Not Allowed')
  }

  try {
    const authUser = await getAuthUser(event)
    const body = JSON.parse(event.body || '{}')
    const matchDayId = normalizeText(body.matchDayId)
    const type = normalizeText(body.type) || 'coach_update'

    if (type === 'training_availability_response') {
      const trainingResponse = await getParentTrainingAvailabilityResponse({
        authUser,
        parentLinkId: normalizeText(body.parentLinkId),
        requestPlayerId: normalizeText(body.requestPlayerId),
        respondedAt: normalizeText(body.respondedAt),
      })
      await assertWorkspaceBillingAction({
        clubId: trainingResponse.calendarEvent.club_id,
        profile: { id: authUser.id, role: 'parent_portal', roleRank: 0, clubId: trainingResponse.calendarEvent.club_id },
      })
      const pushResult = await sendCoachAvailabilityResponsePush({
        clubId: trainingResponse.calendarEvent.club_id,
        contextLabel: normalizeText(trainingResponse.calendarEvent.title) || 'training',
        playerName: trainingResponse.playerName,
        route: 'sessions',
        status: trainingResponse.status,
        targetId: trainingResponse.calendarEvent.id,
        teamId: trainingResponse.calendarEvent.team_id,
        type,
      })
      return jsonResponse(200, { ...pushResult, success: true })
    }

    const profile = await getProfile(authUser)
    await assertWorkspaceBillingAction({ clubId: profile.clubId, profile })

    if (!matchDayId || !['coach_update', 'scorer_volunteer'].includes(type)) {
      return failureResponse(400, 'Match Day is required.')
    }

    const match = await getMatch(matchDayId)
    const isAllowed = await canNotifyCoaches({
      authUser,
      match,
      profile,
      type,
    })

    if (!isAllowed) {
      return failureResponse(403, 'You cannot send coach notifications for this match.')
    }

    const devices = await getCoachDevices(match)
    const deliveries = devices.map((device) => ({
      device,
      payload: buildPayload({ detailLevel: device.detail_level, match, type }),
    }))
    const pushResult = await sendExpoPushMessages(
      deliveries.map(({ device, payload }) => ({
        body: payload.body,
        data: payload.data,
        sound: 'default',
        title: payload.title,
        to: device.expo_push_token,
      })),
    )
    await revokeMobileDeviceTokens(pushResult.invalidTokens || [])

    await logNotificationEvents({
      deliveries,
      match,
      status: pushResult.failed > 0 && pushResult.sent === 0 ? 'failed' : 'sent',
    })

    return jsonResponse(200, {
      failed: pushResult.failed,
      sent: pushResult.sent,
      success: true,
    })
  } catch (error) {
    console.error(error)
    return failureResponse(error.statusCode || 500, error.message || 'Coach notifications could not be sent.')
  }
}
