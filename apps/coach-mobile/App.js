import { createCoachContextAuthority, watchCoachConnection } from './src/coachContextAuthorityCore'
import { MobileSwitch as Switch } from '../mobile-core/src/MobileSwitch.js'
import { ClubFeatureWave } from '../mobile-core/src/ClubFeatureWave.js'
import { DeviceThemeChoices } from '../mobile-core/src/DeviceThemeChoices'
import { resolveDeviceThemeMode } from '../mobile-core/src/deviceThemeCore'
import { MobileSignupScreen } from '../mobile-core/src/MobileSignupScreen'
import { CoachTeamBrandingSetup } from './src/CoachTeamBrandingSetup'
import { CoachUpgradeAction } from './src/CoachUpgradeAction'
import { CoachClubPromotionScreen } from './src/CoachClubPromotionScreen'
import { isCoachBrandingReturn } from '../../src/lib/team-branding-onboarding.js'
import { isCoachResourceReturn } from '../../src/lib/coach-resource-upload-handoff.js'
import { CoachTeamAdministration } from './src/CoachTeamAdministration'
import { readCoachTeamAdministration, readCoachTeamCoaches } from '../mobile-core/src/coachTeamAdministration'
import { getWorkspaceScope } from '../../src/lib/workspace-scope.js'
import 'react-native-url-polyfill/auto'
import { sanitizeCoachChatOfflineValue } from '../mobile-core/src/coachPhase31ECore'
import { loadMobileClubKits } from '../mobile-core/src/mobileKitCache'
import { loadCoachNotificationHistory } from './src/coachNotificationCache'
import { formatFixtureDateTime } from '../../src/lib/calendar-datetime-integrity.js'
import { formatParentProductDateTime } from '../mobile-core/src/parentDateTimeCore.js'
import { CoachNotificationHistoryScreen } from './src/CoachNotificationHistoryScreen'
import { createCoachScrollBounds } from './src/coachScrollBounds'
import { CoachKeyboardFocusContext } from './src/CoachKeyboardFocusContext'
import { createCoachKeyboardViewport } from './src/coachKeyboardViewportCore'
import { BrandLoader } from '../mobile-core/src/BrandLoader'
import { MobileActivityProvider } from '../mobile-core/src/MobileActivityContext'
import { MobileFailureNotice } from '../mobile-core/src/MobileFailureNotice'
import { MobileHeaderActivity, MobileLoadingStatus } from '../mobile-core/src/MobileHeaderActivity'
import { IconMenu, IconSettings, SettingsSection } from '../mobile-core/src/IconSettings'
import { NotificationCategorySettings } from '../mobile-core/src/NotificationCategorySettings'
import { supabase as coachSupabase } from '../mobile-core/src/supabase'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import * as Application from 'expo-application'
import Constants from 'expo-constants'
import * as Notifications from 'expo-notifications'
import { StatusBar } from 'expo-status-bar'
import { Component, createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PartnersBanner, PartnersScreen } from '../mobile-core/src/PartnersScreen'
import { TutorialMenu } from '../mobile-core/src/TutorialMenu'
import { coachTutorialRole } from '../../src/lib/tutorials'
import {
  Alert,
  AppState,
  BackHandler,
  Image,
  InteractionManager,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  ToastAndroid,
  View,
  useColorScheme,
} from 'react-native'
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { AuthProvider, useMobileAuth } from '../mobile-core/src/auth'
import {
  getCoachAppBadgeCount,
  readMobileAppBadgeEnabled,
  syncMobileAppBadge,
  writeMobileAppBadgeEnabled,
} from '../mobile-core/src/appBadge'
import { useCoachAppBadge } from '../mobile-core/src/useCoachAppBadge'
import { useQuickActionVisibility } from './src/useQuickActionVisibility'
import { applyCoachContext, createCoachContextTransition, resolveCoachStaffContext } from '../mobile-core/src/coachContextCore'
import { canStartCoachNotificationRegistration, getCoachNotificationStatusLabel, getCoachPushSetupFailureMessage, preserveCoachNotificationRegistration, resolveCoachNotificationOpen, shouldRestoreCoachNotificationRegistration } from '../mobile-core/src/coachNotificationsCore'
import { getMobileRuntimeConfig } from '../mobile-core/src/config'
import { invalidateMobileResource, mobileResourceCache, mobileResourceKey, peekMobileResource, readMobileResource } from '../mobile-core/src/mobileResourceCache'
import { getCoachPlayerList } from '../mobile-core/src/coachPlayersData'
import { getCoachHomeChatSummary, getCoachDevelopmentSummary, getCoachInvitesAndAvailability } from '../mobile-core/src/coachPhase31EData'
import { mergeUnfinishedDevelopmentDrafts } from '../mobile-core/src/developmentOfflineCore'
import { useMobileDeviceControls } from '../mobile-core/src/deviceControls'
import { useLiveActivityStartSubscriptions } from '../mobile-core/src/useLiveActivityStartSubscriptions'
import { getScopedTeamBranding } from '../../src/lib/team-branding-display.js'
import { getMobileNotificationIndicator, MOBILE_SETTING_LOAD_STATES, preserveMobileNotificationState } from '../mobile-core/src/deviceSettingsCore'
import { UserFeedbackScreen } from '../mobile-core/src/UserFeedbackScreen'
import { FeedbackReplyInbox } from '../mobile-core/src/FeedbackReplyInbox'
import { getCoachRouteIconKey, getMobileIconName } from '../mobile-core/src/mobileIconSystem'
import { getCoachPhase31GAttentionSnapshot, getCoachPhase31GPrimaryHomeSnapshot, mergeCoachPhase31GHomeSnapshots } from '../mobile-core/src/coachPhase31GData'
import { withMobileAsyncTimeout } from '../mobile-core/src/http'
import { buildCoachChatSummary, countPendingCoachAvailability, preserveCoachAvailabilitySummary, preserveCoachChatSummary, preserveCoachDevelopmentSummary, updateCoachHomeSourceState } from '../mobile-core/src/coachPhase31GCore'
import { MOBILE_STARTUP_STATES } from '../mobile-core/src/startupStateCore'
import { useMobileAutomaticUpdates } from '../mobile-core/src/updates'
import { MobileUpdateNotice } from '../mobile-core/src/MobileUpdateNotice'
import { AccessScreen, LoadingScreen, LockedScreen, MobileLoginScreen } from '../mobile-core/src/ui'
import {
  getCoachBackPressAction,
  getCoachBottomNavigationPadding,
  getCoachNavigationModel,
  getCoachRouteState,
  resolveCoachRoute,
} from './src/coachNavigationCore'
import { isMatchdayPlan, isMobileRouteAllowed } from '../mobile-core/src/matchdayPolicyCore'
import { loadMatchdayPlanConfig } from '../mobile-core/src/matchdayPlanData'
import {
  quoteSubscription,
} from '../../src/lib/subscription-pricing'
import { createMatchInvitesTheme, createCoachTheme, DEFAULT_COACH_THEME, resolveCoachBranding } from './src/coachThemeCore'
import {
  clearCoachAllLocalState,
  readCoachContextMarker,
  peekCoachThemeMode,
  readCoachThemeMode,
  writeCoachContextMarker,
  writeCoachThemeMode,
} from './src/localState'
import { prepareCoachMobileStartup } from './src/startup'
import { CoachUpdates, UpdatesEntry, useCoachUpdates } from './src/CoachUpdates'
import { CoachQuickMatch } from './src/CoachQuickMatch'
import { createCoachQuickMatch } from '../mobile-core/src/coachQuickMatchData'
import { coachQuickMatchStorage, countPendingQuickMatchActions } from './src/offline'
import { CoachCalendarScreen, CoachPlayersScreen, CoachSessionsScreen } from './src/CoachOperationalScreens'
import { CoachFormationScreen } from './src/CoachFormationScreen'
import { CoachFormationWorkspace } from './src/CoachFormationWorkspace'
import { CoachMatchDayScreen } from './src/CoachMatchDayScreen'
import { CoachPhase31EScreen } from './src/CoachPhase31EScreens'
import { CoachQuickActions } from './src/CoachQuickActions'
import { getCoachFriendlyError } from './src/coachFriendlyErrors'
import { getCoachQuickActions } from './src/coachQuickActionsCore'
import { allowVerifiedCoachWorkspace, coachOfflineProfileStore, coachRecoveryNotice, countPendingCoachMatchDayActions, createCoachSavedPage, inspectCoachOfflineState, isCoachWorkspaceDenied, markCoachWorkspaceDenied, peekCoachHomeOfflineView, peekCoachWorkspaceDenied, readCoachHomeOfflineView, readCoachStartupHome, saveCoachOfflineResources, saveCoachStartupHome } from './src/offline'
import { useCoachMatchDayBackgroundSync } from './src/useCoachMatchDayBackgroundSync'
import { useCoachDevelopmentSync } from './src/useCoachDevelopmentSync'
import { CoachOfflineReadiness } from './src/CoachOfflineReadiness'
import { useCoachSavedBadge } from './src/useCoachSavedBadge'
import { useCoachAccountPreparationStatus } from './src/useCoachAccountPreparationStatus'
import { coachAccountOfflineLabel } from './src/coachAccountOfflinePreparation'
import { CoachTeamKitSettings } from './src/CoachTeamKitSettings'
import { TeamLeagueLinkRow, TeamLeagueLinkSettings } from '../mobile-core/src/TeamLeagueLink'
import { NotificationSetupReminder } from '../mobile-core/src/NotificationSetupReminder'
import { coachTeamLeagueScope, teamLeagueScopeKey } from '../../src/lib/team-league-link.js'
import { useCoachOfflinePreparation } from './src/useCoachOfflinePreparation'
import { CoachSpeedDiagnostics } from './src/CoachSpeedDiagnostics'
import { CoachStartupReveal } from './src/CoachStartupReveal'
import { observeCoachStartupPhase, recordCoachPerformanceSample, recordCoachStartupScreen } from './src/coachPerformanceDiagnostics'
import { coachTimingClock, createCoachHomeTrace, createCoachTabTiming } from './src/coachPerformanceDiagnosticsCore'
import { countPendingCoachDevelopmentDrafts, readCoachDevelopmentDrafts } from './src/offline'
import { subscribeDevelopmentSync } from './src/coachDevelopmentSync'
import {
  canChooseTrainingAttendanceVisibility,
  getTrainingAttendanceVisibility,
  setTrainingAttendanceVisibility,
} from '../../src/lib/training-attendance-visibility.js'
import {
  addCoachPushTokenListener,
  enableCoachNotifications,
  initializeCoachNotifications,
  loadCoachNotificationState,
  updateCoachNotificationPreference,
} from './src/notifications'

const config = getMobileRuntimeConfig('coach')
const HOME_REFRESH_MIN_INTERVAL_MS = 3 * 60 * 1000
const defaultThemeContext = createCoachThemeContext(DEFAULT_COACH_THEME)
const CoachThemeContext = createContext(defaultThemeContext)

function useCoachTheme() {
  return useContext(CoachThemeContext)
}

function normalizeText(value) {
  return String(value ?? '').trim()
}

function formatDateTime(value, fallback = 'To be confirmed') {
  return formatParentProductDateTime(value, { fallback, weekday: 'short' })
}

function LoginScreen() {
  const [creatingAccount, setCreatingAccount] = useState(false)
  const { authError, requestPasswordReset, signIn } = useMobileAuth()
  const handleSignIn = useCallback(async (email, password) => {
    try {
      await signIn(email, password)
    } catch {
      // AuthProvider owns the user-facing error.
    }
  }, [signIn])

  if (creatingAccount) return <MobileSignupScreen appRole="coach" logoSource={require('./assets/football-player-logo.png')} onBack={() => setCreatingAccount(false)} />
  return (
    <MobileLoginScreen
      appRole="coach"
      authError={authError}
      onCreateAccount={() => setCreatingAccount(true)}
      copy={'Sign in with your Football Player account or create a free Match Day account.'}
      emailPlaceholder="coach@example.com"
      kicker="Football Player Coach"
      logoSource={require('./assets/football-player-logo.png')}
      meta={'Restricted club access. Already invited by a club? Open your invitation email to join.'}
      requestPasswordReset={requestPasswordReset}
      signIn={handleSignIn}
      title="Your team. Your match day."
    />
  )
}

