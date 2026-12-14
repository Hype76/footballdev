import { useEffect, useRef, useState } from 'react'
import logo from '../assets/football-player-logo.webp'
import { useAuth } from '../lib/auth.js'
import { supabase } from '../lib/supabase-client.js'
import { isParentPortalHost } from '../lib/app-origins.js'

const emailRoute = 'footballplayerparents://signin/email'
const action = 'flex min-h-12 w-full items-center justify-center rounded-lg bg-[#047857] px-4 py-3 text-center font-extrabold text-white disabled:opacity-60'

export function ParentAppSigninPage() {
  const { isLoading, session } = useAuth()
  const [challenge] = useState(() => window.location.hash.match(/^#([0-9a-f]{64})$/)?.[1])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [handoff, setHandoff] = useState(null)
  const current = useRef(false)
  const user = session?.user
  const account = user?.email?.trim().toLowerCase()
  const canApprove = Boolean(challenge && isParentPortalHost() && account && user?.email_confirmed_at)
  const ready = handoff?.account === account && handoff?.userId === user?.id && handoff?.href
  useEffect(() => {
    current.current = true
    window.history.replaceState(window.history.state, '', window.location.pathname)
    return () => { current.current = false }
  }, [])
  useEffect(() => {
    if (!handoff) return undefined
    const timer = setTimeout(() => setHandoff(null), 85000)
    return () => clearTimeout(timer)
  }, [handoff])

  async function approve() {
    if (busy || !canApprove) return
    setBusy(true)
    setError(false)
    try {
      const response = await fetch('/.netlify/functions/parent-app-signin', {
        method: 'POST', cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
        body: JSON.stringify({ action: 'approve', challenge }), signal: AbortSignal.timeout(15000),
      })
      if (!response.ok) throw new Error()
      const { code } = await response.json()
      const latest = (await supabase.auth.getSession()).data.session?.user
      if (!current.current) return
      if (!/^[a-f0-9]{64}$/.test(code) || user.id !== latest?.id || account !== latest.email?.trim().toLowerCase()) throw new Error()
      // Only an opaque single-use proof can leave this page. Its verifier stays on the requesting phone.
      const href = 'footballplayerparents://signin/finish#' + code
      setHandoff({ account, userId: user.id, href })
      window.location.assign(href)
    } catch {
      if (current.current) setError(true)
    } finally {
      if (current.current) setBusy(false)
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#f5f8f6] px-6 py-10 text-[#101828]">
      <div className="w-full max-w-sm space-y-5">
        <img src={logo} alt="Football Player" className="h-16 w-16 rounded-lg object-cover" />
        <h1 className="text-3xl font-black tracking-tight">Sign in to the Parent app</h1>
        {isLoading ? <p role="status">Checking this browser...</p> : ready ? (
          <>
            <p>Return to Football Player to finish signing in on this phone.</p>
            <a href={ready} className={action} referrerPolicy="no-referrer">Open the app</a>
          </>
        ) : canApprove ? (
          <>
            <p className="leading-6">Use the account signed in on this phone?</p>
            <p className="break-all text-lg font-bold">{account}</p>
            <p className="text-sm leading-6">Only continue if you just started sign-in in your Parent app and this is the email your club invited.</p>
            {error ? <p role="alert">We couldn’t confirm this account. Return to the app and use your password or request an email code.</p> : null}
            <button type="button" className={action} onClick={approve} disabled={busy}>{busy ? 'Checking account...' : 'Continue with this account'}</button>
          </>
        ) : (
          <p className="leading-6">There’s no sign-in ready in this browser. Return to the app and request a six-digit code using the email address your club invited.</p>
        )}
        {!isLoading && !ready && !busy ? <a href={emailRoute} referrerPolicy="no-referrer" className={canApprove ? 'flex min-h-12 items-center justify-center text-center font-bold text-[#047857] underline' : action}>
          {canApprove ? 'Use a different email in the app' : 'Get a code in the app'}
        </a> : null}
      </div>
    </main>
  )
}
