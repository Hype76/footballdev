import { sendExpoPushMessages } from './_expo-push.js'
import { normalEmail, parentAppAccountId, parentAppDigest, withinParentAppLimit } from './_parent-app-accounts.js'

async function dataOf(query, signal) {
  const { data, error } = await query.abortSignal(signal)
  if (error) throw error
  return data
}

async function channel(client, userId, signal) {
  const preference = await dataOf(client.from('parent_communication_preferences').select('communication_channel')
    .eq('auth_user_id', userId).maybeSingle(), signal)
  return preference?.communication_channel
}

async function inviteRecipient(client, email, link, signal, appOnly) {
  const userId = await parentAppAccountId(client, email, { signal })
  if (!userId || (link.auth_user_id && link.auth_user_id !== userId)) return null
  const preference = await channel(client, userId, signal)
  if (preference === 'email' || (appOnly && preference === 'both')) return null
  const devices = await dataOf(client.from('parent_mobile_push_installations')
    .select('expo_push_token,team_inbox_seen_at').eq('auth_user_id', userId).eq('enabled', true).eq('status', 'active'), signal)
  const recent = Date.now() - 14 * 86400000
  const tokens = [...new Set(devices.filter(row => Date.parse(row.team_inbox_seen_at) > recent)
    .map(row => row.expo_push_token).filter(Boolean))]
  return tokens.length ? { tokens, userId } : null
}

// A push only wakes the inbox. It contains no family details, account identifiers,
// invitation secrets or authority to accept anything.
function sendInvite(client, target, signal, send) {
  return send(target.tokens.map(to => ({
    to, channelId: 'parent-updates', sound: 'default', title: 'New team invitation',
    body: 'Open Football Player to review and accept your invitation.',
    data: { app: 'parent', type: 'parent_access_invitation', route: 'invites' },
  })), { client, expectedAuthUserId: target.userId, signal })
}

// The scheduled worker already has a durable job. A direct send must leave
// the same worker a recovery job before contacting the push provider.
// The unique queue key excludes a second sender for the same invitation.
export function parentInviteRecoveryJob(link, actor) {
  if (!actor?.id || link.invited_by !== actor.id || actor.role === 'super_admin' ||
      link.auth_user_id || !link.expires_at || !link.invite_token) return null
  return {
    club_id: link.club_id, team_id: link.team_id, created_by: actor.id,
    created_by_email: actor.email, to_email: normalEmail(link.email),
    subject: 'Parent portal invite', status: 'scheduled', retry_enabled: true,
    scheduled_at: new Date(Date.now() + 2 * 60000).toISOString(),
    payload: {
      visibleInEmailQueue: false, outputKey: 'parent-portal-invite:' + link.id,
      clubId: link.club_id, teamId: link.team_id, playerId: link.player_id,
      actorId: actor.id, actorEmail: actor.email, actorRole: actor.role, requiredFeature: 'parentInvitations',
      parentPortalInvite: {
        type: 'parent_app_recovery', linkId: link.id, playerId: link.player_id,
        expiresAt: link.expires_at, proof: parentAppDigest('recovery', link.id, link.invite_token),
      },
    },
  }
}

