async function request(apiBaseUrl, body, guideFormat) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await fetch(`${String(apiBaseUrl || '').replace(/\/$/, '')}/.netlify/functions/fresh-coach-signup`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(guideFormat && { 'X-FP-Guide-Format': guideFormat }) },
      body: JSON.stringify(body), signal: controller.signal,
    })
    const result = await response.json()
    if (!response.ok || result.success !== true) throw new Error(result.message || 'We could not finish that signup. Please try again.')
    return result
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('This is taking a little longer. Check your connection and try again. If setup completed, you can sign in using the password you chose.')
    throw error
  } finally { clearTimeout(timer) }
}

export async function requestFreshCoachSignup({ apiBaseUrl = '', email, name, teamName }) {
  const result = await request(apiBaseUrl, { action: 'request', email, name, teamName })
  if (!/^[a-f0-9-]{36}$/i.test(result.requestId || '')) throw new Error('A signup link could not be requested. Please try again.')
  return result.requestId
}

export function readFreshSignupLink(fragment) {
  const match = /^#([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\.([0-9a-f]{64})$/.exec(fragment)
  return match ? { requestId: match[1], token: match[2] } : null
}

export async function verifyFreshCoachSignup({ requestId, token, password, guideFormat }) {
  return request('', { action: 'verify', requestId, token, password }, guideFormat)
}