function CoachHome({ onStartupReady, startupVisible }) {
  const { authError, isProfileLoading, refreshCoachBranding, refreshUserProfile, signOut, user } = useMobileAuth()
  const verifyingSavedProfile = Boolean(user?.isOfflineProfile && isProfileLoading)
  const requestSignOut = () => void signOut().catch(() => {
    Alert.alert('Could not log out', 'Live match updates could not be stopped. Check your connection and try again.')
  })
  const signOutWithPendingCheck = async () => {
    let count
    try { count = (await countPendingCoachMatchDayActions(user.id)) + (await countPendingCoachDevelopmentDrafts(user.id)) + (await countPendingQuickMatchActions(user.id)) }
    catch { count = null }
    if (count === 0) return requestSignOut()
    Alert.alert('Saved work on this phone', count === null
      ? 'Saved actions could not be checked. Signing out clears this device. Keep signed in if you have actions waiting to sync.'
      : `${count} saved items are waiting to sync. Signing out will remove them from this device.`, [
      { text: 'Keep signed in', style: 'cancel' },
      { text: 'Sign out and discard', style: 'destructive', onPress: requestSignOut },
    ])
  }
  const safeAreaInsets = useSafeAreaInsets()
  const lastNotificationResponse = Notifications.useLastNotificationResponse()
  const [activeRoute, setActiveRoute] = useState('home')
  const [appBadgeEnabled, setAppBadgeEnabled] = useState(true)
  const quickActionVisibility = useQuickActionVisibility()
  const [chatNotificationTarget, setChatNotificationTarget] = useState(null)
  const [contextReady, setContextReady] = useState(false)
  const [contextAuthorityOffline, setContextAuthorityOffline] = useState(false)
  const [checkedLiveWorkspace, setCheckedLiveWorkspace] = useState(null)
  const [startupAuthorityPending, setStartupAuthorityPending] = useState(false)
  const [pendingCoachLink, setPendingCoachLink] = useState(null)
  const [readyAuthorityGeneration, setReadyAuthorityGeneration] = useState(0)
  const [connectionCheck, setConnectionCheck] = useState(null)
  const contextAuthorityReadyRef = useRef(false)
  const authorityUserIdRef = useRef(user?.id)
  authorityUserIdRef.current = user?.id
  const authorityRequestRef = useRef(0)
  const contextAuthority = useMemo(() => createCoachContextAuthority(clubId => coachSupabase.rpc('activate_own_club_membership', { target_club_id: clubId })), [])
  const [contextOwnerUserId, setContextOwnerUserId] = useState('')
  const [themePreference, setThemePreference] = useState(peekCoachThemeMode)
  const systemTheme = useColorScheme()
  const displayTheme = resolveDeviceThemeMode(themePreference, systemTheme)
  const [homeState, setHomeState] = useState({ activePolls: 0, developmentRecords: 0, error: '', loading: true, matches: [], nextCalendar: null, pendingAvailability: 0, savedAt: '', sessions: [], stale: false, summary: null, unreadChat: 0, unreadCommunication: 0 })
  const homeStateRef = useRef(homeState)
  const homeDeniedScopeRef = useRef(false)
  homeStateRef.current = homeState
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [homeSectionRetries, setHomeSectionRetries] = useState({})
  const lastCoachInteraction = useRef(0)
  const markCoachInteraction = useCallback(() => { lastCoachInteraction.current = Date.now() }, [])
  const [lastUpdatedAt, setLastUpdatedAt] = useState('')
  const [matchDayTarget, setMatchDayTarget] = useState(null)
  const [calendarTarget, setCalendarTarget] = useState(null)
  const [quickEvent, setQuickEvent] = useState(null)
  const [moreRoute, setMoreRoute] = useState('')
  const [notice, setNotice] = useState('')
  const lastBackAtRef = useRef(0)
  const [notificationState, setNotificationState] = useState(null)
  const [notificationStateStatus, setNotificationStateStatus] = useState(MOBILE_SETTING_LOAD_STATES.LOADING)
  const [notificationSettingsFocusRequest, setNotificationSettingsFocusRequest] = useState(null)
  const [quickActionRequest, setQuickActionRequest] = useState(null)
  const [isRegisteringPush, setIsRegisteringPush] = useState(false)
  const [selectedContextId, setSelectedContextId] = useState('')
  const [isSwitchingContext, setIsSwitchingContext] = useState(false)
  const contextResolution = useMemo(() => resolveCoachStaffContext({ profile: user }), [user])
  const activeContext = contextResolution.contexts.find(context => context.id === selectedContextId) || null
  useLiveActivityStartSubscriptions('coach', (contextResolution.contexts || [])
    .filter(context => context.teamId && context.clubId)
    .map(context => ({ type: 'team', id: context.teamId, teamId: context.teamId,
      clubId: context.clubId,
      logoUrl: getScopedTeamBranding(context)?.logoUrl || '' })), user?.isOfflineProfile ? '' : user?.id)
  const [matchdayPlanConfig, setMatchdayPlanConfig] = useState(null)
  const contentScrollRef = useRef(null)
  const [contentScrollable, setContentScrollable] = useState(true)
  const [tabVisit, setTabVisit] = useState(null)
  const tabTracker = useMemo(() => createCoachTabTiming({ record: recordCoachPerformanceSample }), [])
  const scrollPageKey = `${user?.id || ''}:${activeContext?.id || ''}:${activeRoute}:${moreRoute}`
  const currentTabTiming = tabVisit?.key === scrollPageKey ? tabVisit.timing : null
  useEffect(() => { if (tabVisit && !currentTabTiming) tabVisit.timing.leave() }, [currentTabTiming, tabVisit])
  useEffect(() => {
    if (!currentTabTiming) return undefined
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') currentTabTiming.leave()
    })
    return () => { subscription.remove(); currentTabTiming.leave() }
  }, [currentTabTiming])
  const scrollBounds = useMemo(() => ({ ...createCoachScrollBounds((options) => contentScrollRef.current?.scrollTo(options), undefined, setContentScrollable), pageKey: scrollPageKey }), [scrollPageKey])
  const [keyboardVisible, setKeyboardVisible] = useState(Boolean(Keyboard.isVisible?.()))
  const keyboardViewport = useMemo(() => createCoachKeyboardViewport({
    keyboard: Keyboard, platform: Platform.OS, scrollRef: contentScrollRef,
    getFocusedInput: () => scrollBounds.isActive()
      ? (TextInput.State.currentlyFocusedInput?.() || TextInput.State.currentlyFocusedField?.()) : null,
    onVisibilityChange: setKeyboardVisible,
    requestFrame: callback => requestAnimationFrame(callback), cancelFrame: frame => cancelAnimationFrame(frame),
  }), [scrollBounds])
  useLayoutEffect(() => { keyboardViewport.start(); return () => keyboardViewport.dispose() }, [keyboardViewport])
  const pendingScrollRestoreRef = useRef(null)
  const contentOriginRef = useRef(0)
  useLayoutEffect(() => { scrollBounds.activate(); return () => scrollBounds.dispose() }, [scrollBounds])
  const appStateRef = useRef(AppState.currentState)
  const lastHomeRefreshAtRef = useRef(0)
  useEffect(() => {
    if (activeRoute !== 'home' || !currentTabTiming || homeState.loading) return
    if (homeState.timingOutcome && homeState.timingOutcome !== tabVisit.homeBaseline) {
      currentTabTiming.data(homeState.timingOutcome.status)
    } else if (homeState.hasSnapshot) {
      currentTabTiming.data(user?.isOfflineProfile || Date.now() - lastHomeRefreshAtRef.current < HOME_REFRESH_MIN_INTERVAL_MS ? 'cached' : 'saved')
    }
  }, [activeRoute, currentTabTiming, homeState.hasSnapshot, homeState.loading, homeState.timingOutcome, tabVisit, user?.isOfflineProfile])
  const requestIdRef = useRef(0)
  const homePrimaryRequestRef = useRef(null)
  const homeTraceRef = useRef(null)
  const chatRefreshIdRef = useRef(0)
  const availabilityRefreshIdRef = useRef(0)
  const developmentRefreshIdRef = useRef(0)
  const developmentSummaryDirtyRef = useRef(false)
  const previousHomeRouteRef = useRef('home')
  const bootstrappedAuthorityRef = useRef('')
  const notificationResponseIdRef = useRef('')
  const notificationResponseInFlightRef = useRef('')
  const notificationRegistrationRef = useRef({ contextId: '', inFlight: false, lastRegistrationAt: 0 })
  const notificationStateRef = useRef(null)
  const latestBadgeCountRef = useRef(0)
  const formationReturnRef = useRef({ activeRoute: 'home', moreRoute: '' })

  const selectedMobileUser = useMemo(
    () => activeContext && user ? { ...applyCoachContext(user, activeContext), isOfflineProfile: Boolean(user.isOfflineProfile || contextAuthorityOffline || startupAuthorityPending), waitForCoachAuthority: () => contextAuthority.waitForRead(user.id, activeContext.id), getCoachAuthorityGeneration: () => contextAuthority.getGeneration(), matchdayPolicy: matchdayPlanConfig } : null,
    [activeContext, contextAuthority, contextAuthorityOffline, matchdayPlanConfig, startupAuthorityPending, user],
  )
  const navigation = useMemo(() => getCoachNavigationModel(activeContext, matchdayPlanConfig), [activeContext, matchdayPlanConfig])
  const quickActions = useMemo(() => getCoachQuickActions(activeContext, matchdayPlanConfig), [activeContext, matchdayPlanConfig])
  const contextOwnedByCurrentUser = Boolean(user?.id && contextReady && contextOwnerUserId === user.id && activeContext)
  const quickWorkspace = useMemo(() => contextOwnedByCurrentUser && selectedMobileUser && navigation.more.some(route => route.key === 'quick-match')
    ? createCoachQuickMatch(selectedMobileUser, coachQuickMatchStorage(selectedMobileUser, activeContext)) : null,
  [contextOwnedByCurrentUser, selectedMobileUser, navigation, activeContext])
  useEffect(() => {
    if (!quickWorkspace) return undefined
    quickWorkspace.start()
    const resume = AppState.addEventListener('change', state => { if (state === 'active') quickWorkspace.resume() })
    const interval = setInterval(() => { if (AppState.currentState === 'active') quickWorkspace.resume() }, 15000)
    return () => { clearInterval(interval); resume.remove(); quickWorkspace.stop() }
  }, [quickWorkspace])
  const updates = useCoachUpdates(user?.id, activeRoute === 'more' && moreRoute === 'whats-new')
  const isMatchInvitesRoute = activeRoute === 'more' && moreRoute === 'invites'
  const themeModel = useMemo(
    () => {
      const themedContext = activeContext ? { ...activeContext, matchdayPolicy: matchdayPlanConfig } : activeContext
      return isMatchInvitesRoute ? createMatchInvitesTheme(themedContext, displayTheme) : createCoachTheme({ context: themedContext, mode: displayTheme })
    },
    [activeContext, displayTheme, isMatchInvitesRoute, matchdayPlanConfig],
  )
  const themeContext = useMemo(() => createCoachThemeContext(themeModel), [themeModel])
  const { palette, styles } = themeContext
  const hasMatchdayPlanContext = isMatchdayPlan(activeContext)
  useEffect(() => {
    let cancelled = false
    if (!hasMatchdayPlanContext) {
      setMatchdayPlanConfig(null)
      return undefined
    }
    void loadMatchdayPlanConfig().then((config) => {
      if (!cancelled) setMatchdayPlanConfig(config)
    }).catch(() => {
      if (!cancelled) setMatchdayPlanConfig(null)
    })
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || cancelled) return
      void loadMatchdayPlanConfig().then((config) => { if (!cancelled) setMatchdayPlanConfig(config) }).catch(() => {})
    })
    return () => { cancelled = true; subscription.remove() }
  }, [hasMatchdayPlanContext])
  useEffect(() => {
    if (activeRoute !== 'home' && !resolveCoachRoute(activeRoute === 'more' ? moreRoute || 'more' : activeRoute, activeContext, matchdayPlanConfig)) {
      setActiveRoute('home')
      setMoreRoute('')
    }
  }, [activeContext, activeRoute, matchdayPlanConfig, moreRoute])
  useCoachMatchDayBackgroundSync({ user: selectedMobileUser, contexts: contextResolution.contexts, enabled: contextOwnedByCurrentUser && !selectedMobileUser?.isOfflineProfile && activeRoute !== 'matchday' })
  useCoachDevelopmentSync({ user: selectedMobileUser, contexts: contextResolution.contexts, enabled: contextOwnedByCurrentUser && !selectedMobileUser?.isOfflineProfile })
  const handleChatNotificationTargetHandled = useCallback(() => setChatNotificationTarget(null), [])
  const handleMatchDayTargetHandled = useCallback((requestId) => {
    setMatchDayTarget(current => current?.requestId === requestId ? null : current)
  }, [])

  const scrollContentToTop = useCallback(() => {
    if (!scrollBounds.isActive()) return
    if (pendingScrollRestoreRef.current !== null) cancelAnimationFrame(pendingScrollRestoreRef.current)
    scrollBounds.resetOffset()
    pendingScrollRestoreRef.current = requestAnimationFrame(() => {
      if (!scrollBounds.isActive()) return
      pendingScrollRestoreRef.current = null
      contentScrollRef.current?.scrollTo({ animated: false, y: 0 })
    })
  }, [scrollBounds])

  const bindContentScroll = useCallback((node) => {
    if (pendingScrollRestoreRef.current !== null) cancelAnimationFrame(pendingScrollRestoreRef.current)
    pendingScrollRestoreRef.current = null
    contentScrollRef.current = node
    if (node) scrollBounds.resetPage()
  }, [scrollBounds])

  const restoreContentScrollPosition = useCallback((position) => {
    if (!scrollBounds.isActive()) return
    const y = Math.max(0, Number(position) || 0)
    if (pendingScrollRestoreRef.current !== null) cancelAnimationFrame(pendingScrollRestoreRef.current)
    pendingScrollRestoreRef.current = requestAnimationFrame(() => {
      if (!scrollBounds.isActive()) return
      pendingScrollRestoreRef.current = null
      scrollBounds.resetOffset(y)
      contentScrollRef.current?.scrollTo({ animated: false, y })
    })
  }, [scrollBounds])

  useEffect(() => {
    scrollContentToTop()
    return () => {
      if (pendingScrollRestoreRef.current !== null) cancelAnimationFrame(pendingScrollRestoreRef.current)
      pendingScrollRestoreRef.current = null
    }
  }, [activeRoute, moreRoute, activeContext?.id, user?.id, scrollContentToTop])

  const {
    biometricAvailable,
    biometricMessage,
    biometricEnabled,
    biometricStateStatus,
    isUpdatingBiometrics,
    refreshBiometricState,
    toggleBiometrics,
  } = useMobileDeviceControls({
    apiBaseUrl: config.apiBaseUrl,
    appRole: 'coach',
    easProjectId: config.easProjectId,
    manageNotifications: false,
    notificationDisabledMessage: 'Coach notifications are disabled on this device.',
    notificationEnabledMessage: 'Coach notifications are enabled for this account.',
    onStatusMessage: setNotice,
    teamId: activeContext?.teamId || '',
  })

  const resetContextDomainState = useCallback((userId, context, startupHome) => {
    requestIdRef.current += 1
    developmentSummaryDirtyRef.current = false
    homeDeniedScopeRef.current = false
    const cached = context && peekCoachHomeOfflineView(userId, context)
    const usingStartupHome = !cached?.home && Boolean(startupHome)
    const saved = usingStartupHome ? { home: startupHome, developmentDrafts: {} } : cached
    const developmentDrafts = saved?.home && mergeUnfinishedDevelopmentDrafts(saved.home.developmentDrafts || [], Object.values(saved.developmentDrafts))
    const resetHome = saved?.home
      ? { ...saved.home, developmentDrafts, developmentRecords: usingStartupHome ? startupHome.developmentRecords || 0 : developmentDrafts.length, error: '', hasSnapshot: true, loading: false, savedAt: saved.home.savedAt || saved.savedAt, stale: true, timingOutcome: null }
      : { activePolls: 0, developmentRecords: 0, error: '', loading: true, matches: [], nextCalendar: null, pendingAvailability: 0, savedAt: '', sessions: [], stale: false, summary: null, unreadChat: 0, unreadCommunication: 0 }
    homeStateRef.current = resetHome
    setHomeState(resetHome)
    setLastUpdatedAt(resetHome.savedAt)
    setIsRefreshing(false)
    setHomeSectionRetries({})
    lastHomeRefreshAtRef.current = 0
    setMatchDayTarget(null)
    setMoreRoute('')
    setChatNotificationTarget(null)
    setNotice('')
    setQuickActionRequest(null)
  }, [])

  const synchronizeContextAuthority = useCallback(async (context, { preserveView = false } = {}) => {
    const request = ++authorityRequestRef.current
    const userId = user?.id
    const isCurrent = () => request === authorityRequestRef.current && authorityUserIdRef.current === userId
    contextAuthorityReadyRef.current = false
    if (!preserveView) setContextReady(false)
    requestIdRef.current += 1
    setIsRefreshing(false)
    setHomeSectionRetries({})
    let result
    try {
      const synchronize = () => contextAuthority.synchronize({ user, context, isCurrent })
      result = user?.isOfflineProfile ? await synchronize() : await observeCoachStartupPhase('workspace', synchronize)
    } catch (error) {
      if (isCurrent() && (error?.code === '42501' || [401, 403].includes(Number(error?.status || error?.statusCode)))) {
        setContextReady(false)
        mobileResourceCache.clear()
        await markCoachWorkspaceDenied(userId, context.clubId)
      }
      if (!isCurrent()) throw Object.assign(new Error('The Coach account or workspace changed.'), { code: 'coach_context_changed' })
      throw error
    }
    if (result.offline) {
      if (await isCoachWorkspaceDenied(userId, context.clubId)) throw new Error('Saved workspace access was removed. Reconnect to verify access.')
    } else {
      await allowVerifiedCoachWorkspace(userId, context.clubId, isCurrent)
    }
    if (!isCurrent()) throw Object.assign(new Error('The Coach account or workspace changed.'), { code: 'coach_context_changed' })
    setContextAuthorityOffline(result.offline)
    if (!user.isOfflineProfile) {
      setCheckedLiveWorkspace(current => current?.userId === userId && current?.contextId === context.id
        ? current : { userId, contextId: context.id })
    }
    return { ...result, isCurrent }
  }, [contextAuthority, user])

  const completeContextAuthority = useCallback(() => {
    contextAuthorityReadyRef.current = true
    setContextReady(true)
    setReadyAuthorityGeneration(generation => generation + 1)
  }, [])

  const refreshNotifications = useCallback(async ({ showLoading = false } = {}) => {
    if (!activeContext?.id) return null
    if (showLoading) setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.LOADING)
    try {
      const next = await loadCoachNotificationState({ apiBaseUrl: config.apiBaseUrl, contextId: activeContext.id })
      setNotificationState(next)
      setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.READY)
      return next
    } catch (error) {
      setNotificationState((current) => preserveMobileNotificationState(current, getCoachPushSetupFailureMessage(error)))
      setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.ERROR)
      return null
    }
  }, [activeContext?.id])

  const enableNotifications = useCallback(async (options = {}) => {
    if (!activeContext?.id) return null
    const silent = options?.silent === true
    const force = options?.force === true
    const now = Date.now()
    if (!canStartCoachNotificationRegistration(notificationRegistrationRef.current, { contextId: activeContext.id, now, silent: silent && !force })) return null
    notificationRegistrationRef.current.inFlight = true
    notificationRegistrationRef.current.contextId = activeContext.id
    notificationRegistrationRef.current.lastRegistrationAt = now
    setIsRegisteringPush(true)
    if (!silent) setNotice('')
    try {
      const preservePreference = options?.preservePreference === undefined ? silent : options.preservePreference === true
      const next = await enableCoachNotifications({ apiBaseUrl: config.apiBaseUrl, contextId: activeContext.id, detailLevel: options?.detailLevel, easProjectId: config.easProjectId, preservePreference })
      const resolved = preserveCoachNotificationRegistration(notificationStateRef.current, next)
      setNotificationState(resolved)
      setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.READY)
      if (!silent) setNotice(resolved.enabled ? 'Coach push alerts are enabled on this device.' : resolved.message)
      return resolved
    } catch (error) {
      const message = getCoachPushSetupFailureMessage(error)
      setNotificationState((current) => preserveMobileNotificationState(current, message))
      setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.ERROR)
      if (!silent) setNotice(message)
      return null
    } finally {
      notificationRegistrationRef.current.inFlight = false
      setIsRegisteringPush(false)
    }
  }, [activeContext?.id])

  const refreshNotificationRegistration = useCallback(async ({ force = false, showLoading = false } = {}) => {
    const next = await refreshNotifications({ showLoading })
    if (!shouldRestoreCoachNotificationRegistration(next)) return next
    return enableNotifications({
      force,
      preservePreference: next?.requiresPreferenceRefresh !== true,
      silent: true,
    })
  }, [enableNotifications, refreshNotifications])

  const disableNotifications = useCallback(async () => {
    if (!activeContext?.id) return
    setIsRegisteringPush(true)
    try {
      const next = await updateCoachNotificationPreference({ apiBaseUrl: config.apiBaseUrl, contextId: activeContext.id, detailLevel: 'off' })
      setNotificationState(next)
      setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.READY)
      setNotice('Coach notifications are off.')
    } catch (error) {
      setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.ERROR)
      setNotice(getCoachPushSetupFailureMessage(error))
    }
    finally { setIsRegisteringPush(false) }
  }, [activeContext?.id])

  const updateNotificationLevel = useCallback(async (detailLevel) => {
    if (!activeContext?.id) return
    setIsRegisteringPush(true)
    try {
      const next = await updateCoachNotificationPreference({ apiBaseUrl: config.apiBaseUrl, contextId: activeContext.id, detailLevel })
      setNotificationState(next)
      setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.READY)
      setNotice(`Coach notifications set to ${detailLevel}.`)
    } catch (error) {
      setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.ERROR)
      setNotice(getCoachPushSetupFailureMessage(error))
    }
    finally { setIsRegisteringPush(false) }
  }, [activeContext?.id])

  const updateNotificationMode = useCallback(async (mode) => {
    if (mode === 'off') return disableNotifications()
    if (notificationState?.enabled && notificationState?.registered) return updateNotificationLevel(mode)
    return enableNotifications({ detailLevel: mode })
  }, [disableNotifications, enableNotifications, notificationState?.enabled, notificationState?.registered, updateNotificationLevel])

  const toggleAppBadgeEnabled = useCallback(async (enabled) => {
    setIsRegisteringPush(true)
    try {
      const nextEnabled = await writeMobileAppBadgeEnabled('coach', enabled)
      setAppBadgeEnabled(nextEnabled)
      if (nextEnabled) {
        await syncMobileAppBadge({ appRole: 'coach', count: latestBadgeCountRef.current })
      }
      setNotice(nextEnabled ? 'App icon badge is enabled on this device.' : 'App icon badge is disabled and cleared.')
    } catch {
      setNotice('App icon badge could not be changed.')
    } finally {
      setIsRegisteringPush(false)
    }
  }, [])

  const loadHome = useCallback(async ({ refresh = false, chatOnly = false, availabilityOnly = false, developmentOnly = false, reuseFreshAvailability = false, retrySection = false, diagnostics = false, diagnosticRunId = '' } = {}) => {
    if (!contextAuthorityReadyRef.current || !selectedMobileUser?.clubId) return
    if (homeDeniedScopeRef.current && (chatOnly || availabilityOnly || developmentOnly)) return
    const publishHome = home => {
      homeStateRef.current = home
      setHomeState(home)
    }
    const persistHome = (home, sections = {}) => {
      const savedHome = { ...home }
      delete savedHome.timingOutcome
      void saveCoachOfflineResources(user.id, activeContext, { ...sections, home: savedHome }).catch(() => {})
      void saveCoachStartupHome(user.id, activeContext, savedHome).catch(() => {})
    }
    const publishSource = (source, patch, failure, persist) => {
      const home = updateCoachHomeSourceState(homeStateRef.current, source, patch, failure)
      publishHome(home)
      if (persist) persistHome(home)
    }
    const publishAttentionSection = (section, { value, error }, persist = false) => {
      if (error) {
        const denied = error?.code === '42501' || error?.status === 403 || error?.statusCode === 403 || /permission denied|row.level security|not authori[sz]ed/i.test(String(error?.message || ''))
        const empty = section === 'invites' ? { pendingAvailability: 0 } : { chatRooms: [], unreadChat: 0 }
        publishSource(section, denied ? { ...empty, homeSources: { ...homeStateRef.current.homeSources, [section]: false } } : {},
          denied ? 'permission denied' : 'unavailable', denied)
        return
      }
      const summary = section === 'invites'
        ? { pendingAvailability: countPendingCoachAvailability(value?.all || [], new Date(), 7) }
        : buildCoachChatSummary(value)
      publishSource(section, { ...summary, homeSources: { ...homeStateRef.current.homeSources, [section]: true } }, '', persist)
    }
    if (developmentOnly) {
      if (!selectedMobileUser.activeTeamId || !isMobileRouteAllowed(selectedMobileUser, 'development', selectedMobileUser.matchdayPolicy)) return
      const requestId = requestIdRef.current
      const developmentRefreshId = ++developmentRefreshIdRef.current
      const isCurrent = () => requestId === requestIdRef.current && developmentRefreshId === developmentRefreshIdRef.current
      try {
        const [development, localDrafts] = await Promise.all([
          selectedMobileUser.isOfflineProfile
            ? Promise.resolve({ drafts: homeStateRef.current.developmentDrafts || [] })
            : readMobileResource(selectedMobileUser, 'coach:development-open-summary', () => getCoachDevelopmentSummary(selectedMobileUser), { force: true }),
          readCoachDevelopmentDrafts(user.id, activeContext, { committedSnapshot: true }),
        ])
        if (!isCurrent()) return
        const developmentDrafts = mergeUnfinishedDevelopmentDrafts(development.drafts || [], Object.values(localDrafts || {}))
        publishSource('development', { developmentDrafts, developmentRecords: developmentDrafts.length,
          homeSources: { ...homeStateRef.current.homeSources, development: true } }, '', true)
      } catch (error) {
        const denied = error?.code === '42501' || error?.status === 403 || error?.statusCode === 403 || /permission denied|row.level security|not authori[sz]ed/i.test(String(error?.message || ''))
        if (isCurrent()) publishSource('development', denied ? { developmentDrafts: [], developmentRecords: 0,
          homeSources: { ...homeStateRef.current.homeSources, development: false } } : {}, denied ? 'permission denied' : 'unavailable', denied)
      }
      return
    }
    if (availabilityOnly || chatOnly) {
      const route = availabilityOnly ? 'invites' : 'chat'
      if (selectedMobileUser.isOfflineProfile || !isMobileRouteAllowed(selectedMobileUser, route, selectedMobileUser.matchdayPolicy)
        || (availabilityOnly && !selectedMobileUser.activeTeamId)) return
      const section = availabilityOnly ? 'invites' : 'chatRooms'
      const generation = availabilityOnly ? availabilityRefreshIdRef : chatRefreshIdRef
      const requestId = requestIdRef.current
      const refreshId = ++generation.current
      const isCurrent = () => requestId === requestIdRef.current && refreshId === generation.current
      if (retrySection) setHomeSectionRetries(current => ({ ...current, [section]: true }))
      try {
        const key = availabilityOnly ? 'coach:home-availability-summary' : 'coach:home-chat-summary'
        const loader = availabilityOnly
          ? signal => getCoachInvitesAndAvailability(selectedMobileUser, { summaryOnly: true, signal })
          : signal => getCoachHomeChatSummary(selectedMobileUser, { signal })
        const options = availabilityOnly ? {
          force: !reuseFreshAvailability,
          maxAgeMs: HOME_REFRESH_MIN_INTERVAL_MS,
        } : { force: true }
        const value = await withMobileAsyncTimeout(() => readMobileResource(selectedMobileUser, key,
          () => withMobileAsyncTimeout(loader, { abort: true }), { ...options, joinPending: !retrySection }))
        if (isCurrent()) publishAttentionSection(section, { value }, retrySection)
      } catch (error) {
        if (isCurrent()) publishAttentionSection(section, { error })
      } finally {
        // A push-triggered refresh can take over an explicit retry of the same section.
        if (isCurrent()) setHomeSectionRetries(current => current[section] ? { ...current, [section]: false } : current)
      }
      return
    }
    const primaryCacheKey = isMatchdayPlan(selectedMobileUser)
      ? 'coach:home-primary:' + JSON.stringify(selectedMobileUser.matchdayPolicy?.flags || {})
      : 'coach:home-primary'
    const scope = mobileResourceKey(selectedMobileUser, primaryCacheKey)
    const authorityGeneration = selectedMobileUser.getCoachAuthorityGeneration?.()
    const inFlight = homePrimaryRequestRef.current
    if (!refresh && !diagnostics && !homeDeniedScopeRef.current && inFlight?.requestId === requestIdRef.current
      && inFlight.scope === scope && inFlight.authorityGeneration === authorityGeneration
      && inFlight.offline === selectedMobileUser.isOfflineProfile) return
    const requestId = ++requestIdRef.current
    const primaryLoad = { requestId, scope, authorityGeneration, offline: selectedMobileUser.isOfflineProfile }
    homePrimaryRequestRef.current = primaryLoad
    const finishPrimaryLoad = () => {
      if (homePrimaryRequestRef.current === primaryLoad) homePrimaryRequestRef.current = null
    }
    const chatRefreshId = chatRefreshIdRef.current
    const availabilityRefreshId = availabilityRefreshIdRef.current
    const developmentRefreshId = developmentRefreshIdRef.current
    const appliedAttention = new Set()
    const waitingAttention = new Map()
    let primaryAuthorised = false
    const isAttentionCurrent = source => source === 'chatRooms'
      ? chatRefreshId === chatRefreshIdRef.current
      : availabilityRefreshId === availabilityRefreshIdRef.current
    const onAttentionSource = (source, result) => {
      if ((source !== 'chatRooms' && source !== 'invites') || requestId !== requestIdRef.current || !isAttentionCurrent(source)) return
      if (!primaryAuthorised) {
        waitingAttention.set(source, result)
        return
      }
      publishAttentionSection(source, result)
      appliedAttention.add(source)
    }
    const preserveNewerHomeSources = (home, current) => {
      let next = home
      if (appliedAttention.has('chatRooms') || chatRefreshId !== chatRefreshIdRef.current) next = preserveCoachChatSummary(next, current)
      if (appliedAttention.has('invites') || availabilityRefreshId !== availabilityRefreshIdRef.current) next = preserveCoachAvailabilitySummary(next, current)
      if (developmentRefreshId !== developmentRefreshIdRef.current) next = preserveCoachDevelopmentSummary(next, current)
      return next
    }
    const hydrateSavedHome = (saved, current) => {
      const denials = Object.fromEntries(Object.entries(current.sourceStates || {}).filter(([, status]) => status === 'denied'))
      return preserveNewerHomeSources({
        ...saved,
        sourceStates: { ...saved.sourceStates, ...denials },
      }, current)
    }
    const hasCurrentHome = !homeDeniedScopeRef.current && Boolean(homeStateRef.current.hasSnapshot || homeStateRef.current.savedAt || (!homeStateRef.current.loading && !homeStateRef.current.error))
    // Give the first usable overview rows a turn before starting attention work.
    const prioritiseColdOverview = !refresh && !diagnostics && !hasCurrentHome && !selectedMobileUser.isOfflineProfile && lastHomeRefreshAtRef.current === 0
    let releaseAttention
    const attentionReady = prioritiseColdOverview ? new Promise(resolve => { releaseAttention = resolve }) : Promise.resolve()
    const startAttention = () => {
      const release = releaseAttention
      if (!release) return
      releaseAttention = null
      setTimeout(release, 0)
    }
    setHomeSectionRetries({})
    setHomeState((current) => ({ ...current, error: '', loading: !hasCurrentHome }))

    const recentPrimary = homeDeniedScopeRef.current ? undefined : peekMobileResource(selectedMobileUser, primaryCacheKey, { allowStale: true })
    const traceScope = `${user.id}:${activeContext?.id || ''}`
    const previousTrace = homeTraceRef.current
    const firstOnlineOverview = !selectedMobileUser.isOfflineProfile && lastHomeRefreshAtRef.current === 0
    const continuesOpening = !refresh && !diagnostics && previousTrace?.automatic && previousTrace.scope === traceScope && firstOnlineOverview
    let traceEntry = continuesOpening ? previousTrace : null
    if (!traceEntry && (diagnostics || firstOnlineOverview || (!hasCurrentHome && !recentPrimary))) {
      const opening = { scope: traceScope, automatic: !diagnostics }
      opening.trace = createCoachHomeTrace({
        runId: diagnosticRunId || `home-${Date.now().toString(36)}-${requestId}`,
        source: diagnostics ? 'manual' : 'automatic',
        record: sample => {
          if (homeTraceRef.current === opening && opening.requestId === requestIdRef.current) recordCoachPerformanceSample(sample)
        },
      })
      traceEntry = opening
    }
    if (traceEntry) traceEntry.requestId = requestId
    homeTraceRef.current = traceEntry
    const trace = traceEntry?.trace
    const observeHome = (key, operation, outcome) => trace ? trace.observe(key, operation, outcome) : operation()
    const markPrimaryRows = states => {
      if (!trace) return
      const allowed = route => isMobileRouteAllowed(selectedMobileUser, route, selectedMobileUser.matchdayPolicy)
      if (states.matches === 'ready' && allowed('matchday')) trace.ready('matchVisible', 'matchRequest')
      if (states.calendar === 'ready' && allowed('calendar')) trace.ready('calendarVisible', 'calendarRequest')
      if (states.sessions === 'ready' && states.calendar === 'ready' && allowed('sessions')) trace.ready('sessionVisible', 'sessionRequest')
    }
    setIsRefreshing(Boolean(refresh && !hasCurrentHome && !recentPrimary))
    const shouldReadDevelopment = selectedMobileUser.activeTeamId && isMobileRouteAllowed(selectedMobileUser, 'development', selectedMobileUser.matchdayPolicy)
    if (!hasCurrentHome && recentPrimary) {
      setHomeState(current => ({ ...current, ...recentPrimary, error: '', hasSnapshot: true, loading: false, stale: true }))
    }
    const homeStartedAt = Date.now()
    const recordTiming = (name, durationMs, status) => recordCoachPerformanceSample({
      durationMs, name: `home.${name}`, source: diagnostics ? 'manual' : 'automatic', status, runId: diagnosticRunId,
    })
    let savedHome = null
    let primarySource = 'network'
    const readPrimaryHome = () => getCoachPhase31GPrimaryHomeSnapshot(selectedMobileUser, partial => {
        if (requestId !== requestIdRef.current) return
        const states = partial.sourceStates || {}
        const usable = (states.calendar === 'ready' && isMobileRouteAllowed(selectedMobileUser, 'calendar', selectedMobileUser.matchdayPolicy))
          || (states.matches === 'ready' && isMobileRouteAllowed(selectedMobileUser, 'matchday', selectedMobileUser.matchdayPolicy))
          || (states.sessions === 'ready' && isMobileRouteAllowed(selectedMobileUser, 'sessions', selectedMobileUser.matchdayPolicy))
        if (hasCurrentHome || savedHome || recentPrimary) {
          if (usable) startAttention()
          return
        }
        if (usable) setIsRefreshing(false)
        markPrimaryRows(states)
        setHomeState(current => {
          const next = { ...current, sourceStates: states, loading: false }
          if (states.matches === 'ready') { next.matches = partial.matches; next.nextMatch = partial.nextMatch }
          if (states.calendar === 'ready') { next.calendar = partial.calendar; next.nextCalendar = partial.nextCalendar }
          if (states.sessions === 'ready') next.sessions = partial.sessions
          if (states.calendar === 'ready' && states.sessions === 'ready') next.nextSession = partial.nextSession
          return next
        })
        if (usable) startAttention()
    }, recordTiming, trace?.observe)
    const primaryRequest = selectedMobileUser.isOfflineProfile ? null : readMobileResource(selectedMobileUser, primaryCacheKey,
      readPrimaryHome,
      { force: refresh || homeDeniedScopeRef.current, joinPending: !diagnostics && !homeDeniedScopeRef.current, isolatePending: diagnostics, onSource: source => { primarySource = source } }).then(value => ({ value }), error => ({ error }))
    void primaryRequest?.then(() => {
      startAttention()
      finishPrimaryLoad()
    })
    const readSavedHome = !hasCurrentHome && !recentPrimary && !homeDeniedScopeRef.current
      ? Promise.resolve().then(async () => {
        const home = await observeHome('savedHomeCompact', () => readCoachStartupHome(user.id, activeContext),
          saved => saved ? 'saved' : 'miss').catch(() => null)
        if (requestId !== requestIdRef.current || homeDeniedScopeRef.current || peekCoachWorkspaceDenied(user.id, activeContext.clubId)) return null
        if (home) return { cache: { resources: { home }, savedAt: home.savedAt }, compact: true }
        return observeHome('savedHomeFallback', () => readCoachHomeOfflineView(user.id, activeContext),
          view => view?.cache?.resources?.home ? 'saved' : 'miss')
      })
      : null
    let localDraftRequest
    const readCommittedDrafts = () => {
      localDraftRequest ||= readCoachDevelopmentDrafts(user.id, activeContext, { committedSnapshot: true })
      return localDraftRequest
    }
    const readHomeDrafts = () => {
      if (readSavedHome) return readSavedHome.then(view => view?.compact ? readCommittedDrafts() : view?.developmentDrafts || {})
      return readCommittedDrafts()
    }
    const readAttentionDrafts = firstOnlineOverview && !refresh && !diagnostics
      ? () => primaryRequest.then(() => requestId === requestIdRef.current && !homeDeniedScopeRef.current ? readHomeDrafts() : {})
      : readHomeDrafts
    const attentionRequest = selectedMobileUser.isOfflineProfile ? null : attentionReady.then(() =>
      requestId === requestIdRef.current ? getCoachPhase31GAttentionSnapshot(selectedMobileUser, { force: refresh,
        joinPending: !diagnostics, isolatePending: diagnostics, onTiming: recordTiming, onSource: onAttentionSource,
        readLocalDevelopmentDrafts: readAttentionDrafts,
      }) : null).then(value => ({ value }), error => ({ error }))
    let cached = null
    let localDevelopmentDrafts = {}
    let developmentReadFailed = false
    const offlineRequest = (async () => {
      try {
        if (homeDeniedScopeRef.current) return { cache: null, developmentDrafts: {} }
        if (readSavedHome) return await readSavedHome
        return { cache: null, developmentDrafts: shouldReadDevelopment && !firstOnlineOverview && !selectedMobileUser.isOfflineProfile ? await readHomeDrafts() : {} }
      } catch { return { cache: null, developmentDrafts: {}, failed: true } }
    })()
    if (!primaryRequest) void offlineRequest.then(finishPrimaryLoad)
    const first = primaryRequest
      ? await Promise.race([offlineRequest.then(value => ({ offline: value })), primaryRequest.then(value => {
        const denied = value.error?.code === '42501' || value.error?.status === 403 || value.error?.statusCode === 403 || /permission denied|row.level security|not authori[sz]ed/i.test(String(value.error?.message || ''))
        return value.error && !denied && !hasCurrentHome && !recentPrimary ? offlineRequest.then(offline => ({ offline })) : { primary: value }
      })])
      : { offline: await offlineRequest }
    if (first.offline) {
      cached = first.offline.cache
      if (shouldReadDevelopment) localDevelopmentDrafts = first.offline.developmentDrafts || {}
      developmentReadFailed = Boolean(first.offline.failed && shouldReadDevelopment)
    }
    savedHome = cached?.resources?.home
    if (requestId !== requestIdRef.current) return
    if (savedHome && !hasCurrentHome && !recentPrimary) {
      const developmentDrafts = mergeUnfinishedDevelopmentDrafts(savedHome.developmentDrafts || [], Object.values(localDevelopmentDrafts || {}))
      const cachedHome = { ...savedHome, developmentDrafts,
        developmentRecords: first.offline.compact ? savedHome.developmentRecords || 0 : developmentDrafts.length,
        errors: developmentReadFailed ? [...(savedHome.errors || []), 'development:unavailable'] : savedHome.errors,
        error: '', hasSnapshot: true, loading: false, savedAt: savedHome.savedAt || cached.savedAt, stale: true, timingOutcome: null }
      setIsRefreshing(false)
      trace?.ready('savedHomeVisible', first.offline.compact ? 'savedHomeCompact' : 'savedHomeFallback')
      setHomeState(current => hydrateSavedHome(cachedHome, current))
      setLastUpdatedAt(savedHome.savedAt || cached.savedAt)
    } else if (Object.keys(localDevelopmentDrafts).length) {
      const developmentDrafts = mergeUnfinishedDevelopmentDrafts([], Object.values(localDevelopmentDrafts))
      setHomeState(current => developmentRefreshId === developmentRefreshIdRef.current
        ? { ...current, developmentDrafts, developmentRecords: developmentDrafts.length } : current)
    }

    if (selectedMobileUser.isOfflineProfile) {
      if (!savedHome && !hasCurrentHome && !recentPrimary) setHomeState(current => current.hasSnapshot ? current : ({ ...current, loading: false, error: 'Connect once to download your Coach overview.', timingOutcome: { status: 'error' } }))
      setIsRefreshing(false)
      if (shouldReadDevelopment && (hasCurrentHome || first.offline?.compact)) {
        const isCurrent = () => requestId === requestIdRef.current && developmentRefreshId === developmentRefreshIdRef.current
          && !homeDeniedScopeRef.current && !peekCoachWorkspaceDenied(user.id, activeContext.clubId)
        const recoverSavedDevelopment = async () => {
          if (!isCurrent()) return
          try {
            const drafts = await readCommittedDrafts()
            if (!isCurrent()) return
            setHomeState(current => {
              if (!isCurrent() || current.sourceStates?.development === 'denied') return current
              const developmentDrafts = mergeUnfinishedDevelopmentDrafts(current.developmentDrafts || [], Object.values(drafts || {}))
              return { ...current, developmentDrafts, developmentRecords: developmentDrafts.length }
            })
          } catch {
            if (isCurrent()) setHomeState(current => isCurrent()
              ? updateCoachHomeSourceState(current, 'development', {}, 'unavailable') : current)
          }
        }
        InteractionManager.runAfterInteractions(() => {
          requestAnimationFrame(() => requestAnimationFrame(() => { void recoverSavedDevelopment() }))
        })
      }
      return
    }

    try {
      const result = first.primary || await primaryRequest
      if (result.error) throw result.error
      const primary = result.value
      if (requestId !== requestIdRef.current) return
      homeDeniedScopeRef.current = false
      const savedAt = new Date().toISOString()
      const timingOutcome = { status: primarySource === 'cache' ? 'cached' : primary.partial || primary.errors?.length ? 'error' : 'success' }
      const primarySnapshot = { ...primary, error: '', hasSnapshot: true, loading: false, savedAt, stale: false }
      const previousPrimary = homeStateRef.current
      const primaryErrors = primary.errors || []
      const sourceFailure = source => primaryErrors.find(error => String(error).startsWith(`${source}:`))
      const retainSource = source => {
        const failure = sourceFailure(source)
        return Boolean((failure || primary.sourceStates?.[source] === 'failed') && primary.sourceStates?.[source] !== 'denied' && !/permission denied|row.level security|not authori[sz]ed/i.test(String(failure || '')) && (previousPrimary.hasSnapshot || previousPrimary.savedAt))
      }
      primarySnapshot.homeSavedSources = {}
      if (retainSource('matches')) {
        primarySnapshot.matches = previousPrimary.matches; primarySnapshot.nextMatch = previousPrimary.nextMatch; primarySnapshot.homeSavedSources.matches = true
      }
      if (retainSource('calendar')) {
        primarySnapshot.calendar = previousPrimary.calendar; primarySnapshot.nextCalendar = previousPrimary.nextCalendar; primarySnapshot.homeSavedSources.calendar = true
      }
      if ((retainSource('calendar') || retainSource('sessions')) && !['calendar', 'sessions'].some(source => primary.sourceStates?.[source] === 'denied' || /permission denied|row.level security|not authori[sz]ed/i.test(String(sourceFailure(source) || '')))) {
        primarySnapshot.nextSession = previousPrimary.nextSession; primarySnapshot.homeSavedSources.sessions = true
      }
      if (retainSource('sessions')) primarySnapshot.sessions = previousPrimary.sessions
      const currentHome = homeStateRef.current
      const firstHome = preserveCoachDevelopmentSummary(preserveCoachChatSummary(preserveCoachAvailabilitySummary({ ...currentHome, ...primarySnapshot, timingOutcome }, currentHome), currentHome), currentHome)
      markPrimaryRows(primary.sourceStates || {})
      publishHome(firstHome)
      setIsRefreshing(false)
      // Keep the first authorised overview if the coach leaves before attention finishes.
      if (!hasCurrentHome) void saveCoachStartupHome(user.id, activeContext, firstHome).catch(() => {})
      setLastUpdatedAt(savedAt)
      lastHomeRefreshAtRef.current = Date.now()
      primaryAuthorised = true
      for (const [section, result] of waitingAttention) onAttentionSource(section, result)
      waitingAttention.clear()

      const attentionResult = await attentionRequest
      if (requestId !== requestIdRef.current) return
      if (attentionResult.error) {
        const denied = attentionResult.error?.code === '42501' || attentionResult.error?.status === 403 || attentionResult.error?.statusCode === 403 || /permission denied|row.level security|not authori[sz]ed/i.test(String(attentionResult.error?.message || ''))
        let home = homeStateRef.current
        const fields = { invites: { pendingAvailability: 0 }, polls: { activePolls: 0, polls: [] }, chatRooms: { unreadChat: 0, chatRooms: [] }, development: { developmentRecords: 0, developmentDrafts: [] } }
        for (const [source, empty] of Object.entries(fields)) {
          if ((source === 'invites' || source === 'chatRooms') && (appliedAttention.has(source) || !isAttentionCurrent(source))) continue
          if (source === 'development' && developmentRefreshId !== developmentRefreshIdRef.current) continue
          home = updateCoachHomeSourceState(home, source, denied ? { ...empty, homeSources: { ...home.homeSources, [source]: false } } : {}, denied ? 'permission denied' : 'unavailable')
        }
        publishHome(home)
        persistHome(home)
        recordCoachPerformanceSample({ durationMs: Date.now() - homeStartedAt, name: 'home', source: diagnostics ? 'manual' : 'automatic', runId: diagnosticRunId, status: 'error' })
        return
      }
      const previousHome = homeStateRef.current
      const sourceFields = { invites: ['pendingAvailability'], polls: ['activePolls', 'polls'], chatRooms: ['unreadChat', 'chatRooms'], development: ['developmentRecords', 'developmentDrafts'] }
      const completeSnapshot = {
        ...mergeCoachPhase31GHomeSnapshots(primarySnapshot, attentionResult.value),
        homeSources: { ...previousHome.homeSources },
        savedAt,
      }
      for (const [source, fields] of Object.entries(sourceFields)) {
        const failure = (attentionResult.value.errors || []).find(item => String(item).startsWith(`${source}:`))
        if (!failure) completeSnapshot.homeSources[source] = true
        else if (/permission denied|row.level security|not authori[sz]ed/i.test(String(failure))) completeSnapshot.homeSources[source] = false
        else if (previousHome.homeSources?.[source]) for (const field of fields) completeSnapshot[field] = previousHome[field]
      }
      const finalHome = preserveNewerHomeSources(completeSnapshot, previousHome)
      publishHome({ ...finalHome, timingOutcome })
      const savedSections = {}
      for (const domain of ['chat', 'polls']) {
        const value = peekMobileResource(selectedMobileUser, `coach:phase31e:${domain}`)
        if (value !== undefined) savedSections[`phase31e:${domain}`] = domain === 'chat' ? sanitizeCoachChatOfflineValue(value) : value
      }
      persistHome(finalHome, savedSections)
      InteractionManager.runAfterInteractions(() => {
        if (requestId !== requestIdRef.current) return
        if (selectedMobileUser.activeTeamId && isMobileRouteAllowed(selectedMobileUser, 'players', selectedMobileUser.matchdayPolicy)) void readMobileResource(selectedMobileUser, 'coach:players', () => getCoachPlayerList(selectedMobileUser)).catch(() => {})
      })
      recordCoachPerformanceSample({ durationMs: Date.now() - homeStartedAt, name: 'home', source: diagnostics ? 'manual' : 'automatic', runId: diagnosticRunId, status: finalHome.partial ? 'error' : 'success' })
    } catch (error) {
      recordCoachPerformanceSample({ durationMs: Date.now() - homeStartedAt, name: 'home', source: diagnostics ? 'manual' : 'automatic', runId: diagnosticRunId, status: 'error' })
      if (requestId !== requestIdRef.current) return
      const denied = error?.code === '42501' || error?.status === 403 || error?.statusCode === 403 || /permission denied|row.level security|not authori[sz]ed/i.test(String(error?.message || ''))
      if (denied) {
        homeDeniedScopeRef.current = true
        invalidateMobileResource(selectedMobileUser, primaryCacheKey)
        void saveCoachOfflineResources(user.id, activeContext, { home: null }).catch(() => {})
        void saveCoachStartupHome(user.id, activeContext, null).catch(() => {})
        chatRefreshIdRef.current += 1; availabilityRefreshIdRef.current += 1; developmentRefreshIdRef.current += 1
        const deniedHome = { activePolls: 0, developmentRecords: 0, error: getCoachFriendlyError(error, 'Coach overview could not be loaded.'), loading: false, matches: [], nextCalendar: null, pendingAvailability: 0, savedAt: '', sessions: [], stale: true, summary: null, timingOutcome: { status: 'error' }, unreadChat: 0, unreadCommunication: 0 }
        homeStateRef.current = deniedHome
        setHomeState(deniedHome)
        setLastUpdatedAt('')
      }
      else setHomeState((current) => ({ ...current, error: getCoachFriendlyError(error, 'Coach overview could not be loaded.'), loading: false, stale: Boolean(hasCurrentHome || savedHome || recentPrimary), timingOutcome: { status: 'error' } }))
    } finally {
      if (requestId === requestIdRef.current) setIsRefreshing(false)
    }
  }, [activeContext, selectedMobileUser, user?.id])

  useCoachOfflinePreparation({ user: selectedMobileUser, contexts: contextResolution.contexts, activeContext,
    enabled: Boolean(user?.id && activeContext && contextReady && contextOwnerUserId === user.id && activeRoute !== 'matchday'),
    foregroundBusy: isSwitchingContext || isRefreshing || (activeRoute === 'home' && homeState.loading),
    lastInteraction: lastCoachInteraction,
  })

  useEffect(() => {
    if (!contextOwnedByCurrentUser || !selectedMobileUser?.activeTeamId) return undefined
    const refreshChangedDevelopment = () => {
      if (!developmentSummaryDirtyRef.current || activeRoute !== 'home'
        || verifyingSavedProfile || appStateRef.current !== 'active'
        || !contextAuthorityReadyRef.current || readyAuthorityGeneration !== contextAuthority.getGeneration()) return
      developmentSummaryDirtyRef.current = false
      void loadHome({ developmentOnly: true })
    }
    refreshChangedDevelopment()
    const unsubscribe = subscribeDevelopmentSync(event => {
      if (event?.userId && (event.userId !== user.id || event.contextId !== activeContext.id)) return
      developmentSummaryDirtyRef.current = true
      refreshChangedDevelopment()
    })
    const resume = AppState.addEventListener('change', state => {
      if (state === 'active') refreshChangedDevelopment()
    })
    return () => { unsubscribe(); resume.remove() }
  }, [activeContext?.id, activeRoute, contextAuthority, contextOwnedByCurrentUser, loadHome, readyAuthorityGeneration, selectedMobileUser?.activeTeamId, user?.id, verifyingSavedProfile])

  const navigate = useCallback((route, navigationTarget = null) => {
    Keyboard.dismiss()
    scrollContentToTop()
    setChatNotificationTarget(null)
    const resolved = resolveCoachRoute(route, activeContext, matchdayPlanConfig)
    if (!resolved) {
      setNotice('That destination is not available in this Coach context.')
      return false
    }
    const routeTarget = getCoachRouteState(resolved)
    if (routeTarget.activeRoute === 'formation' && activeRoute !== 'formation') {
      formationReturnRef.current = { activeRoute, moreRoute }
    }
    setNotice('')
    setQuickEvent(resolved === 'quick-match' ? navigationTarget : null)
    setCalendarTarget(resolved === 'calendar' && (navigationTarget?.eventId || navigationTarget?.sourceId) ? { ...navigationTarget, requestId: `${Date.now()}` } : null)
    setMatchDayTarget(resolved === 'matchday' && (navigationTarget?.previousReports || navigationTarget?.fixtureId || navigationTarget?.intent === 'create-fixture' || navigationTarget?.fromMatchDayTab)
      ? { previousReports: navigationTarget.previousReports === true, fixtureId: normalizeText(navigationTarget.fixtureId), intent: ['edit-fixture', 'create-fixture', 'match-minutes'].includes(navigationTarget.intent) ? navigationTarget.intent : '', matchDate: normalizeText(navigationTarget.matchDate), returnCalendarTarget: navigationTarget.returnCalendarTarget, fromMatchDayTab: navigationTarget.fromMatchDayTab === true, requestId: `${Date.now()}:${normalizeText(navigationTarget.fixtureId)}` }
      : null)
    setActiveRoute(routeTarget.activeRoute)
    setMoreRoute(routeTarget.moreRoute)
    return true
  }, [activeContext, activeRoute, matchdayPlanConfig, moreRoute, scrollContentToTop])

  const navigateFromTab = useCallback((route, start = coachTimingClock()) => {
    markCoachInteraction()
    const target = route === 'matchday' ? { fromMatchDayTab: true } : null
    if (!navigate(route, target) || (route === activeRoute && !moreRoute)) return
    const timing = tabTracker.begin(route, start)
    if (timing) setTabVisit({ key: `${user?.id || ''}:${activeContext?.id || ''}:${route}:`, timing, homeBaseline: homeStateRef.current.timingOutcome })
  }, [activeContext?.id, activeRoute, markCoachInteraction, moreRoute, navigate, tabTracker, user?.id])

  const closeFormationWorkspace = useCallback(() => {
    const target = formationReturnRef.current
    navigate(target.moreRoute || target.activeRoute || 'home')
  }, [navigate])

  const openNotificationSettings = useCallback(() => {
    if (navigate('settings')) {
      setNotificationSettingsFocusRequest({ id: Date.now() })
    }
  }, [navigate])

  const focusNotificationSettings = useCallback((sectionY) => {
    if (!scrollBounds.isActive()) return
    const numericY = Number(sectionY)
    const targetY = Number.isFinite(numericY) ? Math.max(0, contentOriginRef.current + numericY - 12) : 0
    scrollBounds.resetOffset(targetY)
    requestAnimationFrame(() => { if (scrollBounds.isActive()) contentScrollRef.current?.scrollTo({ animated: true, y: targetY }) })
    setNotificationSettingsFocusRequest(null)
  }, [scrollBounds])

  const focusContentSection = useCallback((sectionY) => {
    if (!scrollBounds.isActive()) return
    const numericY = Number(sectionY)
    const targetY = Number.isFinite(numericY) ? Math.max(0, contentOriginRef.current + numericY - 12) : 0
    scrollBounds.resetOffset(targetY)
    requestAnimationFrame(() => { if (scrollBounds.isActive()) contentScrollRef.current?.scrollTo({ animated: true, y: targetY }) })
  }, [scrollBounds])

  const launchQuickAction = useCallback((action) => {
    setQuickActionRequest(action.intent ? { ...action, requestId: `${Date.now()}:${action.id}` } : null)
    if (!navigate(action.route)) setQuickActionRequest(null)
  }, [navigate])

  const handleQuickActionHandled = useCallback(() => setQuickActionRequest(null), [])

  const openCoachTarget = useCallback(async (data) => {
    if (startupAuthorityPending || !contextAuthorityReadyRef.current) return false
    const result = resolveCoachNotificationOpen(data, {
      activeContextId: activeContext?.id,
      contexts: contextResolution.contexts,
    })
    if (!result.allowed) {
      setNotice('This Coach destination is stale or no longer authorised.')
      return false
    }
    const targetContext = contextResolution.contexts.find((context) => context.id === result.contextId)
    const resolved = resolveCoachRoute(result.route, targetContext, targetContext.id === activeContext?.id ? matchdayPlanConfig : null)
    if (!targetContext || !resolved) {
      setNotice('This Coach destination is not available in the current Coach role.')
      return false
    }
    try {
      const authority = await synchronizeContextAuthority(targetContext)
      if (!authority.isCurrent()) return false
      await writeCoachContextMarker(user.id, targetContext)
      if (!authority.isCurrent()) return false
      if (targetContext.id !== activeContext?.id) resetContextDomainState(user.id, targetContext)
      setSelectedContextId(targetContext.id)
      setContextOwnerUserId(user.id)
      completeContextAuthority()
    } catch (error) {
      if (error?.code !== 'coach_context_changed') {
        mobileResourceCache.clear()
        resetContextDomainState()
        setSelectedContextId('')
        setNotice('Could not open the other club. Try again online.')
        setContextOwnerUserId(user.id)
        setContextReady(true)
      }
      return false
    }
    const target = getCoachRouteState(resolved)
    setMatchDayTarget(result.route === 'matchday' && result.targetId
      ? { fixtureId: result.targetId, requestId: `${Date.now()}:${result.targetId}` }
      : null)
    setActiveRoute(target.activeRoute)
    setMoreRoute(target.moreRoute)
    setChatNotificationTarget(result.route === 'chat' && result.targetId
      ? {
          contextId: result.contextId,
          id: result.targetId,
          kind: result.chatKind,
        }
      : null)
    return true
  }, [activeContext?.id, contextResolution.contexts, matchdayPlanConfig, completeContextAuthority, startupAuthorityPending, synchronizeContextAuthority, resetContextDomainState, user])

  useEffect(() => {
    let mounted = true
    void readMobileAppBadgeEnabled('coach')
      .then((enabled) => { if (mounted) setAppBadgeEnabled(enabled) })
      .catch(() => { if (mounted) setAppBadgeEnabled(true) })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    let mounted = true
    void readCoachThemeMode().then(() => { if (mounted) setThemePreference(peekCoachThemeMode()) }).catch(() => {})
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    let mounted = true
    const authorityScope = JSON.stringify([user?.id, user?.role, user?.roleRank, user?.clubId, user?.hasActivePlanAccess, user?.coachContexts?.map(context => ['id', 'authorityId', 'authoritySource', 'clubId', 'teamId', 'role', 'roleRank', 'clubStatus', 'teamStatus', 'archivedAt', 'hasActivePlanAccess', 'planKey', 'planStatus'].map(field => String(context[field] ?? '')))])
    if (bootstrappedAuthorityRef.current === authorityScope) return undefined
    contextAuthorityReadyRef.current = false
    setContextReady(false)
    setStartupAuthorityPending(false)
    resetContextDomainState()
    void Promise.all([
      user?.id ? readCoachContextMarker(user.id) : Promise.resolve(null),
    ]).then(async ([marker]) => {
      if (!mounted) return
      const available = Array.isArray(user?.coachContexts) ? user.coachContexts : []
      const nextContextId = available.some((context) => context.id === marker?.contextId)
        ? marker.contextId
        : available.length === 1 ? available[0].id : ''
      const nextContext = contextResolution.contexts.find(context => context.id === nextContextId)
      if (nextContext) {
        let shownSavedHome = false
        let verificationFinished = false
        const verification = synchronizeContextAuthority(nextContext, { preserveView: true })
        const savedHomeRequest = marker?.contextId === nextContext.id
          ? readCoachStartupHome(user.id, nextContext).catch(() => null)
          : null
        if (savedHomeRequest && !user.isOfflineProfile) {
          void savedHomeRequest.then(home => {
            if (!home || !mounted || verificationFinished || peekCoachWorkspaceDenied(user.id, nextContext.clubId)) return
            shownSavedHome = true
            setStartupAuthorityPending(true)
            resetContextDomainState(user.id, nextContext, home)
            setSelectedContextId(nextContext.id)
            setContextOwnerUserId(user.id)
            setContextReady(true)
          }).catch(() => {})
        }
        let authority
        try {
          authority = await verification
        } catch (error) {
          if (mounted && error?.code !== 'coach_context_changed') {
            void saveCoachStartupHome(user.id, nextContext, null).catch(() => {})
          }
          throw error
        } finally {
          verificationFinished = true
        }
        if (!mounted || !authority.isCurrent()) return
        if (!shownSavedHome) {
          // A previously authorised offline profile can mount Home with its
          // saved rows. Give slow or missing storage the normal Home fallback.
          const savedHome = authority.offline && savedHomeRequest
            ? await withMobileAsyncTimeout(() => savedHomeRequest, { timeoutMs: 180 }).catch(() => null)
            : null
          if (!mounted || !authority.isCurrent()) return
          if (authority.offline && peekCoachWorkspaceDenied(user.id, nextContext.clubId)) {
            throw new Error('Saved workspace access was removed. Reconnect to verify access.')
          }
          resetContextDomainState(user.id, nextContext, savedHome)
        }
        setStartupAuthorityPending(false)
      }
      setSelectedContextId(nextContextId)
      setContextOwnerUserId(user?.id || '')
      bootstrappedAuthorityRef.current = authorityScope
      completeContextAuthority()
    }).catch((error) => {
      if (mounted && error?.code !== 'coach_context_changed') {
        mobileResourceCache.clear()
        resetContextDomainState()
        setStartupAuthorityPending(false)
        setSelectedContextId('')
        setContextOwnerUserId(user?.id || '')
        setNotice('Could not restore the Coach workspace. Select it again when online.')
        setContextReady(true)
      }
    })
    return () => { mounted = false }
  }, [completeContextAuthority, contextResolution.contexts, resetContextDomainState, synchronizeContextAuthority, user])

  useEffect(() => {
    if (!activeContext || !user?.id || !contextOwnedByCurrentUser || startupAuthorityPending) return
    // Workspace restore already tries the compact Home snapshot. Wait for
    // sign-in verification before starting any full saved Home fallback.
    if (verifyingSavedProfile) return
    void writeCoachContextMarker(user.id, activeContext).catch(() => {})
    void loadHome()
  }, [activeContext, contextOwnedByCurrentUser, loadHome, startupAuthorityPending, user?.id, verifyingSavedProfile])

  useEffect(() => {
    if (!contextOwnedByCurrentUser || selectedMobileUser?.isOfflineProfile) return undefined
    const currentLogo = getScopedTeamBranding(activeContext)?.logoUrl
    const logos = [...new Set(contextResolution.contexts.map(context => getScopedTeamBranding(context)?.logoUrl)
      .filter(url => url && url !== currentLogo))]
    if (!logos.length || typeof Image.queryCache !== 'function') return undefined
    let current = true
    const work = InteractionManager.runAfterInteractions(() => {
      void Image.queryCache(logos).then(async cached => {
        for (const logo of logos) {
          if (!current) return
          if (!cached[logo]) await Image.prefetch(logo).catch(() => {})
        }
      }).catch(() => {})
    })
    return () => { current = false; work.cancel() }
  }, [activeContext, contextOwnedByCurrentUser, contextResolution.contexts, selectedMobileUser?.isOfflineProfile])

  useEffect(() => {
    latestBadgeCountRef.current = getCoachAppBadgeCount({ unreadChat: homeState.unreadChat })
  }, [homeState.unreadChat])
  useCoachAppBadge({ homeState, activeRoute, contextId: activeContext?.id })
  useEffect(() => {
    if (!contextOwnedByCurrentUser || !selectedMobileUser?.id || !activeContext?.id
      || verifyingSavedProfile || selectedMobileUser.isOfflineProfile) return undefined
    const warm = ({ force = false } = {}) => {
      if (!contextAuthorityReadyRef.current || AppState.currentState !== 'active') return
      void loadCoachNotificationHistory(selectedMobileUser, activeContext, { force, warm: !force }).catch(() => {})
      void loadMobileClubKits(activeContext.clubId).catch(() => {})
    }
    const work = InteractionManager.runAfterInteractions(warm)
    const received = Notifications.addNotificationReceivedListener(notification => {
      if (notification?.request?.content?.data?.app === 'coach') warm({ force: true })
    })
    const resumed = AppState.addEventListener('change', state => { if (state === 'active') warm() })
    return () => { work.cancel(); received.remove(); resumed.remove() }
  }, [activeContext, contextOwnedByCurrentUser, selectedMobileUser, verifyingSavedProfile])

  useEffect(() => {
    void initializeCoachNotifications().catch(() => {})
  }, [])

  const refreshHomeAttention = useCallback(() => {
    if (appStateRef.current !== 'active') return
    void loadHome({ chatOnly: true }).catch(() => {})
    void loadHome({ availabilityOnly: true }).catch(() => {})
  }, [loadHome])

  useEffect(() => {
    if (!contextOwnedByCurrentUser || !selectedMobileUser?.activeTeamId) return undefined
    // Refresh from the current context, never from untrusted notification counts.
    const subscription = Notifications.addNotificationReceivedListener((notification) => {
      if (notification?.request?.content?.data?.app === 'coach') refreshHomeAttention()
    })
    return () => subscription.remove()
  }, [contextOwnedByCurrentUser, refreshHomeAttention, selectedMobileUser?.activeTeamId])

  useEffect(() => {
    const returnedHome = activeRoute === 'home' && previousHomeRouteRef.current !== 'home'
    previousHomeRouteRef.current = activeRoute
    if (activeRoute !== 'home' || !contextOwnedByCurrentUser || !selectedMobileUser?.activeTeamId) return undefined
    const refreshHomeIfOld = () => {
      if (appStateRef.current !== 'active' || Date.now() - lastHomeRefreshAtRef.current < HOME_REFRESH_MIN_INTERVAL_MS) return false
      void loadHome().catch(() => {})
      return true
    }
    const work = returnedHome ? InteractionManager.runAfterInteractions(() => {
      if (appStateRef.current !== 'active' || refreshHomeIfOld()) return
      const availability = peekMobileResource(selectedMobileUser, 'coach:home-availability-summary')
      if (availability === undefined || !homeStateRef.current.homeSources?.invites) {
        void loadHome({ availabilityOnly: true, reuseFreshAvailability: true }).catch(() => {})
      }
    }) : null
    const timer = setInterval(() => {
      if (!refreshHomeIfOld()) refreshHomeAttention()
    }, HOME_REFRESH_MIN_INTERVAL_MS)
    return () => { work?.cancel(); clearInterval(timer) }
  }, [activeRoute, contextOwnedByCurrentUser, loadHome, refreshHomeAttention, selectedMobileUser])

  useEffect(() => {
    setNotificationState(null)
    setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.LOADING)
  }, [activeContext?.id])

  useEffect(() => {
    notificationStateRef.current = notificationState
  }, [notificationState])

  useEffect(() => {
    if (!activeContext?.id || !contextOwnedByCurrentUser) return undefined
    void refreshNotificationRegistration()
    const subscription = addCoachPushTokenListener(() => {
      if (notificationStateRef.current?.registered) void enableNotifications({ silent: true, force: true })
    })
    const resumeSubscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') void refreshNotificationRegistration()
    })
    return () => { subscription.remove(); resumeSubscription.remove() }
  }, [activeContext?.id, contextOwnedByCurrentUser, enableNotifications, refreshNotificationRegistration])

  const restoreCoachConnection = useCallback(async () => {
    try {
      const authority = await synchronizeContextAuthority(activeContext, { preserveView: true })
      if (!authority.isCurrent()) return
      completeContextAuthority()
      if (!authority.offline) {
        setConnectionCheck(null)
        homeDeniedScopeRef.current = false
        if (!contextAuthorityOffline && activeRoute === 'home' && Date.now() - lastHomeRefreshAtRef.current >= HOME_REFRESH_MIN_INTERVAL_MS) {
          void loadHome()
        }
      }
    } catch (error) {
      if (error?.code === 'coach_context_changed') return
      mobileResourceCache.clear()
      resetContextDomainState()
      void saveCoachStartupHome(user.id, activeContext, null).catch(() => {})
      setSelectedContextId('')
      setNotice('Could not restore the Coach workspace. Select it again when online.')
      setContextReady(true)
    }
  }, [activeContext, activeRoute, completeContextAuthority, contextAuthorityOffline, loadHome, resetContextDomainState, synchronizeContextAuthority, user?.id])

  useLayoutEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const previousState = appStateRef.current
      if (nextState === 'background') lastBackAtRef.current = 0
      appStateRef.current = nextState
      if (previousState === 'active' || nextState !== 'active' || !activeContext || contextOwnerUserId !== user?.id) return
      if (startupAuthorityPending) return
      void restoreCoachConnection()
    })
    return () => subscription.remove()
  }, [activeContext, contextOwnerUserId, restoreCoachConnection, startupAuthorityPending, user?.id])

  useEffect(() => {
    if (startupAuthorityPending || !contextAuthorityOffline || user?.isOfflineProfile || !contextOwnedByCurrentUser || isSwitchingContext) return undefined
    const retryAuthority = () => {
      if (appStateRef.current === 'active' && contextAuthorityReadyRef.current) void restoreCoachConnection()
    }
    retryAuthority()
    const retry = setInterval(retryAuthority, 5000)
    return () => clearInterval(retry)
  }, [contextAuthorityOffline, contextOwnedByCurrentUser, isSwitchingContext, restoreCoachConnection, startupAuthorityPending, user?.isOfflineProfile])

  const connectionScope = activeContext && user?.id ? JSON.stringify([user.id, activeContext.id]) : ''
  const offline = Boolean(user?.isOfflineProfile || contextAuthorityOffline || (connectionCheck?.scope === connectionScope && connectionCheck.offline))
  const workspaceChecked = checkedLiveWorkspace?.userId === user?.id && checkedLiveWorkspace?.contextId === activeContext?.id
  const checkingConnection = verifyingSavedProfile || startupAuthorityPending
    || Boolean(contextAuthorityOffline && user && !user.isOfflineProfile && !workspaceChecked)
  const useOfflineBadge = offline && !isProfileLoading && !startupAuthorityPending
  const connectionClubId = activeContext?.clubId
  useEffect(() => {
    if (!contextOwnedByCurrentUser || !connectionClubId || selectedMobileUser?.isOfflineProfile) return undefined
    return watchCoachConnection({
      isActive: () => appStateRef.current === 'active',
      probe: signal => coachSupabase.from('clubs').select('id', { head: true }).eq('id', connectionClubId).limit(1).abortSignal(signal),
      onOffline: disconnected => setConnectionCheck(current => current?.scope === connectionScope && current.offline === disconnected
        ? current : { scope: connectionScope, offline: disconnected }),
    })
  }, [connectionClubId, connectionScope, contextOwnedByCurrentUser, selectedMobileUser?.isOfflineProfile])

  useEffect(() => {
    if (!contextOwnedByCurrentUser || startupAuthorityPending || contextResolution.contexts.length === 0) return
    const request = lastNotificationResponse?.notification?.request
    const responseId = normalizeText(request?.identifier)
    if (!responseId || notificationResponseIdRef.current === responseId || notificationResponseInFlightRef.current === responseId) return
    const data = request?.content?.data
    if (!data) return
    notificationResponseInFlightRef.current = responseId
    void openCoachTarget(data).then((opened) => {
      if (opened) notificationResponseIdRef.current = responseId
    }).catch(() => {
      setNotice('Could not open this Coach notification. Try again.')
    }).finally(() => {
      if (notificationResponseInFlightRef.current === responseId) notificationResponseInFlightRef.current = ''
    })
  }, [contextOwnedByCurrentUser, contextResolution.contexts.length, lastNotificationResponse, openCoachTarget, startupAuthorityPending])

  useEffect(() => {
    const openUrl = ({ url }) => {
      if (isCoachBrandingReturn(url) || isCoachResourceReturn(url)) return
      try {
        const parsed = new URL(url)
        setPendingCoachLink({ userId: user?.id, target: {
          app: 'coach',
          contextId: parsed.searchParams.get('contextId') || '',
          conversationId: parsed.searchParams.get('conversationId') || '',
          route: parsed.searchParams.get('route') || parsed.pathname.split('/').filter(Boolean).at(-1) || '',
          roomId: parsed.searchParams.get('roomId') || '',
          targetId: parsed.searchParams.get('targetId') || '',
          teamId: parsed.searchParams.get('teamId') || '',
          type: parsed.searchParams.get('type') || '',
        } })
      } catch {
        setNotice('This Coach link could not be opened safely.')
      }
    }
    let subscribed = true
    const subscription = Linking.addEventListener('url', openUrl)
    void Linking.getInitialURL().then((url) => { if (subscribed && url) openUrl({ url }) }).catch(() => {})
    return () => { subscribed = false; subscription.remove() }
  }, [user?.id])

  useEffect(() => {
    if (!pendingCoachLink || !contextReady || startupAuthorityPending || !contextAuthorityReadyRef.current) return
    setPendingCoachLink(null)
    if (pendingCoachLink.userId === user?.id) void openCoachTarget(pendingCoachLink.target).catch(() => {})
  }, [contextReady, openCoachTarget, pendingCoachLink, readyAuthorityGeneration, startupAuthorityPending, user?.id])

  useEffect(() => {
    lastBackAtRef.current = 0
  }, [activeRoute, moreRoute, selectedContextId])

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      const action = getCoachBackPressAction({ activeRoute, moreRoute, lastBackAt: lastBackAtRef.current })
      lastBackAtRef.current = action.nextLastBackAt
      if (action.type === 'navigate') {
        setActiveRoute(action.target.activeRoute)
        setMoreRoute(action.target.moreRoute)
      } else if (action.type === 'prompt') {
        ToastAndroid.show(action.message, ToastAndroid.SHORT)
      } else {
        BackHandler.exitApp()
      }
      return true
    })
    return () => subscription.remove()
  }, [activeRoute, moreRoute])

  const selectContext = useCallback(async (contextId) => {
    if (isSwitchingContext || startupAuthorityPending) return
    const nextContext = contextResolution.contexts?.find((context) => context.id === contextId)
    if (!nextContext) {
      setNotice('That Coach context is no longer available.')
      return
    }
    setIsSwitchingContext(true)
    try {
      const authority = await synchronizeContextAuthority(nextContext)
      if (!authority.isCurrent()) return
      await writeCoachContextMarker(user.id, nextContext)
      if (!authority.isCurrent()) return
      const transition = createCoachContextTransition(activeContext, nextContext)
      if (transition.clearDomainState) resetContextDomainState(user.id, nextContext)
      const currentDestination = moreRoute || activeRoute
      const preserved = resolveCoachRoute(currentDestination, nextContext, matchdayPlanConfig)
      const target = preserved ? getCoachRouteState(preserved) : { activeRoute: 'home', moreRoute: '' }
      setActiveRoute(target.activeRoute)
      setMoreRoute(target.moreRoute)
      setSelectedContextId(nextContext.id)
      setContextOwnerUserId(user.id)
      completeContextAuthority()
      if (nextContext.clubId !== user.clubId && !authority.offline) await refreshUserProfile()
    } catch (error) {
      if (error?.code !== 'coach_context_changed') {
        mobileResourceCache.clear()
        resetContextDomainState()
        void saveCoachStartupHome(user.id, nextContext, null).catch(() => {})
        setSelectedContextId('')
        setNotice(error?.message || 'Could not change the Coach workspace. Try again online.')
        setContextReady(true)
      }
    } finally {
      setIsSwitchingContext(false)
    }
  }, [activeContext, activeRoute, completeContextAuthority, contextResolution.contexts, isSwitchingContext, matchdayPlanConfig, moreRoute, refreshUserProfile, resetContextDomainState, startupAuthorityPending, synchronizeContextAuthority, user])

  const toggleTheme = useCallback(async (next) => {
    setThemePreference(next)
    try {
      await writeCoachThemeMode(next)
    } catch {
      setNotice('Theme preference could not be saved on this device.')
    }
  }, [])

  const hasUsableHome = !homeState.error && (homeState.hasSnapshot || homeState.nextMatch || homeState.nextSession || homeState.nextCalendar)
  const canInspectOfflineAccount = Boolean(!activeContext || hasUsableHome || homeState.error)
  const inspectedOfflineAccountRef = useRef('')
  useEffect(() => {
    if (!user?.id) inspectedOfflineAccountRef.current = ''
    if (!user?.id || !canInspectOfflineAccount || verifyingSavedProfile || startupAuthorityPending
      || inspectedOfflineAccountRef.current === user.id) return undefined
    let timer
    const inspectWhenIdle = () => {
      const timeUntilIdle = 1500 - (Date.now() - lastCoachInteraction.current)
      if (timeUntilIdle > 0) {
        timer = setTimeout(inspectWhenIdle, timeUntilIdle)
        return
      }
      inspectedOfflineAccountRef.current = user.id
      void inspectCoachOfflineState(user.id).catch(() => {})
    }
    timer = setTimeout(inspectWhenIdle, 1500)
    return () => clearTimeout(timer)
  }, [user?.id, canInspectOfflineAccount, verifyingSavedProfile, startupAuthorityPending])
  useEffect(() => {
    if (!hasUsableHome) return
    const traceEntry = homeTraceRef.current
    const displayingSavedHome = homeState.stale && !homeState.timingOutcome
    const recordDisplay = traceEntry?.trace.takeDisplayMeasurements(key => (key === 'savedHomeVisible') === displayingSavedHome)
    if (activeRoute === 'home' && recordDisplay) requestAnimationFrame(() => {
      if (homeTraceRef.current === traceEntry && appStateRef.current === 'active') recordDisplay()
    })
  }, [activeRoute, hasUsableHome, homeState])
  const startupDestination = user && contextReady && (!startupAuthorityPending || hasUsableHome) && contextOwnerUserId === user.id && contextResolution.allowed
    ? (!activeContext ? 'choose' : activeRoute === 'home' && hasUsableHome ? 'home' : null) : null
  useCoachStartupScreen(startupVisible ? startupDestination : null)
  const launchReady = user?.id
    ? contextReady && contextOwnerUserId === user.id && !startupAuthorityPending && !verifyingSavedProfile
      && (!activeContext || user.isOfflineProfile || !contextAuthorityOffline || workspaceChecked)
      && (!activeContext || !contextResolution.allowed || activeRoute !== 'home'
        || hasUsableHome || Boolean(!homeState.loading && homeState.error))
    : !isProfileLoading
  useLayoutEffect(() => {
    onStartupReady?.(launchReady)
  }, [launchReady, onStartupReady])
  useEffect(() => {
    if (!startupVisible || !launchReady || selectedMobileUser?.isOfflineProfile || !contextAuthorityReadyRef.current) return
    const branding = InteractionManager.runAfterInteractions(() => void refreshCoachBranding?.())
    return () => branding.cancel()
  }, [launchReady, readyAuthorityGeneration, refreshCoachBranding, selectedMobileUser?.isOfflineProfile, startupVisible, user])

  if (isProfileLoading && !user?.id) return <LoadingScreen message="Resolving Coach access..." />
  if (!user) {
    return (
      <AccessScreen
        message={authError || 'An active Coach, Team Admin, Manager, or Club Admin membership is required.'}
        onSignOut={signOutWithPendingCheck}
        title="Coach access unavailable"
      />
    )
  }
  if (!contextReady || contextOwnerUserId !== user.id) return <LoadingScreen message="Resolving Coach access..." />
  if (!contextResolution.allowed) {
    return (
      <AccessScreen
        message={authError || 'An active operational Coach context is required.'}
        onSignOut={signOutWithPendingCheck}
        title="Coach access unavailable"
      />
    )
  }
  if (!activeContext) {
    return <CoachThemeContext.Provider value={themeContext}><SafeAreaView edges={['top', 'right', 'left']} style={styles.appShell}>
      <View style={styles.contextPickerIntro}><Text accessibilityRole="header" style={styles.screenTitle}>Choose your team or club</Text><Text style={styles.contextOptionMeta}>Select a workspace to open. Your choice will be remembered on this phone.</Text></View>
      <ContextSwitcher user={user} contexts={contextResolution.contexts} useOfflineBadge={useOfflineBadge} initial onSelect={selectContext} selectedContextId="" switching={isSwitchingContext} />
      {notice ? <Notice message={notice} onDismiss={() => setNotice('')} /> : null}
    </SafeAreaView></CoachThemeContext.Provider>
  }

  if (startupAuthorityPending && !hasUsableHome) {
    return <CoachThemeContext.Provider value={themeContext}>
      <SafeAreaView edges={['top', 'right', 'left']} style={styles.appShell}>
        <View style={styles.contextPickerIntro}>
          <Text accessibilityRole="header" style={styles.screenTitle}>{activeContext.teamName || activeContext.clubName}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.contextOptionMeta}>Checking access to your saved workspace...</Text>
          {homeState.nextMatch?.opponent ? <Text style={styles.bodyText}>Next match · {homeState.nextMatch.opponent}</Text> : null}
        </View>
      </SafeAreaView>
    </CoachThemeContext.Provider>
  }

  // Match Day keeps its controller mounted while the list and fixture each
  // get a fresh native scroll view. Other routes use the same page shell.
  const renderContentViewport = (content, { viewportKey = '', initialOffset = 0 } = {}) => (
    <ScrollView
      key={viewportKey ? scrollBounds.pageKey + '/' + viewportKey : scrollBounds.pageKey}
      {...scrollBounds.handlers}
      onLayout={event => { scrollBounds.handlers.onLayout(event); scrollBounds.restorePageOffset(initialOffset); keyboardViewport.ensureFocusedField() }}
      onContentSizeChange={(width, height) => { scrollBounds.handlers.onContentSizeChange(width, height); keyboardViewport.ensureFocusedField() }}
      testID="coach-content-scroll"
      style={{ flex: 1, minHeight: 0 }}
      contentContainerStyle={{ flexGrow: 1 }}
      scrollEnabled={contentScrollable || activeRoute === 'home'}
      contentOffset={initialOffset > 0 ? { x: 0, y: initialOffset } : undefined}
      automaticallyAdjustContentInsets={false}
      contentInset={{ top: 0, bottom: 0, left: 0, right: 0 }}
      scrollIndicatorInsets={{ top: 0, bottom: 0 }}
      automaticallyAdjustKeyboardInsets={false}
      alwaysBounceVertical={false}
      bounces={false}
      contentInsetAdjustmentBehavior="never"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      keyboardShouldPersistTaps="handled"
      onTouchStart={(event) => {
        if (pendingScrollRestoreRef.current !== null) cancelAnimationFrame(pendingScrollRestoreRef.current)
        pendingScrollRestoreRef.current = null
        scrollBounds.handlers.onTouchStart(event)
      }}
      onScrollBeginDrag={(event) => {
        if (pendingScrollRestoreRef.current !== null) cancelAnimationFrame(pendingScrollRestoreRef.current)
        pendingScrollRestoreRef.current = null
        scrollBounds.handlers.onScrollBeginDrag(event)
        Keyboard.dismiss()
      }}
      overScrollMode="never"
      scrollEventThrottle={16}
      scrollToOverflowEnabled={false}
      refreshControl={(
        activeRoute === 'home' ? (
        <RefreshControl
          colors={['transparent']}
          progressBackgroundColor="transparent"
          onRefresh={() => loadHome({ refresh: true })}
          refreshing={isRefreshing}
          tintColor="transparent"
        />
        ) : undefined
      )}
      ref={bindContentScroll}
    >
      <View collapsable={false} onLayout={event => { scrollBounds.onPageLayout(event); scrollBounds.restorePageOffset(initialOffset) }} testID="coach-page-content">
      <CoachTeamBrandingSetup
        context={activeContext} user={selectedMobileUser} apiBaseUrl={config.apiBaseUrl}
        palette={palette} prompt={activeRoute === 'home'} refreshUserProfile={refreshUserProfile}
        visible={!selectedMobileUser.isOfflineProfile && (activeRoute === 'home' || (activeRoute === 'more' && moreRoute === 'settings'))}
      />
      {!isMatchInvitesRoute ? <View testID="coach-scroll-header">
        <ContextSwitcher
          user={selectedMobileUser}
          contexts={contextResolution.contexts}
          useOfflineBadge={useOfflineBadge}
          onInteraction={markCoachInteraction}
          onSelect={selectContext}
          selectedContextId={activeContext.id}
          switching={isSwitchingContext}
        />
      </View> : null}
      <View onLayout={(event) => { contentOriginRef.current = event.nativeEvent.layout.y; currentTabTiming?.screen() }} style={[styles.content, isMatchInvitesRoute && { paddingHorizontal: 8, paddingTop: 4 }]}>
      <CoachKeyboardFocusContext.Provider value={keyboardViewport.ensureFocusedField}>
      {content}
      </CoachKeyboardFocusContext.Provider>
      </View>
      </View>
    </ScrollView>
  )

  const coachRoute = (
    <CoachRoute
      updates={updates}
      activeRoute={activeRoute}
      renderMatchDayViewport={activeRoute === 'matchday' ? renderContentViewport : undefined}
      appBadgeEnabled={appBadgeEnabled}
      biometricAvailable={biometricAvailable}
      biometricMessage={biometricMessage}
      biometricEnabled={biometricEnabled}
      biometricStateStatus={biometricStateStatus}
      context={activeContext}
      contexts={contextResolution.contexts}
      chatNotificationTarget={chatNotificationTarget}
      homeState={homeState}
      homeSectionRetries={homeSectionRetries}
      isRegisteringPush={isRegisteringPush}
      isUpdatingBiometrics={isUpdatingBiometrics}
      lastUpdatedAt={lastUpdatedAt}
      calendarTarget={calendarTarget}
      matchDayTarget={matchDayTarget}
      quickEvent={quickEvent}
      quickWorkspace={quickWorkspace}
      moreRoute={moreRoute}
      navigation={navigation}
      notificationState={notificationState}
      notificationStateStatus={notificationStateStatus}
      notificationSettingsFocusRequest={notificationSettingsFocusRequest}
      onRefreshBiometricState={() => refreshBiometricState().catch(() => {})}
      onRefreshNotificationState={() => refreshNotificationRegistration({ force: true, showLoading: true })}
      onChatNotificationTargetHandled={handleChatNotificationTargetHandled}
      onFormationBack={closeFormationWorkspace}
      onMatchDayTargetHandled={handleMatchDayTargetHandled}
      onNavigate={navigate}
      onOpenNotification={openCoachTarget}
      onNotificationModeChange={updateNotificationMode}
      onNotificationSettingsFocus={focusNotificationSettings}
      onQuickActionHandled={handleQuickActionHandled}
      onRequestScrollTo={focusContentSection}
      onRequestScrollTop={scrollContentToTop}
      onCaptureScrollPosition={scrollBounds.getOffset}
      onRestoreScrollPosition={restoreContentScrollPosition}
      onSelectContext={selectContext}
      onSelectMore={navigate}
      onSignOut={signOutWithPendingCheck}
      onTabData={currentTabTiming?.data}
      onTabActionReady={currentTabTiming?.actionReady}
      onToggleBiometrics={toggleBiometrics}
      onToggleAppBadge={toggleAppBadgeEnabled}
      onToggleTheme={toggleTheme}
      reloadHome={loadHome}
      connectionOffline={offline}
      quickAction={quickActionRequest}
      quickActionVisibility={quickActionVisibility}
      themeMode={themePreference}
      user={selectedMobileUser}
    />
  )

  return (
    <MobileActivityProvider key={`${user.id}:${activeContext.id}`} active={isRefreshing || homeState.loading} offline={offline}>
    <CoachThemeContext.Provider value={themeContext}>
      <SafeAreaView edges={['top', 'right', 'left']} onTouchStart={markCoachInteraction} onTouchMove={markCoachInteraction} style={styles.appShell}>
        <StatusBar style={themeModel.mode === 'dark' ? 'light' : 'dark'} />
        <KeyboardAvoidingView
          behavior="padding"
          enabled={Platform.OS === 'ios'}
          style={styles.keyboardShell}
        >
          {activeContext.paymentAccess.state === 'payment_required' ? (
            <StatePanel
              message="Viewing remains available, but operational changes are blocked until plan access is restored."
              title="Payment required"
              tone="warning"
            />
          ) : null}
          {notice ? <Notice message={notice} onDismiss={() => setNotice('')} /> : null}
          {!isMatchInvitesRoute ? <CoachHeader context={activeContext} connectionOffline={offline} checkingConnection={checkingConnection} useOfflineBadge={useOfflineBadge} notificationState={notificationState} notificationStateStatus={notificationStateStatus} onOpenNotificationSettings={openNotificationSettings} user={selectedMobileUser} /> : <View style={{ height: 36, alignItems: 'flex-end', paddingRight: 16 }}><MobileHeaderActivity live={config.isProduction} test={!config.isProduction} connectionOffline={offline} styles={styles} /></View>}
          {activeRoute === 'matchday' ? coachRoute : renderContentViewport(coachRoute)}
          {!keyboardVisible ? <PrimaryNavigation unread={updates.unread} activeRoute={activeRoute} bottomInset={safeAreaInsets.bottom} navigation={navigation.primary} onNavigate={navigateFromTab} platform={Platform.OS} /> : null}
          {!keyboardVisible && !checkingConnection && quickActionVisibility.ready && quickActionVisibility.enabled && !(activeRoute === 'more' && ['invites', 'feedback', 'bug'].includes(moreRoute)) ? <CoachQuickActions actions={quickActions} bottomInset={safeAreaInsets.bottom} onAction={launchQuickAction} palette={palette} userId={user.id} /> : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
      <NotificationSetupReminder appRole="coach" userId={user.id} state={notificationState} status={notificationStateStatus} offline={user.isOfflineProfile} busy={isRegisteringPush} palette={palette} onOpenSettings={openNotificationSettings} />
    </CoachThemeContext.Provider>
    </MobileActivityProvider>
  )
}

