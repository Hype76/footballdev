import { canSendPendingParentInviteRetry } from '../../src/lib/parent-portal-invite-actions.js'
import process from 'node:process'
import { createHash, randomUUID } from 'node:crypto'
import { createFromAddress, getPublicEmailErrorMessage, sendEmail } from './lib/_email-provider.js'
import {
  createEmailDedupeKey,
  createEmailIdempotencyKey,
  createEmailRecipientDedupeKeys,
  createPendingEmailLog,
  createServerAuditLog,
  markEmailLogFailed,
  markEmailLogSent,
} from './lib/_email-log-store.js'
import { supabaseAdmin } from './lib/_supabase.js'
import { hasParentAppAccount } from './lib/_parent-app-accounts.js'
import { notifyParentInvite, tryParentAppInvitation } from './lib/_parent-app-notifications.js'
import { loadParentInviteBranding } from './lib/_parent-invite-branding.js'
import {
  assertPlanFeature,
  canUsePlanFeature,
  getAuthenticatedPlanProfile,
  getAuthenticatedRequestUser,
} from './lib/_plan-gate.js'
import {
  buildAuthoritativeParentInviteEmail,
} from '../../src/lib/parent-invite-email.js'

const DEMO_EMAIL = 'demo@playerfeedback.online'
const PARENT_APP_ORIGIN = 'https://parent.footballplayer.online'

function cleanHeaderPart(value, fallback) {
  const cleanedValue = String(value ?? '')
    .split('')
    .filter((character) => {
      const code = character.charCodeAt(0)
      return code >= 32 && code !== 127 && !'<>{}[]"\'`;\\'.includes(character)
    })
    .join('')
    .trim()

  return cleanedValue || fallback
}

function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }
}

function successResponse(payload = {}) {
  return jsonResponse(200, { success: true, ...payload })
}

function failureResponse(statusCode, message) {
  return jsonResponse(statusCode, { success: false, message })
}

function getMissingEnvVars() {
  return ['RESEND_API_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'VITE_SUPABASE_URL'].filter(
    (envName) => !process.env[envName],
  )
}

function isValidEmail(value) {
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(value ?? '').trim())
}

function normaliseEmail(value) {
  return String(value ?? '').trim().toLowerCase()
}

function getParentAppOrigin() {
  const configuredOrigin = String(process.env.VITE_PARENT_APP_URL ?? '').trim().replace(/\/$/, '')

  if (!configuredOrigin) {
    return PARENT_APP_ORIGIN
  }

  try {
    const parsedUrl = new URL(configuredOrigin)
    return parsedUrl.protocol === 'https:' ? parsedUrl.origin : PARENT_APP_ORIGIN
  } catch {
    return PARENT_APP_ORIGIN
  }
}

function getSenderCopyEmails(senderEmail, recipient) {
  const senderCopyEmail = normaliseEmail(senderEmail)
  const normalisedRecipient = normaliseEmail(recipient)

  if (!senderCopyEmail || !isValidEmail(senderCopyEmail) || senderCopyEmail === normalisedRecipient) {
    return []
  }

  return [senderCopyEmail]
}

function buildEmailPayload({
  fromName,
  recipient,
  safeReplyTo,
  senderCopyEmails,
  subject,
  emailHtml,
}) {
  const emailPayload = {
    emailAppRole: 'parent',
    emailCcAppRole: 'coach',
    from: createFromAddress(fromName),
    to: [recipient],
    replyTo: safeReplyTo || undefined,
    subject: String(subject ?? '').trim() || 'Family portal invite',
    html: String(emailHtml ?? '').trim() || '<p>You have been invited to the family portal.</p>',
  }

  if (senderCopyEmails.length > 0) {
    emailPayload.cc = senderCopyEmails
  }

  return emailPayload
}

