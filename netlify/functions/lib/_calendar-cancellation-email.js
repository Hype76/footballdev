import { createHash } from 'node:crypto'
import { getCurrentCancellationRecipients } from './_cancelled-change-recipients.js'
import { allowsParentEmail, getParentCommunicationChannels } from './_parent-communication-preferences.js'

const emailAddress = value => String(value ?? '').trim().toLowerCase()

function cancellationQueueId(source, recipient) {
  const hash = createHash('sha256').update(`calendar-cancellation:${source.id}:${source.cancelled_at}:${recipient}`).digest('hex')
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`
}

export async function queueCalendarCancellationEmails(client, preparation, source, messages) {
  if (!messages.length) return 0

  const queuedAt = new Date().toISOString()
  const rows = messages.map(({ link, payload }) => {
    const recipient = emailAddress(link.email)
    return {
      id: cancellationQueueId(source, recipient),
      club_id: preparation.club_id,
      team_id: source.team_id || null,
      created_by: preparation.actor_user_id,
      to_email: recipient,
      subject: payload.subject,
      status: 'scheduled',
      scheduled_at: queuedAt,
      retry_enabled: true,
      legacy_review_required: false,
      payload: {
        calendarCancellation: { eventId: source.id, cancelledAt: source.cancelled_at, parentLinkId: link.id },
        resendPayload: { from: payload.from, html: payload.html, subject: payload.subject, to: [recipient] },
        actorId: preparation.actor_user_id,
        teamId: source.team_id || '',
      },
    }
  })

  const { data, error } = await client.from('scheduled_email_queue')
    .upsert(rows, { onConflict: 'id', ignoreDuplicates: true }).select('id')
  if (error) throw error
  return data?.length || 0
}

export async function canSendCalendarCancellationEmail(client, row) {
  const notice = row.payload?.calendarCancellation
  if (!notice?.eventId || !notice.cancelledAt || !notice.parentLinkId) return false

  const [event, recipient] = await Promise.all([
    client.from('calendar_events').select('id, team_id, event_type, parent_visible, parent_audience, cancelled_at')
      .eq('club_id', row.club_id).eq('id', notice.eventId).maybeSingle(),
    client.from('parent_player_links').select('id, email, auth_user_id')
      .eq('club_id', row.club_id).eq('id', notice.parentLinkId).eq('status', 'active').maybeSingle(),
  ])
  if (event.error || recipient.error) throw event.error || recipient.error
  if (!event.data || !recipient.data || event.data.cancelled_at !== notice.cancelledAt
    || (event.data.team_id || null) !== (row.team_id || null)
    || emailAddress(recipient.data.email) !== emailAddress(row.to_email)
    || !emailAddress(row.to_email)
    // Queued cancellation emails have a single, verified recipient.
    || row.payload.resendPayload?.cc || row.payload.resendPayload?.bcc
    || !Array.isArray(row.payload.resendPayload?.to) || row.payload.resendPayload.to.length !== 1
    || emailAddress(row.payload.resendPayload.to[0]) !== emailAddress(row.to_email)) {
    return false
  }

  const allowed = await getCurrentCancellationRecipients(client, {
    clubId: row.club_id,
    preparedIds: [recipient.data.id],
    source: event.data,
    sourceId: event.data.id,
    sourceType: 'calendar',
    teamId: row.team_id,
  })
  if (!allowed.includes(recipient.data.id)) return false
  const authUserId = recipient.data.auth_user_id
  const [profile, channels] = await Promise.all([
    authUserId
      ? client.from('users').select('status').eq('id', authUserId).maybeSingle()
      : null,
    getParentCommunicationChannels(client, [authUserId]),
  ])
  if (profile?.error) throw profile.error
  return (!profile?.data?.status || profile.data.status === 'active') && allowsParentEmail(channels.get(authUserId))
}
