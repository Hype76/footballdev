import { loadActiveAuthorityProfile } from './_authority-profile.js'
import { setupFolders } from './_setup-folders.js'

const validCut = cut => cut === 'wide' || cut === 'phone'
const files = { video: 'guide.mp4', poster: 'cover.jpg', captions: 'captions.vtt' }

export async function signWelcomeGuide(db, cut) {
  if (!validCut(cut)) return null
  const paths = Object.values(files).map(file => setupFolders[cut] + '/' + file)
  const { data, error } = await db.storage.from('fp-welcome-guides').createSignedUrls(paths, 3600)
  if (error || !Array.isArray(data)) return null
  const media = {}
  for (const [key, filename] of Object.entries(files)) {
    const row = data.find(item => item.path === setupFolders[cut] + '/' + filename)
    if (!row?.signedUrl || row.error) return null
    media[key] = row.signedUrl
  }
  return media
}

// A replacement Free workspace is created by the single-use signup RPC.
// Signing its optional video must never turn a completed signup into a failure.
export async function freshWelcomeGuide(db, cut) {
  if (!validCut(cut)) return null
  let timeout
  try {
    return await Promise.race([
      signWelcomeGuide(db, cut),
      new Promise(resolve => { timeout = setTimeout(() => resolve(null), 2500) }),
    ])
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

function reply(statusCode, media = null) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' },
    body: JSON.stringify({ media }),
  }
}

export function isConfirmedFreeCoach(user) {
  const metadata = user?.user_metadata
  return Boolean(user?.id && user.email_confirmed_at && metadata?.account_type === 'coach' &&
    metadata.signup_plan_key === 'matchday' && !metadata.club_signup_intent &&
    !metadata.tester_access_code && !metadata.test_signup_plan_key)
}

// Only use a server-loaded profile and verified membership. Signup metadata alone is editable.
export function ownsFreeMatchday(user, profile, club) {
  return Boolean(user?.id && profile?.id === user.id && profile.role === 'head_manager' &&
    profile.status === 'active' && club?.id && club.id === profile.club_id && club.workspace_owner_user_id === user.id &&
    club.status === 'active' && !club.archived_at && club.plan_status === 'active' &&
    club.plan_key === 'matchday' && club.matchday_free_forever === true && !club.is_plan_comped && !club.stripe_subscription_id)
}

export function createWelcomeGuideHandler(createClient) {
  return async function welcomeGuide(event) {
    // The shareable email link may only replay these two editions of the same guide.
    // Never use a caller-supplied object path, workspace, user or storage bucket.
    if (event.httpMethod === 'GET' && event.queryStringParameters?.replay) {
      const { replay } = event.queryStringParameters
      if (!validCut(replay) || Object.keys(event.queryStringParameters).length !== 1) return reply(400)
      try {
        const media = await signWelcomeGuide(createClient(event), replay)
        return media ? reply(200, media) : reply(503)
      } catch {
        return reply(503)
      }
    }
    if (event.httpMethod !== 'POST') return reply(405)
    const token = /^Bearer ([^\s]+)$/i.exec(event.headers?.authorization || event.headers?.Authorization || '')?.[1]
    if (!token) return reply(401)
    let body
    try { body = JSON.parse(event.body || '{}') } catch { return reply(400) }
    if (!validCut(body?.cut) || Object.keys(body).length !== 1) return reply(400)

    try {
      const db = createClient(event)
      const { data, error } = await db.auth.getUser(token)
      const user = data?.user
      if (error || !user?.id || !user.email_confirmed_at) return reply(401)
      if (!isConfirmedFreeCoach(user)) return reply(403)

      // Signup metadata alone is user-editable. Require the active membership,
      // owner and actual Free plan from the server before signing any media.
      const profile = await loadActiveAuthorityProfile(db, user, {
        select: 'id, role, role_rank, status, club_id, clubs:club_id(id, status, archived_at, workspace_owner_user_id, plan_key, plan_status, matchday_free_forever, is_plan_comped, stripe_subscription_id)',
      })
      if (!ownsFreeMatchday(user, profile, profile.clubs)) return reply(403)
      const media = await signWelcomeGuide(db, body.cut)
      return media ? reply(200, media) : reply(503)
    } catch (error) {
      return reply(error?.statusCode === 403 ? 403 : 503)
    }
  }
}
