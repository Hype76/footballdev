import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { MobilePasswordRecovery } from './MobilePasswordRecovery'
import { authenticateWithBiometrics, getBiometricEnabled, setBiometricEnabled } from './biometrics'
import { getMobileRuntimeConfig } from './config'
import { clearLiveMatchOnSignOut, revokeLiveMatchFollowsBeforeSignOut } from './liveMatchFollow'
import { revokeNativePushDevice } from './notifications'
import { fetchMobileProfile } from './profile'
import { mobileResourceCache } from './mobileResourceCache'
import { getMobileConnectionErrorMessage, MOBILE_PASSWORD_REQUEST_TIMEOUT_MS } from './mobileFetchCore'
import {
  DEFAULT_MOBILE_STARTUP_TIMEOUT_MS,
  getMobileStartupDiagnosticPrefix,
  MOBILE_STARTUP_STATES,
  runMobileStartup,
  withStartupTimeout,
} from './startupStateCore'
import {
  clearMobileSessionStorage,
  getAccessToken,
  isSupabaseConfigured,
  mobileConfigError,
  mobileSessionStorageError,
  readSavedMobileSession,
  supabase,
} from './supabase'

const AuthContext = createContext(null)

function isAuthoritativeProfileFailure(error) {
  const code = String(error?.code || '').trim().toLowerCase()
  const message = String(error?.message || error || '').trim().toLowerCase()
  const status = Number(error?.status || error?.statusCode || 0)
  return status === 401
    || status === 403
    || code === '42501'
    || ['workspace_access_removed', 'staff_account_inactive', 'active_staff_membership_required', 'platform_admin_operational_membership_required', 'staff_profile_required'].includes(code)
    || code.endsWith('_operational_staff_required')
    || message.includes('not linked to a coach account')
    || message.includes('not authorised')
    || message.includes('not authorized')
    || message.includes('permission denied')
}

function isLiveMatchSessionUnavailable(error) {
  const code = String(error?.code || '').trim()
  const name = String(error?.name || '').trim()
  const message = String(error?.message || '').trim().toLowerCase()
  return Number(error?.status || error?.statusCode || 0) === 401
    || name === 'AuthSessionMissingError'
    || message === 'auth session missing!'
    || message === 'sign in to stop live match updates.'
    || (code === '42501' && (
      message.includes('permission denied for function revoke_live_activity_start_subscriptions')
      || message.includes('sign in to stop live activities')
    ))
}

async function stopLiveMatchFollowsForSignOut(appRole) {
  try {
    await revokeLiveMatchFollowsBeforeSignOut(appRole)
  } catch (error) {
    if (!isLiveMatchSessionUnavailable(error)) throw error
    // The server no longer accepts this session. End displays on this phone
    // and let the local sign-out clear its saved credentials.
    await clearLiveMatchOnSignOut(appRole)
  }
}

async function disableBiometricsForApp(appRole) {
  if (appRole === 'parent') {
    await setBiometricEnabled(false)
    return
  }
  await setBiometricEnabled(false, appRole)
}

const runStartupOperation = (_stage, operation) => operation()

