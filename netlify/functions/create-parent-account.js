import process from 'node:process'
import { createFromAddress, getPublicEmailErrorMessage, sendEmail } from './lib/_email-provider.js'
import { createSupabaseAdminClient } from './lib/_supabase.js'
import {
  buildEmailLogoMarkup,
  resolveReachableEmailLogo,
} from '../../src/lib/email-branding.js'
import { parentDisplayName } from '../../src/lib/parent-display-name.js'
import { assertPasswordPolicy } from '../../src/lib/password-policy.js'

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

function isValidEmail(value) {
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(value ?? '').trim())
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function isExistingUserError(error) {
  const message = String(error?.message ?? '').toLowerCase()
  return message.includes('already registered') || message.includes('already exists') || message.includes('user already')
}

export function isConfirmedAuthUser(user) {
  return Boolean(user?.id && (user.email_confirmed_at || user.confirmed_at))
}

export function buildExistingParentAccountResponse({ email }) {
  return {
    success: true,
    existingAccount: true,
    needsEmailVerification: false,
    email,
    message: 'An account already exists for this email. Sign in to open this player link.',
  }
}

function getBaseUrl(event) {
  const forwardedProto = event.headers['x-forwarded-proto'] || 'https'
  const forwardedHost = event.headers['x-forwarded-host'] || event.headers.host || 'parent.footballplayer.online'
  const normalizedHost = String(forwardedHost ?? '').trim().toLowerCase()

  if (normalizedHost === 'footballplayer.online'
    || normalizedHost === 'parent.footballplayer.online'
    || normalizedHost === 'playerfeedback.online'
    || normalizedHost === 'parent.playerfeedback.online') {
    return 'https://parent.footballplayer.online'
  }

  const configuredParentUrl = String(process.env.VITE_PARENT_APP_URL ?? '').trim().replace(/\/$/, '')

  if (configuredParentUrl) {
    return configuredParentUrl
  }

  return `${forwardedProto}://${forwardedHost}`.replace(/\/$/, '')
}

export function buildConfirmationEmailHtml({
  actionLink,
  email,
  invite,
  resolvedLogo,
}) {
  const childName = invite.playerName || 'your player'
  const teamCopy = [invite.teamName, invite.clubName].filter(Boolean).join(' | ') || 'Football Player'
  const logoMarkup = buildEmailLogoMarkup({
    altText: `${invite.clubName || 'Football Player'} logo`,
    clubLogoUrl: resolvedLogo?.source === 'club' ? resolvedLogo.url : '',
    fallbackLogoUrl: resolvedLogo?.source === 'football-player' ? resolvedLogo.url : '',
    origin: actionLink,
  })

  return `
    <div style="font-family: Arial, sans-serif; color: #142018; background: #ffffff; padding: 28px; line-height: 1.55; max-width: 680px; margin: 0 auto;">
      <div style="border: 1px solid #e5eadf; border-radius: 12px; overflow: hidden;">
        <div style="background: #101510; color: #ffffff; padding: 24px;">
          ${logoMarkup}
          <p style="margin: 0 0 8px; color: #d8ff2f; font-size: 12px; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase;">Family portal</p>
          <h1 style="margin: 0; font-size: 24px;">Confirm family access</h1>
        </div>
        <div style="padding: 24px;">
          <p style="margin: 0 0 16px;">Confirm ${escapeHtml(email)} to open family portal access for ${escapeHtml(childName)}.</p>
          <div style="margin: 0 0 20px; padding: 14px 16px; border: 1px solid #e5eadf; border-radius: 10px; background: #f8faf5;">
            <p style="margin: 0; font-weight: 700;">${escapeHtml(childName)}</p>
            <p style="margin: 4px 0 0; color: #52645a; font-size: 14px;">${escapeHtml(teamCopy)}</p>
          </div>
          <p style="margin: 0 0 22px;">
            <a href="${escapeHtml(actionLink)}" style="display: inline-block; background: #d8ff2f; color: #050805; padding: 12px 18px; border-radius: 8px; font-weight: 800; text-decoration: none;">Confirm account</a>
          </p>
          <p>Once your player is linked, sign in to the free Football Player Parent app with the same email and password. Allow notifications for fixture changes and team messages.</p>
          <p style="margin: 0; color: #52645a; font-size: 13px;">This confirmation link is for this email address only.</p>
          <div style="border-top: 1px solid #e5eadf; margin-top: 20px; padding-top: 14px;">
            <p style="margin: 0; color: #7a8578; font-size: 11px; line-height: 1.45;">Powered by Football Player | footballplayer.online</p>
          </div>
        </div>
      </div>
    </div>
  `
}

async function getInvite(supabaseAdmin, token) {
  const { data, error } = await supabaseAdmin
    .from('parent_player_links')
    .select('id, email, status, expires_at, players:player_id (player_name), teams:team_id (name), clubs:club_id (name, logo_url)')
    .eq('invite_token', token)
    .maybeSingle()

  if (error || !data) {
    throw Object.assign(new Error('This access link is not available. Please ask the club to send a new invite.'), { statusCode: 404 })
  }

  if (data.status === 'revoked') {
    throw Object.assign(new Error('This access link is not available. Please ask the club to send a new invite.'), { statusCode: 403 })
  }

  if (data.expires_at && new Date(data.expires_at).getTime() <= Date.now()) {
    throw Object.assign(new Error('This access link has expired. Please ask the club to send a new invite.'), { statusCode: 410 })
  }

  const player = Array.isArray(data.players) ? data.players[0] : data.players
  const team = Array.isArray(data.teams) ? data.teams[0] : data.teams
  const club = Array.isArray(data.clubs) ? data.clubs[0] : data.clubs

  return {
    email: String(data.email ?? '').trim().toLowerCase(),
    playerName: String(player?.player_name ?? '').trim(),
    teamName: String(team?.name ?? '').trim(),
    clubName: String(club?.name ?? '').trim(),
    clubLogoUrl: String(club?.logo_url ?? '').trim(),
  }
}

