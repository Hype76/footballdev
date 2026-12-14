import { createContext, createElement, useContext, useEffect, useRef, useState } from 'react'
import { DEMO_ROLE_STORAGE_KEY, getDemoRole, isDemoEmail, isDemoUser } from './demo.js'
import { supabase } from './supabase-client.js'
import { loadTeamBrandingDisplay } from './team-branding-display.js'
import {
  areUsersEquivalent,
  claimStripeCheckoutForProfile,
} from './auth-session-utils.js'
import {
  isAdultPlayerUser,
  isClubAdmin,
  isParentPortalUser,
  isSuperAdmin,
} from './auth-permissions.js'
import { isParentPortalHost } from './app-origins.js'
import { normalizePlanKey, PLAN_KEYS } from './plans.js'
import { assertPasswordPolicy } from './password-policy.js'
import { requestFreshCoachSignup } from './fresh-coach-signup.js'
import { clearLoginAccessIntent, readLoginAccessIntent, rememberLoginAccessIntent } from './login-access-intent.js'
import { isParentInvitationRoute, resolveAccessModeForRoute } from './parent-auth-intent.js'
import { STAFF_SWITCH_PENDING_STORAGE_KEY } from './workspace-routes.js'
import { parentDisplayName } from './parent-display-name.js'
import { recordAnalyticsEvent, recordSuccessfulLoginAnalytics } from './domain/platform-analytics.js'
import { getWorkspaceScope } from './workspace-scope.js'
import { useMatchdayPolicy } from './use-matchday-policy.js'

export {
  canAssignRole,
  canArchiveFormationBoard,
  canCreateEvaluation,
  canCreateFormationBoard,
  canDeletePlayer,
  canEditEvaluation,
  canEditFormationBoard,
  canManageClubLogo,
  canManageClubSettings,
  canManageEmailQueue,
  canManageFeedbackForms,
  canManageFormFields,
  canManageMatchDay,
  canManageParentEmailTemplates,
  canManageParentLinks,
  canManagePolls,
  canManageResourceLibrary,
  canManageTeamAppearance,
  canManageTeamSettings,
  canManageUsers,
  canShareEvaluation,
  canUseClubStaffChat,
  canUseDataTransfer,
  canUseFormationBoards,
  canUseResourceLibrary,
  canUseStaffChat,
  canViewActivityLog,
  canViewBilling,
  canViewEndSeasonStats,
  canViewEvaluation,
  canViewPlatformFeedback,
  getRoleLabel,
  getWorkspaceHomeCopy,
  hasTeamWorkflowContext,
  isClubAdmin,
  isDemoAccount,
  isAdultPlayerUser,
  isSuperAdmin,
  isParentPortalUser,
  isTesterAccessExpired,
  needsTeamWorkflowContext,
} from './auth-permissions.js'

const AuthContext = createContext(null)
const AUTH_ACCESS_BROWSER_FIXTURES_ENABLED = import.meta.env.VITE_AUTH_ACCESS_BROWSER_FIXTURES === 'true'
let authDataModulePromise = null
let teamDataModulePromise = null
const SELECTED_CLUB_STORAGE_KEY = 'selected-club-id'
const SELECTED_TEAM_STORAGE_KEY = 'selected-team-id'
const SELECTED_ACCESS_MODE_STORAGE_KEY = 'selected-access-mode'
const SELECTED_ACCESS_MODE_EXPLICIT_KEY = 'selected-access-mode-explicit'
const PLATFORM_ADMIN_ACCESS_OPTION = {
  id: 'platform_admin',
  label: 'Platform Admin',
  meta: 'Open platform administration tools',
}

function applyContextualTeamRole(profile, team) {
  if (!profile || !team) {
    return profile
  }

  const role = String(team.assignmentRole ?? '').trim()
  const roleLabel = String(team.assignmentRoleLabel ?? '').trim()
  const roleRank = Number(team.assignmentRoleRank ?? 0)

  const contextualProfile = {
    ...profile,
    activeTeamAssignmentId: team.assignmentId || '',
    activeTeamAssignmentRole: role,
    activeTeamAssignmentRoleLabel: roleLabel,
    activeTeamAssignmentRoleRank: roleRank,
  }

  if (isClubAdmin(profile)) {
    return contextualProfile
  }

  if (!role || !roleLabel || roleRank <= 0) {
    return contextualProfile
  }

  const workspaceScope = getWorkspaceScope(profile)

  if (workspaceScope.supported && profile.isWorkspaceOwner && role === workspaceScope.ownerRole.key) {
    return {
      ...contextualProfile,
      role: workspaceScope.ownerRole.key,
      roleLabel: workspaceScope.ownerRole.label,
      roleRank: workspaceScope.ownerRole.rank,
    }
  }

  return {
    ...contextualProfile,
    role,
    roleLabel,
    roleRank,
  }
}
const PARENT_ACCESS_OPTION = {
  id: 'parent',
  label: 'Parent',
  meta: 'Open linked player access only',
}

function loadAuthDataModule() {
  if (!authDataModulePromise) {
    authDataModulePromise = import('./domain/auth-helpers.js')
  }

  return authDataModulePromise
}

function loadTeamDataModule() {
  if (!teamDataModulePromise) {
    teamDataModulePromise = import('./domain/teams.js')
  }

  return teamDataModulePromise
}

function buildAccessModeOptions(options = [], hasPlatformAdminAccess = false) {
  const normalizedOptions = (options ?? [])
    .map((option) => ({
      id: String(option?.id ?? '').trim(),
      label: String(option?.label ?? '').trim(),
      meta: String(option?.meta ?? '').trim(),
    }))
    .filter((option) => option.id)

  const withoutTeamAlias = hasPlatformAdminAccess
    ? normalizedOptions.filter((option) => option.id !== 'team' && option.id !== 'platform_admin')
    : normalizedOptions

  const nextOptions = hasPlatformAdminAccess
    ? [PLATFORM_ADMIN_ACCESS_OPTION, ...withoutTeamAlias]
    : withoutTeamAlias

  if (!nextOptions.some((option) => option.id === 'parent') && normalizedOptions.some((option) => option.id === 'parent')) {
    nextOptions.push(PARENT_ACCESS_OPTION)
  }

  return nextOptions
}

