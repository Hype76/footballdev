const hex = /^[a-f0-9]{64}$/
const browserReturn = /^footballplayerparents:\/\/signin\/finish#([a-f0-9]{64})$/
const useEmail = 'footballplayerparents://signin/email'

export function parentSigninReturn(url) {
  if (url === useEmail) return { email: true }
  if (typeof url !== 'string') return null
  const code = browserReturn.exec(url)?.[1]
  return code ? { code } : null
}

export function liveBrowserProof(stored, now) {
  try {
    const { started, verifier } = JSON.parse(stored)
    return Number.isSafeInteger(started) && now >= started && now - started < 300000 &&
      typeof verifier === 'string' && hex.test(verifier) ? verifier : ''
  } catch { return '' }
}

export function parentSigninRequest({ code, email, verifier }) {
  if (!hex.test(verifier) || typeof code !== 'string') return null
  if (email && /^\d{6}$/.test(code)) return { action: 'email', code, email, verifier }
  if (!email && hex.test(code)) return { action: 'browser', code, verifier }
  return null
}
