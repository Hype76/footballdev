import { useEffect, useRef, useState } from 'react'
import { LoginAuthPanel } from '../components/login/LoginAuthPanel.jsx'
import { SignupAppLinks } from '../components/login/SignupAppLinks.jsx'
import { WebsiteAuthHeader } from '../components/login/WebsiteAuthHeader.jsx'
import '../components/login/website-auth.css'
import { usePublicThemeScope } from '../components/login/PublicThemeScope.jsx'
import { useParentInvitation } from '../hooks/useParentInvitation.js'
import { useAuth } from '../lib/auth.js'
import { clearAuthRedirectError, readAuthRedirectError } from '../lib/auth-redirect-error.js'
import { DEMO_EMAIL, DEMO_PASSWORD, isDemoEmail } from '../lib/demo.js'
import {
  buildParentInviteAcceptancePath,
  canUseParentInviteSession,
  getParentInviteToken,
  rememberParentAccessIntent,
} from '../lib/parent-auth-intent.js'
import {
  getPublicFreeSignupPlanKey,
  PUBLIC_SIGNUP_ACCEPTED_MESSAGE,
} from '../lib/public-signup.js'
import { getWorkspaceScope } from '../lib/workspace-scope.js'
import { normalizeCoachClubCode } from '../lib/coach-club-promotion.js'
import { requestFreshCoachSignup, verifyFreshCoachSignup } from '../lib/fresh-coach-signup.js'

const initialFormData = {
  displayName: '',
  email: '',
  password: '',
  clubName: '',
  accessCode: '',
  planKey: 'matchday',
}

const testPlanByName = {
  Matchday: 'matchday',
  Team: 'team',
  Club: 'club',
  Individual: 'individual',
  'Individual Coach - Free': 'individual',
  'Individual Coach': 'individual',
  'Single Team': 'single_team',
  'Small Club': 'small_club',
  'Development Club': 'development_club',
  'Large Club': 'large_club',
}

function getFriendlyAuthErrorMessage(error, mode) {
  const rawMessage = String(error?.message ?? '').trim()
  const normalizedMessage = rawMessage.toLowerCase()

  if (normalizedMessage.includes('email rate limit') || normalizedMessage.includes('rate limit')) {
    return mode === 'signup'
      ? 'Too many sign-up emails have been sent. Please wait a few minutes, then try again, or log in if you already created the account.'
      : 'Too many emails have been sent. Please wait a few minutes, then try again.'
  }

  if (normalizedMessage.includes('already registered') || normalizedMessage.includes('already exists')) {
    return 'An account already exists for this email. Use Login, or use Forgot password if you need access.'
  }

  if (normalizedMessage.includes('email not confirmed')) {
    return 'Email not confirmed. Open the newest Football Player confirmation email for this account, then try again.'
  }

  return rawMessage || 'Authentication failed.'
}

function getRequestedLoginMode(params) {
  const requestedMode = String(params.get('tab') ?? params.get('mode') ?? params.get('access') ?? '').trim().toLowerCase()

  if (requestedMode === 'parent' || requestedMode === 'parent-login') {
    return 'parent-login'
  }

  if (requestedMode === 'signup' || requestedMode === 'sign-up') {
    return 'signup'
  }

  if (requestedMode === 'club' || requestedMode === 'team' || requestedMode === 'login') {
    return 'login'
  }

  return ''
}