export function AuthProvider({
  appRole,
  children,
  offlineProfileStore = null,
  onBeforeSignOut = null,
  onResetLocalData = null,
  prepareStartup = null,
  observeStartup = runStartupOperation,
  preserveNativePushOnSignOut = false,
}) {
  const [authError, setAuthError] = useState('')
  const [bootstrapAttempt, setBootstrapAttempt] = useState(0)
  const [isLocked, setIsLocked] = useState(false)
  const [isProfileLoading, setIsProfileLoading] = useState(false)
  const [session, setSession] = useState(null)
  const [startupDiagnosticCode, setStartupDiagnosticCode] = useState('')
  const [startupState, setStartupState] = useState(MOBILE_STARTUP_STATES.BOOTING)
  const [user, setUser] = useState(null)
  const [recoveryEmail, setRecoveryEmail] = useState('')
  const profileGenerationRef = useRef(0)
  const sessionUserIdRef = useRef('')
  const currentUserRef = useRef(null)
  const pendingCoachBrandingRef = useRef(null)
  const requiresSignInRef = useRef(false)
  currentUserRef.current = user

  useEffect(() => {
    const updateAutoRefresh = (state) => {
      if (state === 'active' && !requiresSignInRef.current) {
        supabase.auth.startAutoRefresh()
      } else {
        supabase.auth.stopAutoRefresh()
      }
    }

    updateAutoRefresh(AppState.currentState)
    const subscription = AppState.addEventListener('change', updateAutoRefresh)

    return () => {
      subscription.remove()
      supabase.auth.stopAutoRefresh()
    }
  }, [])

  const loadProfile = useCallback(async (nextSession, { deferCoachBranding = false } = {}) => {
    const generation = ++profileGenerationRef.current
    const isCurrent = () => !requiresSignInRef.current && generation === profileGenerationRef.current
    if (appRole === 'coach') pendingCoachBrandingRef.current = null
    if (!nextSession?.user) {
      setUser(null)
      return
    }

    setIsProfileLoading(true)
    setAuthError('')

    const readSavedProfile = async () => {
      if (!offlineProfileStore?.read) return null
      try {
        return await observeStartup('savedProfile', () => withStartupTimeout(
          () => offlineProfileStore.read(nextSession.user.id), offlineProfileStore.readTimeoutMs || 1500, 'PROFILE_CACHE_READ_TIMEOUT'))
      } catch (error) {
        console.warn(error)
        return null
      }
    }

    let savedForBranding = null
    const savedRequest = readSavedProfile().then(profile => {
      savedForBranding = profile
      return profile
    })
    const coachBranding = appRole === 'coach' && deferCoachBranding ? {
      getSavedProfile: () => savedForBranding || currentUserRef.current,
      defer: (profile, load) => {
        if (isCurrent()) pendingCoachBrandingRef.current = { profile, load, isCurrent }
      },
    } : undefined
    const readLiveProfile = () => observeStartup('liveProfile', () => withStartupTimeout(
      () => fetchMobileProfile(nextSession.user, appRole, { coachBranding }),
      DEFAULT_MOBILE_STARTUP_TIMEOUT_MS, `${getMobileStartupDiagnosticPrefix(appRole)}_PROFILE_LOAD_TIMEOUT`,
    ))
    // Coach's encrypted workspace can be large. Its read and optional write
    // must not delay a verified profile that is already available online.
    let coachLiveDenial = false
    const liveRequest = appRole === 'coach' ? readLiveProfile().then(profile => ({ profile }), error => {
      coachLiveDenial = isAuthoritativeProfileFailure(error)
      return { error }
    }) : null
    const cachedProfile = await (liveRequest
      ? Promise.race([savedRequest, liveRequest.then(result => result.error && !coachLiveDenial ? savedRequest : null)])
      : savedRequest)
    if (!isCurrent()) return null
    if (cachedProfile && !coachLiveDenial && currentUserRef.current?.id !== cachedProfile.id) setUser({ ...cachedProfile, isOfflineProfile: true })

    const refreshProfile = async () => {
      try {
        const liveResult = liveRequest ? await liveRequest : { profile: await readLiveProfile() }
        if (liveResult.error) throw liveResult.error
        const { profile } = liveResult
        if (!isCurrent()) return null
        if (appRole === 'coach') {
          setUser(profile)
          if (offlineProfileStore?.write) void offlineProfileStore.write(profile).catch(console.warn)
          return profile
        }
        let persistedProfile = profile
        if (offlineProfileStore?.write) {
          try {
            persistedProfile = await withStartupTimeout(() => offlineProfileStore.write(profile), 1500, 'PROFILE_CACHE_WRITE_TIMEOUT') || profile
          } catch (error) {
            console.warn(error)
          }
        }
        if (!isCurrent()) return null
        setUser(persistedProfile)
        return persistedProfile
      } catch (error) {
        if (!isCurrent()) return null
        if (cachedProfile && !isAuthoritativeProfileFailure(error)) {
          console.warn(error)
          return cachedProfile
        }
        if (appRole === 'coach' && coachLiveDenial) {
          currentUserRef.current = null
          setUser(null)
          try {
            await offlineProfileStore?.revoke?.(nextSession.user.id)
          } catch (revokeError) {
            console.warn(revokeError)
            if (!isCurrent()) return null
            // Suppress refresh and auth events before clearing credentials so a
            // local sign-out cannot clear encrypted drafts or restore the session.
            requiresSignInRef.current = true
            sessionUserIdRef.current = ''
            mobileResourceCache.clear()
            setSession(null)
            setStartupState(MOBILE_STARTUP_STATES.RESOLVING_STAFF_CONTEXT)
            const stillRecovering = () => generation === profileGenerationRef.current && requiresSignInRef.current
            let storageCleared = false
            try {
              await withStartupTimeout(async () => {
                await supabase.auth.stopAutoRefresh()
                if (!stillRecovering()) return
                await supabase.auth.signOut({ scope: 'local' }).catch(console.warn)
                if (!stillRecovering()) return
                await clearMobileSessionStorage()
                if (await readSavedMobileSession()) throw new Error('Coach sign-in is still saved on this device')
              })
              storageCleared = true
            } catch (storageError) {
              console.warn(storageError)
            }
            if (stillRecovering()) {
              setIsProfileLoading(false)
              setStartupDiagnosticCode(storageCleared ? 'COACH_SAVED_ACCESS_REVOKED' : 'COACH_SAVED_ACCESS_CLEAR_FAILED')
              setStartupState(MOBILE_STARTUP_STATES.RECOVERABLE_ERROR)
              setAuthError(storageCleared
                ? 'Your saved Coach access was removed. Sign in online to verify access again.'
                : 'Saved Coach access could not be removed. Reconnect and sign in before using Coach.')
            }
            throw error
          }
        } else if (cachedProfile && offlineProfileStore?.clear) {
          try {
            await offlineProfileStore.clear()
          } catch (clearError) {
            console.warn(clearError)
          }
        }
        if (!isCurrent()) return null
        setUser(null)
        if (error?.code === 'workspace_access_removed') {
          setStartupDiagnosticCode(error.code)
          setStartupState(MOBILE_STARTUP_STATES.RECOVERABLE_ERROR)
        }
        setAuthError(String(error?.code || '').endsWith('_TIMEOUT')
          ? 'Your account details are taking too long to load. Check your connection and try again.'
          : error.message || 'Account details could not be loaded.')
        throw error
      }
    }

    if (cachedProfile && !coachLiveDenial) {
      const diagnosticPrefix = getMobileStartupDiagnosticPrefix(appRole)
      void withStartupTimeout(
        refreshProfile,
        DEFAULT_MOBILE_STARTUP_TIMEOUT_MS,
        `${diagnosticPrefix}_PROFILE_REFRESH_TIMEOUT`,
      ).catch((error) => {
        if (isCurrent() && error?.code === 'workspace_access_removed') {
          setStartupDiagnosticCode(error.code)
          setStartupState(MOBILE_STARTUP_STATES.RECOVERABLE_ERROR)
        }
        if (error?.code !== `${diagnosticPrefix}_PROFILE_REFRESH_TIMEOUT`) console.warn(error)
      }).finally(() => { if (isCurrent()) setIsProfileLoading(false) })
      return cachedProfile
    }

    try {
      return await refreshProfile()
    } finally {
      if (isCurrent()) setIsProfileLoading(false)
    }
  }, [appRole, observeStartup, offlineProfileStore])

  const refreshCoachBranding = useCallback(async () => {
    const pending = pendingCoachBrandingRef.current
    if (!pending?.isCurrent() || currentUserRef.current !== pending.profile) return
    pendingCoachBrandingRef.current = null
    try {
      const profile = await withStartupTimeout(pending.load, DEFAULT_MOBILE_STARTUP_TIMEOUT_MS, 'COACH_BRANDING_TIMEOUT')
      if (!pending.isCurrent() || currentUserRef.current !== pending.profile || profile === pending.profile) return
      setUser(profile)
      if (offlineProfileStore?.write) void offlineProfileStore.write(profile).catch(console.warn)
    } catch {
      // Coach remains ready if the optional display request fails.
    }
  }, [offlineProfileStore])

  useEffect(() => {
    if (!user?.isOfflineProfile || !session?.user) return undefined
    let running = false
    const retry = async () => {
      if (running || AppState.currentState !== 'active') return
      running = true
      try { await loadProfile(session, { deferCoachBranding: true }) } catch { /* Existing recovery UI handles confirmed access failures. */ }
      finally { running = false }
    }
    const timer = setInterval(() => void retry(), 15000)
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void retry() })
    return () => { clearInterval(timer); subscription.remove() }
  }, [loadProfile, session, user?.isOfflineProfile])

  useEffect(() => {
    let isMounted = true
    let authEventGeneration = 0
    let profileTimer = null

    async function bootstrap() {
      const bootstrapGeneration = authEventGeneration
      const isBootstrapCurrent = () => isMounted && !requiresSignInRef.current && bootstrapGeneration === authEventGeneration
      setAuthError('')
      setStartupDiagnosticCode('')

      const config = getMobileRuntimeConfig(appRole)
      const result = await runMobileStartup({
        appRole,
        clearInvalidSession: async () => {
          if (!isBootstrapCurrent()) return
          await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
          await clearMobileSessionStorage()
          setUser(null)
        },
        config: {
          ...config,
          isUsable: isSupabaseConfigured && !mobileSessionStorageError,
        },
        getBiometricEnabled: () => getBiometricEnabled(appRole),
        getSession: () => observeStartup('session', () => supabase.auth.getSession()),
        getSavedSession: () => observeStartup('savedSession', readSavedMobileSession),
        loadProfile: (nextSession) => isBootstrapCurrent() ? loadProfile(nextSession, { deferCoachBranding: true }) : null,
        onLock: (locked) => {
          if (isBootstrapCurrent()) setIsLocked(locked)
        },
        onSession: (nextSession) => {
          if (isBootstrapCurrent()) {
            sessionUserIdRef.current = nextSession?.user?.id || ''
            setSession(nextSession)
          }
        },
        onTransition: (nextState) => {
          if (isBootstrapCurrent()) setStartupState(nextState)
        },
        prepare: () => prepareStartup?.(config),
        resolvingProfileState: appRole === 'coach'
          ? MOBILE_STARTUP_STATES.RESOLVING_STAFF_CONTEXT
          : MOBILE_STARTUP_STATES.RESTORING_SESSION,
      })

      if (!isBootstrapCurrent()) return
      setStartupState(result.state)
      setStartupDiagnosticCode(result.diagnosticCode || '')
      if (result.state === MOBILE_STARTUP_STATES.RECOVERABLE_ERROR) {
        const message = !isSupabaseConfigured
          ? mobileConfigError || 'This app build is missing its connection setup.'
          : mobileSessionStorageError
            ? 'Secure session storage could not be prepared.'
            : result.diagnosticCode?.includes('_PROFILE_')
              ? 'Your account details could not be loaded. Try again or sign in again.'
              : result.diagnosticCode?.includes('_BIOMETRIC_')
                ? 'Your device unlock setting could not be read. Try again or sign in again.'
                : 'Your saved sign-in could not be restored. Try again or sign in again.'
        setAuthError(message)
      }
    }

    void bootstrap()

    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      // Recovery only opens the login screen. Do not let an old refresh or
      // sign-out event reopen access or delete saved work while signing in.
      if (requiresSignInRef.current) return
      if (event === 'INITIAL_SESSION') {
        return
      }

      if (!nextSession?.user) {
        if (!['SIGNED_OUT', 'USER_DELETED'].includes(event)) return
        authEventGeneration += 1
        clearTimeout(profileTimer)
        sessionUserIdRef.current = ''
        profileGenerationRef.current += 1
        void offlineProfileStore?.clear?.().catch(console.warn)
        mobileResourceCache.clear()
        setSession(null)
        setUser(null)
        setIsLocked(false)
        setStartupState(MOBILE_STARTUP_STATES.READY_SIGNED_OUT)
        return
      }

      const sameAccount = sessionUserIdRef.current === nextSession.user.id
      sessionUserIdRef.current = nextSession.user.id
      setSession(nextSession)
      // Token renewal must not unmount the app or restart all screen requests.
      if (sameAccount && !currentUserRef.current?.isOfflineProfile && (event === 'TOKEN_REFRESHED' || (event === 'SIGNED_IN' && currentUserRef.current?.id === nextSession.user.id))) return

      const eventGeneration = ++authEventGeneration
      clearTimeout(profileTimer)
      if (!sameAccount) { profileGenerationRef.current += 1; setUser(null) }
      const hasProfile = sameAccount && currentUserRef.current?.id === nextSession.user.id
      if (!hasProfile) setStartupState(appRole === 'coach'
        ? MOBILE_STARTUP_STATES.RESOLVING_STAFF_CONTEXT
        : MOBILE_STARTUP_STATES.RESTORING_SESSION)
      // Leave the auth callback before making calls that acquire its session lock.
      profileTimer = setTimeout(() => {
        if (!isMounted || requiresSignInRef.current || eventGeneration !== authEventGeneration) return
        void withStartupTimeout(async () => {
          // A session event can supersede bootstrap after an update reload.
          // Apply the saved device lock before this path can open the account.
          if (!hasProfile) {
            const biometricEnabled = await withStartupTimeout(() => getBiometricEnabled(appRole),
              DEFAULT_MOBILE_STARTUP_TIMEOUT_MS, `${getMobileStartupDiagnosticPrefix(appRole)}_BIOMETRIC_READ_TIMEOUT`)
            if (!isMounted || requiresSignInRef.current || eventGeneration !== authEventGeneration) return
            setIsLocked(Boolean(biometricEnabled))
          }
          return loadProfile(nextSession, { deferCoachBranding: !hasProfile || Boolean(currentUserRef.current?.isOfflineProfile) })
        }, DEFAULT_MOBILE_STARTUP_TIMEOUT_MS + 3000,
          `${getMobileStartupDiagnosticPrefix(appRole)}_PROFILE_LOAD_TIMEOUT`).then(() => {
          if (isMounted && !requiresSignInRef.current && eventGeneration === authEventGeneration) setStartupState(MOBILE_STARTUP_STATES.READY_SIGNED_IN)
        }).catch((error) => {
          if (!isMounted || requiresSignInRef.current || eventGeneration !== authEventGeneration) return
          profileGenerationRef.current += 1
          setIsProfileLoading(false)
          setStartupDiagnosticCode(error?.code || `${getMobileStartupDiagnosticPrefix(appRole)}_PROFILE_LOAD_FAILED`)
          setStartupState(MOBILE_STARTUP_STATES.RECOVERABLE_ERROR)
        })
      }, 0)
    })

    return () => {
      isMounted = false
      authEventGeneration += 1
      clearTimeout(profileTimer)
      profileGenerationRef.current += 1
      data.subscription.unsubscribe()
    }
  }, [appRole, bootstrapAttempt, loadProfile, observeStartup, offlineProfileStore, prepareStartup])

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'background') {
        return
      }

      void getBiometricEnabled(appRole).then((biometricEnabled) => {
        if (biometricEnabled && session?.user) {
          setIsLocked(true)
        }
      }).catch((error) => {
        console.error(error)
      })
    })

    return () => {
      subscription.remove()
    }
  }, [appRole, session?.user])

  const finishSignIn = useCallback(() => {
    setAuthError('')
    if (requiresSignInRef.current) {
      requiresSignInRef.current = false
      if (AppState.currentState === 'active') supabase.auth.startAutoRefresh()
      setStartupState(MOBILE_STARTUP_STATES.BOOTING)
      setBootstrapAttempt((attempt) => attempt + 1)
    }
  }, [])

  const signIn = useCallback(async (email, password) => {
    setAuthError('')
    setIsLocked(false)
    const { error } = await withStartupTimeout(() => supabase.auth.signInWithPassword({
      email: String(email || '').trim(),
      password,
    }), MOBILE_PASSWORD_REQUEST_TIMEOUT_MS + DEFAULT_MOBILE_STARTUP_TIMEOUT_MS, 'LOGIN_CONNECTION_TIMEOUT').catch((error) => {
      const message = getMobileConnectionErrorMessage(error)
      const failure = message ? new Error(message) : error
      setAuthError(failure.message || 'Login failed.')
      throw failure
    })

    if (error) {
      setAuthError(getMobileConnectionErrorMessage(error) || error.message || 'Login failed.')
      throw error
    }
    finishSignIn()
  }, [finishSignIn])

  const returnToSignIn = useCallback(() => {
    requiresSignInRef.current = true
    profileGenerationRef.current += 1
    sessionUserIdRef.current = ''
    currentUserRef.current = null
    mobileResourceCache.clear()
    setSession(null)
    setUser(null)
    setIsLocked(false)
    setIsProfileLoading(false)
    setAuthError('')
    setStartupDiagnosticCode('')
    setStartupState(MOBILE_STARTUP_STATES.READY_SIGNED_OUT)
  }, [])

  const retryStartup = useCallback(() => {
    if (requiresSignInRef.current) {
      returnToSignIn()
      return
    }
    setStartupState(MOBILE_STARTUP_STATES.BOOTING)
    setBootstrapAttempt((attempt) => attempt + 1)
  }, [returnToSignIn])

  const resetLocalAppData = useCallback(async () => {
    profileGenerationRef.current += 1
    mobileResourceCache.clear()
    setStartupState(MOBILE_STARTUP_STATES.BOOTING)
    setStartupDiagnosticCode('')
    setAuthError('')
    setIsLocked(false)
    setUser(null)

    try {
      await withStartupTimeout(async () => {
        await stopLiveMatchFollowsForSignOut(appRole)
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
        await clearMobileSessionStorage()
        if (offlineProfileStore?.clear) await offlineProfileStore.clear()
        await onResetLocalData?.()
        await disableBiometricsForApp(appRole)
      })

      setSession(null)
      setStartupState(MOBILE_STARTUP_STATES.READY_SIGNED_OUT)
    } catch (error) {
      setAuthError('Saved app information could not be reset safely.')
      setStartupDiagnosticCode(error?.code || `${getMobileStartupDiagnosticPrefix(appRole)}_LOCAL_RESET_FAILED`)
      setStartupState(MOBILE_STARTUP_STATES.RECOVERABLE_ERROR)
    }
  }, [appRole, offlineProfileStore, onResetLocalData])

  const signOut = useCallback(async () => {
    try {
      await stopLiveMatchFollowsForSignOut(appRole)
    } catch (error) {
      setAuthError('Live match updates could not be stopped. Check your connection and try logging out again.')
      throw error
    }
    profileGenerationRef.current += 1
    mobileResourceCache.clear()
    setIsLocked(false)
    setUser(null)

    try {
      const accessToken = await getAccessToken()
      const config = getMobileRuntimeConfig(appRole)

      if (accessToken && config.apiBaseUrl && onBeforeSignOut) {
        await onBeforeSignOut({
          accessToken,
          apiBaseUrl: config.apiBaseUrl,
        })
      }
      if (!preserveNativePushOnSignOut && accessToken && config.apiBaseUrl) {
        await revokeNativePushDevice({
          accessToken,
          apiBaseUrl: config.apiBaseUrl,
          appRole,
        })
      }
    } catch (error) {
      console.warn(error)
    }

    try {
      await disableBiometricsForApp(appRole)
    } catch (error) {
      console.warn(error)
    }

    if (offlineProfileStore?.clear) {
      try {
        await offlineProfileStore.clear()
      } catch (error) {
        console.warn(error)
      }
    }

    let signOutError = null

    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      signOutError = error
    } finally {
      try {
        await clearMobileSessionStorage()
      } finally {
        setSession(null)
        setUser(null)
      }
    }

    if (signOutError) {
      setAuthError(signOutError.message || 'Sign out failed.')
      throw signOutError
    }
  }, [appRole, offlineProfileStore, onBeforeSignOut, preserveNativePushOnSignOut])

  const requestPasswordReset = useCallback(async (email) => {
    setAuthError('')

    const normalizedEmail = String(email || '').trim().toLowerCase()
    const config = getMobileRuntimeConfig(appRole)

    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      const error = new Error('Enter the email address linked to your account.')
      setAuthError(error.message)
      throw error
    }

    if (!config.apiBaseUrl) {
      const error = new Error('Password recovery is temporarily unavailable. Please try again.')
      setAuthError(error.message)
      throw error
    }

    try {
      const response = await fetch(`${config.apiBaseUrl}/.netlify/functions/send-password-reset`, {
        body: JSON.stringify({ email: normalizedEmail, appRole: config.appRole, appOnly: true }),
        headers: {
          'Content-Type': 'application/json',
          Origin: config.apiBaseUrl,
        },
        method: 'POST',
      })
      const payload = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(payload?.message || 'Password recovery could not be started. Please try again.')
      }

      setRecoveryEmail(normalizedEmail)
      return payload?.message || 'If that account exists, password recovery instructions will be sent.'
    } catch (error) {
      const message = error?.message || 'Password recovery could not be started. Please try again.'
      setAuthError(message)
      throw new Error(message)
    }
  }, [appRole])

  const unlockWithBiometrics = useCallback(async () => {
    setAuthError('')
    await authenticateWithBiometrics(appRole)
    setIsLocked(false)
  }, [appRole])

  const refreshUserProfile = useCallback(async (nextAuthUser = null) => {
    const currentSession = session
    if (!currentSession?.user) return null
    return loadProfile({
      ...currentSession,
      user: nextAuthUser || currentSession.user,
    })
  }, [loadProfile, session])

  const replaceCurrentUserProfile = useCallback(async (nextProfile) => {
    if (!nextProfile?.id || nextProfile.id !== sessionUserIdRef.current || nextProfile.id !== currentUserRef.current?.id) {
      throw new Error('The signed-in account changed. Sign in again to refresh your access.')
    }
    // A confirmed access change must invalidate older profile reads before they
    // can put revoked authority back into the UI or encrypted offline profile.
    profileGenerationRef.current += 1
    mobileResourceCache.clear()
    currentUserRef.current = nextProfile
    setUser(nextProfile)
    setIsProfileLoading(false)
    setAuthError('')
    try {
      await offlineProfileStore?.write?.(nextProfile)
    } catch (error) {
      if (sessionUserIdRef.current !== nextProfile.id || currentUserRef.current?.id !== nextProfile.id) throw error
      await offlineProfileStore?.clear?.()
      throw error
    }
    return nextProfile
  }, [offlineProfileStore])

  const value = useMemo(() => ({
    appRole,
    authError,
    isLoading: [
      MOBILE_STARTUP_STATES.BOOTING,
      MOBILE_STARTUP_STATES.RESTORING_SESSION,
      MOBILE_STARTUP_STATES.RESOLVING_STAFF_CONTEXT,
    ].includes(startupState),
    isLocked,
    isProfileLoading,
    refreshCoachBranding,
    refreshUserProfile,
    replaceCurrentUserProfile,
    requestPasswordReset,
    resetLocalAppData,
    returnToSignIn,
    retryStartup,
    session,
    finishSignIn,
    signIn,
    signOut,
    startupDiagnosticCode,
    startupState,
    unlockWithBiometrics,
    user,
  }), [
    appRole,
    authError,
    isLocked,
    isProfileLoading,
    refreshCoachBranding,
    refreshUserProfile,
    replaceCurrentUserProfile,
    requestPasswordReset,
    resetLocalAppData,
    returnToSignIn,
    retryStartup,
    session,
    finishSignIn,
    signIn,
    signOut,
    startupDiagnosticCode,
    startupState,
    unlockWithBiometrics,
    user,
  ])

  return createElement(AuthContext.Provider, { value }, recoveryEmail ? createElement(MobilePasswordRecovery, {
    appRole, email: recoveryEmail, onResend: requestPasswordReset,
    onComplete: () => setRecoveryEmail(''),
    onCancel: async () => { await signOut(); setRecoveryEmail('') },
  }) : children)
}

export function useMobileAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useMobileAuth must be used inside AuthProvider.')
  }

  return context
}
