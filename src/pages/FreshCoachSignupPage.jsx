import { useLayoutEffect, useRef, useState } from 'react'
import { SignupAppLinks } from '../components/login/SignupAppLinks.jsx'
import { FreeSignupGuide } from '../components/tutorials/FreeSignupGuide.jsx'
import { tutorialCut } from '../components/tutorials/device.js'
import { usePublicThemeScope } from '../components/login/PublicThemeScope.jsx'
import '../components/login/website-auth.css'
import { readFreshSignupLink, verifyFreshCoachSignup } from '../lib/fresh-coach-signup.js'
import { assertPasswordPolicy, PASSWORD_MIN_LENGTH, PASSWORD_POLICY_SUMMARY } from '../lib/password-policy.js'

export function FreshCoachSignupPage() {
  usePublicThemeScope()
  const [link, setLink] = useState(() => readFreshSignupLink(window.location.hash))
  const [complete, setComplete] = useState(false)
  const [guide, setGuide] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)

  useLayoutEffect(() => {
    window.history.replaceState(window.history.state, '', window.location.pathname)
  }, [])

  async function finish(event) {
    event.preventDefault()
    if (!link || pending.current || complete) return
    const form = event.currentTarget
    const data = new FormData(form)
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const password = assertPasswordPolicy(data.get('password'))
      if (password !== data.get('confirmation')) throw new Error('Your passwords do not match.')
      const result = await verifyFreshCoachSignup({ ...link, password, guideFormat: tutorialCut() })
      setGuide(result.media || null)
      form.reset()
      setLink(null)
      setComplete(true)
    } catch (failure) {
      setError(failure.message || 'Open the newest email or request another signup link.')
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  if (complete && guide) return <FreeSignupGuide signedMedia={guide} />

  return <main className="website-auth flex min-h-dvh items-center justify-center px-4 py-8">
    <section className="website-auth-panel website-auth-fresh-signup w-full max-w-md">
      <img src="/marketing-v70/assets/fp-logo.webp" alt="Football Player" width="96" height="96" />
      {complete ? <>
        <h1 className="text-2xl font-extrabold">Your team is ready</h1>
        <p>Return to the Coach app and sign in with your new password, or continue on the website.</p>
        <SignupAppLinks role="coach" />
        <a className="flex min-h-12 items-center justify-center font-bold" href="/sign-in/coach">Sign in on the website</a>
      </> : !link ? <>
        <h1 className="text-2xl font-extrabold">Open your signup email</h1>
        <p>Open the link in your newest email. If it has expired, start again to request a new link.</p>
        <a className="flex min-h-12 items-center justify-center font-bold" href="/sign-in/coach?mode=signup">Start again</a>
      </> : <>
        <h1 className="text-2xl font-extrabold">Finish creating your team</h1>
        <p>Choose a new password for your free Match Day team. Your old workspace stays deleted. Only continue if you requested this team.</p>
        <form className="grid gap-4" onSubmit={finish}>
          <label>New password
            <input name="password" type="password" required disabled={busy} minLength={PASSWORD_MIN_LENGTH} autoComplete="new-password" aria-describedby="password-rules" />
          </label>
          <p className="text-sm" id="password-rules">{PASSWORD_POLICY_SUMMARY}</p>
          <label>Confirm new password
            <input name="confirmation" type="password" required disabled={busy} minLength={PASSWORD_MIN_LENGTH} autoComplete="new-password" />
          </label>
          {error ? <p role="alert">{error}</p> : null}
          <button type="submit" disabled={busy}>{busy ? 'Creating your team...' : 'Create my team'}</button>
        </form>
        <a className="flex min-h-12 items-center justify-center font-bold" href="/sign-in/coach">Back to sign in</a>
      </>}
    </section>
  </main>
}