async function getInviteLink(linkId) {
  const normalizedLinkId = String(linkId ?? '').trim()

  if (!normalizedLinkId) {
    throw Object.assign(new Error('Family portal invite details are required.'), { statusCode: 400 })
  }

  const { data, error } = await supabaseAdmin
    .from('parent_player_links')
    .select('id, club_id, team_id, player_id, email, status, link_type, auth_user_id, invited_by, invite_token, invite_sent_at, expires_at, players:player_id (player_name, section, status, archived_at, contact_type, parent_contacts), teams:team_id (name), clubs:club_id (name, contact_email, logo_url)')
    .eq('id', normalizedLinkId)
    .maybeSingle()

  if (error || !data) {
    throw Object.assign(new Error('Family portal invite could not be found.'), { statusCode: 404 })
  }

  if (data.status === 'revoked') {
    throw Object.assign(new Error('This family portal invite is no longer available.'), { statusCode: 403 })
  }

  const playerSection = String(data.players?.section ?? '').trim().toLowerCase()
  const playerStatus = String(data.players?.status ?? 'active').trim().toLowerCase()
  if (!playerSection || playerStatus === 'archived' || data.players?.archived_at) {
    throw Object.assign(new Error('Family portal invites require an active player.'), { statusCode: 403 })
  }
  const contacts = Array.isArray(data.players?.parent_contacts) ? data.players.parent_contacts : []
  if (data.players?.contact_type === 'self' || contacts.some(contact =>
    contact?.type === 'self' && normaliseEmail(contact.email ?? contact.parentEmail) === normaliseEmail(data.email)
  )) {
    throw Object.assign(new Error('Use the Player login invitation for an adult player.'), { statusCode: 422 })
  }

  return data
}

async function hasExistingParentPortalAccess(inviteLink) {
  if (inviteLink.auth_user_id) {
    return true
  }

  const email = normaliseEmail(inviteLink.email)

  if (!email) {
    return false
  }

  const { data, error } = await supabaseAdmin
    .from('parent_player_links')
    .select('id')
    .eq('club_id', inviteLink.club_id)
    .eq('status', 'active')
    .eq('link_type', 'parent')
    .eq('email', email)
    .not('auth_user_id', 'is', null)
    .limit(1)
    .maybeSingle()

  if (error) {
    throw error
  }

  return Boolean(data) || hasParentAppAccount(supabaseAdmin, email)
}

async function assertCanSendInvite({ event, inviteLink }) {
  const planProfile = await getAuthenticatedPlanProfile(event, {
    clubId: inviteLink.club_id,
    teamId: inviteLink.team_id,
    playerId: inviteLink.player_id,
  })

  assertPlanFeature(planProfile, 'parentInvitations')

  if (planProfile.role === 'super_admin') {
    return planProfile
  }

  if (String(planProfile.clubId) !== String(inviteLink.club_id)) {
    throw Object.assign(new Error('This parent invite belongs to a different club.'), { statusCode: 403 })
  }

  if (Number(planProfile.roleRank ?? 0) >= 50) {
    return planProfile
  }

  const { data: teamStaff, error } = await supabaseAdmin
    .from('team_staff')
    .select('team_id')
    .eq('team_id', inviteLink.team_id)
    .eq('user_id', planProfile.id)
    .maybeSingle()

  if (error || !teamStaff) {
    throw Object.assign(new Error('You need access to this team before sending family portal invites.'), { statusCode: 403 })
  }

  return planProfile
}