function FixtureAuthProviderLoader({ children }) {
  const [FixtureAuthProvider, setFixtureAuthProvider] = useState(null)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let isMounted = true

    import('./auth-access-browser-fixtures.js')
      .then((module) => {
        if (isMounted) {
          setFixtureAuthProvider(() => module.FixtureAuthProvider)
        }
      })
      .catch((error) => {
        console.error(error)
        if (isMounted) {
          setLoadError('Browser auth fixtures could not be loaded.')
        }
      })

    return () => {
      isMounted = false
    }
  }, [])

  if (loadError) {
    return createElement(AuthContext.Provider, {
      value: {
        session: null,
        authUser: null,
        user: null,
        clubOptions: [],
        accessModeOptions: [],
        teamOptions: [],
        hasPlatformAdminAccess: false,
        isLoading: false,
        isProfileLoading: false,
        authError: loadError,
      },
    }, children)
  }

  if (!FixtureAuthProvider) {
    return createElement(AuthContext.Provider, {
      value: {
        session: null,
        authUser: null,
        user: null,
        clubOptions: [],
        accessModeOptions: [],
        teamOptions: [],
        hasPlatformAdminAccess: false,
        isLoading: true,
        isProfileLoading: false,
        authError: '',
      },
    }, children)
  }

  return createElement(FixtureAuthProvider, { AuthContext }, children)
}

export async function verifyCurrentUserPassword(email, password) {
  const normalizedEmail = String(email ?? '').trim()
  const normalizedPassword = String(password ?? '')

  if (!normalizedEmail || !normalizedPassword) {
    throw new Error('Enter your password to confirm this action.')
  }

  const { error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password: normalizedPassword,
  })

  if (error) {
    throw new Error('Password confirmation failed. Check your password and try again.')
  }

  return true
}

function createPublicSignInError(error) {
  if (String(error?.code ?? '').trim() === 'weak_password') {
    return Object.assign(new Error('This password must be reset before sign-in can continue.'), {
      code: 'weak_password',
    })
  }

  return Object.assign(new Error('Email or password not recognised.'), {
    code: 'invalid_credentials',
  })
}

export function AuthProvider({ children }) {
  if (AUTH_ACCESS_BROWSER_FIXTURES_ENABLED) {
    return createElement(FixtureAuthProviderLoader, null, children)
  }

  return createElement(RuntimeAuthProvider, null, children)
}

function RuntimeAuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [authUser, setAuthUser] = useState(null)
  const [user, setUser] = useState(null)
  const matchdayPolicy = useMatchdayPolicy(user)
  const [clubOptions, setClubOptions] = useState([])
  const [accessModeOptions, setAccessModeOptions] = useState([])
  const [teamOptions, setTeamOptions] = useState([])
  const [hasPlatformAdminAccess, setHasPlatformAdminAccess] = useState(false)
  const [accessRouteMismatch, setAccessRouteMismatch] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isProfileLoading, setIsProfileLoading] = useState(false)
  const [authError, setAuthError] = useState('')
  const [demoRoleKey, setDemoRoleKeyState] = useState(() => window.sessionStorage.getItem(DEMO_ROLE_STORAGE_KEY) || '')
  const userRef = useRef(null)
  const demoRoleKeyRef = useRef(demoRoleKey)
  const hasBootstrappedRef = useRef(false)
  const activeSyncIdRef = useRef(0)

  useEffect(() => {
    userRef.current = user
  }, [user])

  useEffect(() => {
    let active = true
    const actorId = user?.id, clubId = user?.clubId, teamId = user?.activeTeamId
    if (actorId && clubId && teamId) {
      loadTeamBrandingDisplay(supabase, { clubId, teamId }).then(context => {
        if (!active) return
        setUser(current => current?.id === actorId && current.clubId === clubId && current.activeTeamId === teamId
          ? { ...current, teamBrandingDisplay: context.teamBrandingDisplay || null } : current)
      }).catch(() => { /* Keep existing resource authority and fail closed display behaviour. */ })
    }
    return () => { active = false }
  }, [user?.id, user?.clubId, user?.activeTeamId])

  useEffect(() => {
    demoRoleKeyRef.current = demoRoleKey
  }, [demoRoleKey])

  const applyTeamSelection = async (profile) => {
    if (!profile || isSuperAdmin(profile)) {
      setTeamOptions([])
      return profile
    }

    const { getAssignedTeamsForUser, getTeams } = await loadTeamDataModule()
    const assignedTeams = isClubAdmin(profile) ? await getTeams(profile) : await getAssignedTeamsForUser(profile)

    if (isClubAdmin(profile)) {
      setTeamOptions(assignedTeams)

      const selectedTeamId = window.sessionStorage.getItem(SELECTED_TEAM_STORAGE_KEY) || ''
      const selectedTeam = assignedTeams.find((team) => String(team.id) === selectedTeamId)

      if (!selectedTeam) {
        window.sessionStorage.removeItem(SELECTED_TEAM_STORAGE_KEY)
        return {
          ...profile,
          activeTeamId: '',
          activeTeamName: '',
        }
      }

      return {
        ...profile,
        activeTeamId: selectedTeam.id,
        activeTeamName: selectedTeam.name,
        themeMode: profile.themeMode || '',
        themeButtonStyle: profile.themeButtonStyle || 'solid',
      }
    }

    if (assignedTeams.length <= 1) {
      const onlyTeam = assignedTeams[0]
      setTeamOptions([])

      if (!onlyTeam) {
        window.sessionStorage.removeItem(SELECTED_TEAM_STORAGE_KEY)
        return {
          ...profile,
          activeTeamId: '',
          activeTeamName: '',
        }
      }

      window.sessionStorage.setItem(SELECTED_TEAM_STORAGE_KEY, onlyTeam.id)
      return applyContextualTeamRole({
        ...profile,
        activeTeamId: onlyTeam.id,
        activeTeamName: onlyTeam.name,
        themeMode: profile.themeMode || '',
        themeButtonStyle: profile.themeButtonStyle || 'solid',
      }, onlyTeam)
    }

    const selectedTeamId = window.sessionStorage.getItem(SELECTED_TEAM_STORAGE_KEY) || ''
    const selectedTeam = assignedTeams.find((team) => String(team.id) === selectedTeamId)

    if (!selectedTeam) {
      setTeamOptions(assignedTeams)
      return {
        ...profile,
        activeTeamId: '',
        activeTeamName: '',
      }
    }

    setTeamOptions(assignedTeams)
    return applyContextualTeamRole({
      ...profile,
      activeTeamId: selectedTeam.id,
      activeTeamName: selectedTeam.name,
      themeMode: profile.themeMode || '',
      themeButtonStyle: profile.themeButtonStyle || 'solid',
    }, selectedTeam)
  }

  const applyDemoRolePreview = (profile, roleKey = demoRoleKeyRef.current) => {
    if (!profile || !isDemoUser(profile)) {
      return profile
    }

    const previewRole = getDemoRole(roleKey)

    if (!previewRole) {
      return {
        ...profile,
        isDemoAccount: true,
      }
    }

    return {
      ...profile,
      isDemoAccount: true,
      role: previewRole.role,
      roleLabel: previewRole.label,
      roleRank: previewRole.rank,
    }
  }

  const getAccessToken = async () => {
    const { data: sessionData } = await supabase.auth.getSession()
    return sessionData?.session?.access_token || ''
  }

  const refreshPlatformAdminAccess = async (sessionUser = authUser) => {
    if (isParentPortalHost()) {
      setHasPlatformAdminAccess(false)
      return false
    }

    if (isDemoEmail(sessionUser?.email)) {
      setHasPlatformAdminAccess(false)
      return false
    }

    const accessToken = await getAccessToken()

    if (!accessToken) {
      setHasPlatformAdminAccess(false)
      return false
    }

    try {
      const response = await fetch('/.netlify/functions/platform-admin-access', {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      })
      const result = await response.json().catch(() => ({}))
      const nextHasAccess = Boolean(response.ok && result.success !== false && result.hasPlatformAdminAccess)
      setHasPlatformAdminAccess(nextHasAccess)
      return nextHasAccess
    } catch (error) {
      console.error(error)
      setHasPlatformAdminAccess(false)
      return false
    }
  }

  const openPlatformAdminProfile = async () => {
    const accessToken = await getAccessToken()

    if (!accessToken) {
      throw new Error('Login again before opening platform admin.')
    }

    const response = await fetch('/.netlify/functions/platform-admin-access', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })
    const result = await response.json().catch(() => ({}))

    if (!response.ok || result.success === false || !result.user) {
      throw new Error(result.message || 'Platform admin access could not be opened.')
    }

    window.sessionStorage.removeItem(SELECTED_CLUB_STORAGE_KEY)
    window.sessionStorage.removeItem(SELECTED_TEAM_STORAGE_KEY)
    window.sessionStorage.setItem(SELECTED_ACCESS_MODE_STORAGE_KEY, 'platform_admin')
    window.sessionStorage.setItem(SELECTED_ACCESS_MODE_EXPLICIT_KEY, 'true')
    setClubOptions(result.user.clubOptions ?? [])
    setTeamOptions([])
    setHasPlatformAdminAccess(true)

    return result.user
  }

  useEffect(() => {
    let isMounted = true

    const finishBootstrap = () => {
      if (!isMounted || hasBootstrappedRef.current) {
        return
      }

      hasBootstrappedRef.current = true
      setIsLoading(false)
    }

    const applySignedOutState = () => {
      if (!isMounted) {
        return
      }

      activeSyncIdRef.current += 1
      setSession(null)
      setAuthUser(null)
      setUser(null)
      setClubOptions([])
      setAccessModeOptions([])
      setTeamOptions([])
      setHasPlatformAdminAccess(false)
      setAccessRouteMismatch(null)
      setIsProfileLoading(false)
      setAuthError('')
      window.sessionStorage.removeItem(SELECTED_CLUB_STORAGE_KEY)
      window.sessionStorage.removeItem(SELECTED_TEAM_STORAGE_KEY)
      window.sessionStorage.removeItem(SELECTED_ACCESS_MODE_STORAGE_KEY)
      window.sessionStorage.removeItem(SELECTED_ACCESS_MODE_EXPLICIT_KEY)
      window.sessionStorage.removeItem(STAFF_SWITCH_PENDING_STORAGE_KEY)
      window.sessionStorage.removeItem(DEMO_ROLE_STORAGE_KEY)
      setDemoRoleKeyState('')
      finishBootstrap()
    }

    const syncAuthenticatedSession = async (nextSession, options = {}) => {
      if (!isMounted || !nextSession?.user) {
        return
      }

      // Invitation screens resolve the account first. Loading its workspace here
      // could provision a club for a different account remembered on this device.
      if (window.location.pathname.replace(/\/+$/, '') === '/player-invite' || isParentInvitationRoute(window.location)) {
        activeSyncIdRef.current += 1
        const currentUserId = String(userRef.current?.id ?? '')
        if (currentUserId && currentUserId !== String(nextSession.user.id ?? '')) {
          setUser(null)
          setClubOptions([])
          setAccessModeOptions([])
          setTeamOptions([])
          setHasPlatformAdminAccess(false)
          setAccessRouteMismatch(null)
          window.sessionStorage.removeItem(SELECTED_CLUB_STORAGE_KEY)
          window.sessionStorage.removeItem(SELECTED_TEAM_STORAGE_KEY)
          window.sessionStorage.removeItem(SELECTED_ACCESS_MODE_STORAGE_KEY)
          window.sessionStorage.removeItem(SELECTED_ACCESS_MODE_EXPLICIT_KEY)
          clearLoginAccessIntent()
        }
        setSession(nextSession)
        setAuthUser(nextSession.user)
        setIsProfileLoading(false)
        finishBootstrap()
        return
      }

      const syncId = activeSyncIdRef.current + 1
      activeSyncIdRef.current = syncId
      const nextUserId = String(nextSession.user?.id ?? '')
      const currentUserId = String(userRef.current?.id ?? '')
      const isSameUser = Boolean(currentUserId) && Boolean(nextUserId) && currentUserId === nextUserId
      const shouldLoadProfile = !options.background || !isSameUser || !userRef.current

      try {
        setSession(nextSession)
        setAuthUser(nextSession.user)
        if (shouldLoadProfile) {
          setIsProfileLoading(true)
        }

        const { fetchUserProfile } = await loadAuthDataModule()
        const selectedClubId = window.sessionStorage.getItem(SELECTED_CLUB_STORAGE_KEY) || ''
        const storedSelectedAccessMode = window.sessionStorage.getItem(SELECTED_ACCESS_MODE_STORAGE_KEY) || ''
        const selectedAccessModeIsExplicit = window.sessionStorage.getItem(SELECTED_ACCESS_MODE_EXPLICIT_KEY) === 'true'
        const requireExistingStaffAccess = window.sessionStorage.getItem(STAFF_SWITCH_PENDING_STORAGE_KEY) === 'true'
        const loginAccessIntent = readLoginAccessIntent()
        const selectedAccessMode = resolveAccessModeForRoute({
          isParentHost: isParentPortalHost(),
          loginAccessIntent,
          pathname: window.location.pathname,
          selectedAccessMode: storedSelectedAccessMode,
        })
        if (selectedAccessMode !== storedSelectedAccessMode) {
          window.sessionStorage.setItem(SELECTED_ACCESS_MODE_STORAGE_KEY, selectedAccessMode)
        }
        const hasPlatformAccess = await refreshPlatformAdminAccess(nextSession.user)

        if (hasPlatformAccess && !['parent', 'player'].includes(selectedAccessMode) && (selectedAccessMode !== 'team' || !selectedAccessModeIsExplicit)) {
          const platformProfile = await openPlatformAdminProfile()

          if (!isMounted || activeSyncIdRef.current !== syncId) {
            return
          }

          setAccessModeOptions([])
          setUser(platformProfile)
          setAccessRouteMismatch(null)
          setIsProfileLoading(false)
          setAuthError('')
          return
        }

        const profile = await fetchUserProfile(nextSession.user, {
          selectedClubId,
          selectedAccessMode,
          loginAccessIntent,
          requireExistingStaffAccess,
        })

        if (requireExistingStaffAccess) {
          window.sessionStorage.removeItem(STAFF_SWITCH_PENDING_STORAGE_KEY)
        }

        if (!isMounted || activeSyncIdRef.current !== syncId) {
          return
        }

        if (profile?.requiresClubSelection) {
          setClubOptions(profile.clubOptions ?? [])
          setUser(null)
          setAccessRouteMismatch(null)
          setIsProfileLoading(false)
          setAuthError('')
          return
        }

        if (profile?.requiresAccessModeSelection) {
          setAccessModeOptions(buildAccessModeOptions(profile.accessModeOptions, hasPlatformAccess))
          setClubOptions([])
          setUser(null)
          setHasPlatformAdminAccess(hasPlatformAccess)
          setAccessRouteMismatch(null)
          setIsProfileLoading(false)
          setAuthError('')
          return
        }

        if (profile?.loginIntentMismatch) {
          setAccessRouteMismatch(profile)
          setAccessModeOptions([])
          setClubOptions([])
          setUser(null)
          setHasPlatformAdminAccess(hasPlatformAccess)
          setIsProfileLoading(false)
          setAuthError('')
          return
        }

        if (profile?.teamAccessUnavailable) {
          setAccessRouteMismatch(profile)
          setAccessModeOptions([])
          setClubOptions([])
          setUser(null)
          setHasPlatformAdminAccess(hasPlatformAccess)
          setIsProfileLoading(false)
          setAuthError('')
          return
        }

        if (profile?.parentAccessUnavailable) {
          setAccessModeOptions(buildAccessModeOptions(profile.accessModeOptions, hasPlatformAccess))
          setClubOptions([])
          setUser(null)
          setHasPlatformAdminAccess(hasPlatformAccess)
          setAccessRouteMismatch(profile)
          setIsProfileLoading(false)
          setAuthError('')
          return
        }

        if (profile?.adultPlayerAccessUnavailable) {
          setAccessModeOptions([])
          setClubOptions([])
          setTeamOptions([])
          setUser(null)
          setHasPlatformAdminAccess(false)
          setAccessRouteMismatch(profile)
          setIsProfileLoading(false)
          setAuthError('')
          return
        }

        if (hasPlatformAccess && isParentPortalUser(profile) && !selectedAccessMode) {
          setAccessModeOptions(buildAccessModeOptions([PARENT_ACCESS_OPTION], hasPlatformAccess))
          setClubOptions([])
          setUser(null)
          setHasPlatformAdminAccess(true)
          setAccessRouteMismatch(null)
          setIsProfileLoading(false)
          setAuthError('')
          return
        }

        if (isAdultPlayerUser(profile)) {
          window.sessionStorage.setItem(SELECTED_ACCESS_MODE_STORAGE_KEY, 'player')
          window.sessionStorage.setItem(SELECTED_ACCESS_MODE_EXPLICIT_KEY, 'true')
          window.sessionStorage.removeItem(SELECTED_CLUB_STORAGE_KEY)
          window.sessionStorage.removeItem(SELECTED_TEAM_STORAGE_KEY)
          setClubOptions([])
          setAccessModeOptions([])
          setTeamOptions([])
          setUser((currentUser) => areUsersEquivalent(currentUser, profile) ? currentUser : profile)
          setAccessRouteMismatch(null)
          setHasPlatformAdminAccess(false)
          setIsProfileLoading(false)
          setAuthError('')
          return
        }

        if (profile?.clubId) {
          window.sessionStorage.setItem(SELECTED_CLUB_STORAGE_KEY, profile.clubId)
        }

        const profileWithBilling = await claimStripeCheckoutForProfile(nextSession, profile)
        const profileWithTeam = await applyTeamSelection(profileWithBilling)
        const profileWithDemoPreview = applyDemoRolePreview(profileWithTeam)

        if (!isMounted || activeSyncIdRef.current !== syncId) {
          return
        }

        setClubOptions(profile.clubOptions ?? [])
        setAccessModeOptions(
          isParentPortalUser(profileWithDemoPreview)
            ? buildAccessModeOptions(profileWithDemoPreview.accessModeOptions, hasPlatformAccess)
            : [],
        )
        setUser((currentUser) =>
          areUsersEquivalent(currentUser, profileWithDemoPreview) ? currentUser : profileWithDemoPreview,
        )
        setAccessRouteMismatch(null)
        setHasPlatformAdminAccess(hasPlatformAccess)
        setIsProfileLoading(false)
        setAuthError('')
      } catch (error) {
        console.error(error)

        if (!isMounted || activeSyncIdRef.current !== syncId) {
          return
        }

        if (!(options.background && isSameUser)) {
          setUser(null)
          setClubOptions([])
        }
        setAccessRouteMismatch(null)
        setIsProfileLoading(false)
        setAuthError(error.message || 'Could not load user profile.')
      } finally {
        finishBootstrap()
      }
    }

    const bootstrapAuth = async () => {
      try {
        const { data, error } = await supabase.auth.getSession()

        if (error) {
          console.error(error)

          if (isMounted) {
            setAuthError(error.message || 'Could not restore your session.')
          }

          applySignedOutState()
          return
        }

        if (!data?.session?.user) {
          applySignedOutState()
          return
        }

        await syncAuthenticatedSession(data.session)
      } catch (error) {
        console.error(error)

        if (isMounted) {
          setAuthError(error.message || 'Could not restore your session.')
        }

        applySignedOutState()
      }
    }

    void bootstrapAuth()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'INITIAL_SESSION') {
        return
      }

      window.setTimeout(() => {
        if (!nextSession?.user) {
          applySignedOutState()
          return
        }

        const nextUserId = String(nextSession.user?.id ?? '')
        const currentUserId = String(userRef.current?.id ?? '')
        const isSameUser = Boolean(currentUserId) && Boolean(nextUserId) && currentUserId === nextUserId
        const isBackgroundEvent =
          // Supabase can emit SIGNED_IN again when a tab regains focus for the same user.
          event === 'TOKEN_REFRESHED' ||
          event === 'USER_UPDATED' ||
          (event === 'SIGNED_IN' && isSameUser)

        if (event === 'TOKEN_REFRESHED') {
          void recordAnalyticsEvent({
            accessToken: nextSession.access_token,
            eventName: 'auth.session_refresh',
            route: window.location.pathname,
          }).catch(() => {})
        }

        void syncAuthenticatedSession(nextSession, {
          background: isBackgroundEvent,
        })
      }, 0)
    })

    return () => {
      isMounted = false
      subscription.unsubscribe()
    }
  // Authentication bootstrap must run once. Functions it calls are scoped to this provider instance.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const signInWithPassword = async ({ email, password, preferredAccessMode = '' }) => {
    setAuthError('')
    const nextPreferredAccessMode = String(preferredAccessMode ?? '').trim()

    if (nextPreferredAccessMode) {
      if (!['team', 'parent', 'player', 'platform_admin'].includes(nextPreferredAccessMode)) {
        throw new Error('Choose Player, Parent, team, or platform admin access to continue.')
      }

      window.sessionStorage.setItem(SELECTED_ACCESS_MODE_STORAGE_KEY, nextPreferredAccessMode)
      window.sessionStorage.setItem(SELECTED_ACCESS_MODE_EXPLICIT_KEY, 'true')
      rememberLoginAccessIntent(nextPreferredAccessMode)
      window.sessionStorage.removeItem(SELECTED_CLUB_STORAGE_KEY)
      window.sessionStorage.removeItem(SELECTED_TEAM_STORAGE_KEY)
    } else {
      window.sessionStorage.removeItem(SELECTED_ACCESS_MODE_STORAGE_KEY)
      window.sessionStorage.removeItem(SELECTED_ACCESS_MODE_EXPLICIT_KEY)
      window.sessionStorage.removeItem(STAFF_SWITCH_PENDING_STORAGE_KEY)
      clearLoginAccessIntent()
      window.sessionStorage.removeItem(SELECTED_CLUB_STORAGE_KEY)
      window.sessionStorage.removeItem(SELECTED_TEAM_STORAGE_KEY)
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      console.error({ code: error.code || 'sign_in_failed' })
      clearLoginAccessIntent()
      window.sessionStorage.removeItem(SELECTED_ACCESS_MODE_STORAGE_KEY)
      window.sessionStorage.removeItem(SELECTED_ACCESS_MODE_EXPLICIT_KEY)
      window.sessionStorage.removeItem(SELECTED_CLUB_STORAGE_KEY)
      window.sessionStorage.removeItem(SELECTED_TEAM_STORAGE_KEY)
      const publicError = createPublicSignInError(error)
      setAuthError(publicError.message)
      throw publicError
    }

    void recordSuccessfulLoginAnalytics(data)
    return data
  }

  const selectClub = async (clubId) => {
    if (!authUser) {
      throw new Error('Login again before choosing a club.')
    }

    setAuthError('')
    setIsProfileLoading(true)

    try {
      const { selectUserClub } = await loadAuthDataModule()
      const profile = await selectUserClub(authUser, clubId)
      clearLoginAccessIntent()
      window.sessionStorage.setItem(SELECTED_ACCESS_MODE_STORAGE_KEY, 'team')
      window.sessionStorage.setItem(SELECTED_ACCESS_MODE_EXPLICIT_KEY, 'true')
      window.sessionStorage.setItem(SELECTED_CLUB_STORAGE_KEY, profile.clubId)
      window.sessionStorage.removeItem(SELECTED_TEAM_STORAGE_KEY)
      const profileWithTeam = await applyTeamSelection(profile)
      setClubOptions(profile.clubOptions ?? [])
      setUser(applyDemoRolePreview(profileWithTeam))
      setAccessRouteMismatch(null)
      setAuthError('')
      void recordAnalyticsEvent({
        accessToken: session?.access_token,
        eventName: 'workspace.switch',
        route: window.location.pathname,
        teamId: profileWithTeam?.activeTeamId,
        workspaceRole: profileWithTeam?.role,
      }).catch(() => {})
      return profileWithTeam
    } catch (error) {
      console.error(error)
      setAuthError(error.message || 'Could not switch club.')
      throw error
    } finally {
      setIsProfileLoading(false)
    }
  }

  const selectAccessMode = async (accessMode, options = {}) => {
    if (!authUser) {
      throw new Error('Login again before choosing access.')
    }

    const nextAccessMode = String(accessMode ?? '').trim()

    if (!['team', 'parent', 'player', 'platform_admin'].includes(nextAccessMode)) {
      throw new Error('Choose player, parent, team, or platform admin access to continue.')
    }

    setAuthError('')
    setIsProfileLoading(true)

    try {
      if (nextAccessMode === 'platform_admin') {
        clearLoginAccessIntent()
        const platformProfile = await openPlatformAdminProfile()
        setAccessModeOptions([])
        setUser(platformProfile)
        setAccessRouteMismatch(null)
        setAuthError('')
        return
      }

      const { fetchUserProfile } = await loadAuthDataModule()
      const isParentToStaffSwitch = nextAccessMode === 'team'
        && (isParentPortalUser(userRef.current) || accessRouteMismatch?.parentAccessUnavailable)
      const selectedClubId = window.sessionStorage.getItem(SELECTED_CLUB_STORAGE_KEY) || ''
      const profile = await fetchUserProfile(authUser, {
        selectedClubId,
        selectedAccessMode: nextAccessMode,
        requireExistingStaffAccess: isParentToStaffSwitch,
      })

      if (profile?.teamAccessUnavailable) {
        throw new Error('Coach access is no longer active. Ask a club admin to review this account.')
      }

      if (options.deferCommit === true) {
        return profile
      }

      clearLoginAccessIntent()
      window.sessionStorage.setItem(SELECTED_ACCESS_MODE_STORAGE_KEY, nextAccessMode)
      window.sessionStorage.setItem(SELECTED_ACCESS_MODE_EXPLICIT_KEY, 'true')

      if (profile?.requiresClubSelection) {
        setClubOptions(profile.clubOptions ?? [])
        setAccessModeOptions([])
        setUser(null)
        setAccessRouteMismatch(null)
        setAuthError('')
        return
      }

      if (nextAccessMode !== 'parent' && !isParentToStaffSwitch) {
        window.sessionStorage.removeItem(SELECTED_CLUB_STORAGE_KEY)
        window.sessionStorage.removeItem(SELECTED_TEAM_STORAGE_KEY)
      }

      const profileWithTeam = ['parent_portal', 'adult_player'].includes(profile?.role)
        ? profile
        : await applyTeamSelection(profile)

      if (options.redirectTo) {
        window.location.assign(options.redirectTo)
        return profileWithTeam
      }

      setAccessModeOptions(
        nextAccessMode === 'parent'
          ? buildAccessModeOptions(profileWithTeam?.accessModeOptions, hasPlatformAdminAccess)
          : [],
      )
      setClubOptions(profile.clubOptions ?? [])
      setUser(applyDemoRolePreview(profileWithTeam))
      setAccessRouteMismatch(null)
      setAuthError('')
      void recordAnalyticsEvent({
        accessToken: session?.access_token,
        eventName: 'workspace.switch',
        route: window.location.pathname,
        teamId: profileWithTeam?.activeTeamId,
        workspaceRole: profileWithTeam?.role,
      }).catch(() => {})
      return profileWithTeam
    } catch (error) {
      console.error(error)
      setAuthError(error.message || 'Could not open this access.')
      throw error
    } finally {
      setIsProfileLoading(false)
    }
  }

  const selectTeam = async (teamId) => {
    if (!teamId && isClubAdmin(userRef.current)) {
      window.sessionStorage.removeItem(SELECTED_TEAM_STORAGE_KEY)
      setUser((current) => {
        if (!current) {
          return current
        }

        return {
          ...current,
          activeTeamId: '',
          activeTeamName: '',
        }
      })
      return
    }

    let selectedTeam = teamOptions.find((team) => String(team.id) === String(teamId))

    if (!selectedTeam && userRef.current) {
      const { getAssignedTeamsForUser, getTeams } = await loadTeamDataModule()
      const nextTeamOptions = isClubAdmin(userRef.current)
        ? await getTeams(userRef.current)
        : await getAssignedTeamsForUser(userRef.current)
      setTeamOptions(nextTeamOptions)
      selectedTeam = nextTeamOptions.find((team) => String(team.id) === String(teamId))
    }

    if (!selectedTeam) {
      throw new Error('This team is not linked to your account.')
    }

    window.sessionStorage.setItem(SELECTED_TEAM_STORAGE_KEY, selectedTeam.id)
    setUser((current) => {
      if (!current) {
        return current
      }

      return applyContextualTeamRole({
        ...current,
        activeTeamId: selectedTeam.id,
        activeTeamName: selectedTeam.name,
        themeMode: current.themeMode || '',
        themeButtonStyle: current.themeButtonStyle || 'solid',
      }, selectedTeam)
    })
    void recordAnalyticsEvent({
      accessToken: session?.access_token,
      eventName: 'team.switch',
      route: window.location.pathname,
      teamId: selectedTeam.id,
      workspaceRole: selectedTeam.assignmentRole || userRef.current?.role,
    }).catch(() => {})
  }

  const selectPlatformAdmin = async () => {
    setAuthError('')
    setIsProfileLoading(true)

    try {
      const platformProfile = await openPlatformAdminProfile()
      setAccessModeOptions([])
      setUser(platformProfile)
    } catch (error) {
      console.error(error)
      setAuthError(error.message || 'Platform admin access could not be opened.')
      throw error
    } finally {
      setIsProfileLoading(false)
    }
  }

  const setDemoRolePreview = (roleKey) => {
    const nextRoleKey = String(roleKey ?? '')

    if (nextRoleKey) {
      window.sessionStorage.setItem(DEMO_ROLE_STORAGE_KEY, nextRoleKey)
    } else {
      window.sessionStorage.removeItem(DEMO_ROLE_STORAGE_KEY)
    }

    setDemoRoleKeyState(nextRoleKey)
    demoRoleKeyRef.current = nextRoleKey
    setUser((currentUser) => applyDemoRolePreview(currentUser, nextRoleKey))
  }

  const refreshTeamSelection = async () => {
    const currentUser = userRef.current

    if (!currentUser) {
      return
    }

    const profileWithTeam = await applyTeamSelection(currentUser)
    setUser(applyDemoRolePreview(profileWithTeam))
  }

  const signUpWithClub = async ({ email, password, clubName, accessCode = '', planKey = PLAN_KEYS.matchday, clubSignup = null }) => {
    setAuthError('')
    const testSignupWithoutPayment = String(import.meta.env.VITE_PAYMENTS_DISABLED ?? '').trim().toLowerCase() === 'true'
    const normalizedEmail = String(email ?? '').trim()
    assertPasswordPolicy(password)
    const normalizedClubName = String(clubName ?? '').trim()
    const signupDisplayName = normalizedEmail.split('@')[0]?.replace(/[._-]+/g, ' ').trim() || ''
    const normalizedPlanKey = normalizePlanKey(planKey) || PLAN_KEYS.matchday

    if (testSignupWithoutPayment) {
      const prepareResponse = await fetch('/.netlify/functions/prepare-staging-test-signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: normalizedEmail,
          password,
          clubName: normalizedClubName,
          accessCode: String(accessCode ?? '').trim(),
          planKey: normalizedPlanKey,
        }),
      })
      const prepareResult = await prepareResponse.json().catch(() => ({}))

      if (!prepareResponse.ok || prepareResult.success === false) {
        const prepareError = new Error(prepareResult.message || 'Staging test signup could not be prepared.')
        console.error(prepareError)
        setAuthError(prepareError.message)
        throw prepareError
      }

      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      })

      if (signInError) {
        console.error({ code: signInError.code || 'sign_in_failed' })
        const publicError = createPublicSignInError(signInError)
        setAuthError(publicError.message)
        throw publicError
      }

      if (!signInData?.session || !signInData?.user) {
        const sessionError = new Error('Login session was not created.')
        console.error(sessionError)
        setAuthError(sessionError.message)
        throw sessionError
      }

      void recordSuccessfulLoginAnalytics(signInData)
      const { createClubAndManagerProfile } = await loadAuthDataModule()
      const profile = await createClubAndManagerProfile({
        authUser: signInData.user,
        clubName: normalizedClubName,
        accessCode,
        planKey: normalizedPlanKey,
        forceNewClub: true,
      })

      setSession(signInData.session)
      setAuthUser(signInData.user)
      setUser(profile)
      void refreshPlatformAdminAccess(signInData.user)
      if (profile?.clubId) {
        window.sessionStorage.setItem(SELECTED_CLUB_STORAGE_KEY, profile.clubId)
      }
      setClubOptions([])
      setTeamOptions([])
      setIsProfileLoading(false)
      setAuthError('')

      return {
        needsEmailVerification: false,
        user: profile,
        message: prepareResult.message || 'Access is ready. Continue into your workspace.',
      }
    }

    const emailRedirectTo = `${window.location.origin.replace(/\/$/, '')}${clubSignup ? '/club-signup' : '/welcome/coach'}`
    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        emailRedirectTo,
        data: {
          username: signupDisplayName,
          account_type: 'coach',
          name: signupDisplayName,
          display_name: signupDisplayName,
          club_name: normalizedClubName,
          signup_plan_key: normalizedPlanKey === PLAN_KEYS.matchday ? PLAN_KEYS.matchday : undefined,
          ...(clubSignup ? { club_signup_intent: clubSignup } : {}),
          tester_access_code: String(accessCode ?? '').trim().toUpperCase(),
          test_signup_plan_key: testSignupWithoutPayment ? normalizedPlanKey : undefined,
        },
      },
    })

    if (error) {
      console.error(error)
      setAuthError(error.message || 'Sign up failed.')
      throw error
    }

    if (!data.user) {
      const signupError = new Error('Account creation did not return a user.')
      console.error(signupError)
      setAuthError(signupError.message)
      throw signupError
    }

    if (!data.session && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      const freshSignupRequestId = await requestFreshCoachSignup({ email: normalizedEmail, name: signupDisplayName, teamName: normalizedClubName })
      return { needsEmailVerification: true, freshSignupRequestId, freshSignupName: signupDisplayName }
    }

    if (!data.session) {
      if (testSignupWithoutPayment && normalizedClubName) {
        try {
          const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
            email: normalizedEmail,
            password,
          })

          if (signInError) {
            throw signInError
          }

          if (!signInData?.session || !signInData?.user) {
            throw new Error('Login session was not created.')
          }

          void recordSuccessfulLoginAnalytics(signInData)
          const { createClubAndManagerProfile } = await loadAuthDataModule()
          const profile = await createClubAndManagerProfile({
            authUser: signInData.user,
            clubName: normalizedClubName,
            accessCode,
            planKey: normalizedPlanKey,
            forceNewClub: true,
          })

          setSession(signInData.session)
          setAuthUser(signInData.user)
          setUser(profile)
          void refreshPlatformAdminAccess()
          if (profile?.clubId) {
            window.sessionStorage.setItem(SELECTED_CLUB_STORAGE_KEY, profile.clubId)
          }
          setClubOptions([])
          setTeamOptions([])
          setIsProfileLoading(false)
          setAuthError('')

          return {
            needsEmailVerification: false,
            user: profile,
          }
        } catch (signInError) {
          console.error(signInError)
        }
      }

      setSession(null)
      setAuthUser(null)
      setUser(null)
      setClubOptions([])
      setTeamOptions([])
      setIsProfileLoading(false)
      setAuthError('')

      return {
        needsEmailVerification: true,
        email: data.user.email || email,
      }
    }

    try {
      const { createClubAndManagerProfile, fetchUserProfile } = await loadAuthDataModule()
      const profile = normalizedClubName
        ? await createClubAndManagerProfile({
          authUser: data.user,
          clubName: normalizedClubName,
          accessCode,
          planKey: normalizedPlanKey,
          forceNewClub: testSignupWithoutPayment,
        })
        : await fetchUserProfile(data.user)

      setSession(data.session ?? null)
      setAuthUser(data.user)
      const profileWithBilling = await claimStripeCheckoutForProfile(data.session, profile)
      setUser(profileWithBilling)
      void refreshPlatformAdminAccess()
      if (profileWithBilling?.clubId) {
        window.sessionStorage.setItem(SELECTED_CLUB_STORAGE_KEY, profileWithBilling.clubId)
      }
      setClubOptions([])
      setIsProfileLoading(false)
      setAuthError('')

      return {
        needsEmailVerification: false,
        user: profileWithBilling,
      }
    } catch (profileError) {
      console.error(profileError)
      setAuthError(profileError.message || 'Could not create your workspace.')
      throw profileError
    }
  }

  const signUpParentAccount = async ({ email, password, displayName, inviteToken = '' }) => {
    setAuthError('')
    const normalizedEmail = String(email ?? '').trim()
    const normalizedInviteToken = String(inviteToken ?? '').trim()
    const response = await fetch('/.netlify/functions/create-parent-account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: normalizedEmail,
        password,
        displayName: parentDisplayName(displayName),
        inviteToken: normalizedInviteToken,
      }),
    })
    const result = await response.json().catch(() => ({}))

    if (!response.ok || result.success === false) {
      const error = new Error(result.message || 'Account could not be created.')
      console.error(error)
      setAuthError(error.message)
      throw error
    }

    // Creating an invitation account sends an email. Only a successful sign-in
    // or confirmation should replace the account already using this browser.
    return {
      existingAccount: result.existingAccount === true,
      needsEmailVerification: result.existingAccount !== true,
      email: result.email || normalizedEmail,
    }
  }

  const signOut = async () => {
    const signingOutUser = userRef.current
    await recordAnalyticsEvent({
      accessToken: session?.access_token,
      eventName: 'auth.logout',
      route: window.location.pathname,
    }).catch(() => {})
    const { error } = await supabase.auth.signOut({ scope: 'local' })

    if (error) {
      console.error(error)
      setAuthError(error.message || 'Sign out failed.')
      throw error
    }

    try {
      const [{ clearOfflineDraftsForUser }, { clearPrivateEvaluationDraftsForUser }] = await Promise.all([
        import('./offline-drafts.js'),
        import('./evaluation-drafts.js'),
      ])
      clearOfflineDraftsForUser(signingOutUser)
      clearPrivateEvaluationDraftsForUser(signingOutUser)
    } catch (draftCleanupError) {
      console.error('Protected browser drafts could not be cleared after sign out', draftCleanupError)
    }
  }

  const resetPassword = async (email, appRole) => {
    const normalizedEmail = String(email ?? '').trim()

    if (!normalizedEmail) {
      throw new Error('Enter your email address first.')
    }

    setAuthError('')

    const response = await fetch('/.netlify/functions/send-password-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: normalizedEmail,
        ...(appRole === 'parent' || appRole === 'coach' ? { appRole } : {}),
      }),
    })

    const result = await response.json().catch(() => ({}))

    if (!response.ok || result.success === false) {
      const message = result.message || 'Password reset failed.'
      console.error(result)
      setAuthError(message)
      throw new Error(message)
    }
  }

  const updateCurrentClubDetails = (clubDetails) => {
    setUser((current) => {
      if (!current) {
        return current
      }

      return {
        ...current,
        clubName: String(clubDetails.name ?? current.clubName ?? '').trim(),
        team: String(clubDetails.name ?? current.team ?? '').trim(),
        clubLogoUrl: String(clubDetails.logoUrl ?? current.clubLogoUrl ?? '').trim(),
        clubContactEmail: String(clubDetails.contactEmail ?? current.clubContactEmail ?? '').trim(),
        clubContactPhone: String(clubDetails.contactPhone ?? current.clubContactPhone ?? '').trim(),
        themeAccent: String(clubDetails.themeAccent ?? current.themeAccent ?? '').trim(),
        themeButtonStyle: String(clubDetails.themeButtonStyle ?? current.themeButtonStyle ?? 'solid').trim(),
        planKey: normalizePlanKey(clubDetails.planKey ?? current.planKey, { mapMissingToFree: true }),
        subscriptionTeamCapacity: clubDetails.subscriptionTeamCapacity ?? current.subscriptionTeamCapacity ?? null,
        planStatus: String(clubDetails.planStatus ?? current.planStatus ?? 'active').trim(),
        isPlanComped: Boolean(clubDetails.isPlanComped ?? current.isPlanComped ?? false),
        stripeCustomerId: String(clubDetails.stripeCustomerId ?? current.stripeCustomerId ?? '').trim(),
        stripeSubscriptionId: String(clubDetails.stripeSubscriptionId ?? current.stripeSubscriptionId ?? '').trim(),
        stripePriceId: String(clubDetails.stripePriceId ?? current.stripePriceId ?? '').trim(),
        currentPeriodEnd: clubDetails.currentPeriodEnd ?? current.currentPeriodEnd ?? '',
        planUpdatedAt: clubDetails.planUpdatedAt ?? current.planUpdatedAt ?? '',
        requireApproval: Boolean(clubDetails.requireApproval ?? current.requireApproval ?? true),
      }
    })
  }

  const updateCurrentUserDetails = (profile, { invalidateProfileSync = false, expectedAuthUserId = '' } = {}) => {
    const expectedId = String(expectedAuthUserId || '')
    const currentId = String(userRef.current?.authUserId || userRef.current?.id || '')
    if (expectedId && currentId !== expectedId) return false
    if (invalidateProfileSync) {
      activeSyncIdRef.current += 1
      setIsProfileLoading(false)
    }
    setUser((current) => {
      if (expectedId && String(current?.authUserId || current?.id || '') !== expectedId) return current
      const next = current ? { ...current, ...profile } : profile
      userRef.current = next
      return next
    })
    return true
  }

  const value = {
    session,
    authUser,
    user: user ? { ...user, matchdayPolicy } : user,
    clubOptions: user ? clubOptions : clubOptions.filter((option) => option.authUserId === session?.user?.id),
    accessModeOptions,
    accessRouteMismatch,
    teamOptions,
    hasPlatformAdminAccess,
    isLoading,
    isProfileLoading,
    authError,
    signInWithPassword,
    signUpWithClub,
    signUpParentAccount,
    selectClub,
    selectAccessMode,
    selectTeam,
    selectPlatformAdmin,
    refreshTeamSelection,
    resetPassword,
    signOut,
    updateCurrentClubDetails,
    updateCurrentUserDetails,
    demoRoleKey,
    setDemoRolePreview,
  }

  return createElement(AuthContext.Provider, { value }, children)
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }

  return context
}