function CoachRoute(props) {
  const { activeRoute, moreRoute, user, context } = props
  const { palette } = useCoachTheme()
  const partnersPage = useMemo(() => createCoachSavedPage(user, context, 'partners'), [user, context])
  const promotionPage = useMemo(() => createCoachSavedPage(user, context, 'clubPromotion'), [user, context])
  const accountScope = `${user.id}:${context.id}:${context.authorityId}:${context.role}`
  if (activeRoute === 'home') return <><UpdatesEntry announcement palette={palette} updates={props.updates} onNavigate={props.onNavigate} /><HomeScreen {...props} /></>
  if (activeRoute === 'notifications') return <CoachNotificationsScreen {...props} key={props.context.id} />
  if (activeRoute === 'calendar') return <CoachCalendarScreen {...props} key={props.context.id} palette={palette} />
  if (activeRoute === 'players') return <CoachPlayersScreen {...props} key={props.context.id} palette={palette} />
  if (activeRoute === 'formation') return (
    <CoachFormationWorkspace initialPitchVisible={false} onBack={props.onFormationBack} palette={palette}>
      {({ onMarkerGestureEnd, onMarkerGestureStart, onPitchVisibilityChange, registerBackHandler }) => (
        <CoachFormationScreen
          {...props}
          key={props.context.id}
          onBack={props.onFormationBack}
          onMarkerGestureEnd={onMarkerGestureEnd}
          onMarkerGestureStart={onMarkerGestureStart}
          onPitchVisibilityChange={onPitchVisibilityChange}
          palette={palette}
          registerBackHandler={registerBackHandler}
        />
      )}
    </CoachFormationWorkspace>
  )
  if (activeRoute === 'matchday') return <CoachMatchDayScreen {...props} key={props.context.id} palette={palette} />
  if (activeRoute === 'sessions') return <CoachSessionsScreen {...props} key={props.context.id} palette={palette} />
  if (activeRoute === 'more') {
    if (moreRoute === 'whats-new') return <ScreenIntro title="What’s New">
      <SecondaryAction label="Back to More" onPress={() => props.onNavigate('more')} />
      <CoachUpdates palette={palette} navigation={props.navigation} onNavigate={props.onNavigate} />
    </ScreenIntro>
    if (moreRoute === 'quick-match') {
      const event = props.quickEvent?.id ? props.quickEvent : null
      return <CoachQuickMatch startMode={props.quickEvent?.startMode} startTab={props.quickEvent?.startTab} onRequestScrollTo={props.onRequestScrollTo} workspace={props.quickWorkspace} key={[accountScope, event?.id, event?.occurrenceDate].join(':')} event={event} user={user} context={context} palette={palette}
        onBack={() => event ? props.onNavigate('calendar', { sourceId: event.id, sourceType: event.kind === 'fixture' ? 'match_day' : 'calendar_event' }) : props.onNavigate('more')} />
    }
    if (['feedback', 'bug'].includes(moreRoute)) return <ScreenIntro title=""><SecondaryAction label="Back to More" onPress={() => props.onNavigate('more')} /><UserFeedbackScreen key={moreRoute} type={moreRoute} appRole="coach" textStyle={{ color: palette.textPrimary, fontSize: 16 }} headingStyle={{ color: palette.textPrimary, fontSize: 24, fontWeight: '800' }} /></ScreenIntro>
    if (moreRoute === 'notifications') return <ScreenIntro title=""><SecondaryAction label="Back to More" onPress={() => props.onNavigate('more')} /><CoachNotificationsScreen {...props} key={props.context.id} /></ScreenIntro>
    if (moreRoute === 'partners') return <ScreenIntro title=""><SecondaryAction label="Back to More" onPress={() => props.onNavigate('more')} /><CoachPartnerPromotionAction onPress={() => props.onSelectMore('club-promotion')} /><PartnersScreen key={accountScope} appRole="coach" savedPage={partnersPage} offline={user.isOfflineProfile} textStyle={{ color: palette.textPrimary, fontSize: 16 }} headingStyle={{ color: palette.textPrimary, fontSize: 24, fontWeight: '800' }} /></ScreenIntro>
    if (moreRoute === 'club-promotion') return <ScreenIntro title=""><SecondaryAction label="Back to Partners" onPress={() => props.onSelectMore('partners')} /><CoachClubPromotionScreen key={accountScope} user={user} palette={palette} savedPage={promotionPage} /></ScreenIntro>
    if (moreRoute === 'sessions') return <CoachSessionsScreen {...props} key={`${props.context.id}:sessions`} palette={palette} />
    if (['development', 'resources', 'chat', 'messages', 'polls', 'invites'].includes(moreRoute)) {
      return <CoachPhase31EScreen {...props} domain={moreRoute} key={`${props.context.id}:${moreRoute}`} palette={palette} />
    }
    return moreRoute ? <FoundationRoute route={moreRoute} {...props} /> : <MoreScreen {...props} />
  }
  return <FoundationRoute route={activeRoute} {...props} />
}

