import { createHmac } from 'node:crypto'
import process from 'node:process'

export const normalEmail = value => String(value ?? '').trim().toLowerCase()

export function parentAppDigest(...values) {
  const key = globalThis.Netlify?.env?.get?.('SUPABASE_SERVICE_ROLE_KEY') || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) throw new Error('Parent access is unavailable.')
  return createHmac('sha256', key).update(JSON.stringify(['parent-app-v1', ...values])).digest('hex')
}

export async function parentAppAccountId(client, email, { signin = false, sessionId = null, signal } = {}) {
  const query = client.rpc('parent_app_account_id', {
    p_email: normalEmail(email), p_signin: signin, p_session: sessionId,
  })
  const { data, error } = await (signal ? query.abortSignal(signal) : query)
  if (error) throw error
  return data || null
}

export async function hasParentAppAccount(client, email) {
  try {
    return Boolean(await parentAppAccountId(client, email, { signal: AbortSignal.timeout(2500) }))
  } catch {
    // An unavailable lookup must not prevent delivery. The invitation also offers sign-in.
    return false
  }
}

// Separate buckets from password recovery and from each other. The RPC serialises
// requests for both keys even when multiple functions run concurrently.
export async function withinParentAppLimit(client, action, account, origin, accountLimit, originLimit, window = 900) {
  if (!account || !origin) return false
  const { data, error } = await client.rpc('consume_password_recovery_rate_limit', {
    p_email_digest: parentAppDigest(action, 'account', account),
    p_ip_digest: parentAppDigest(action, 'origin', origin),
    p_window_seconds: window, p_email_limit: accountLimit, p_ip_limit: originLimit,
  })
  if (error) throw error
  return data?.allowed === true
}