export function LoginPage({ role = 'coach', clubSignup = false, onPromotionCodeChange }) {
  usePublicThemeScope()

  const { authError, resetPassword, session, signInWithPassword, signUpParentAccount, signUpWithClub } = useAuth()
  const paymentsDisabled = String(import.meta.env.VITE_PAYMENTS_DISABLED ?? '').trim().toLowerCase() === 'true'
  const signupBoxRef = useRef(null)
  const parentInviteRedirectStartedRef = useRef(false)
  const demoSubmitLockRef = useRef(false)
  const submitLockRef = useRef(false)
  const [mode, setMode] = useState(clubSignup ? 'signup' : role === 'parent' ? 'parent-login' : 'login')
  const [enteredData, setFormData] = useState(() => ({ ...initialFormData,
    ...(clubSignup ? { planKey: 'club', promotionCode: normalizeCoachClubCode(new URLSearchParams(window.location.search).get('ref')) } : {}) }))
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  const [localMessage, setLocalMessage] = useState('')
  const [showSignupDownloads, setShowSignupDownloads] = useState(false)
  const [localError, setLocalError] = useState(readAuthRedirectError)
  const [freshSignupRequestId, setFreshSignupRequestId] = useState('')
  const [freshSignupName, setFreshSignupName] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const parentInviteToken = getParentInviteToken(window.location.search)
  const { invite, inviteError } = useParentInvitation(parentInviteToken)
  const formData = invite?.email ? { ...enteredData, email: invite.email } : enteredData
  const awaitingInvite = Boolean(parentInviteToken && !invite)

  useEffect(() => {
    clearAuthRedirectError()
  }, [])

  useEffect(() => {
    if (!parentInviteToken || !canUseParentInviteSession(invite, session?.user?.email) || parentInviteRedirectStartedRef.current) return
    parentInviteRedirectStartedRef.current = true
    window.location.replace(buildParentInviteAcceptancePath(parentInviteToken))
  }, [invite, parentInviteToken, session?.user?.email])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const checkoutStatus = params.get('checkout')
    const requestedLoginMode = getRequestedLoginMode(params)
    const publicFreePlanKey = getPublicFreeSignupPlanKey(params.get('plan'))
    const selectedPlanName = String(params.get('plan') ?? '').trim()
    const selectedPlanKey = testPlanByName[selectedPlanName]

    if (requestedLoginMode === 'parent-login' && !parentInviteToken) {
      rememberParentAccessIntent()
    }

    if (parentInviteToken) {
      setMode('parent-login')
      setLocalMessage(params.get('existing') === '1'
        ? 'You already have an account. Sign in to link this player.'
        : '')
      return
    } else if (requestedLoginMode) {
      setMode(requestedLoginMode)
    } else if (!clubSignup) {
      setMode(role === 'parent' ? 'parent-login' : 'login')
    }

    if (publicFreePlanKey && !clubSignup) {
      setMode('signup')
      setFormData((current) => ({
        ...current,
        planKey: publicFreePlanKey,
      }))
      setLocalMessage('Free Matchday selected. Create your team to continue.')
    }

    if (checkoutStatus === 'success') {
      setMode('signup')
      if (selectedPlanKey) {
        setFormData((current) => ({
          ...current,
          planKey: selectedPlanKey,
        }))
      }
      const selectedScope = getWorkspaceScope(selectedPlanKey)
      setLocalMessage(`Checkout completed. Create your ${selectedScope.workspaceLabel} to continue.`)
    }

    if (checkoutStatus === 'cancelled') {
      setLocalMessage('Checkout was cancelled. You can choose a plan again when ready.')
    }

    if (paymentsDisabled) {
      if (selectedPlanKey) {
        setMode('signup')
        setFormData((current) => ({
          ...current,
          planKey: selectedPlanKey,
        }))
        setLocalMessage(`${selectedPlanName} test access selected. Payments are disabled on staging.`)
      }
    }
  }, [paymentsDisabled, parentInviteToken, role, clubSignup])

  const handleChange = (event) => {
    const { name, value } = event.target
    if (name === 'promotionCode') onPromotionCodeChange?.(value)
    setLocalError('')
    setLocalMessage('')
    setFormData((current) => ({
      ...current,
      [name]: value,
    }))
  }

  const handleModeChange = (nextMode) => {
    setShowSignupDownloads(false)
    setFreshSignupRequestId('')
    setVerificationCode('')
    setMode(nextMode)
    setLocalError('')
    setLocalMessage('')
  }

  const handleDemoLogin = async () => {
    if (demoSubmitLockRef.current) {
      return
    }

    demoSubmitLockRef.current = true
    setIsSubmitting(true)
    setLocalError('')
    setLocalMessage('Signing in to the read-only demo workspace...')

    try {
      await signInWithPassword({
        email: DEMO_EMAIL,
        password: DEMO_PASSWORD,
      })
      setLocalMessage('Demo workspace ready. Public maintenance is not available from the browser.')
      window.location.replace('/')
    } catch (error) {
      setLocalError(error.message || 'Demo account could not be opened.')
      setLocalMessage('')
    } finally {
      demoSubmitLockRef.current = false
      setIsSubmitting(false)
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    if (submitLockRef.current || awaitingInvite) {
      return
    }

    submitLockRef.current = true
    setIsSubmitting(true)
    setLocalError('')
    setLocalMessage('')

    try {
      if (mode === 'signup') {
        const signupResult = parentInviteToken
          ? await signUpParentAccount({
            email: formData.email.trim(),
            password: formData.password,
            displayName: formData.displayName,
            inviteToken: parentInviteToken,
          })
          : await signUpWithClub({
            email: formData.email.trim(),
            password: formData.password,
            clubName: formData.clubName.trim(),
            accessCode: formData.accessCode.trim(),
            planKey: clubSignup ? 'matchday' : formData.planKey,
            ...(clubSignup ? { clubSignup: {
              code: normalizeCoachClubCode(formData.promotionCode),
              teamCapacity: Number(new URLSearchParams(window.location.search).get('teams') || 20),
              offerKey: new URLSearchParams(window.location.search).get('offer') ?? 'club_20',
            } } : {}),
          })

        if (parentInviteToken && signupResult?.existingAccount) {
          setMode('parent-login')
          setFormData((current) => ({ ...current, password: '', displayName: '' }))
          setLocalMessage('You already have an account. Sign in to link this player.')
        } else if (signupResult?.freshSignupRequestId) {
          setFreshSignupRequestId(signupResult.freshSignupRequestId)
          setFreshSignupName(signupResult.freshSignupName)
          setVerificationCode('')
        } else if (signupResult?.needsEmailVerification) {
          setShowSignupDownloads(!parentInviteToken)
          setMode(parentInviteToken ? 'parent-login' : 'login')
          setFormData((current) => ({
            ...current,
            password: '',
          }))
          setLocalMessage(parentInviteToken
            ? 'Check your email to confirm your account and link your player. Sign in if asked, then get the Parent app for updates.'
            : PUBLIC_SIGNUP_ACCEPTED_MESSAGE)
        } else if (signupResult?.message) {
          setLocalMessage(signupResult.message)
        } else if (parentInviteToken) {
          parentInviteRedirectStartedRef.current = true
          window.location.assign(buildParentInviteAcceptancePath(parentInviteToken))
        }
      } else {
        if (isDemoEmail(formData.email)) {
          throw new Error('Demo access is not available from this sign-in form.')
        }

        await signInWithPassword({
          email: formData.email.trim(),
          password: formData.password,
          preferredAccessMode: mode === 'parent-login' || parentInviteToken ? 'parent' : playerAccess ? 'player' : 'team',
        })

        if (parentInviteToken) {
          if (!parentInviteRedirectStartedRef.current) {
            parentInviteRedirectStartedRef.current = true
            window.location.assign(buildParentInviteAcceptancePath(parentInviteToken))
          }
        } else if (mode === 'parent-login') {
          window.location.assign('/parent-portal')
        } else if (playerAccess) {
          window.location.assign('/player')
        }
      }
    } catch (error) {
      console.error(error)
      setLocalError(getFriendlyAuthErrorMessage(error, mode))
    } finally {
      submitLockRef.current = false
      setIsSubmitting(false)
    }
  }

  const handlePasswordReset = async () => {
    if (awaitingInvite) return
    setIsSubmitting(true)
    setLocalError('')
    setLocalMessage('')

    try {
      await resetPassword(formData.email, role === 'parent' || parentInviteToken || mode === 'parent-login' ? 'parent' : 'coach')
      setLocalMessage('Password reset email sent if that account exists.')
    } catch (error) {
      console.error(error)
      setLocalError(error.message || 'Password reset failed.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const parentAccess = role === 'parent' || Boolean(parentInviteToken) || mode === 'parent-login'
  const playerAccess = !parentAccess && !clubSignup && mode !== 'signup' && new URLSearchParams(window.location.search).get('access') === 'player'
  const finishFreshSignup = async (event, resend = false) => {
    event.preventDefault()
    if (submitLockRef.current) return
    submitLockRef.current = true; setIsSubmitting(true); setLocalError(''); setLocalMessage('')
    try {
      if (resend) {
        setFreshSignupRequestId(await requestFreshCoachSignup({ email: formData.email, name: freshSignupName, teamName: formData.clubName }))
        setVerificationCode(''); setLocalMessage('A new code has been requested. Please check your newest email.')
      } else {
        await verifyFreshCoachSignup({ requestId: freshSignupRequestId, code: verificationCode, password: formData.password })
        await signInWithPassword({ email: formData.email.trim(), password: formData.password, preferredAccessMode: 'team' })
        setFreshSignupRequestId(''); setFormData(current => ({ ...current, password: '' }))
        if (!clubSignup) window.location.replace('/welcome/coach')
      }
    } catch (error) { setLocalError(error.message || 'Please request a new code and try again.') }
    finally { submitLockRef.current = false; setIsSubmitting(false) }
  }
  return (
    <div className="website-auth" data-parent-invitation={parentInviteToken ? 'true' : undefined}>
      <WebsiteAuthHeader />
      <main className="website-auth-main">
        <section className="website-auth-intro">
          <p className="website-auth-eyebrow">{playerAccess ? 'Player access' : parentAccess ? 'Parent access' : mode === 'signup' ? 'Get started' : 'Coach and club access'}</p>
            <h1>{parentAccess ? 'Stay close to the game.' : clubSignup ? 'Your club starts here.' : mode === 'signup' ? 'Your team starts here.' : 'Back to your football.'}</h1>
          <p>{playerAccess ? 'Your matches, training and event invitations, with your own Player login. Your existing Parent access stays available.' : parentAccess ? 'Fixtures, availability and match updates for your linked player, all in one place.' : 'Manage your team, prepare for match day and keep everyone connected.'}</p>
          {!playerAccess ? <figure className="website-auth-image">
            <img src={parentAccess ? '/marketing-v70/assets/parent-matchday.webp' : '/marketing-v70/assets/coach-light.webp'} alt={parentAccess ? 'Parent fixture and player availability preview' : 'Coach team overview preview'} />
            <figcaption>Football Player {parentAccess ? 'Parent' : 'Coach'} app</figcaption>
          </figure> : null}
          <a href={parentAccess ? '/sign-in/coach' : '/sign-in/parent'}>{parentAccess ? 'Coach or club admin? Sign in here' : 'Parent? Sign in here'}</a>
        </section>
        <div className="website-auth-form-column">
            {awaitingInvite ? (
              <section className="website-auth-panel" aria-label="Parent invitation">
                <h2>Parent invitation</h2>
                <p role={inviteError ? 'alert' : 'status'}>{inviteError || 'Checking your invitation...'}</p>
              </section>
            ) : freshSignupRequestId ? <form className="website-auth-panel website-auth-fresh-signup" onSubmit={finishFreshSignup}>
              <img src="/marketing-v70/assets/fp-logo.webp" alt="Football Player" width="128" height="128" />
              <h2>Let's get you started again</h2>
              <p>If a fresh signup is available for this email, we will send a code. Enter it below to create a new free Matchday team. Your old workspace stays deleted and previous introductory offers cannot be used again.</p>
              <label htmlFor="fresh-signup-code">Verification code</label>
              <input id="fresh-signup-code" autoComplete="one-time-code" inputMode="numeric" value={verificationCode} maxLength={10} onChange={event => setVerificationCode(event.target.value)} required />
              {localError ? <p role="alert">{localError}</p> : null}
              {localMessage ? <p role="status">{localMessage}</p> : null}
              <button className="website-auth-submit" disabled={isSubmitting} type="submit">{isSubmitting ? 'Please wait...' : 'Verify and create my team'}</button>
              <button disabled={isSubmitting} type="button" onClick={event => finishFreshSignup(event, true)}>Send another code</button>
              <button disabled={isSubmitting} type="button" onClick={() => handleModeChange('login')}>Back to sign in</button>
            </form> : <LoginAuthPanel
                clubSignup={clubSignup}
              authError={authError}
              formData={formData}
              isPasswordVisible={isPasswordVisible}
              isSubmitting={isSubmitting}
              localError={localError}
              localMessage={localMessage}
              logo={parentAccess ? '/marketing-v70/assets/parent-logo.webp' : '/marketing-v70/assets/fp-logo.webp'}
              mode={mode}
              playerAccess={playerAccess}
              role={parentAccess ? 'parent' : 'coach'}
              onChange={handleChange}
              onDemoLogin={handleDemoLogin}
              onModeChange={handleModeChange}
              onPasswordReset={handlePasswordReset}
              onSubmit={handleSubmit}
              onTogglePasswordVisibility={() => setIsPasswordVisible((current) => !current)}
              parentInviteMode={Boolean(parentInviteToken)}
              invitedEmail={invite?.email}
              switchingParentAccount={Boolean(invite && session?.user && !canUseParentInviteSession(invite, session.user.email))}
              paymentsDisabled={paymentsDisabled}
              signupBoxRef={signupBoxRef}
            />}
          {showSignupDownloads ? <SignupAppLinks role={parentAccess ? 'parent' : 'coach'} /> : null}
        </div>
      </main>
      <footer className="website-auth-footer"><span>Football Player · Jeluma Labs</span><a href="/gdpr">Privacy and GDPR</a></footer>
    </div>
  )
}