function CoachNotificationsScreen(props) {
  const { palette, styles } = useCoachTheme()
  return <CoachNotificationHistoryScreen {...props} palette={palette} styles={styles} />
}

function HomeScreen({ context, connectionOffline, homeSectionRetries = {}, homeState, onNavigate, reloadHome, user }) {
  const { palette, styles } = useCoachTheme()
  const sourceDenied = source => homeState.sourceStates?.[source] === 'denied'
  const nextMatch = sourceDenied('matches') ? null : homeState.nextMatch
  const nextSession = sourceDenied('sessions') || sourceDenied('calendar') ? null : homeState.nextSession
  const nextCalendar = sourceDenied('calendar') ? null : homeState.nextCalendar
  const hasHomeContent = Boolean(homeState.hasSnapshot || homeState.savedAt || nextMatch || nextSession || nextCalendar)
  const canOpen = route => Boolean(resolveCoachRoute(route, context, user?.matchdayPolicy))
  const attentionVisible = ['invites', 'polls', 'chat', 'development'].some(canOpen)
  const homeValue = (sources, item, format, empty, saved) => {
    const states = sources.map(source => homeState.sourceStates?.[source]).filter(Boolean)
    if (states.includes('denied')) return 'Unavailable'
    if ((states.includes('pending') || homeState.loading) && !saved && !item) return 'Loading...'
    if (states.includes('failed') && !saved) return 'Unavailable'
    return item ? format(item) : empty
  }
  const attentionFailure = source => homeState.errors?.find(error => error.startsWith(`${source}:`))
  const sectionRetries = [
    { source: 'chatRooms', route: 'chat', label: 'Chat', options: { chatOnly: true } },
    { source: 'invites', route: 'invites', label: 'Availability', options: { availabilityOnly: true } },
  ]
  const overviewFailed = homeState.errors?.some(error => !sectionRetries.some(({ source }) => error.startsWith(`${source}:`)))
  const attentionValue = (source, value) => {
    const failure = attentionFailure(source)
    if (!failure) return homeState.homeSources?.[source] ? value || 0 : 'Loading...'
    return homeState.homeSources?.[source] && !/permission denied|row.level security|not authori[sz]ed/i.test(failure) ? `${value || 0} (saved)` : 'Unavailable'
  }

  return (
    <View style={styles.stack}>
      {connectionOffline && homeState.stale && homeState.savedAt ? <Text style={styles.helperText}>Last saved {formatDateTime(homeState.savedAt)}</Text> : null}
      {homeState.loading && !hasHomeContent ? <Text accessibilityLiveRegion="polite" style={styles.helperText}>Loading your Coach overview...</Text> : null}
      {homeState.error ? <StatePanel actionLabel="Try again" message={homeState.error} onAction={reloadHome} title="Overview unavailable" tone="danger" /> : null}
      {overviewFailed && !homeState.stale ? <Pressable accessibilityRole="button" accessibilityLabel="Retry unavailable overview information" onPress={() => reloadHome({ refresh: true })} style={{ paddingVertical: 8 }}><Text style={styles.helperText}>Some overview information could not refresh. Tap to retry.</Text></Pressable> : null}
      {!homeState.error || hasHomeContent ? <><View style={styles.iconList}>
        {user?.id && context.teamId ? <TeamLeagueLinkRow client={coachSupabase} coach palette={palette} scope={coachTeamLeagueScope(user, context.teamId)} styles={styles} /> : null}
        {canOpen('calendar') ? <HomeNextRow
          iconKey="route.calendar"
          label="Next Calendar item"
          meta={[nextCalendar?.title, !sourceDenied('calendar') && homeState.homeSavedSources?.calendar ? 'Saved' : ''].filter(Boolean).join(' | ')}
          onPress={() => onNavigate('calendar', nextCalendar ? { eventId: nextCalendar.id, sourceId: nextCalendar.sourceId, sourceType: nextCalendar.sourceType, occurrenceDate: nextCalendar.occurrenceDate || nextCalendar.calendarDate } : null)}
          value={homeValue(['calendar'], nextCalendar, item => formatDateTime(item.startsAt), 'No upcoming Calendar item', homeState.homeSavedSources?.calendar)}
        /> : null}
        {context.teamId ? (
          <>
            {canOpen('matchday') ? <HomeNextRow
              iconKey="coach.match"
              label="Next match"
              meta={[nextMatch?.opponent, !sourceDenied('matches') && homeState.homeSavedSources?.matches ? 'Saved' : ''].filter(Boolean).join(' | ')}
              onPress={() => onNavigate('matchday', nextMatch?.id ? { fixtureId: nextMatch.id } : null)}
              value={homeValue(['matches'], nextMatch, formatFixtureDateTime, 'No upcoming match', homeState.homeSavedSources?.matches)}
            /> : null}
            {canOpen('sessions') ? <HomeNextRow
              iconKey="coach.session"
              label="Next session"
              meta={[nextSession?.title || nextSession?.type, !sourceDenied('sessions') && !sourceDenied('calendar') && homeState.homeSavedSources?.sessions ? 'Saved' : ''].filter(Boolean).join(' | ')}
              onPress={() => onNavigate('sessions')}
              value={homeValue(['sessions', 'calendar'], nextSession, item => formatDateTime(item.startsAt || `${item.sessionDate || item.session_date}${item.startTime || item.start_time ? `T${item.startTime || item.start_time}` : ''}`), 'No upcoming session', homeState.homeSavedSources?.sessions)}
            /> : null}
          </>
        ) : <EmptyPanel message="Choose a Team context to see Team fixtures, Players, and Sessions." title="Club overview" />}
      </View>
      {attentionVisible ? <IconSection iconKey="coach.attention" title="Operational attention">
        <View style={styles.iconStatGrid}>
          {canOpen('invites') ? <IconStat iconKey="coach.availability" label="Availability next 7 days" onPress={() => onNavigate('invites')} value={attentionValue('invites', homeState.pendingAvailability)} /> : null}
          {canOpen('polls') ? <IconStat iconKey="coach.polls" label="Active Polls" onPress={() => onNavigate('polls')} value={attentionValue('polls', homeState.activePolls)} /> : null}
          {canOpen('chat') ? <IconStat iconKey="coach.chat" label="Unread Chat" onPress={() => onNavigate('chat')} value={attentionValue('chatRooms', homeState.unreadChat)} /> : null}
          {canOpen('development') ? <IconStat iconKey="coach.development" label="Open development" onPress={() => onNavigate('development')} value={attentionValue('development', homeState.developmentRecords)} /> : null}
        </View>
        {!user?.isOfflineProfile ? sectionRetries.map(({ source, route, label, options }) => {
          if (!canOpen(route) || !attentionFailure(source)) return null
          const retrying = Boolean(homeSectionRetries[source])
          return <Pressable key={source} accessibilityRole="button" accessibilityLabel={`Retry ${label}`}
            accessibilityState={{ busy: retrying, disabled: retrying }} disabled={retrying}
            onPress={() => reloadHome({ ...options, retrySection: true })} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text accessibilityLiveRegion="polite" style={styles.helperText}>{retrying ? `Retrying ${label}…` : `Retry ${label}`}</Text>
          </Pressable>
        }) : null}
        {canOpen('invites') ? <Text style={styles.helperText}>Availability covers the next 7 days. Tap the count to see all outstanding requests.</Text> : null}
      </IconSection> : null}</> : null}

    </View>
  )
}