async function findAuthUserByEmail(supabaseAdmin, email) {
  let page = 1

  while (page <= 10) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: 1000,
    })

    if (error) {
      throw error
    }

    const users = data?.users || []
    const matchingUser = users.find((user) => String(user.email ?? '').trim().toLowerCase() === email)

    if (matchingUser) {
      return matchingUser
    }

    if (users.length < 1000) {
      return null
    }

    page += 1
  }

  return null
}

async function deleteUnconfirmedAuthUser(supabaseAdmin, email, user) {
  const authUser = user || await findAuthUserByEmail(supabaseAdmin, email)

  if (!authUser?.id || authUser.email_confirmed_at || authUser.confirmed_at) {
    return false
  }

  const { error } = await supabaseAdmin.auth.admin.deleteUser(authUser.id)

  if (error) {
    throw error
  }

  return true
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return failureResponse(405, 'Method Not Allowed')
  }

  try {
    const supabaseAdmin = createSupabaseAdminClient(event)
    const body = JSON.parse(event.body || '{}')
    const email = String(body.email ?? '').trim().toLowerCase()
    const password = String(body.password ?? '')
    const inviteToken = String(body.inviteToken ?? '').trim()

    if (!isValidEmail(email)) {
      return failureResponse(400, 'Enter a valid email address.')
    }

    let displayName
    try {
      displayName = parentDisplayName(body.displayName)
      assertPasswordPolicy(password)
    } catch (error) {
      return failureResponse(400, error.message)
    }

    if (!inviteToken) {
      return failureResponse(400, 'This access link is not available. Please ask the club to send a new invite.')
    }

    const invite = await getInvite(supabaseAdmin, inviteToken)
    const lockedEmail = String(invite.email ?? '').trim().toLowerCase()

    if (lockedEmail && lockedEmail !== email) {
      return failureResponse(403, 'This access link is for a different email address.')
    }

    const baseUrl = getBaseUrl(event)
    const redirectTo = `${baseUrl}/parent-login?parentInvite=${encodeURIComponent(inviteToken)}&confirmed=1`

    const createSignupLink = () => supabaseAdmin.auth.admin.generateLink({
      type: 'signup',
      email,
      password,
      options: {
        redirectTo,
        data: {
          username: displayName,
          name: displayName,
          display_name: displayName,
          account_type: 'parent',
        },
      },
    })

    let { data, error } = await createSignupLink()

    if (error && isExistingUserError(error)) {
      const existingAuthUser = await findAuthUserByEmail(supabaseAdmin, email)
      const removedUnconfirmedUser = await deleteUnconfirmedAuthUser(supabaseAdmin, email, existingAuthUser).catch((deleteError) => {
        console.error(deleteError)
        return false
      })

      if (removedUnconfirmedUser) {
        const retryResult = await createSignupLink()
        data = retryResult.data
        error = retryResult.error
      } else if (isConfirmedAuthUser(existingAuthUser)) {
        return jsonResponse(200, buildExistingParentAccountResponse({ email }))
      } else {
        return failureResponse(409, 'An account already exists for this email. Sign in to open this player link.')
      }
    }

    if (error) {
      console.error(error)
      return failureResponse(400, error.message || 'Account could not be created.')
    }

    const actionLink = data?.properties?.action_link

    if (!actionLink) {
      return failureResponse(500, 'Confirmation link could not be created.')
    }

    try {
      const resolvedLogo = await resolveReachableEmailLogo({
        clubLogoUrl: invite.clubLogoUrl,
        origin: baseUrl,
      })

      await sendEmail({
        emailAppRole: 'parent',
        from: createFromAddress('Football Player'),
        to: [email],
        subject: 'Confirm your family portal account',
        html: buildConfirmationEmailHtml({
          actionLink,
          email,
          invite,
          resolvedLogo,
        }),
      }, {
        context: {
          emailType: 'parent_account_confirmation',
          actorEmail: email,
          targetEntityType: 'parent_invite',
          targetEntityId: inviteToken,
        },
        publicMessage: 'Confirmation email could not be sent. Please try again in a moment.',
      })
    } catch (sendError) {
      await deleteUnconfirmedAuthUser(supabaseAdmin, email, data?.user).catch((deleteError) => console.error(deleteError))
      throw sendError
    }

    return jsonResponse(200, {
      success: true,
      needsEmailVerification: true,
      email,
    })
  } catch (error) {
    console.error(error)
    const publicMessage = error.publicMessage
      ? getPublicEmailErrorMessage(error, 'Account could not be created. Please try again in a moment.')
      : error.message || 'Account could not be created.'
    return failureResponse(error.statusCode || 500, publicMessage)
  }
}
