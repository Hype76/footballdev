import { Buffer } from 'node:buffer'
import { createHash, randomBytes, randomInt } from 'node:crypto'
import { createFromAddress, sendEmail } from './lib/_email-provider.js'
import { createPublicSupabaseClient, supabaseAdmin } from './lib/_supabase.js'
import { normalEmail, parentAppAccountId, parentAppDigest, withinParentAppLimit } from './lib/_parent-app-accounts.js'

const parentOrigin = 'https://parent.footballplayer.online'
const hex = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const validEmail = value => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
const reply = (status, body = {}) => Response.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' },
})

// Only called after Supabase has authenticated this exact bearer token.
function browserSessionId(token) {
  const { session_id: id } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString())
  return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) ? id : null
}

async function saveProof(client, { userId, email, challenge, sessionId = null, code }) {
  const method = sessionId ? 'browser' : 'email'
  const { error } = await client.from('parent_app_signins').upsert({
    auth_user_id: userId, method, challenge, browser_session: sessionId, attempts: 0,
    email_digest: parentAppDigest('address', email),
    code_digest: parentAppDigest(method, challenge, sessionId ? '' : email, code),
    expires_at: new Date(Date.now() + (sessionId ? 90000 : 600000)).toISOString(),
  }, { onConflict: 'auth_user_id,method' })
  if (error) throw error
}

async function emailCode(client, deliver, email, challenge) {
  const userId = await parentAppAccountId(client, email, { signin: true })
  if (!userId) return
  const code = String(randomInt(1000000)).padStart(6, '0')
  await saveProof(client, { userId, email, challenge, code })
  await deliver({
    emailAppRole: 'parent', from: createFromAddress('Football Player'), to: [email],
    subject: 'Your Football Player sign-in code',
    html: '<h1>Sign in to Football Player</h1><p>Enter this code in the Parent app on the phone where you requested it.</p>' +
      '<p style="font-size:30px;font-weight:bold;letter-spacing:4px">' + code + '</p>' +
      '<p>It expires in 10 minutes. Never share it. If you did not request a code, you can ignore this email.</p>',
  }, { context: { emailType: 'parent_app_signin' }, telemetryClient: false })
}

async function approve(client, request, challenge, ip) {
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token || request.headers.get('origin') !== parentOrigin || new URL(request.url).origin !== parentOrigin) return reply(403)
  const { data, error } = await client.auth.getUser(token)
  const user = data?.user
  if (error || !user?.email_confirmed_at || !user.email || !user.id) return reply(401)
  const sessionId = browserSessionId(token)
  const email = normalEmail(user.email)
  if (!sessionId || !(await withinParentAppLimit(client, 'approve', user.id, ip, 10, 60))) return reply(403)
  if (await parentAppAccountId(client, email, { signin: true, sessionId }) !== user.id) return reply(403)
  const code = randomBytes(32).toString('hex')
  await saveProof(client, { userId: user.id, email, challenge, sessionId, code })
  return reply(200, { code })
}

// FP-PARENT-APP-SIGNIN-20261214. Consume the device-bound proof first. The
// provider's one-use token never leaves this function. Use a new unshared Auth
// client so the browser, service and installed app always have separate sessions.
async function redeem(client, newClient, body, ip) {
  const { verifier, code } = body
  const method = body.action === 'browser' ? 'browser' : 'email'
  const email = method === 'email' ? normalEmail(body.email) : ''
  if (!hex(verifier) || typeof code !== 'string' ||
      (method === 'browser' ? !hex(code) : !validEmail(email) || !/^\d{6}$/.test(code))) return reply(400)
  const challenge = createHash('sha256').update(verifier).digest('hex')
  if (!(await withinParentAppLimit(client, 'verify-' + method, email || challenge, ip, 12, 80))) return reply(429)
  const { data: proof, error } = await client.rpc('consume_parent_app_signin', {
    p_method: method, p_challenge: challenge, p_digest: parentAppDigest(method, challenge, email, code),
  })
  if (error) throw error
  if (!proof?.userId || (method === 'browser' && !proof.sessionId)) return reply(403)
  const lookup = await client.auth.admin.getUserById(proof.userId)
  const address = normalEmail(lookup.data?.user?.email)
  if (lookup.error || !address || lookup.data.user.id !== proof.userId ||
      parentAppDigest('address', address) !== proof.emailDigest || (email && email !== address)) return reply(403)
  const current = async () => await parentAppAccountId(client, address, { signin: true, sessionId: proof.sessionId }) === proof.userId
  if (!(await current())) return reply(403)
  const generated = await client.auth.admin.generateLink({ type: 'magiclink', email: address })
  const hash = generated.data?.properties?.hashed_token
  if (generated.error || !hash || generated.data.user?.id !== proof.userId ||
      normalEmail(generated.data.user.email) !== address || !generated.data.user.email_confirmed_at) return reply(403)
  const result = await newClient().auth.verifyOtp({ token_hash: hash, type: 'email' })
  const session = result.data?.session
  if (!session?.access_token || !session.refresh_token) return reply(403)
  let approved = false
  try {
    approved = !result.error && session.user?.id === proof.userId && normalEmail(session.user.email) === address &&
      Boolean(session.user.email_confirmed_at) && await current()
    if (!approved) return reply(403)
    return reply(200, { userId: proof.userId, access: session.access_token, refresh: session.refresh_token })
  } finally {
    if (!approved) await client.auth.admin.signOut(session.access_token, 'local')
  }
}

export function createParentSignin(client, newClient, deliver) {
  return async (request, context = {}) => {
    if (request.method !== 'POST') return reply(405)
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return reply(415)
    const text = await request.text()
    if (text.length > 1500) return reply(413)
    let body
    try { body = JSON.parse(text) } catch { return reply(400) }
    const ip = context.ip
    try {
      if (body?.action === 'browser' || body?.action === 'email') return await redeem(client, newClient, body, ip)
      if (!hex(body?.challenge)) return reply(400)
      if (body.action === 'approve') return await approve(client, request, body.challenge, ip)
      if (body.action !== 'request' || !validEmail(body.email)) return reply(400)
      const email = normalEmail(body.email)
      if (await withinParentAppLimit(client, 'request', email, ip, 3, 20)) {
        // Do not reveal whether an address belongs to an eligible parent, even by response time.
        const work = emailCode(client, deliver, email, body.challenge).catch(() => {
          console.warn('Parent sign-in email could not be sent.')
        })
        if (context.waitUntil) context.waitUntil(work)
        else await work
      }
      return reply(202, { requested: true })
    } catch {
      return reply(503)
    }
  }
}

export default createParentSignin(supabaseAdmin, createPublicSupabaseClient, sendEmail)