function FoundationRoute({ context, route, ...props }) {
  const { palette, styles } = useCoachTheme()
  const { user, refreshUserProfile } = useMobileAuth()
  const titles = {
    calendar: 'Calendar', chat: 'Chat', club: 'Club', development: 'Development', matchday: 'Match Day', payment: 'Plan access',
    invites: 'Invites and availability', messages: 'Messages', players: 'Players', polls: 'Polls', resources: 'Resources', sessions: 'Sessions', settings: 'Settings', team: 'Team',
  }
  if (route === 'settings') return <SettingsScreen context={context} {...props} />
  if (route === 'team') {
    return (
      <ScreenIntro copy="Canonical Team identity, operational scope, branding, and governed administration boundary." title="Team">
        <Section title="Current Team">
          <InfoRow label="Team" value={context.teamName || 'Team'} />
          <InfoRow label="Club" value={context.clubName} />
          <InfoRow label="Role" value={context.roleLabel} />
          <InfoRow label="Plan access" value={context.paymentAccess.state} />
          <InfoRow label="Branding" value={context.teamAccent ? 'Team accent' : context.clubAccent ? 'Club accent' : 'Football Player fallback'} />
        </Section>
        <Section title="Operational Team tools">
          <View style={styles.quickGrid}>
            <SecondaryAction label="Players" onPress={() => props.onNavigate('players')} />
            <SecondaryAction label="Sessions" onPress={() => props.onNavigate('sessions')} />
            <SecondaryAction label="Resources" onPress={() => props.onNavigate('resources')} />
          </View>
          <Text style={styles.helperText}>Team transfer, archive and destructive administration remain in the web portal.</Text>
        </Section>
        <CoachTeamAdministration createSavedPage={createCoachSavedPage} key={`coaches:${context.id}`} user={props.user} context={context} palette={palette} styles={styles} section="coaches" />
      </ScreenIntro>
    )
  }
  if (route === 'club') {
    return (
      <ScreenIntro copy="Canonical Club identity, branding, operational scope, and governed administration boundary." title="Club">
        <Section title="Current Club">
          <InfoRow label="Club" value={context.clubName} />
          <InfoRow label="Role" value={context.roleLabel} />
          <InfoRow label="Workspace" value={context.workspaceScope} />
          <InfoRow label="Plan access" value={context.paymentAccess.state} />
          <InfoRow label="Branding" value={context.clubAccent ? 'Club accent' : 'Football Player fallback'} />
        </Section>
        <Section title="Operational Club tools">
          <SecondaryAction label="Club Calendar" onPress={() => props.onNavigate('calendar')} />
          <SecondaryAction label="Resources" onPress={() => props.onNavigate('resources')} />
          <SecondaryAction label="Chat" onPress={() => props.onNavigate('chat')} />
          <Text style={styles.helperText}>Club-wide Coaches, plan ownership, archive, and settings administration remain in the authoritative web workflow.</Text>
        </Section>
      </ScreenIntro>
    )
  }
  if (route === 'payment') {
    const currentPlanKey = String(context.planKey || '').trim().toLowerCase()
    const currentPlan = currentPlanKey === 'matchday'
      ? 'Matchday'
      : currentPlanKey === 'team'
        ? 'Team'
        : currentPlanKey === 'club'
          ? 'Club'
          : context.planKey || 'No active plan key'
    const accessStatus = context.paymentAccess.state === 'active'
      ? 'Active'
      : context.paymentAccess.state === 'payment_required'
        ? 'Action needed'
        : 'Check your plan'
    const teamMonthly = quoteSubscription({ planKey: 'team', teamCapacity: 1, billingCycle: 'monthly' })
    const teamAnnual = quoteSubscription({ planKey: 'team', teamCapacity: 1, billingCycle: 'annual' })
    const clubMonthly = quoteSubscription({ planKey: 'club', teamCapacity: 20, billingCycle: 'monthly', offerKey: 'club_20' })
    const clubAnnual = quoteSubscription({ planKey: 'club', teamCapacity: 20, billingCycle: 'annual', offerKey: 'club_20' })
    const formatPrice = pence => `£${(pence / 100).toFixed(2)}`
    return (
      <ScreenIntro copy="See what your current plan includes and compare the plans available for your team or club." title="Plan access">
        <Section compact title="Current plan">
          <InfoRow label="Plan" value={currentPlan} />
          <InfoRow label="Status" value={accessStatus} />
          <InfoRow label="Allowance" value={['matchday', 'team'].includes(currentPlanKey) ? '1 team' : 'Your existing team allowance'} />
          {currentPlanKey === 'matchday' ? <Text style={styles.helperText}>Includes core Match Day tools, Players, Calendar and parent updates for your team.</Text> : null}
        </Section>
        <Section compact title="Upgrade options">
          {currentPlanKey !== 'team' && currentPlanKey !== 'club' ? <>
            <InfoRow label="Team" value={`${formatPrice(teamMonthly.chargePence)}/month or ${formatPrice(teamAnnual.chargePence)}/year`} />
            <Text style={styles.helperText}>Everything at one-team level, including training, development, polls, resources, chat and branding. Save {formatPrice(teamAnnual.annualSavingsPence)} with an annual plan.</Text>
          </> : null}
          {currentPlanKey !== 'club' ? <>
            <InfoRow label="Club" value={`From ${formatPrice(clubMonthly.chargePence)}/month or ${formatPrice(clubAnnual.chargePence)}/year`} />
            <Text style={styles.helperText}>Everything across the whole club, including Club management, shared oversight, branding and analytics. Includes up to 20 teams and saves {formatPrice(clubAnnual.annualSavingsPence)} with an annual plan.</Text>
            <InfoRow label="More than 20 teams" value="Contact us for a quote" />
          </> : <Text style={styles.helperText}>Your Club plan already provides the full club package.</Text>}
          <Text style={styles.helperText}>Annual plans provide 12 months for the price of 10.</Text>
          <CoachUpgradeAction key={`${user.id}:${context.id}`} user={props.user || user} context={context} palette={palette} apiBaseUrl={getMobileRuntimeConfig('coach').apiBaseUrl} refreshUserProfile={refreshUserProfile} />
        </Section>
      </ScreenIntro>
    )
  }
  return (
    <ScreenIntro copy="This route is not part of the final authorised Coach mobile navigation contract." title={titles[route] || 'Coach'}>
      <StatePanel
        message="Return to Home and use the visible role-scoped navigation. No hidden route is available."
        title="Route unavailable"
        tone="warning"
      />
    </ScreenIntro>
  )
}