// First delivery only. Resends, requested copies, old apps and parents who
// chose both channels keep the normal email path.
export async function tryParentAppInvitation(client, link, { actor, scheduled = false, send = sendExpoPushMessages } = {}) {
  if (link?.link_type !== 'parent' || link.status !== 'pending' || link.invite_sent_at || !link.invite_token ||
      !link.email || (link.expires_at && !(Date.parse(link.expires_at) > Date.now()))) return null
  const signal = AbortSignal.timeout(4500)
  let recovery
  let attempted = false
  const current = query => query.eq('id', link.id).eq('club_id', link.club_id).eq('team_id', link.team_id)
    .eq('player_id', link.player_id).eq('invite_token', link.invite_token).eq('email', link.email)
    .eq('link_type', 'parent').eq('status', 'pending').is('invite_sent_at', null)
  try {
    const target = await inviteRecipient(client, link.email, link, signal, true)
    if (!target) return null
    const membership = await dataOf(client.from('player_team_memberships').select('player_id')
      .eq('club_id', link.club_id).eq('team_id', link.team_id).eq('player_id', link.player_id)
      .eq('status', 'active').is('ended_at', null).limit(1).maybeSingle(), signal)
    if (!membership) return null
    if (!scheduled) {
      const job = parentInviteRecoveryJob(link, actor)
      if (!job) return null
      try {
        recovery = await dataOf(client.from('scheduled_email_queue').insert(job).select('id').single(), signal)
      } catch (error) {
        if (error?.code !== '23505') throw error
        const pending = await dataOf(client.from('scheduled_email_queue').select('id')
          .eq('payload->parentPortalInvite->>linkId', link.id).in('status', ['scheduled', 'sending']).maybeSingle(), signal)
        return pending ? { changed: true } : null
      }
      if (!recovery?.id) return null
    }
    if (!await dataOf(current(client.from('parent_player_links').select('id')).maybeSingle(), signal)) return { changed: true }
    attempted = true
    const result = await sendInvite(client, target, signal, send)
    if (!(result.sent > 0)) return { emailFallback: true }
  } catch {
    console.warn('Parent invitation will use email delivery.')
    return attempted ? { emailFallback: true } : null
  }

  // Never mark a claim as sent. An interruption before this write leaves
  // the invitation unsent and eligible for the durable worker's next attempt.
  const sentAt = new Date().toISOString()
  const row = await dataOf(current(client.from('parent_player_links').update({ invite_sent_at: sentAt }))
    .select('id').maybeSingle(), AbortSignal.timeout(3000))
  if (!row) return { changed: true }
  if (recovery) {
    // If cleanup fails the worker rechecks the sent timestamp and skips email.
    await dataOf(client.from('scheduled_email_queue').update({
      status: 'sent', delivery_state: 'app_notification_accepted', terminal_at: sentAt,
    }).eq('id', recovery.id).eq('status', 'scheduled'), AbortSignal.timeout(2000)).catch(() => {})
  }
  return { sentAt }
}

export async function notifyParentInvite(client, linkId, recipient, send = sendExpoPushMessages) {
  try {
    const signal = AbortSignal.timeout(4000)
    const link = await dataOf(client.from('parent_player_links')
      .select('email,auth_user_id,invite_sent_at,expires_at').eq('id', linkId)
      .eq('link_type', 'parent').eq('status', 'pending').maybeSingle(), signal)
    const email = normalEmail(recipient)
    if (!link?.invite_sent_at || !email || normalEmail(link.email) !== email ||
        (link.expires_at && !(Date.parse(link.expires_at) > Date.now()))) return
    const target = await inviteRecipient(client, email, link, signal, false)
    if (target) return await sendInvite(client, target, signal, send)
  } catch {
    // The email and pending invitation are already durable. Never retry the email for a push failure.
    console.warn('Parent invitation alert unavailable.')
  }
}

export async function sendParentSetupCheck(client, userId, device, send = sendExpoPushMessages) {
  if (!device?.installation_id || device.auth_user_id !== userId || device.status !== 'active' ||
      !device.enabled || !device.expo_push_token || device.detail_level === 'off') return false
  const signal = AbortSignal.timeout(5000)
  if (await channel(client, userId, signal) === 'email') return false
  if (!(await withinParentAppLimit(client, 'setup-test', userId, device.installation_id, 5, 3, 600))) return false
  const result = await send([{
    to: device.expo_push_token, channelId: 'parent-updates', sound: 'default', title: 'Your test notification',
    body: 'Football Player can send updates to this phone.',
    data: { app: 'parent', type: 'parent_setup_check', route: 'settings' },
  }], { client, expectedAuthUserId: userId, signal })
  return result.sent === 1
}
