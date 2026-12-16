import { useEffect, useState } from 'react'
import { SignupAppLinks } from '../login/SignupAppLinks.jsx'
import { GuidePlayer } from './GuidePlayer.jsx'
import { setupChapters } from './setup-chapters.js'
import { tutorialCut } from './device.js'

export function FreeSignupGuide({ accessToken, signedMedia, chapter }) {
  const [cut] = useState(tutorialCut)
  const [media, setMedia] = useState(signedMedia)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!accessToken) return
    const controller = new AbortController()
    let active = true
    const timer = setTimeout(() => controller.abort(), 10000)
    fetch('/.netlify/functions/welcome-guide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + accessToken },
      body: JSON.stringify({ cut }),
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(response => response.ok ? response.json() : null)
      .then(result => { if (active) setMedia(result?.media || null) })
      .catch(() => { if (active) setMedia(null) })
      .finally(() => clearTimeout(timer))
    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [accessToken, attempt, cut])

  function retry() {
    setMedia(undefined)
    setAttempt(value => value + 1)
  }

  const link = accessToken ? '/' : '/sign-in/coach'
  const action = accessToken ? 'Continue on website' : 'Sign in on the website'
  return <main className="fp-guides fp-welcome">
    <div className="fp-guide-inner">
      <div className="fp-guide-brand">
        <img src="/marketing-v70/assets/fp-logo.webp" alt="" width="40" height="40" />
        Football Player
        <span className="fp-kicker">Coach guide</span>
      </div>
      <header className="fp-player-heading fp-heading-row">
        <h1>Free Matchday <span>setup.</span></h1>
        <a className="fp-continue" href={link}>{action}</a>
      </header>
      {media ? (
        <GuidePlayer key={media.video + (chapter || '')} initialChapter={chapter} title="Setting up your free Matchday account" cut={cut}
          details={setupChapters[cut]} media={media} onRetry={accessToken ? retry : undefined} />
      ) : media === undefined ? <p role="status">Loading the setup guide…</p> : (
        <div className="fp-video-error" role="status">
          Your account is ready. The video couldn’t load.
          {accessToken && <button type="button" onClick={retry}>Try again</button>}
        </div>
      )}
      <div className="fp-welcome-actions"><SignupAppLinks role="coach" /></div>
    </div>
  </main>
}