function MoreScreen({ context, navigation, onSelectMore, updates }) {
  const role = coachTutorialRole(context)
  const { palette } = useCoachTheme()
  return (
    <ScreenIntro copy="Open the Coach tools available for this role and context." title="More">
      <PartnersBanner onPress={() => onSelectMore('partners')} />
      <UpdatesEntry palette={palette} updates={updates} onNavigate={onSelectMore} />
      <TutorialMenu key={role} role={role}
        accent={palette.accentText} text={palette.textPrimary} border={palette.border} />
      <IconMenu accessibilityLabel="More tools" Icon={CoachIcon} palette={palette} onSelect={onSelectMore} polished
        items={navigation.more.filter(route => !['club-promotion', 'partners', 'whats-new'].includes(route.key)).map(route => ({ key: route.key, label: route.label, iconKey: getCoachRouteIconKey(route.key === 'quick-match' ? 'matchday' : route.key), hint: route.description || `Opens ${route.label}`, description: route.description }))} />
    </ScreenIntro>
  )
}

function CoachPartnerPromotionAction({ onPress }) {
  const { palette, styles } = useCoachTheme()
  return (
    <Pressable accessibilityHint="Opens your personal Coach offer code and QR" accessibilityLabel="Give a club 50% off" accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.partnerPromotionRow, pressed && styles.pressed]}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.partnerPromotionIcon, { backgroundColor: palette.selected, borderColor: palette.accent }]}>
        <CoachIcon color={palette.accentText} iconKey="more.club-promotion" size={30} />
        <View style={[styles.partnerPromotionBadge, { backgroundColor: palette.accent }]}><Text style={[styles.partnerPromotionBadgeText, { color: palette.accentForeground }]}>50%</Text></View>
      </View>
      <View style={styles.menuCopy}>
        <Text style={styles.iconEyebrow}>Coach referral offer</Text>
        <Text style={styles.menuText}>Give a club 50% off</Text>
        <Text style={styles.helperText}>Share your personal code, link or QR.</Text>
      </View>
      <CoachIcon iconKey="action.open" size={22} />
    </Pressable>
  )
}

function CoachDisplayName({ user, offline }) {
  const { palette, styles } = useCoachTheme()
  const { refreshUserProfile } = useMobileAuth()
  const current = user.displayName || user.name || ''
  const [draft, setDraft] = useState(null)
  const [savedName, setSavedName] = useState(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const inFlight = useRef(false)
  const saved = savedName ?? current
  const value = (draft ?? saved).trim()
  const disabled = saving || offline || !value || value === saved || value.length > 80
  async function save() {
    if (disabled || inFlight.current) return
    inFlight.current = true
    setSaving(true)
    setNotice('')
    try {
      const { data, error } = await coachSupabase.rpc('set_own_coach_display_name', {
        expected_user_id: user.id, new_display_name: value,
      })
      if (error || data !== value) throw new Error('Name not confirmed')
      setSavedName(data)
      setDraft(null)
      setNotice('Display name saved.')
      // Refresh can return the encrypted snapshot before the live profile replaces it.
      void refreshUserProfile().catch(() => setNotice('Name saved. Reconnect to refresh your profile.'))
    } catch {
      setNotice('Could not confirm your display name. Check your connection and try again.')
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }
  return <View style={{ gap: 8 }}>
    <Text style={styles.bodyText}>Display name</Text>
    <TextInput accessibilityLabel="Display name" autoCapitalize="words" autoCorrect={false} maxLength={80}
      value={draft ?? saved} editable={!saving && !offline} onChangeText={text => { setDraft(text); setNotice('') }}
      style={{ minHeight: 48, fontSize: 16, color: palette.textPrimary, borderBottomWidth: 1, borderBottomColor: palette.border }}
      returnKeyType="done" onSubmitEditing={save} />
    {offline ? <Text style={styles.bodyText}>Reconnect to change your display name.</Text> :
      <PrimaryAction label={saving ? 'Saving name...' : 'Save display name'} disabled={disabled} onPress={save} />}
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.bodyText}>{notice}</Text> : null}
  </View>
}