async function createEmailAuditLog(payload) {
  try {
    await createServerAuditLog(payload)
  } catch (error) {
    console.error('Family portal invite audit logging failed', error)
  }
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return failureResponse(405, 'Method Not Allowed')
  }

  let recipient = ''
  let emailSubject = 'Family portal invite'
  let emailLogRecord = null

  try {
    const missingEnvVars = getMissingEnvVars()

    if (missingEnvVars.length > 0) {
      throw new Error(`Missing required environment variables: ${missingEnvVars.join(', ')}`)
    }

    const body = JSON.parse(event.body || '{}')
    const requestUser = await getAuthenticatedRequestUser(event)
    const inviteLink = await getInviteLink(body.inviteLinkId)
    const planProfile = await assertCanSendInvite({ event, inviteLink })

    const {
      copySender = false,
      senderEmail,
    } = body

    const normalizedSenderEmail = normaliseEmail(senderEmail)

    if (normalizedSenderEmail && normalizedSenderEmail !== requestUser.email) {
      return failureResponse(403, 'Email can only be sent from your logged-in account.')
    }

    if (requestUser.email === DEMO_EMAIL) {
      return failureResponse(403, 'Family portal invites are disabled for the demo account.')
    }

    recipient = normaliseEmail(inviteLink.email)

    if (!recipient) {
      return failureResponse(400, 'Parent email is required.')
    }

    if (!isValidEmail(recipient)) {
      return failureResponse(400, 'Parent email must be a valid email address.')
    }

    const retryPending = Object.hasOwn(body, 'retryPendingExpiresAt') || Object.hasOwn(body, 'retryPendingEmail')
    if (retryPending && (body.automatic !== true || !canSendPendingParentInviteRetry({
      link: inviteLink, email: body.retryPendingEmail, expiresAt: body.retryPendingExpiresAt,
    }))) {
      return failureResponse(409, 'This Parent invitation changed or expired. Reopen the current invitation before sending.')
    }

    if (body.automatic === true) {
      if (inviteLink.status !== 'pending' || inviteLink.invite_sent_at) return successResponse({ skipped: true })
      const { data: history, error } = await supabaseAdmin.from('parent_player_links')
        .select('email,status').eq('club_id', inviteLink.club_id).eq('player_id', inviteLink.player_id)
        .eq('link_type', 'parent').eq('status', 'revoked')
      if (error) throw error
      if ((history ?? []).some(link => normaliseEmail(link.email) === recipient)) return successResponse({ skipped: true })
    }

    const existingParentPortalUser = await hasExistingParentPortalAccess(inviteLink)
    const authoritativeEmail = await buildAuthoritativeParentInviteEmail({
      brandingDisplay: await loadParentInviteBranding(supabaseAdmin, inviteLink),
      existingParentPortalUser,
      inviteLink,
      parentOrigin: getParentAppOrigin(),
    })
    const teamName = authoritativeEmail.teamName
    const clubName = authoritativeEmail.clubName
    const safeDisplayName = cleanHeaderPart(planProfile.name || requestUser.email, 'Coach')
    const fromName = `${safeDisplayName} (${teamName} - ${clubName})`
    const club = Array.isArray(inviteLink.clubs) ? inviteLink.clubs[0] : inviteLink.clubs
    const safeReplyTo = cleanHeaderPart(normalizedSenderEmail || planProfile.email || club?.contact_email, '')
    const senderCopyEmails = copySender === true ? getSenderCopyEmails(senderEmail, recipient) : []
    let pushAttempted = false
    // The recovery worker requires both capabilities. An invitations-only club
    // keeps its authorised direct invitation and alerts the app after delivery.
    if (existingParentPortalUser && !senderCopyEmails.length && !retryPending
      && canUsePlanFeature(planProfile, 'parentEmails')) {
      const delivery = await tryParentAppInvitation(supabaseAdmin, inviteLink, { actor: planProfile })
      pushAttempted = Boolean(delivery?.emailFallback)
      if (delivery?.changed) return failureResponse(409, 'This invitation changed. Refresh the player to see its current status.')
      if (delivery?.sentAt) {
        await createEmailAuditLog({
          user: null, action: 'parent_portal_invite_sent', entityType: 'parent_player_link',
          metadata: { deliveryChannel: 'app', clubId: inviteLink.club_id, teamId: inviteLink.team_id,
            playerId: inviteLink.player_id, linkId: inviteLink.id, actorId: planProfile.id },
        })
        return successResponse({ sentAt: delivery.sentAt })
      }
    }
    const emailHtml = authoritativeEmail.html

    emailSubject = authoritativeEmail.subject
    const emailPayload = buildEmailPayload({
      fromName,
      recipient,
      safeReplyTo,
      senderCopyEmails,
      subject: emailSubject,
      emailHtml,
    })
    const dedupeKey = createEmailDedupeKey(emailPayload)
    const recipientDedupeKeys = createEmailRecipientDedupeKeys({
      payload: emailPayload,
      recipients: [recipient],
    })
    const finalIdempotencyKey = retryPending
      ? createHash('sha256').update(`parent-portal-retry:${inviteLink.id}:${inviteLink.invite_token}`).digest('hex')
      : createEmailIdempotencyKey({
        payload: emailPayload,
        idempotencySeed: `parent-portal:${inviteLink.id}:${body.automatic === true ? inviteLink.invite_token : randomUUID()}`,
      })
    const pendingLogResult = await createPendingEmailLog({
      retryEnabled: !retryPending,
      recipients: [recipient],
      subject: emailSubject,
      payload: {
        resendPayload: emailPayload,
        displayName: safeDisplayName,
        teamName,
        clubName,
        playerName: authoritativeEmail.playerName,
        logoSource: authoritativeEmail.logoSource,
        clubId: inviteLink.club_id,
        actorId: planProfile.id,
        actorEmail: requestUser.email,
        requiredFeature: 'parentPortal',
      },
      dedupeKey,
      recipientDedupeKeys,
      idempotencyKey: finalIdempotencyKey,
    })

    emailLogRecord = pendingLogResult.record

    if (pendingLogResult.blocked) {
      return failureResponse(429, 'This invite has already been sent 3 times in 5 minutes. Wait before sending again.')
    }

    if (pendingLogResult.skipped) {
      return successResponse({ duplicate: true })
    }

    if (retryPending) {
      if (emailLogRecord?.status !== 'pending') {
        throw Object.assign(new Error('The Parent invitation send could not be reserved. Try again.'), { statusCode: 503 })
      }
      const currentLink = await getInviteLink(inviteLink.id)
      if (currentLink.invite_token !== inviteLink.invite_token || currentLink.club_id !== inviteLink.club_id
        || currentLink.team_id !== inviteLink.team_id || currentLink.player_id !== inviteLink.player_id
        || !canSendPendingParentInviteRetry({ link: currentLink, email: body.retryPendingEmail, expiresAt: body.retryPendingExpiresAt })) {
        throw Object.assign(new Error('This Parent invitation changed or expired before it could be sent.'), { statusCode: 409 })
      }
    }

    const response = await sendEmail(emailPayload, {
      ...(body.automatic === true ? { idempotencyKey: finalIdempotencyKey } : {}),
      context: {
        emailType: 'parent_portal_invite',
        userRole: planProfile.role,
        actorId: planProfile.id,
        actorEmail: requestUser.email,
        clubId: inviteLink.club_id,
        teamId: inviteLink.team_id,
        targetEntityType: 'parent_player_link',
        targetEntityId: inviteLink.id,
      },
      publicMessage: 'Family portal invite could not be sent. Please try again in a moment.',
    })
    await markEmailLogSent(emailLogRecord, response, { recipientDedupeKeys })
    const sentAt = new Date().toISOString()
    const sentUpdate = supabaseAdmin.from('parent_player_links')
      .update({ invite_sent_at: sentAt })
      .eq('id', inviteLink.id)
      .eq('invite_token', inviteLink.invite_token)
      .eq('email', inviteLink.email)
    const { data: sent, error: inviteSentUpdateError } = await sentUpdate.select('id').maybeSingle()

    if (inviteSentUpdateError) {
      console.error('Family portal invite sent timestamp update failed', inviteSentUpdateError)
    } else if (!pushAttempted && sent?.id && inviteLink.link_type === 'parent' && inviteLink.status === 'pending') {
      await notifyParentInvite(supabaseAdmin, sent.id, recipient)
    }

    await createEmailAuditLog({
      user: null,
      action: 'parent_portal_invite_sent',
      entityType: 'parent_player_link',
      metadata: {
        to: [recipient],
        cc: senderCopyEmails,
        subject: emailSubject,
        clubId: inviteLink.club_id,
        teamId: inviteLink.team_id,
        playerId: inviteLink.player_id,
        linkId: inviteLink.id,
        actorId: planProfile.id,
        actorEmail: requestUser.email,
      },
    })

    return successResponse({
      id: response?.data?.id || response?.id || '',
      htmlSize: emailHtml.length,
      ...(retryPending ? { sentAt } : {}),
      logoSource: authoritativeEmail.logoSource,
    })
  } catch (error) {
    console.error(error)
    await markEmailLogFailed(emailLogRecord, error)
    await createEmailAuditLog({
      user: null,
      action: 'parent_portal_invite_failed',
      entityType: 'parent_player_link',
      metadata: {
        to: recipient ? [recipient] : [],
        subject: emailSubject,
        error: error.message,
      },
    })

    const publicMessage = error.publicMessage
      ? getPublicEmailErrorMessage(error, 'Family portal invite could not be sent. Please try again in a moment.')
      : error.statusCode ? error.message : 'Family portal invite could not be sent.'
    return failureResponse(error.statusCode || 500, publicMessage)
  }
}
