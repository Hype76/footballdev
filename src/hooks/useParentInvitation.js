import { useEffect, useState } from 'react'

const unavailable = 'This access link is not available. Please ask the club to send a new invite.'

// Only the invitation service can supply the address tied to this token.
export function useParentInvitation(token) {
  const [result, setResult] = useState(null)

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    let active = true
    const timeout = window.setTimeout(() => controller.abort(), 15000)

    async function loadInvite() {
      try {
        const response = await fetch(`/.netlify/functions/get-parent-invite?token=${encodeURIComponent(token)}`, {
          signal: controller.signal,
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
        })
        const data = await response.json()
        if (!response.ok || data.success !== true || typeof data.invite?.email !== 'string') {
          throw new Error(data.message || unavailable)
        }
        if (active) setResult({ token, invite: { ...data.invite, email: data.invite.email.trim().toLowerCase() } })
      } catch (error) {
        if (!active) return
        const inviteError = controller.signal.aborted
          ? 'This access link took too long to load. Refresh the page and try again.'
          : error.message || unavailable
        setResult({ token, inviteError })
      } finally {
        window.clearTimeout(timeout)
      }
    }

    void loadInvite()
    return () => {
      active = false
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [token])

  const current = token && result?.token === token ? result : null
  return {
    invite: current?.invite || null,
    inviteError: current?.inviteError || '',
    isInviteLoading: Boolean(token && !current),
  }
}