function SettingsScreen({
  appBadgeEnabled,
  biometricAvailable,
  biometricMessage,
  biometricEnabled,
  biometricStateStatus,
  context,
  connectionOffline,
  isRegisteringPush,
  isUpdatingBiometrics,
  lastUpdatedAt,
  notificationState,
  notificationStateStatus,
  notificationSettingsFocusRequest,
  onNotificationModeChange,
  onNotificationSettingsFocus,
  onRefreshBiometricState,
  onRefreshNotificationState,
  onSignOut,
  onToggleBiometrics,
  onToggleAppBadge,
  onToggleTheme,
  quickActionVisibility,
  reloadHome,
  themeMode,
  user,
}) {
  const { palette, styles } = useCoachTheme()
  const appVersion = Application.nativeApplicationVersion || Constants.expoConfig?.version || 'development'
  const build = Application.nativeBuildVersion || (Platform.OS === 'ios'
    ? Constants.expoConfig?.ios?.buildNumber || 'development'
    : Constants.expoConfig?.android?.versionCode || 'development')
  const biometricStateReady = biometricStateStatus === MOBILE_SETTING_LOAD_STATES.READY
  const biometricStateLoading = biometricStateStatus === MOBILE_SETTING_LOAD_STATES.LOADING
  const notificationStateLoading = notificationStateStatus === MOBILE_SETTING_LOAD_STATES.LOADING
  const hasKnownNotificationState = Boolean(notificationState)
  const [cacheState, setCacheState] = useState(null)
  const [attendanceVisibility, setAttendanceVisibility] = useState({ enabled: true, error: '', saving: false, scopeKey: '' })
  const attendanceVisibilityUser = useMemo(() => ({
    activeTeamId: context.teamId,
    role: context.role,
    roleRank: context.roleRank,
  }), [context.role, context.roleRank, context.teamId])
  const canChooseAttendanceVisibility = !user.isOfflineProfile && canChooseTrainingAttendanceVisibility(attendanceVisibilityUser)
    && isMobileRouteAllowed(user, 'sessions', user?.matchdayPolicy)
  const teamSettingsActor = useRef(user)
  useEffect(() => { teamSettingsActor.current = user }, [user])
  const teamSettingsScope = `${user.id}:${context.id}:${context.authorityId}:${context.teamId}:${context.role}:${context.roleRank}:${user.hasActivePlanAccess}:${user.status}`
  useEffect(() => {
    const actor = teamSettingsActor.current
    if (!context.teamId || actor.isOfflineProfile) return
    void readMobileResource(actor, `coach:team-administration:${context.id}:reminders`, () => readCoachTeamAdministration(actor), { force: true }).catch(() => {})
    if (Number(context.roleRank) >= 70) void readMobileResource(actor, `coach:team-administration:${context.id}:coaches`, () => readCoachTeamCoaches(actor), { force: true }).catch(() => {})
  }, [teamSettingsScope, context.id, context.teamId, context.roleRank])
  useEffect(() => {
    let mounted = true
    void inspectCoachOfflineState(user.id).then((state) => { if (mounted) setCacheState(state) }).catch(() => { if (mounted) setCacheState({ hasDocument: false, status: 'unavailable' }) })
    return () => { mounted = false }
  }, [lastUpdatedAt, user.id])
  useEffect(() => {
    let active = true

    if (!canChooseAttendanceVisibility) {
      return () => { active = false }
    }

    void getTrainingAttendanceVisibility(coachSupabase, attendanceVisibilityUser)
      .then((enabled) => {
        if (active) setAttendanceVisibility({ enabled, error: '', saving: false, scopeKey: context.id })
      })
      .catch(() => {
        if (active) setAttendanceVisibility((current) => ({ ...current, error: 'Training attendance visibility could not be loaded.', scopeKey: context.id }))
      })

    return () => { active = false }
  }, [attendanceVisibilityUser, canChooseAttendanceVisibility, context.id, user.id])

  const changeAttendanceVisibility = async (enabled) => {
    if (!canChooseAttendanceVisibility || attendanceVisibility.saving) return
    const previous = attendanceVisibility.enabled
    setAttendanceVisibility({ enabled, error: '', saving: true, scopeKey: context.id })
    try {
      const saved = await setTrainingAttendanceVisibility(coachSupabase, attendanceVisibilityUser, enabled)
      setAttendanceVisibility({ enabled: saved, error: '', saving: false, scopeKey: context.id })
    } catch (error) {
      setAttendanceVisibility({
        enabled: previous,
        error: error?.message || 'Training attendance visibility could not be saved.',
        saving: false,
        scopeKey: context.id,
      })
    }
  }
  return (
    <ScreenIntro title="Settings">
      <IconSettings palette={palette} Icon={CoachIcon} focusRequest={notificationSettingsFocusRequest}
        onNavigate={() => onNotificationSettingsFocus?.(0)}
        footer={<SecondaryAction label="Log out" onPress={onSignOut} />}>
      <SettingsSection id="account" label="Account" iconKey="settings.account">
      <Section compact iconKey="settings.account" title="Account">
        <CoachDisplayName key={user.id} user={user} offline={user.isOfflineProfile || connectionOffline} />
        <InfoRow iconName="mail-outline" label="Email" value={user.email} />
        <InfoRow iconName="shield" label="Role" value={context.roleLabel} />
        <InfoRow iconName="groups" label="Context" value={context.teamName || context.clubName} />
        {canChooseAttendanceVisibility ? <SettingRow
          copy={attendanceVisibility.error || 'Turn this off if you should not appear in upcoming Training Coach attendance lists or receive those attendance prompts.'}
          label="Show me in Training attendance"
        >
          {attendanceVisibility.scopeKey !== context.id ? <BrandLoader /> : <Switch
            accessibilityLabel="Show me in Training attendance"
            disabled={attendanceVisibility.saving}
            onValueChange={(enabled) => void changeAttendanceVisibility(enabled)}
            value={attendanceVisibility.enabled}
          />}
        </SettingRow> : null}
      </Section>
      </SettingsSection>
      {context.teamId ? <SettingsSection id="team-league" label="Team" iconKey="more.team">
        <TeamLeagueLinkSettings key={teamLeagueScopeKey(coachTeamLeagueScope(user, context.teamId))} client={coachSupabase} palette={palette} scope={coachTeamLeagueScope(user, context.teamId)} />
      </SettingsSection> : null}
      {context.teamId ? <SettingsSection id="team-reminders" label="Team reminders" iconKey="settings.notifications">
        <CoachTeamAdministration createSavedPage={createCoachSavedPage} key={`reminders:${context.id}`} user={user} context={context} palette={palette} styles={styles} section="reminders" />
      </SettingsSection> : null}
      {context.teamId && Number(context.roleRank) >= 70 ? <SettingsSection id="team-coaches" label="Add a coach" iconKey="action.add-player">
        <CoachTeamAdministration createSavedPage={createCoachSavedPage} key={`settings-coaches:${context.id}`} user={user} context={context} palette={palette} styles={styles} section="coaches" />
      </SettingsSection> : null}
      <SettingsSection id="display" label="Display" iconKey="settings.appearance">
      <Section compact iconKey="settings.appearance" title="Appearance">
        <Text style={styles.bodyText}>System follows this device's appearance. Your choice is remembered on this device.</Text>
        <DeviceThemeChoices value={themeMode} onChange={onToggleTheme} palette={palette} />
        <SettingRow copy={quickActionVisibility?.error || 'Hide the floating + button when taking screenshots. Remembered on this device.'} label="Show quick-action + button">
          <Switch accessibilityLabel="Show quick-action + button" disabled={!quickActionVisibility?.ready || quickActionVisibility.saving} onValueChange={quickActionVisibility?.toggle} value={quickActionVisibility?.enabled ?? true} />
        </SettingRow>
      </Section>
      </SettingsSection>
      {user.activeTeamId && isMobileRouteAllowed(user, 'matchday', user?.matchdayPolicy) && (getWorkspaceScope(user).key !== 'club' || (user.role === 'admin' && Number(user.roleRank) >= 90)) ? <SettingsSection id="kits" label="Team kits" iconKey="matchday">
        <CoachTeamKitSettings key={`${user.clubId}:${user.activeTeamId}:${context.authorityId}:${context.role}`} context={context} createSavedPage={createCoachSavedPage} palette={palette} user={user} />
      </SettingsSection> : null}
      <SettingsSection id="security" label="Security" iconKey="settings.security">
      <Section compact iconKey="settings.security" title="Device security">
        <SettingRow
          copy={biometricStateLoading
            ? 'Checking the saved biometric setting on this device.'
            : biometricStateStatus === MOBILE_SETTING_LOAD_STATES.ERROR
              ? 'The saved biometric setting could not be read. It has not been changed.'
              : biometricMessage || 'Use Face ID or fingerprint, with your device passcode as a fallback.'}
          label="Biometric lock"
        >
          {biometricStateLoading || isUpdatingBiometrics ? <BrandLoader /> : biometricStateReady ? (
            <Switch accessibilityLabel="Biometric lock" onValueChange={onToggleBiometrics} value={biometricEnabled} />
          ) : <SecondaryAction label="Retry" onPress={onRefreshBiometricState} />}
        </SettingRow>
        {biometricStateReady && !biometricAvailable ? <View style={styles.stack}>
          <SecondaryAction label="Check device authentication again" onPress={onRefreshBiometricState} />
          <SecondaryAction label="Open device settings" onPress={() => Linking.openSettings()} />
        </View> : null}
      </Section>
      </SettingsSection>
      <SettingsSection id="notifications" label="Notifications" iconKey="settings.notifications">
      <Section compact iconKey="settings.notifications" title="Notifications">
        <InfoRow
          label="Status"
          value={notificationStateLoading
            ? 'Checking this device'
            : hasKnownNotificationState
            ? getCoachNotificationStatusLabel(notificationState)
            : 'Unable to verify'}
        />
        {notificationStateLoading || !hasKnownNotificationState || !notificationState.registered ? <Text style={styles.bodyText}>{notificationStateLoading
          ? 'Restoring the saved notification setting for this device.'
          : hasKnownNotificationState
          ? notificationState.message || 'Not enabled on this device.'
          : 'Notification status could not be read. No setting has been changed.'}</Text> : null}
        {notificationStateStatus === MOBILE_SETTING_LOAD_STATES.ERROR && hasKnownNotificationState ? <Text style={styles.helperText}>The latest check failed. The last confirmed setting is shown and has not been changed.</Text> : null}
        <NotificationCategorySettings key={user.id} app="coach" userId={user.id} palette={palette} Icon={CoachIcon}
          allowedKeys={[
            ...(resolveCoachRoute('invites', context, user?.matchdayPolicy) ? ['invites', 'invite_replies'] : []),
            ...(resolveCoachRoute('chat', context, user?.matchdayPolicy) ? ['chats'] : []),
          ]}
        />
        {notificationStateLoading || !hasKnownNotificationState ? (
          notificationStateLoading ? <BrandLoader /> : <PrimaryAction disabled={isRegisteringPush} label="Retry notification check" onPress={onRefreshNotificationState} />
        ) : <SecondaryAction disabled={isRegisteringPush} label={notificationState.preferenceEnabled ? 'Pause all push alerts on this device' : 'Enable push alerts on this device'} onPress={() => onNotificationModeChange(notificationState.preferenceEnabled ? 'off' : 'minimal')} />}
        {notificationStateStatus === MOBILE_SETTING_LOAD_STATES.ERROR && hasKnownNotificationState ? <SecondaryAction disabled={isRegisteringPush} label="Refresh notification status" onPress={onRefreshNotificationState} /> : null}
        {hasKnownNotificationState && !notificationState.permissionGranted && (notificationState.permissionStatus === 'denied' || notificationState.canAskAgain === false) ? <SecondaryAction disabled={isRegisteringPush} label="Open device notification settings" onPress={() => Linking.openSettings()} /> : null}
        <SettingRow copy="Show unread updates on the app icon." label="App icon badge">
          <Switch
            accessibilityLabel="App icon badge"
            trackColor={{ false: palette.borderStrong || palette.border, true: palette.nativeSwitchTrackOn }}
            thumbColor={palette.nativeSwitchThumb}
            disabled={isRegisteringPush}
            onValueChange={onToggleAppBadge}
            value={appBadgeEnabled}
          />
        </SettingRow>
      </Section>
      </SettingsSection>
      <SettingsSection id="sync" label="Offline & sync" iconKey="settings.sync">
      <Section compact iconKey="settings.sync" title="Offline and sync">
        <InfoRow label="Last refreshed" value={lastUpdatedAt ? formatDateTime(lastUpdatedAt) : 'Not yet refreshed'} />
        <InfoRow label="Saved information" value={cacheState?.hasDocument ? 'Saved securely on this device' : 'Open your team while online to prepare'} />
        <Text style={styles.helperText}>Your selected team and upcoming fixtures save automatically while you use Coach. Saved goals, cards and substitutions sync when you reconnect.</Text>
        <CoachOfflineReadiness key={`${user.id}:${context.id}`} user={user} context={context} styles={styles} />
      </Section>
      </SettingsSection>
      <SettingsSection id="speed" label="Speed diagnostics" iconKey="settings.sync">
      <Section compact iconKey="settings.sync" title="Speed diagnostics">
        <CoachSpeedDiagnostics connectionOffline={connectionOffline} reloadHome={reloadHome} styles={styles} />
      </Section>
      </SettingsSection>
      <SettingsSection id="app" label="App info" iconKey="settings.app">
      <Section compact iconKey="settings.app" title="About the app">
        <InfoRow label="Club" value={context.clubName} />
        <InfoRow label="Version" value={appVersion} />
        <InfoRow label="Build" value={String(build)} />
      </Section>
      </SettingsSection>
      </IconSettings>
    </ScreenIntro>
  )
}

function CoachHeader({ context, connectionOffline, checkingConnection, useOfflineBadge, notificationState, notificationStateStatus, onOpenNotificationSettings, user }) {
  const { branding, palette, styles } = useCoachTheme()
  const logoUrl = useCoachSavedBadge(user, context, branding.logoUrl, useOfflineBadge)
  const logoKey = `${context.id || context.clubId}:${logoUrl}`
  const [logoState, setLogoState] = useState({ key: logoKey, failed: false })
  if (logoState.key !== logoKey) setLogoState({ key: logoKey, failed: false })
  const showClubLogo = Boolean(logoUrl && (logoState.key !== logoKey || !logoState.failed))
  useEffect(() => {
    // Returning to the app gives a failed remote logo another chance to load.
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') setLogoState({ key: logoKey, failed: false })
    })
    return () => subscription.remove()
  }, [logoKey])
  const source = showClubLogo ? { uri: logoUrl } : require('./assets/football-player-logo.png')
  return (
    <View style={styles.header}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none"
        style={styles.headerArtwork} testID="coach-header-artwork">
        <ClubFeatureWave color={palette.accentText} />
      </View>
      <Image
        key={showClubLogo ? logoKey : 'football-player'}
        accessibilityIgnoresInvertColors
        accessibilityLabel={showClubLogo ? `${context.clubName} logo` : 'Football Player logo'}
        onError={showClubLogo ? () => setLogoState(previous => previous.key === logoKey ? { key: logoKey, failed: true } : previous) : undefined}
        resizeMode="contain"
        source={source}
        style={styles.logo}
        testID="coach-header-badge"
      />
      <View style={styles.headerCopy}>
        <Text numberOfLines={1} style={styles.headerTitle}>{context.clubName}</Text>
        <Text numberOfLines={1} style={styles.headerMeta}>{context.teamName || 'Club context'} | {user.roleLabel}</Text>
      </View>
      <NotificationStatusButton
        notificationState={notificationState}
        notificationStateStatus={notificationStateStatus}
        onPress={onOpenNotificationSettings}
      />
      {checkingConnection
        ? <Text accessibilityLabel="Checking connection" style={styles.testBadgeText}>Checking</Text>
        : <MobileHeaderActivity live={config.isProduction} test={!config.isProduction} connectionOffline={connectionOffline ?? Boolean(user.isOfflineProfile)} styles={styles} />}
    </View>
  )
}

function NotificationStatusButton({ notificationState, notificationStateStatus, onPress }) {
  const { palette, styles } = useCoachTheme()
  const indicator = getMobileNotificationIndicator(notificationState, notificationStateStatus)
  return (
    <Pressable
      accessibilityHint="Opens the Notifications section in Settings"
      accessibilityLabel={indicator.accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.notificationStatusButton, pressed && styles.pressed]}
    >
      <CoachIcon color={indicator.enabled ? palette.accentText : palette.textMuted} iconKey={indicator.iconKey} size={27} />
    </Pressable>
  )
}

function ContextOptionBadge({ logoUrl: remoteUrl, user, context, styles, useOfflineBadge }) {
  const logoUrl = useCoachSavedBadge(user, context, remoteUrl, useOfflineBadge)
  const [failedUri, setFailedUri] = useState('')
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') setFailedUri('')
    })
    return () => subscription.remove()
  }, [logoUrl])
  const showLogo = logoUrl && failedUri !== logoUrl
  return <Image key={showLogo ? logoUrl : 'football-player'} accessible={false} resizeMode="contain" onError={showLogo ? () => setFailedUri(logoUrl) : undefined}
    source={showLogo ? { uri: logoUrl } : require('./assets/football-player-logo.png')} style={styles.contextBadge} />
}

function ContextSwitcher({ contexts, user, initial = false, onInteraction, onSelect, selectedContextId, switching = false, useOfflineBadge }) {
  const { palette, styles } = useCoachTheme()
  const [open, setOpen] = useState(false)
  const preparation = useCoachAccountPreparationStatus(user, contexts, open || initial)
  if (contexts.length < 2 && !initial) return null
  const selected = contexts.find(context => context.id === selectedContextId)
  const groups = contexts.reduce((result, context) => {
    if (!result[context.clubId]) result[context.clubId] = []
    result[context.clubId].push(context)
    return result
  }, {})
  const options = <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingBottom: 24 }}>
    {Object.entries(groups).map(([clubId, clubContexts]) => <View key={clubId}>
      <Text style={[styles.contextLabel, { paddingTop: 18, paddingBottom: 6 }]}>{clubContexts[0]?.clubName || 'Club'}</Text>
      {clubContexts.map(context => {
        const isSelected = context.id === selectedContextId
        const { logoUrl } = resolveCoachBranding(context)
        return <Pressable
          accessibilityLabel={`${context.teamName || 'Club admin'}, ${context.clubName}, ${context.roleLabel}`}
          accessibilityRole="button"
          accessibilityState={{ disabled: switching, selected: isSelected }}
          disabled={switching}
          key={context.id}
          onPress={() => { setOpen(false); void onSelect(context.id) }}
          style={({ pressed }) => [styles.contextPickerRow, isSelected && styles.contextPickerRowSelected, pressed && styles.pressed]}
        >
          <ContextOptionBadge key={`${user.id}:${context.id}:${logoUrl}`} user={user} context={context} logoUrl={logoUrl} styles={styles} useOfflineBadge={useOfflineBadge} />
          <View style={styles.contextPickerCopy}>
            <Text style={styles.contextOptionTitle}>{context.teamName || 'Club admin'}</Text>
            <Text style={styles.contextOptionMeta}>{context.roleLabel}</Text>
            <Text style={styles.contextOptionMeta}>{coachAccountOfflineLabel(preparation[context.id])}</Text>
          </View>
          {isSelected ? <View style={styles.contextPickerIndicator}><CoachIcon color={palette.accentText} name="check-circle" size={20} /><Text style={styles.contextPickerSelectedText}>Selected</Text></View>
            : <CoachIcon color={palette.textMuted} name="chevron-right" size={20} />}
        </Pressable>
      })}
    </View>)}
  </ScrollView>
  if (initial) return options
  return <View style={styles.contextShell}>
    <View style={styles.contextSwitchRow}>
      <Text numberOfLines={2} style={[styles.contextOptionTitle, styles.contextPickerCopy]}>{selected?.teamName || selected?.clubName || 'Choose team'}</Text>
      <Pressable accessibilityLabel="Change team or club" accessibilityRole="button" onPress={() => setOpen(true)} style={({ pressed }) => [styles.contextSwitchButton, pressed && styles.pressed]}>
        <Text style={styles.contextSwitchButtonText}>Change team or club</Text>
        <CoachIcon name="chevron-right" color={palette.accentForeground} size={16} />
      </Pressable>
    </View>
    <Modal animationType="slide" navigationBarTranslucent={false} onRequestClose={() => setOpen(false)} presentationStyle="fullScreen" statusBarTranslucent={false} visible={open}>
      <SafeAreaProvider>
      <SafeAreaView accessibilityViewIsModal edges={['top', 'bottom', 'right', 'left']} onTouchStart={onInteraction} onTouchMove={onInteraction} style={styles.appShell}>
        <View style={styles.contextPickerHeader}>
          <Text accessibilityRole="header" style={[styles.screenTitle, styles.contextPickerCopy]}>Change team or club</Text>
          <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={styles.contextPickerClose}><Text style={styles.contextPickerSelectedText}>Close</Text></Pressable>
        </View>
        {open ? options : null}
      </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  </View>
}

function PrimaryNavigation({ unread, activeRoute, bottomInset, navigation, onNavigate, platform }) {
  const { palette, styles } = useCoachTheme()
  const pressStart = useRef(null)
  return (
    <View style={{ paddingBottom: getCoachBottomNavigationPadding(bottomInset, platform) }}>
    <View accessibilityRole="tablist" style={styles.tabBar}>
      {navigation.map((route) => {
        const selected = route.key === activeRoute
        return (
          <Pressable
            accessibilityHint={unread && route.key === 'more' ? 'New Coach updates available' : undefined}
            accessibilityLabel={`${route.label} tab`}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            aria-selected={selected}
            key={route.key}
            onPressIn={() => { pressStart.current = { route: route.key, at: coachTimingClock() } }}
            onPressOut={() => {
              const press = pressStart.current
              void Promise.resolve().then(() => { if (pressStart.current === press) pressStart.current = null })
            }}
            onPress={() => {
              const press = pressStart.current
              pressStart.current = null
              const at = coachTimingClock()
              onNavigate(route.key, press?.route === route.key && at - press.at < 1000 ? press.at : at)
            }}
            style={({ pressed }) => [styles.tab, selected && styles.tabSelected, pressed && styles.pressed]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <CoachIcon color={selected ? palette.accentText : palette.textMuted} iconKey={getCoachRouteIconKey(route.key)} size={23} />
              {unread && route.key === 'more' && <Text maxFontSizeMultiplier={1.2} style={{ fontWeight: '900', fontSize: 10, color: palette.accentText }}>NEW</Text>}
            </View>
            <Text numberOfLines={1} style={[styles.tabText, selected && styles.tabTextSelected]}>{route.label}</Text>
          </Pressable>
        )
      })}
    </View>
    </View>
  )
}

function ScreenIntro({ children, copy, title }) {
  const { styles } = useCoachTheme()
  return (
    <View style={styles.stack}>
      <View style={styles.screenIntro}>
        <Text accessibilityRole="header" style={styles.screenTitle}>{title}</Text>
        {copy ? <Text style={styles.bodyText}>{copy}</Text> : null}
      </View>
      {children}
    </View>
  )
}

function CoachIcon({ color = '', iconKey = '', name = '', size = 24 }) {
  const { palette } = useCoachTheme()
  return <MaterialIcons color={color || palette.accentText} name={name || getMobileIconName(iconKey)} size={size} />
}

function HomeNextRow({ iconKey, label, meta = '', onPress, value }) {
  const { styles } = useCoachTheme()
  return (
    <Pressable accessibilityLabel={`${label}: ${value}`} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.homeNextRow, pressed && styles.pressed]}>
      <View style={styles.homeNextIcon}><CoachIcon iconKey={iconKey} size={25} /></View>
      <View style={styles.homeNextCopy}>
        <Text style={styles.iconEyebrow}>{label}</Text>
        <Text numberOfLines={1} style={styles.homeNextValue}>{value}</Text>
        {meta ? <Text numberOfLines={1} style={styles.iconMeta}>{meta}</Text> : null}
      </View>
      <CoachIcon iconKey="action.open" size={22} />
    </Pressable>
  )
}

function IconSection({ children, iconKey, title }) {
  return <Section compact iconKey={iconKey} title={title}>{children}</Section>
}

function IconStat({ iconKey, label, onPress, value }) {
  const { styles } = useCoachTheme()
  return (
    <Pressable accessibilityLabel={`${label}: ${value}`} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.iconStat, pressed && styles.pressed]}>
      <CoachIcon iconKey={iconKey} size={29} />
      <Text style={[styles.iconStatValue, typeof value === 'string' && styles.iconStatLabel]}>{value}</Text>
      <Text numberOfLines={2} style={styles.iconStatLabel}>{label}</Text>
    </Pressable>
  )
}

function IconAction({ iconKey, label, onPress }) {
  const { styles } = useCoachTheme()
  return (
    <Pressable accessibilityLabel={label} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.iconAction, pressed && styles.pressed]}>
      <CoachIcon iconKey={iconKey} size={28} />
      <Text numberOfLines={2} style={styles.iconActionLabel}>{label}</Text>
      <CoachIcon iconKey="action.open" size={16} />
    </Pressable>
  )
}

function Section({ children, compact = false, iconKey = '', onLayout, title }) {
  const { styles } = useCoachTheme()
  return (
    <View onLayout={onLayout} style={[styles.section, compact && styles.sectionCompact]}>
      <View style={styles.sectionHeadingRow}>
        {iconKey ? <CoachIcon iconKey={iconKey} size={24} /> : null}
        <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  )
}

