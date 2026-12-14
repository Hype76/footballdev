import { useEffect, useRef, useState } from 'react'
import { APP_DOWNLOAD_LINKS } from '../../lib/app-download-links.js'
import './parent-app-prompt.css'

const app = APP_DOWNLOAD_LINKS.parent

async function updatePrompt(token, action, signal) {
  const response = await fetch('/.netlify/functions/parent-app-onboarding', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
    keepalive: action === 'store' || action === 'dismiss',
    signal: signal || AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error('Could not check app preferences.')
  const data = await response.json()
  if (typeof data.eligible !== 'boolean') throw new Error('App status unavailable.')
  return data
}

function StoreLinks({ onStore }) {
  const agent = navigator.userAgent
  const ios = /iPhone|iPad|iPod/i.test(agent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const android = /Android/i.test(agent)
  const mobile = ios || android
  const stores = ios ? ['apple'] : android ? ['android'] : ['apple', 'android']
  return (
    <>
      {!mobile ? <p className="mt-5 text-sm font-bold">Scan with your phone or choose your store</p> : null}
      <div className="mt-3 flex flex-wrap items-end gap-x-6 gap-y-3">
        {stores.map(store => {
          const apple = store === 'apple'
          const device = apple ? 'iPhone' : 'Android'
          return (
            <a key={store} href={app[store]} onClick={onStore} referrerPolicy="no-referrer"
              className="flex min-h-12 flex-col items-center justify-center gap-2"
              aria-label={`Download the Parent app for ${device}`}>
              {!mobile ? <img src={`/email-apps/parent-${apple ? 'ios' : 'android'}.png?v=2`} alt="" width="136" height="136" /> : null}
              <img className={mobile ? 'w-44' : 'w-36'}
                src={apple ? '/marketing-v70/assets/app-store-badge.svg' : '/marketing-v70/assets/google-play-badge.webp'}
                alt={apple ? 'Download on the App Store' : 'Get it on Google Play'} />
            </a>
          )
        })}
      </div>
      {mobile ? <p className="mt-2 text-sm">Already installed? <a className="inline-flex min-h-11 items-center font-bold text-[#0755b2] underline" href="footballplayerparents://" referrerPolicy="no-referrer">Open app</a></p> : null}
    </>
  )
}

function AppSetup({ linked, teamName, status, onAction, onContinue }) {
  const dialog = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    element.querySelector('h1').focus({ preventScroll: true })
    return () => element.close()
  }, [])

  async function toggleReminder() {
    setBusy(true)
    setError(false)
    try {
      await onAction(status.reminder === 'pending' ? 'cancel' : 'remind')
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} className="parent-app-setup" aria-labelledby="parent-app-title"
      onCancel={event => { event.preventDefault(); onContinue() }}>
      <div className="parent-app-layout">
        <div className="parent-app-copy">
          <div className="flex items-center gap-3">
            <img src="/marketing-v70/assets/parent-logo.webp" width="52" height="52" alt="" className="rounded-xl" />
            <div className="text-sm font-bold">
              <p className="text-[#047857]">{linked ? 'Player linked' : 'Football Player'}</p>
              <p className="break-words">{teamName || 'Parent app'}</p>
            </div>
          </div>
          <h1 id="parent-app-title" tabIndex={-1}>{linked ? "You're in! Get matchday ready." : 'Get team updates on your phone.'}</h1>
          <p className="mt-3 text-base leading-6 text-[#41536b]">Get the free <strong>Football Player Parent</strong> app for last-minute fixture changes, availability reminders, team messages and live match updates.</p>
          <StoreLinks onStore={() => { void onAction('store').catch(() => {}) }} />
          <p className="mt-4 text-sm leading-6 text-[#41536b]">Open the app and choose <strong>Continue with browser</strong> on this phone. On another device, choose <strong>Email me a code</strong> or use your existing password. Your player is already linked. Allow notifications when asked.</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 border-t border-[#d8e0ea] pt-2 text-sm font-bold">
            <button type="button" onClick={onContinue} className="min-h-12 underline underline-offset-4">Continue in browser</button>
            {['available', 'pending'].includes(status.reminder) ? (
              <button type="button" disabled={busy} className="min-h-12 text-[#0755b2] disabled:opacity-60" onClick={toggleReminder}>
                {busy ? 'Saving...' : status.reminder === 'pending' ? 'Cancel reminder' : 'Email me once in 24 hours'}
              </button>
            ) : null}
          </div>
          <div role="status" className="text-sm text-[#41536b]">
            {error ? 'We could not update your reminder. Please try again.' : status.reminder === 'pending'
              ? 'Reminder set. We’ll skip it if you sign in to the app first.' : null}
          </div>
        </div>
        <div className="parent-app-preview" aria-hidden="true">
          <img src="/marketing-v70/assets/match-notifications.webp" alt="" />
        </div>
      </div>
    </dialog>
  )
}

export function ParentAppPrompt({ accessToken, linked = false, teamName, availability = false, onContinue }) {
  const [status, setStatus] = useState(null)
  const [opened, setOpened] = useState(false)
  const [hidden, setHidden] = useState(false)
  const revision = useRef(0)

  useEffect(() => {
    if (!accessToken || hidden) return
    let controller
    function refresh() {
      if (document.hidden) return
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      const current = ++revision.current
      updatePrompt(accessToken, 'status', signal).then(result => {
        if (!signal.aborted && current === revision.current) setStatus(result)
      }).catch(() => {
        if (!signal.aborted && current === revision.current) setStatus({ eligible: false, unavailable: true })
      })
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller?.abort()
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [accessToken, hidden])

  async function onAction(action) {
    if (action === 'store') return updatePrompt(accessToken, action)
    const current = ++revision.current
    const result = await updatePrompt(accessToken, action)
    if (current === revision.current) setStatus(result)
  }

  if (hidden || !status || (!status.eligible && !(linked && status.unavailable))) return null
  if (opened || (linked && status.eligible)) {
    return <AppSetup linked={linked} teamName={teamName} status={status} onAction={onAction}
      onContinue={() => {
        setHidden(true)
        onContinue?.()
      }} />
  }
  return (
    <aside className="flex flex-wrap items-center gap-x-4 border-y border-current/15 py-2 text-sm" aria-label="Parent app">
      <p className="min-w-0 flex-1 basis-48 font-semibold">{availability ? 'Get a phone alert if this fixture changes.' : 'Get fixture changes and team messages on your phone.'}</p>
      <button type="button" onClick={() => setOpened(true)} className="min-h-11 font-bold underline underline-offset-4">Get the Parent app</button>
      <button type="button" aria-label="Dismiss app prompt" className="min-h-11 min-w-11 font-semibold"
        onClick={() => {
          setHidden(true)
          void onAction('dismiss').catch(() => {})
        }}>Dismiss</button>
    </aside>
  )
}