function StatCard({ label, value }) {
  const { styles } = useCoachTheme()
  return <View style={styles.statCard}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>
}

function PreviewCard({ actionLabel, detail, onAction, title }) {
  const { styles } = useCoachTheme()
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.bodyText}>{detail}</Text>
      <SecondaryAction label={actionLabel} onPress={onAction} />
    </View>
  )
}

function MenuRow({ description = '', iconKey = '', label, onPress }) {
  const { styles } = useCoachTheme()
  return (
    <Pressable accessibilityHint={`Open ${label}`} accessibilityLabel={label} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}>
      <CoachIcon iconKey={iconKey} size={27} />
      <View style={styles.menuCopy}><Text style={styles.menuText}>{label}</Text>{description ? <Text style={styles.helperText}>{description}</Text> : null}</View>
      <CoachIcon iconKey="action.open" size={22} />
    </Pressable>
  )
}

function InfoRow({ iconName = '', label, value }) {
  const { styles } = useCoachTheme()
  return <View style={styles.infoRow}>{iconName ? <CoachIcon name={iconName} size={20} /> : null}<Text style={styles.infoLabel}>{label}</Text><Text selectable style={styles.infoValue}>{value}</Text></View>
}

function SettingRow({ children, copy, label }) {
  const { styles } = useCoachTheme()
  return (
    <View style={styles.settingRow}><View style={styles.settingCopy}><Text style={styles.cardTitle}>{label}</Text><Text style={styles.helperText}>{copy}</Text></View>{children}</View>
  )
}

function LoadingPanel({ message }) {
  return <MobileLoadingStatus message={message} />
}

function EmptyPanel({ message, title }) {
  return <StatePanel message={message} title={title} />
}

function StatePanel({ actionLabel = '', message, onAction, title, tone = 'neutral' }) {
  const { styles } = useCoachTheme()
  return (
    <View accessibilityLiveRegion={tone === 'danger' ? 'assertive' : 'polite'} style={[styles.statePanel, tone === 'warning' && styles.stateWarning, tone === 'danger' && styles.stateDanger]}>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.bodyText}>{message}</Text>
      {actionLabel && onAction ? <SecondaryAction label={actionLabel} onPress={onAction} /> : null}
    </View>
  )
}

function Notice({ message }) {
  const completed = /^(Coach push alerts are enabled|Coach notifications are off|Coach notifications set to|App icon badge is enabled|App icon badge is disabled)/i.test(message)
  return <MobileFailureNotice message={completed ? '' : message} />
}

function PrimaryAction({ disabled = false, label, onPress }) {
  const { styles } = useCoachTheme()
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.primaryAction, disabled && styles.disabled, pressed && styles.pressed]}>
      <Text style={styles.primaryActionText}>{label}</Text>
    </Pressable>
  )
}

function SecondaryAction({ disabled = false, label, onPress }) {
  const { styles } = useCoachTheme()
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.secondaryAction, disabled && styles.disabled, pressed && styles.pressed]}>
      <Text style={styles.secondaryActionText}>{label}</Text>
    </Pressable>
  )
}

function StartupRecoveryScreen({ diagnosticCode, message, onRetry, onSignIn }) {
  const theme = defaultThemeContext
  const accessRemoved = String(diagnosticCode || '').toUpperCase() === 'WORKSPACE_ACCESS_REMOVED'
  return (
    <CoachThemeContext.Provider value={theme}>
      <ScrollView bounces={false} alwaysBounceVertical={false} overScrollMode="never" contentContainerStyle={theme.styles.startupRecovery} style={{ flex: 1, backgroundColor: theme.palette.background }}>
        <View accessibilityLiveRegion="assertive" style={theme.styles.startupContent}>
          <Image accessibilityLabel="Football Player" resizeMode="contain" source={require('./assets/football-player-logo.png')} style={theme.styles.startupLogo} />
          <Text style={theme.styles.eyebrow}>Football Player Coach</Text>
          <Text style={theme.styles.screenTitle}>{accessRemoved ? 'Your account is no longer active' : 'Something went wrong'}</Text>
          <Text style={theme.styles.bodyText}>{accessRemoved ? 'Your account or access to this club has been removed. If this was unexpected, please contact your club administrator. If you have access through another account, you can sign in with that instead.' : message || 'The Coach app could not finish starting safely.'}</Text>
          {!accessRemoved ? <Text selectable style={theme.styles.diagnostic}>Code {diagnosticCode || 'COACH_STARTUP_FAILED'} | Version {Constants.expoConfig?.version || 'unknown'}</Text> : null}
          {accessRemoved && onSignIn ? <PrimaryAction label="Sign in with another account" onPress={onSignIn} /> : <PrimaryAction label="Try again" onPress={onRetry} />}
          {!accessRemoved && onSignIn ? <SecondaryAction label="Sign in again" onPress={onSignIn} /> : null}
          {!accessRemoved && onSignIn ? <Text style={theme.styles.helperText}>Sign in again with the same account to keep your saved work on this device.</Text> : null}
        </View>
      </ScrollView>
    </CoachThemeContext.Provider>
  )
}

class CoachRootErrorBoundary extends Component {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error, info) {
    console.error('Coach root render failed.', error?.name || 'unknown', error?.message || 'No message', info?.componentStack || 'No component stack')
  }

  render() {
    if (this.state.hasError) {
      return (
        <StartupRecoveryScreen
          diagnosticCode="COACH_ROOT_RENDER_FAILED"
          message="The Coach app could not display its first screen safely."
          onRetry={() => this.setState({ hasError: false })}
        />
      )
    }
    return this.props.children
  }
}

function useCoachStartupScreen(destination) {
  useEffect(() => {
    if (!destination) return undefined
    const report = () => recordCoachStartupScreen(destination, () => AppState.currentState)
    const subscription = AppState.addEventListener('change', report)
    report()
    return () => subscription.remove()
  }, [destination])
}

function AppContent() {
  const {
    authError,
    isLocked,
    returnToSignIn,
    retryStartup,
    session,
    startupDiagnosticCode,
    startupState,
    unlockWithBiometrics,
  } = useMobileAuth()

  const starting = [MOBILE_STARTUP_STATES.BOOTING, MOBILE_STARTUP_STATES.RESTORING_SESSION, MOBILE_STARTUP_STATES.RESOLVING_STAFF_CONTEXT].includes(startupState)
  const startupDestination = startupState === MOBILE_STARTUP_STATES.RECOVERABLE_ERROR ? 'recovery' : !session?.user ? 'signin' : isLocked ? 'unlock' : null
  const [coldStartup, setColdStartup] = useState(true)
  const [coachReady, setCoachReady] = useState(false)
  const [revealFinished, setRevealFinished] = useState(false)
  const finishReveal = useCallback(() => setRevealFinished(true), [])
  const showReveal = coldStartup && (starting || (!startupDestination && !(coachReady && revealFinished)))
  useCoachStartupScreen(starting ? null : startupDestination)
  if (coldStartup && !showReveal) setColdStartup(false)

  let screen
  if (starting) {
    screen = showReveal ? null : <LoadingScreen message={startupState === MOBILE_STARTUP_STATES.RESOLVING_STAFF_CONTEXT ? 'Resolving Coach context...' : 'Loading Football Player Coach...'} />
  } else if (startupState === MOBILE_STARTUP_STATES.RECOVERABLE_ERROR) {
    screen = <StartupRecoveryScreen diagnosticCode={startupDiagnosticCode} message={authError} onRetry={retryStartup} onSignIn={returnToSignIn} />
  } else if (!session?.user) {
    screen = <LoginScreen />
  } else if (isLocked) {
    screen = <LockedScreen errorMessage={authError} logoSource={require('./assets/football-player-logo.png')} onUnlock={unlockWithBiometrics} />
  } else {
    screen = <CoachHome onStartupReady={setCoachReady} startupVisible={!showReveal} />
  }
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }} accessibilityElementsHidden={showReveal} aria-hidden={showReveal}
        importantForAccessibility={showReveal ? 'no-hide-descendants' : 'auto'} pointerEvents={showReveal ? 'none' : 'auto'}>
        {screen}
      </View>
      {showReveal ? <CoachStartupReveal onComplete={finishReveal} /> : null}
    </View>
  )
}

function RecoveryNoticeBoundary({ children }) {
  const [warning, setWarning] = useState('')
  useEffect(() => {
    const removeListener = coachRecoveryNotice.listen(setWarning)
    void coachRecoveryNotice.load().catch(() => {})
    return removeListener
  }, [])
  return <View style={{ flex: 1 }}>{warning ? <SafeAreaView edges={['top']} style={{ backgroundColor: '#fff4cc' }}><Text accessibilityRole="alert" style={{ padding: 12, color: '#182623' }}>{warning}</Text></SafeAreaView> : null}{children}</View>
}

async function clearCoachBeforeSignOut() {
  await clearCoachAllLocalState('', { preserveTheme: true })
}

export default function App() {
  // Secure-session integration contract: <AuthProvider appRole="coach">
  const mobileUpdate = useMobileAutomaticUpdates()
  return (
    <SafeAreaProvider>
      <CoachRootErrorBoundary>
        <AuthProvider
          appRole="coach"
          offlineProfileStore={coachOfflineProfileStore}
          onBeforeSignOut={clearCoachBeforeSignOut}
          onResetLocalData={clearCoachAllLocalState}
          prepareStartup={prepareCoachMobileStartup}
          observeStartup={observeCoachStartupPhase}
          preserveNativePushOnSignOut
        >
          <FeedbackReplyInbox appRole="coach"><RecoveryNoticeBoundary><AppContent /></RecoveryNoticeBoundary></FeedbackReplyInbox>
          <MobileUpdateNotice update={mobileUpdate} />
        </AuthProvider>
      </CoachRootErrorBoundary>
    </SafeAreaProvider>
  )
}

function createCoachThemeContext(theme) {
  const palette = theme.tokens
  return Object.freeze({ ...theme, palette, styles: createCoachStyles(palette) })
}

function createCoachStyles(palette) {
  return StyleSheet.create({
    appShell: { backgroundColor: palette.background, flex: 1, minHeight: 0, overflow: 'hidden' },
    bodyText: { color: palette.textSecondary, fontSize: 15, lineHeight: 22 },
    card: { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: 18, borderWidth: 1, gap: 10, padding: 16 },
    cardTitle: { color: palette.textPrimary, fontSize: 16, fontWeight: '900', lineHeight: 21 },
    content: { alignSelf: 'center', maxWidth: 720, paddingBottom: 28, paddingHorizontal: 16, paddingTop: 16, width: '100%' },
    contextLabel: { color: palette.textMuted, fontSize: 11, fontWeight: '900', letterSpacing: 0.6, paddingHorizontal: 16, textTransform: 'uppercase' },
    contextList: { gap: 8, paddingHorizontal: 16, paddingVertical: 9 },
    contextOption: { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: 14, borderWidth: 1, minHeight: 54, minWidth: 142, paddingHorizontal: 13, paddingVertical: 8 },
    contextOptionMeta: { color: palette.textMuted, fontSize: 11, fontWeight: '700', marginTop: 2 },
    contextOptionMetaSelected: { color: palette.selectedForeground },
    contextOptionSelected: { backgroundColor: palette.selected, borderColor: palette.accentText },
    contextOptionTitle: { color: palette.textPrimary, fontSize: 14, fontWeight: '900' },
    contextOptionTitleSelected: { color: palette.selectedForeground },
    contextBadge: { width: 34, height: 34 },
    contextPickerIntro: { paddingHorizontal: 16, paddingTop: 18, gap: 4 },
    contextPickerHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 8, paddingTop: 6 },
    contextPickerClose: { minHeight: 48, minWidth: 60, alignItems: 'center', justifyContent: 'center' },
    contextPickerRow: { minHeight: 60, marginHorizontal: 16, paddingHorizontal: 8, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomColor: palette.border, borderBottomWidth: StyleSheet.hairlineWidth },
    contextPickerRowSelected: { backgroundColor: palette.surface, borderLeftWidth: 3, borderLeftColor: palette.accentText, paddingLeft: 5 },
    contextPickerCopy: { flex: 1 },
    contextPickerIndicator: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', flexShrink: 1, gap: 4 },
    contextPickerSelectedText: { color: palette.accentText, fontSize: 13, fontWeight: '800' },
    contextShell: { backgroundColor: palette.background, borderBottomColor: palette.border, borderBottomWidth: 1, paddingTop: 6 },
    contextSwitchRow: { alignItems: 'center', flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 6 },
    contextSwitchButton: { alignItems: 'center', backgroundColor: palette.accent, borderColor: palette.accentText, borderRadius: 8, borderWidth: 1, flexDirection: 'row', gap: 4, maxWidth: '68%', minHeight: 44, paddingHorizontal: 9, paddingVertical: 6 },
    contextSwitchButtonText: { color: palette.accentForeground, flexShrink: 1, fontSize: 12, fontWeight: '900' },
    diagnostic: { color: palette.textMuted, fontFamily: 'monospace', fontSize: 12 },
    disabled: { opacity: 0.48 },
    eyebrow: { color: palette.accentText, fontSize: 12, fontWeight: '900', letterSpacing: 0.9, textTransform: 'uppercase' },
    header: { alignItems: 'center', backgroundColor: palette.surface, borderBottomColor: palette.border, borderBottomWidth: 1, flexDirection: 'row', gap: 12, minHeight: 72, paddingHorizontal: 16, paddingVertical: 10 },
    headerArtwork: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
    headerCopy: { flex: 1, minWidth: 0 },
    headerMeta: { color: palette.textSecondary, fontSize: 12, fontWeight: '700', marginTop: 2 },
    headerTitle: { color: palette.textPrimary, fontSize: 17, fontWeight: '900' },
    helperText: { color: palette.textMuted, fontSize: 12, fontWeight: '700', lineHeight: 18 },
    hero: { backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 22, borderWidth: 1, gap: 8, padding: 20 },
    heroTitle: { color: palette.textPrimary, fontSize: 32, fontWeight: '900', letterSpacing: -0.8, lineHeight: 38 },
    infoLabel: { color: palette.textMuted, fontSize: 13, fontWeight: '700' },
    infoRow: { alignItems: 'center', borderTopColor: palette.border, borderTopWidth: 1, flexDirection: 'row', gap: 10, justifyContent: 'space-between', minHeight: 44, paddingVertical: 8 },
    infoValue: { color: palette.textPrimary, flex: 1, fontSize: 14, fontWeight: '800', textAlign: 'right' },
    iconAction: { alignItems: 'center', flex: 1, gap: 4, justifyContent: 'center', minHeight: 68, minWidth: 70, paddingHorizontal: 2, paddingVertical: 6 },
    iconActionGrid: { flexDirection: 'row', gap: 4, justifyContent: 'space-between' },
    iconActionLabel: { color: palette.textPrimary, flex: 1, fontSize: 11, fontWeight: '800', lineHeight: 14, textAlign: 'center' },
    iconEyebrow: { color: palette.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 0.6, textTransform: 'uppercase' },
    iconList: { gap: 0 },
    iconMeta: { color: palette.textMuted, fontSize: 12, fontWeight: '700', lineHeight: 16 },
    iconStat: { alignItems: 'center', borderRightColor: palette.border, borderRightWidth: 1, flex: 1, gap: 3, justifyContent: 'center', minHeight: 98, minWidth: 70, paddingHorizontal: 3, paddingVertical: 8 },
    iconStatGrid: { flexDirection: 'row', justifyContent: 'space-between' },
    iconStatLabel: { color: palette.textSecondary, fontSize: 10, fontWeight: '800', lineHeight: 13, minHeight: 26, textAlign: 'center' },
    iconStatValue: { color: palette.accentText, fontSize: 24, fontWeight: '900', lineHeight: 28 },
    homeNextCopy: { flex: 1, gap: 1, minWidth: 0 },
    homeNextRow: { alignItems: 'center', borderBottomColor: palette.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 12, minHeight: 78, paddingHorizontal: 4, paddingVertical: 8 },
    homeNextIcon: { alignItems: 'center', justifyContent: 'center', backgroundColor: palette.selected, width: 42, height: 42, borderRadius: 12 },
    homeNextValue: { color: palette.textPrimary, fontSize: 17, fontWeight: '800', lineHeight: 21 },
    keyboardShell: { flex: 1, minHeight: 0, overflow: 'hidden' },
    logo: { height: 44, width: 44 },
    menuCopy: { flex: 1, gap: 1, minWidth: 0 },
    menuRow: { alignItems: 'center', borderBottomColor: palette.border, borderBottomWidth: 1, flexDirection: 'row', gap: 12, minHeight: 58, paddingHorizontal: 4, paddingVertical: 7 },
    menuText: { color: palette.textPrimary, fontSize: 15, fontWeight: '900' },
    partnerPromotionBadge: { alignItems: 'center', borderRadius: 10, bottom: -4, justifyContent: 'center', minHeight: 20, minWidth: 28, paddingHorizontal: 4, position: 'absolute', right: -7 },
    partnerPromotionBadgeText: { fontSize: 9, fontWeight: '900' },
    partnerPromotionIcon: { alignItems: 'center', borderRadius: 24, borderWidth: 1, height: 48, justifyContent: 'center', width: 48 },
    partnerPromotionRow: { alignItems: 'center', borderBottomColor: palette.border, borderBottomWidth: 1, borderTopColor: palette.border, borderTopWidth: 1, flexDirection: 'row', gap: 14, minHeight: 82, paddingHorizontal: 4, paddingVertical: 12 },
    notice: { alignItems: 'center', backgroundColor: palette.selected, borderBottomColor: palette.accentText, borderBottomWidth: 1, flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
    noticeDismiss: { minHeight: 36, paddingHorizontal: 6, justifyContent: 'center' },
    noticeDismissText: { color: palette.accentText, fontSize: 12, fontWeight: '900' },
    noticeText: { color: palette.textPrimary, flex: 1, fontSize: 13, fontWeight: '800', lineHeight: 18 },
    notificationChoice: { backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 14, borderWidth: 1, gap: 4, minHeight: 66, paddingHorizontal: 14, paddingVertical: 11 },
    notificationChoiceSelected: { backgroundColor: palette.selected, borderColor: palette.accentText, borderWidth: 2 },
    notificationChoices: { gap: 9 },
    notificationChoiceTitle: { color: palette.textPrimary, fontSize: 15, fontWeight: '900' },
    notificationChoiceTitleSelected: { color: palette.selectedForeground },
    notificationStatusButton: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
    pressed: { opacity: 0.76 },
    primaryAction: { alignItems: 'center', backgroundColor: palette.accent, borderColor: palette.accentText, borderRadius: 14, borderWidth: 1, justifyContent: 'center', minHeight: 50, paddingHorizontal: 15, paddingVertical: 12 },
    primaryActionText: { color: palette.accentForeground, fontSize: 14, fontWeight: '900' },
    quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
    screenIntro: { gap: 5 },
    screenTitle: { color: palette.textPrimary, fontSize: 29, fontWeight: '900', letterSpacing: -0.5 },
    secondaryAction: { alignItems: 'center', backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 14, borderWidth: 1, justifyContent: 'center', minHeight: 48, minWidth: 118, paddingHorizontal: 14, paddingVertical: 11 },
    secondaryActionText: { color: palette.textPrimary, fontSize: 14, fontWeight: '900' },
    section: { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: 18, borderWidth: 1, gap: 11, padding: 16 },
    sectionCompact: { backgroundColor: 'transparent', borderColor: palette.border, borderLeftWidth: 0, borderRadius: 0, borderRightWidth: 0, gap: 8, paddingHorizontal: 0, paddingVertical: 12 },
    sectionHeadingRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
    sectionTitle: { color: palette.textPrimary, fontSize: 20, fontWeight: '900' },
    settingCopy: { flex: 1, gap: 4 },
    settingRow: { alignItems: 'center', flexDirection: 'row', gap: 14 },
    stack: { gap: 14 },
    stackTight: { gap: 9 },
    startupContent: { gap: 14, maxWidth: 520, width: '100%' },
    startupLogo: { alignSelf: 'center', height: 128, width: 128 },
    startupRecovery: { alignItems: 'center', backgroundColor: palette.background, flexGrow: 1, justifyContent: 'center', padding: 20 },
    statCard: { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: 17, borderWidth: 1, flex: 1, gap: 4, minHeight: 104, minWidth: 138, padding: 15 },
    statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    statLabel: { color: palette.textSecondary, fontSize: 13, fontWeight: '800' },
    statValue: { color: palette.accentText, fontSize: 30, fontWeight: '900' },
    stateDanger: { borderColor: palette.danger },
    statePanel: { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: 18, borderWidth: 1, gap: 9, marginHorizontal: 16, marginTop: 12, padding: 16 },
    stateWarning: { borderColor: palette.warning },
    tab: { alignItems: 'center', borderRadius: 12, flex: 1, gap: 3, justifyContent: 'center', minHeight: 52, minWidth: 0, paddingHorizontal: 3, paddingVertical: 5 },
    tabBar: { backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1, borderRadius: 16, elevation: 2, shadowColor: palette.accentText, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.1, shadowRadius: 5, marginHorizontal: 8, flexDirection: 'row', flexShrink: 0, gap: 2, padding: 5 },
    tabSelected: { backgroundColor: palette.selected },
    tabText: { color: palette.textMuted, fontSize: 10, fontWeight: '800', textAlign: 'center' },
    tabTextSelected: { color: palette.accentText },
    testBadgeText: { color: palette.textPrimary, fontSize: 11, fontWeight: '900', letterSpacing: 0.3 },
  })
}
