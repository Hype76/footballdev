import { canViewFanNotifications, getFanAccessForPlan, isFanAccessAllowedForPlan } from '../../src/lib/fans'
import { getFanScheduleStart, upcomingFanSchedule } from '../../src/lib/fan-schedule'
import { adultPlayerNotificationScope, openAdultPlayerNotification, resolveAdultPlayerNotificationOpen } from './src/adultPlayerNotificationsCore'
import { ClubFeatureWave } from '../mobile-core/src/ClubFeatureWave.js'
import { MobileSwitch as Switch } from '../mobile-core/src/MobileSwitch.js'
import { getAppleCalendarSubscriptionUrl } from '../mobile-core/src/calendarSubscriptionCore.js'
import { NotificationSetupReminder } from '../mobile-core/src/NotificationSetupReminder'
import { createPdfVisitTracker } from '../mobile-core/src/pdfVisit.js'
import { getParentBadgeColours, PARENT_FAN_SIGN_IN_COLOURS, PARENT_POLL_SEPARATOR_COLOUR } from '../mobile-core/src/parentStatusColours'
import { NotificationExplainer } from './src/NotificationExplainer'
import { createParentConnectivityMonitor, parentConnectivityScope } from './src/parentConnectivityCore'
import { notificationExplainerKey } from './src/notificationExplainerCore'
import { DeviceThemeChoices } from '../mobile-core/src/DeviceThemeChoices'
import { resolveDeviceThemeMode } from '../mobile-core/src/deviceThemeCore'
import { parentThemePreference } from './src/displayThemePreference'
import { UnlinkedParentScreen } from './src/UnlinkedParentScreen'
import { MobileSignupScreen } from '../mobile-core/src/MobileSignupScreen'
import { focusParentFormationBoard } from './src/parentFormationFocus'
import { UserFeedbackScreen } from '../mobile-core/src/UserFeedbackScreen'
import { FeedbackReplyInbox } from '../mobile-core/src/FeedbackReplyInbox'
import { MatchResultIcon } from './src/MatchResultIcon'
import { getParentMatchResult } from './src/matchResult'
import { PartnersScreen } from './src/PartnersScreen'
import 'react-native-url-polyfill/auto'
import { useParentHomeSections } from './src/useParentHomeSections'
import { usePlayerHomeSchedule } from './src/usePlayerHomeSchedule'
import { TeamLeagueLinkRow } from '../mobile-core/src/TeamLeagueLink'
import { supabase as leagueSupabase } from '../mobile-core/src/supabase'
import { parentPlayerTeamLeagueScope } from '../../src/lib/team-league-link.js'
import { loadMobileClubKits } from '../mobile-core/src/mobileKitCache'
import { openVenueDirections } from '../mobile-core/src/venueDirections'
import { PasswordInput } from '../mobile-core/src/PasswordInput'
import { FansScreen, clearFanNotificationDevice } from './src/FansScreen'
import { FanInvitationScreen } from './src/FanInvitationScreen'
import { useFanAppLink } from './src/useFanAppLink'
import { ParentSignInOptions } from './src/ParentSignInOptions'
import { ParentInvitationRows, ParentTeamInvitations } from './src/ParentTeamInvitations'
import { AdultPlayerEntry } from './src/AdultPlayerEntry'
import { requiresWatchedMatch } from '../../src/lib/poll-watched-match.js'
import { BrandLoader } from '../mobile-core/src/BrandLoader'
import { MobileActivityProvider } from '../mobile-core/src/MobileActivityContext'
import { MobileHeaderActivity, MobileLoadingStatus } from '../mobile-core/src/MobileHeaderActivity'
import { ParentPlayerAccessControls } from './src/ParentPlayerAccessControls'
import { buildParentProfileAfterAccessRemoval } from '../mobile-core/src/parentAccessRemovalCore'
import { IconSettings, SettingsSection } from '../mobile-core/src/IconSettings'
import { NotificationCategorySettings } from '../mobile-core/src/NotificationCategorySettings'
import { PitchTypeIcon } from './src/PitchTypeIcon'
import { getMatchDayDisplayName, getMatchDayDisplayParts, getMatchDayDisplayScore, getMatchDayShootoutScore } from '../../src/lib/matchday-display.js'
import NetInfo from '@react-native-community/netinfo'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Application from 'expo-application'
import Constants from 'expo-constants'
import * as Notifications from 'expo-notifications'
import { StatusBar } from 'expo-status-bar'
import { Component, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  AppState,
  BackHandler,
  Image,
  InteractionManager,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  ToastAndroid,
  useWindowDimensions,
  View,
  useColorScheme,
} from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { AuthProvider, useMobileAuth } from '../mobile-core/src/auth'
import {
  getParentAppBadgeCount,
  readMobileAppBadgeEnabled,
  syncMobileAppBadge,
  writeMobileAppBadgeEnabled,
} from '../mobile-core/src/appBadge'
import { getBiometricAvailability, getBiometricEnabled, setBiometricEnabled } from '../mobile-core/src/biometrics'
import { getMobileRuntimeConfig } from '../mobile-core/src/config'
import { useLiveActivityStartSubscriptions } from '../mobile-core/src/useLiveActivityStartSubscriptions'
import { startLiveMatchFollowOnce } from '../mobile-core/src/liveMatchFollow'
import { getMobileChatMessagesFingerprint } from '../mobile-core/src/mobileChatCore'
import { runPrioritizedMobileLoads } from '../mobile-core/src/mobileLoadCoordinator'
import { mobileResourceKey } from '../mobile-core/src/mobileResourceCache'
import { acceptDurableMobileAction, releaseCancelledParentLoads } from '../mobile-core/src/durableMobileAction'
import { getMobileNotificationIndicator, MOBILE_SETTING_LOAD_STATES, preserveMobileNotificationState } from '../mobile-core/src/deviceSettingsCore'
import { getParentAppBadgeUpdate } from '../mobile-core/src/parentNotificationsCore'
import { loadAdultPlayerWorkspace } from './src/adultPlayerWorkspaceData'
import { getParentCalendarEvents, getParentMessages, getParentPolls, markParentMessageRead, submitParentPollVote } from '../mobile-core/src/data'
import { getParentPortalLinks, getSelectedParentLink, withSelectedParentLink } from '../mobile-core/src/parentLinks'
import { buildParentCalendarEvents } from '../mobile-core/src/parentCalendarCore'
import { createParentChatRequestGate, filterDeniedParentChatHistory, isParentAccessDenied, loadParentCalendarAttachments, parentCalendarDependencies, resolveParentCalendarRefresh, resolveParentResourceFailure, shouldClearParentChatOnSettlement } from './src/parentRefreshCore'
import {
  formatParentProductDateTime,
  formatParentProductTime,
  getParentProductDateTimeParts,
} from '../mobile-core/src/parentDateTimeCore'
import {
  getParentNotificationStatusLabel,
  loadCurrentParentNotificationData,
  resolveParentNotificationLinkId,
  resolveParentNotificationOpen,
} from '../mobile-core/src/parentNotificationsCore'
import { applyParentNotificationAction, countUnreadGeneralNotifications, countUnreadNonChatNotifications, getParentNotificationPresentation, getParentOpenedNotificationIds, prepareParentUpdates } from '../mobile-core/src/parentNotificationInboxCore'
import { AccessScreen, LoadingScreen, LockedScreen, MobileLoginScreen } from '../mobile-core/src/ui'
import { MOBILE_STARTUP_STATES } from '../mobile-core/src/startupStateCore'
import { useMobileAutomaticUpdates } from '../mobile-core/src/updates'
import { MobileUpdateNotice } from '../mobile-core/src/MobileUpdateNotice'
import { useMobileActivity } from '../mobile-core/src/MobileActivityContext'
import { MobileFailureNotice } from '../mobile-core/src/MobileFailureNotice'
import { createParentMobileTheme, DEFAULT_PARENT_MOBILE_THEME } from '../mobile-core/src/parentThemeCore'
import { getParentTabIconKey } from '../mobile-core/src/mobileIconSystem'
import { isMatchdayPlan, isMobileCapabilityAllowed, isMobileRouteAllowed } from '../mobile-core/src/matchdayPolicyCore'
import { getParentPollsForPlan, isParentSectionAllowed } from '../../src/lib/parent-plan-access.js'
import { loadMatchdayPlanConfig } from '../mobile-core/src/matchdayPlanData'
import { withParentMatchReportBranding } from './src/parentMatchReportBranding.js'
import ParentIcon from './src/ParentIcon'
import { useAttendanceOutbox } from '../mobile-core/src/useAttendanceOutbox'
import { AttendancePendingRows } from '../mobile-core/src/AttendancePendingRows'
import { readParentAttendanceCommands, updateParentAttendanceCommands } from './src/offline'
import { sendCoachTrainingAvailabilityResponsePushSafely } from './src/parentPortalData'
import { getParentScorerActionLabel, getParentScorerMatches, isParentScorerGuideMatch } from './src/parentScorerCore'
import { ScorerGuidePulse, useParentScorerGuideDate } from './src/ParentScorerGuide'
import { canArchiveExpiredParentScorerActions, getVisibleParentScorerMatch, isRedundantParentStart } from './src/parentScorerOutboxCore'
import { getMatchDayShirtChoiceLabel } from '../../src/lib/matchday-model.js'
import {
  canSubmitParentPoll,
  enrichParentMatchInvitations,
  getBuildClassification,
  getParentCalendarDirectionsUrl,
  getParentGoogleCalendarUrl,
  getParentMatchDirectionsUrl,
  getParentFriendlyError,
  getParentHomeFixtureCards,
  getParentMatchStatusBadges,
  getParentAgendaResponseBadge,
  getParentHomeModel,
  getPollDraftOption,
  getParentMatchStatusLabel,
  rankParentPollResults,
} from './src/parentExperience'
import { getParentInvitationCounts } from './src/parentPresentationCore'
import { getParentBackPressAction } from './src/parentBackCore'
import { getParentEventDateTimeLabel, getParentEventKey, getParentEventPresentation } from './src/parentEventPresentation'
import {
  deleteParentChatMessage,
  getParentChatMessages,
  getParentChatRooms,
  getParentCalendarEventDetails,
  getParentCalendarEventResources,
  getStoredParentCalendarFeedUrl,
  changeParentCalendarFeed,
  getParentDevelopmentHistory,
  getParentInvitations,
  getParentNotificationInbox,
  getParentChildNotificationBadges,
  getParentPortalMatchDays,
  getParentPortalMatchDayPlayers,
  getParentResources,
  isParentInvitationActionable,
  markParentChatRoomRead,
  markParentNotificationRead,
  openParentResource,
  openParentDevelopmentReport,
  respondToParentInvitation,
  setParentMatchTransport,
  sendParentChatMessage,
  setParentChatRoomNotifications,
  subscribeToParentChatRoom,
  updateParentPassword,
  updateParentDisplayName,
  revokeOwnParentPlayerAccess,
} from './src/parentPortalData'
import { getParentAnnouncementMessages, getParentStaffMessageRoomId, isParentStaffMessageRoom, isParentStaffAnnouncement, prepareParentChatRooms } from './src/parentPresentationCore'
import { LinkedParentPlayerStatsScreen } from './src/PlayerStatsScreen'
import {
  CalendarScreen,
  CalendarEventDetail,
  ChatScreen,
  DevelopmentScreen,
  InvitationsScreen,
  MatchdayScreen,
  MoreScreen,
  openExternalParentUrl,
  ResourcesScreen,
  ResultsScreen,
} from './src/ParentPortalScreens'
import {
  parentOfflineProfileStore,
  discardParentOfflineResources,
  markParentOfflineNotificationRead,
  queueParentMessageRead,
  queueParentPollVote,
  queueParentScorerAction,
  restoreParentRejectedShootout,
  reviewParentScorerSavedActions,
  readParentScorerOutboxes,
  readParentOfflineView,
  refreshParentScorerOutboxes,
  removeParentOfflineAccessScopes,
  commitParentRefresh,
  saveParentOfflineResources,
  saveParentOfflineSelection,
  syncParentOfflineCommands,
  syncParentScorerOutboxes,
} from './src/offline'
import {
  addParentPushTokenListener,
  enableParentNotifications,
  initializeParentNotifications,
  loadParentNotificationState,
  registerParentAppInstallation,
  sendParentSetupConfirmation,
  sendParentTestNotification,
  unbindParentNotifications,
  updateParentNotificationPreference,
} from './src/notifications'
import { prepareParentMobileStartup } from './src/startup'
import { getParentCommunicationPreference, updateParentCommunicationPreference as updateParentCommunicationChannel } from './src/communicationPreferences'
import { getSafeParentMessageUrl, presentParentMessages } from './messagePresentation'
import { clearParentDevelopmentPdfPreparation, prepareParentMobileDevelopmentPdf, shareParentMobileDevelopmentPdf } from './parentDevelopment'
import { saveParentMobileMatchReportPdf } from './parentMatchReport'

const config = getMobileRuntimeConfig('parent')
const resourceNames = ['calendar', 'chatHistory', 'chatRooms', 'development', 'invitations', 'matches', 'messages', 'notifications', 'polls', 'resources']
const resourceFallbacks = {
  calendar: 'Calendar information could not be loaded.',
  chatHistory: 'Saved Parent Chat history could not be loaded.',
  chatRooms: 'Parent Chat could not be loaded.',
  development: 'Development history could not be loaded.',
  invitations: 'Invitations could not be loaded.',
  matches: 'Matchday information could not be loaded.',
  messages: 'Club announcements could not be loaded.',
  notifications: 'Notifications could not be loaded.',
  polls: 'Polls could not be loaded.',
  resources: 'Resources could not be loaded.',
}

const PARENT_NOTIFICATION_RESPONSE_HISTORY_PREFIX = 'fp.parent.notification-responses.v1'
const PARENT_NOTIFICATION_RESPONSE_HISTORY_LIMIT = 32
const defaultParentThemeContext = {
  ...DEFAULT_PARENT_MOBILE_THEME,
  palette: createParentAppPalette(DEFAULT_PARENT_MOBILE_THEME.tokens),
  styles: createParentAppStyles(DEFAULT_PARENT_MOBILE_THEME.tokens),
}
const ParentThemeContext = createContext(defaultParentThemeContext)

function useParentTheme() {
  return useContext(ParentThemeContext)
}

function createResourceState() {
  return Object.fromEntries(resourceNames.map((name) => [name, {
    error: '',
    items: [],
    loading: true,
  }]))
}

function parentChatScope(user, link, roomId) {
  return JSON.stringify([mobileResourceKey(user, 'parent-chat'), link?.id, link?.clubId, link?.teamId, link?.playerId, roomId])
}

function prepareResourceItems(name, items) {
  const normalizedItems = Array.isArray(items) ? items : []
  return name === 'messages'
    ? presentParentMessages(normalizedItems).filter(isParentStaffAnnouncement)
    : normalizedItems
}

function prepareParentResourceItems(name, items, selectedLink = null) {
  const normalizedItems = Array.isArray(items) ? items : []
  if (name === 'matches') {
    return normalizedItems.map(match => withParentMatchReportBranding(match, selectedLink))
  }
  return prepareResourceItems(name, normalizedItems)
}

function getCalendarResourceOccurrenceKey(eventId, dateValue, sourceType = 'calendar_event') {
  const normalizedEventId = String(eventId || '').trim()
  const rawDate = String(dateValue || '').trim()
  const occurrenceDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : getParentProductDateTimeParts(rawDate).date
  return normalizedEventId && occurrenceDate ? `${sourceType || 'calendar_event'}:${normalizedEventId}:${occurrenceDate}` : ''
}

function buildCalendarResourcesByOccurrence(resources = []) {
  const byOccurrence = new Map()
  for (const resource of resources) {
    const key = getCalendarResourceOccurrenceKey(resource.eventId, resource.occurrenceDate, resource.sourceType)
    if (!key) continue
    const current = byOccurrence.get(key) || []
    current.push(resource)
    byOccurrence.set(key, current)
  }
  return byOccurrence
}

function normalizeText(value) {
  return String(value ?? '').trim()
}

function getParentNotificationTargets(items = {}) {
  return {
    calendar: (items.calendar || []).map((item) => item.id),
    chat: [
      ...(items.chatRooms || []).map((item) => item.id),
      ...((items.messages || []).some((item) => normalizeText(item.body)) ? ['club-announcements'] : []),
    ],
    development: (items.development || []).map((item) => item.id),
    invites: (items.invitations || []).map((item) => item.invitationId),
    invitationRecords: items.invitations || [],
    matchday: (items.matches || []).map((item) => item.id),
    messages: (items.messages || []).map((item) => item.id),
    polls: (items.polls || []).map((item) => item.id),
    resources: (items.resources || []).map((item) => item.id),
    results: (items.matches || []).filter((item) => item.status === 'full_time').map((item) => item.id),
  }
}

function labelize(value) {
  const label = normalizeText(value).replaceAll('_', ' ')
  return label ? `${label.charAt(0).toUpperCase()}${label.slice(1)}` : ''
}

function formatDateOnly(value, fallback = 'Date to be confirmed') {
  return formatParentProductDateTime(value, { fallback, includeTime: false, weekday: 'short' })
}

function formatDateTime(value, fallback = 'Time to be confirmed') {
  return formatParentProductDateTime(value, { fallback, weekday: 'short' })
}

function formatTime(value, isTbc = false) {
  if (isTbc) return 'Time TBC'
  return formatParentProductTime(value)
}

function LoginScreen() {
  const [creatingAccount, setCreatingAccount] = useState(false)
  const { authError, requestPasswordReset, signIn } = useMobileAuth()

  const handleSignIn = useCallback(async (email, password) => {
    try {
      await signIn(email, password)
    } catch {
      // AuthProvider owns the user-facing error state.
    }
  }, [signIn])

  if (creatingAccount) return <MobileSignupScreen appRole="parent" logoSource={require('./assets/football-player-logo.png')} onBack={() => setCreatingAccount(false)} />
  return (
    <MobileLoginScreen
      appRole="parent"
      SignInOptions={config.isProduction ? ParentSignInOptions : undefined}
      authError={authError}
      onCreateAccount={() => setCreatingAccount(true)}
      copy="Use the email address your club invited. If you already have an account, you can sign in here."
      emailPlaceholder="you@example.com"
      kicker="Parent and Player access"
      logoSource={require('./assets/football-player-logo.png')}
      meta="Only your verified account can accept your team invitation."
      requestPasswordReset={requestPasswordReset}
      signIn={handleSignIn}
      title="Your team in one place"
    />
  )
}

export function ParentHome({ openPlayer, playerAccess, adultLink, openOtherAccount }) {
  const [accessRevision, setAccessRevision] = useState(0)
  const [accessNotice, setAccessNotice] = useState(null)
  return <ParentHomeSession key={accessRevision} initialNotice={accessNotice} openPlayer={openPlayer} playerAccess={playerAccess} adultLink={adultLink} openOtherAccount={openOtherAccount} onAccessRemoved={(message) => {
    setAccessNotice({ message, tone: 'warning' })
    setAccessRevision(value => value + 1)
  }} />
}

function ParentHomeSession({ initialNotice = null, onAccessRemoved, openPlayer, playerAccess, adultLink = null, openOtherAccount }) {
  const { authError, isProfileLoading, refreshUserProfile, replaceCurrentUserProfile, signOut, user } = useMobileAuth()
  const lastNotificationResponse = Notifications.useLastNotificationResponse()
  const latestNotificationResponseRef = useRef(lastNotificationResponse)
  latestNotificationResponseRef.current = lastNotificationResponse
  const [activeTab, setActiveTab] = useState('home')
  const [matchdayPlanConfig, setMatchdayPlanConfig] = useState(null)
  const [activeActionId, setActiveActionId] = useState('')
  const [appBadgeEnabled, setAppBadgeEnabled] = useState(true)
  const [attentionIndex, setAttentionIndex] = useState(0)
  const [biometricAvailable, setBiometricAvailableState] = useState(false)
  const [biometricEnabled, setBiometricEnabledState] = useState(false)
  const [biometricStateStatus, setBiometricStateStatus] = useState(MOBILE_SETTING_LOAD_STATES.LOADING)
  const [childSwitcherOpen, setChildSwitcherOpen] = useState(false)
  const [childNotificationBadges, setChildNotificationBadges] = useState({})
  const [childNotificationBadgeError, setChildNotificationBadgeError] = useState('')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [networkOffline, setIsOffline] = useState(false)
  const isOffline = networkOffline || Boolean(user?.isOfflineProfile)
  const [connectionUnverified, setConnectionUnverified] = useState(false)
  const [isSyncing, setIsSyncing] = useState(false)
  const [lastUpdatedAt, setLastUpdatedAt] = useState('')
  const [offlineCacheState, setOfflineCacheState] = useState({ source: '', stale: false })
  const [notice, setNotice] = useState(initialNotice)
  useEffect(() => {
    if (notice?.tone !== 'success') return undefined
    const timer = setTimeout(() => setNotice(current => current === notice ? null : current), 2000)
    return () => clearTimeout(timer)
  }, [notice])
  const [notificationState, setNotificationState] = useState({
    canAskAgain: true,
    detailLevel: 'minimal',
    enabled: false,
    message: '',
    permissionGranted: false,
    permissionStatus: 'undetermined',
    registered: false,
  })
  const [playerNotificationRetry, setPlayerNotificationRetry] = useState(0)
  const [notificationStateStatus, setNotificationStateStatus] = useState(MOBILE_SETTING_LOAD_STATES.LOADING)
  const [notificationSettingsFocusRequest, setNotificationSettingsFocusRequest] = useState(null)
  const [notificationResponseHistoryReady, setNotificationResponseHistoryReady] = useState(false)
  const [communicationPreference, setCommunicationPreference] = useState({ communicationChannel: 'both', updatedAt: '' })
  const [chatMessages, setChatMessages] = useState({ error: '', items: [], loading: false })
  const [themePreference, setThemePreference] = useState(parentThemePreference.peek)
  const systemTheme = useColorScheme()
  const displayTheme = resolveDeviceThemeMode(themePreference, systemTheme)
  const [dismissedItems, setDismissedItems] = useState({ development: [], invitations: [], matches: [], messages: [], polls: [], resources: [] })
  const [moreSection, setMoreSection] = useState('')
  const lastBackAtRef = useRef(0)
  const [pollDrafts, setPollDrafts] = useState({})
  const [resources, setResources] = useState(createResourceState)
  const [scorerOutboxes, updateScorerOutboxes] = useState({})
  const scorerOutboxesRevisionRef = useRef(0)
  const setScorerOutboxes = useCallback((value) => {
    scorerOutboxesRevisionRef.current += 1
    updateScorerOutboxes(value)
  }, [])
  const [matchDayPlayers, setMatchDayPlayers] = useState([])
  const [selectedResourcePreview, setSelectedResourcePreview] = useState(null)
  const [selectedLinkId, setSelectedLinkId] = useState('')
  const [selectedInvitationId, setSelectedInvitationId] = useState('')
  const [selectedCalendarTarget, setSelectedCalendarTarget] = useState(null)
  const [selectedMatchId, setSelectedMatchId] = useState('')
  const [contentViewportHeight, setContentViewportHeight] = useState(0)
  const scorerActionInFlightRef = useRef(false)
  const [selectedMessageId, setSelectedMessageId] = useState('')
  const [selectedPollId, setSelectedPollId] = useState('')
  const [selectedRoomId, setSelectedRoomId] = useState('')
  const [pendingNotificationRoomId, setPendingNotificationRoomId] = useState('')
  const [syncSummary, updateSyncSummary] = useState({ attentionItems: [], needsAttention: 0, state: 'synced', waiting: 0 })
  const syncSummaryRevisionRef = useRef(0)
  const setSyncSummary = useCallback((value) => {
    syncSummaryRevisionRef.current += 1
    updateSyncSummary(value)
  }, [])
  const appStateRef = useRef(AppState.currentState)
  const backgroundedAtRef = useRef(0)
  const hydratedScopeRef = useRef('')
  const deniedResourceScopesRef = useRef(new Set())
  const loadedAuthorityScopeRef = useRef('')
  const lastDataRefreshAtRef = useRef(0)
  const requestIdRef = useRef(0)
  const removalInFlightRef = useRef(false)
  const currentAccountRef = useRef(user?.id)
  currentAccountRef.current = user?.id
  useEffect(() => () => { requestIdRef.current += 1; currentAccountRef.current = null }, [])
  const resumeInteractionRef = useRef(null)
  const resumeRefreshRef = useRef(false)
  const scrollViewRef = useRef(null)
  const contentColumnRef = useRef(null)
  const notificationResponseIdRef = useRef('')
  const notificationStateRequestRef = useRef(0)
  const notificationResponseHistoryRef = useRef(new Set())
  const notificationResponseProcessingRef = useRef('')
  const reloadSelectedChatRoomRef = useRef(() => Promise.resolve())
  const chatMessagesRef = useRef(chatMessages)
  const chatRequestScopeRef = useRef('')
  const chatRequestGateRef = useRef(createParentChatRequestGate())
  const deniedChatScopesRef = useRef(new Set())
  const resourcesRef = useRef(resources)
  resourcesRef.current = resources
  const latestBadgeCountRef = useRef(0)
  const openNotificationSettings = useCallback(() => {
    setChildSwitcherOpen(false)
    setMoreSection('settings')
    setActiveTab('more')
    setNotificationSettingsFocusRequest({ id: Date.now() })
  }, [])
  const focusNotificationSettings = useCallback((sectionY) => {
    const numericY = Number(sectionY)
    const targetY = Number.isFinite(numericY) ? Math.max(0, numericY - 12) : 0
    requestAnimationFrame(() => scrollViewRef.current?.scrollTo({ animated: true, y: targetY }))
    setNotificationSettingsFocusRequest(null)
  }, [])
  const parentLinks = useMemo(() => adultLink ? [adultLink] : getParentPortalLinks(user).filter((link) => link.linkType !== 'fan'), [adultLink, user])
  useLiveActivityStartSubscriptions('parent', parentLinks.filter(link => link.id && link.linkType !== 'adult_player')
    .map(link => ({ type: 'parent_link', id: link.id, teamId: link.teamId,
      clubId: link.clubId, logoUrl: link.clubLogoUrl || '' })),
  user?.isOfflineProfile ? '' : user?.id)
  const selectedLink = useMemo(
    () => adultLink || getSelectedParentLink({ ...user, parentPortalLinks: parentLinks }, selectedLinkId),
    [adultLink, parentLinks, selectedLinkId, user],
  )
  const selectedMobileUser = useMemo(
    () => adultLink ? { ...user, role: 'adult_player', parentPortalLinks: [adultLink], selectedParentLinkId: adultLink.id, selectedPlayerId: adultLink.playerId, playerId: adultLink.playerId, clubId: adultLink.clubId, teamId: adultLink.teamId } : withSelectedParentLink({ ...user, parentPortalLinks: parentLinks }, selectedLink),
    [adultLink, parentLinks, selectedLink, user],
  )
  const playerPushScopeRef = useRef('')
  playerPushScopeRef.current = adultPlayerNotificationScope(user?.id, adultLink)
  const connectivityScope = parentConnectivityScope(selectedMobileUser, selectedLink)
  const connectivityScopeRef = useRef(connectivityScope)
  const connectivityUserRef = useRef(selectedMobileUser)
  const connectivityLinkRef = useRef(selectedLink)
  connectivityScopeRef.current = connectivityScope
  connectivityUserRef.current = selectedMobileUser
  connectivityLinkRef.current = selectedLink
  const reportScopeRef = useRef('')
  const reportInFlightRef = useRef(false)
  const nextReportScope = `${user?.id || ''}:${selectedLink?.id || ''}`
  if (reportScopeRef.current !== nextReportScope) clearParentDevelopmentPdfPreparation()
  reportScopeRef.current = nextReportScope
  const pdfNavigationVisitRef = useRef(createPdfVisitTracker())
  const pdfTasksRef = useRef(new Map())
  const [pdfTasks, setPdfTasks] = useState([])
  const pdfMountedRef = useRef(true)
  useEffect(() => {
    const visit = pdfNavigationVisitRef.current
    pdfMountedRef.current = true
    return () => { pdfMountedRef.current = false; visit.update(null); clearParentDevelopmentPdfPreparation() }
  }, [])
  pdfNavigationVisitRef.current.update(`${reportScopeRef.current}:${activeTab}:${moreSection}:${selectedMessageId}`)
  const parentPlanContext = useMemo(() => selectedLink || user, [selectedLink, user])
  const parentRouteAllowed = useCallback((route) => {
    const normalizedRoute = String(route || '').trim().toLowerCase()
    if (adultLink && normalizedRoute === 'fans') return false
    if (normalizedRoute === 'stats' && !['parent', 'adult_player'].includes(selectedLink?.linkType)) return false
    if (selectedLink && !String(selectedLink.planKey || selectedLink.plan_key || '').trim()) {
      return !['calendar', 'matchday', 'formation', 'sessions', 'development', 'resources', 'chat', 'messages', 'polls', 'invites', 'results', 'stats'].includes(normalizedRoute)
    }
    if (normalizedRoute === 'results' || normalizedRoute === 'stats') {
      return isMobileCapabilityAllowed(parentPlanContext, 'matchDay', matchdayPlanConfig)
    }
    if (['chat', 'messages'].includes(normalizedRoute)) {
      return isMobileCapabilityAllowed(parentPlanContext, 'parentChat', matchdayPlanConfig)
    }
    if (normalizedRoute === 'polls') {
      return isParentSectionAllowed(parentPlanContext, 'polls', matchdayPlanConfig)
    }
    return isMobileRouteAllowed(parentPlanContext, normalizedRoute, matchdayPlanConfig)
  }, [adultLink, matchdayPlanConfig, parentPlanContext, selectedLink])
  useEffect(() => {
    let cancelled = false
    if (!parentPlanContext || !isMatchdayPlan(parentPlanContext)) {
      setMatchdayPlanConfig(null)
      return undefined
    }
    setMatchdayPlanConfig(null)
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
  }, [parentPlanContext, selectedLink?.id, selectedLink?.planKey, selectedLink?.plan_key, user?.planKey])
  useEffect(() => {
    if (selectedLink && !String(selectedLink.planKey || selectedLink.plan_key || '').trim()) return
    if (moreSection && !parentRouteAllowed(moreSection)) setMoreSection('')
    if (!parentRouteAllowed(activeTab)) setActiveTab('home')
  }, [activeTab, moreSection, parentRouteAllowed, selectedLink])

  useEffect(() => { setChildNotificationBadges({}) }, [user?.id])

  useEffect(() => {
    if (adultLink || !childSwitcherOpen || !selectedMobileUser?.id) return undefined
    let cancelled = false
    setChildNotificationBadgeError('')
    void getParentChildNotificationBadges(selectedMobileUser).then((counts) => {
      if (!cancelled) setChildNotificationBadges(counts)
    }).catch(() => {
      if (!cancelled) setChildNotificationBadgeError('Notification counts could not be refreshed.')
    })
    return () => { cancelled = true }
  }, [adultLink, childSwitcherOpen, selectedMobileUser])
  const refreshParentAppInstallationPresence = useCallback(async () => {
    if (adultLink || !selectedMobileUser?.id) return null
    try {
      return await registerParentAppInstallation({ apiBaseUrl: config.apiBaseUrl })
    } catch {
      return null
    }
  }, [adultLink, selectedMobileUser?.id])
  const dismissalStorageKey = useMemo(
    () => selectedMobileUser?.id && selectedLink?.id ? `fp.${adultLink ? 'player' : 'parent'}.dismissed.v1.${selectedMobileUser.id}.${selectedLink.id}` : '',
    [adultLink, selectedLink?.id, selectedMobileUser?.id],
  )
  const attendanceOutbox = useAttendanceOutbox({
    subscribeNetwork: listener => NetInfo.addEventListener(listener),
    scope: JSON.stringify([adultLink ? 'adult_player' : 'parent', selectedMobileUser?.id, selectedLink?.id, selectedLink?.playerId, selectedLink?.clubId, selectedLink?.teamId]),
    read: () => adultLink ? Promise.resolve([]) : readParentAttendanceCommands(selectedMobileUser, selectedLink),
    update: change => adultLink ? Promise.resolve([]) : updateParentAttendanceCommands(selectedMobileUser, selectedLink, change),
    notify: async (command, receipt) => Boolean(await sendCoachTrainingAvailabilityResponsePushSafely({
      parentLinkId: command.preparation.target.parentLinkId,
      requestPlayerId: command.preparation.target.requestPlayerId,
      respondedAt: receipt.result.respondedAt,
    })),
    onConfirmed: () => loadParentData(),
  })
  const reconcileAttendance = attendanceOutbox.reconcile
  const visibleInvitations = resources.invitations.items
    .filter(invitation => invitation.invitationType !== 'match_role' || selectedLink?.linkType === 'parent')
    .map(attendanceOutbox.project)
  const visibleMatches = resources.matches.items.map((match) => {
    const journal = scorerOutboxes[match.id]
    return getVisibleParentScorerMatch(match, journal)
  })
  const scorerGuideDate = useParentScorerGuideDate(parentRouteAllowed('matchday') && visibleMatches.some(match => match.isScorer === true))
  useEffect(() => {
    if (adultLink || Platform.OS !== 'android' || !selectedMobileUser?.id || !selectedLink?.id) return
    const liveMatches = resources.matches.items.filter((match) =>
      !match.isFanView && ['extra_time', 'half_time', 'live', 'penalties', 'second_half'].includes(match.status))
    for (const match of liveMatches) {
      const preferenceKey = `fp.live-match.auto.v1.parent.${selectedMobileUser.id}.${match.id}`
      void AsyncStorage.getItem(preferenceKey)
        .then((preference) => preference === 'off' ? null : startLiveMatchFollowOnce('parent', match.id, selectedLink.id))
        .catch((error) => console.warn('Parent live match follow could not start', error))
    }
  }, [adultLink, resources.matches.items, selectedLink?.id, selectedMobileUser?.id])
  const visibleInvitationsWithMatchTimes = useMemo(
    () => enrichParentMatchInvitations(visibleInvitations, resources.matches.items),
    [resources.matches.items, visibleInvitations],
  )
  const visibleMessages = useMemo(() => resources.messages.items.filter((item) => !dismissedItems.messages.includes(item.id)), [dismissedItems.messages, resources.messages.items])
  const visibleDevelopment = useMemo(() => resources.development.items.filter((item) => !dismissedItems.development.includes(item.id)), [dismissedItems.development, resources.development.items])
  const visiblePolls = useMemo(() => getParentPollsForPlan(parentPlanContext, resources.polls.items).filter((item) => !dismissedItems.polls.includes(item.id)), [dismissedItems.polls, parentPlanContext, resources.polls.items])
  const visibleResources = useMemo(() => resources.resources.items.filter((item) => !dismissedItems.resources.includes(item.id)), [dismissedItems.resources, resources.resources.items])

  useEffect(() => {
    let mounted = true
    void readMobileAppBadgeEnabled('parent')
      .then((enabled) => { if (mounted) setAppBadgeEnabled(enabled) })
      .catch(() => { if (mounted) setAppBadgeEnabled(true) })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    void refreshParentAppInstallationPresence()
  }, [refreshParentAppInstallationPresence])
  const homeModel = useMemo(() => getParentHomeModel({
    calendarEvents: resources.calendar.items,
    matches: visibleMatches,
    messages: visibleMessages.filter((message) => normalizeText(message.body)),
    polls: visiblePolls,
  }), [resources.calendar.items, visibleMatches, visibleMessages, visiblePolls])
  const parentChatRooms = useMemo(
    () => prepareParentChatRooms(resources.chatRooms.items, visibleMessages, visibleMatches),
    [resources.chatRooms.items, visibleMessages, visibleMatches],
  )
  const selectedRoom = parentChatRooms.find((room) => room.id === selectedRoomId)
    || (pendingNotificationRoomId && pendingNotificationRoomId === selectedRoomId
      ? {
          canPost: false,
          id: pendingNotificationRoomId,
          notificationsMuted: false,
          title: 'Opening chat',
          type: 'parent_staff',
          unreadCount: 0,
        }
      : null)
  chatMessagesRef.current = chatMessages
  chatRequestScopeRef.current = parentChatScope(selectedMobileUser, selectedLink, selectedRoomId || '')
  const themeModel = useMemo(
    () => createParentMobileTheme({ mode: displayTheme, polished: true, selectedLink: selectedLink ? { ...selectedLink, matchdayPolicy: matchdayPlanConfig } : selectedLink }),
    [displayTheme, matchdayPlanConfig, selectedLink],
  )
  const themeContext = useMemo(() => ({
    ...themeModel,
    palette: createParentAppPalette(themeModel.tokens),
    styles: createParentAppStyles(themeModel.tokens),
  }), [themeModel])
  const { palette, styles } = themeContext

  const notificationResponseHistoryKey = useMemo(
    () => selectedMobileUser?.id ? `${PARENT_NOTIFICATION_RESPONSE_HISTORY_PREFIX}.${selectedMobileUser.id}` : '',
    [selectedMobileUser?.id],
  )

  const consumeLastNotificationResponse = useCallback((responseId, { clearResponse = true } = {}) => {
    notificationResponseIdRef.current = responseId
    if (responseId && notificationResponseHistoryKey) {
      const recentIds = [...notificationResponseHistoryRef.current, responseId]
        .slice(-PARENT_NOTIFICATION_RESPONSE_HISTORY_LIMIT)
      notificationResponseHistoryRef.current = new Set(recentIds)
      void AsyncStorage.setItem(notificationResponseHistoryKey, JSON.stringify(recentIds)).catch(() => {})
    }
    if (clearResponse) void Notifications.clearLastNotificationResponseAsync().catch(() => {})
  }, [notificationResponseHistoryKey])

  const applyParentNotificationDestination = useCallback((destination, { pending = false } = {}) => {
    chatRequestGateRef.current.invalidate()
    const nestedSection = ['development', 'invites', 'messages', 'polls', 'resources', 'results', 'settings'].includes(destination.tab)
      ? destination.tab
      : ''
    setSelectedMatchId(destination.tab === 'matchday' ? destination.targetId : '')
    setSelectedInvitationId(destination.tab === 'invites' ? destination.targetId : '')
    setSelectedCalendarTarget(destination.tab === 'calendar' && destination.targetId
      ? { id: destination.targetId, occurrenceDate: destination.occurrenceDate || '', requestId: Date.now() }
      : null)
    setSelectedMessageId(destination.tab === 'messages' ? destination.targetId : '')
    setSelectedPollId(destination.tab === 'polls' ? destination.targetId : '')
    if (destination.tab === 'chat') {
      setSelectedRoomId(destination.targetId)
      setPendingNotificationRoomId(pending ? destination.targetId : '')
      if (pending && destination.targetId) {
        setChatMessages({ error: '', items: [], loading: true })
      }
    } else {
      setSelectedRoomId('')
      setPendingNotificationRoomId('')
    }
    setMoreSection(nestedSection)
    setActiveTab(nestedSection ? 'more' : destination.tab)
  }, [])

  useEffect(() => {
    if (!selectedLink?.clubId || isOffline) return
    const work = InteractionManager.runAfterInteractions(() => { void loadMobileClubKits(selectedLink.clubId).catch(() => {}) })
    return () => work.cancel()
  }, [isOffline, selectedLink?.clubId])

  const loadParentData = useCallback(async ({ reset = false } = {}) => {
    const requestId = ++requestIdRef.current

    if (!selectedMobileUser?.id || !selectedLink?.id) {
      hydratedScopeRef.current = ''
      setResources(Object.fromEntries(resourceNames.map((name) => [name, {
        error: '',
        items: [],
        loading: false,
      }])))
      setLastUpdatedAt('')
      setMatchDayPlayers([])
      setOfflineCacheState({ source: '', stale: false })
      return { failed: 0 }
    }

    const cacheScopeKey = JSON.stringify([
      mobileResourceKey(selectedMobileUser, 'parent-startup'),
      parentLinks.map((link) => [link.id, link.clubId, link.teamId, link.playerId]),
      [selectedLink.id, selectedLink.clubId, selectedLink.teamId, selectedLink.playerId],
    ])
    const shouldHydrateCache = reset || hydratedScopeRef.current !== cacheScopeKey
    const previousResources = shouldHydrateCache ? null : resourcesRef.current
    if (shouldHydrateCache) {
      setResources(createResourceState())
      setMatchDayPlayers([])
      setLastUpdatedAt('')
    }
    const liveSettlements = {}
    const cachedScorerRevision = scorerOutboxesRevisionRef.current
    const cachedSyncRevision = syncSummaryRevisionRef.current
    let cachedView = null
    if (!shouldHydrateCache && !isOffline) {
      setResources((current) => Object.fromEntries(resourceNames.map((name) => [
        name, { ...current[name], loading: true },
      ])))
    }
    const cacheReady = Promise.resolve().then(async () => {
      if (adultLink) {
        hydratedScopeRef.current = cacheScopeKey
        if (isOffline) setResources(Object.fromEntries(resourceNames.map(name => [name, { items: [], loading: false, error: 'Connect to load your Player information.' }])))
        return
      }
      if (!shouldHydrateCache && !isOffline) return
      try {
        cachedView = await readParentOfflineView(selectedMobileUser.id, selectedLink.id, selectedMobileUser)
      } catch (error) {
        console.warn(error)
      }
      if (requestId !== requestIdRef.current) return
      if (shouldHydrateCache) {
        hydratedScopeRef.current = cacheScopeKey
        if (scorerOutboxesRevisionRef.current === cachedScorerRevision) setScorerOutboxes(cachedView?.scorerOutboxes || {})
      }
      const cache = cachedView?.cache
      if (cache) {
        const savedResources = resourceNames.flatMap((name) => {
          if (liveSettlements[name]?.status === 'fulfilled' || deniedResourceScopesRef.current.has(JSON.stringify([cacheScopeKey, name]))) return []
          const items = name === 'chatHistory'
            ? filterChatHistory(cache.resources[name])
            : prepareParentResourceItems(name, cache.resources[name], selectedLink)
          return [{ name, items, loading: !isOffline && !liveSettlements[name] }]
        })
        setResources((current) => {
          const next = { ...current }
          for (const { name, items, loading } of savedResources) {
            next[name] = { ...current[name], items, loading }
          }
          return next
        })
        setLastUpdatedAt(cache.retrievedAt)
        setOfflineCacheState({ source: 'cache', stale: cache.stale })
      } else if (isOffline) {
        setResources((current) => Object.fromEntries(resourceNames.map((name) => [name, {
          ...current[name], error: 'No saved information is available for this section yet.', loading: false,
        }])))
        setOfflineCacheState({ source: '', stale: false })
      }
      if (cachedView?.sync && syncSummaryRevisionRef.current === cachedSyncRevision) setSyncSummary(cachedView.sync)
    })
    const filterChatHistory = (items) => filterDeniedParentChatHistory(items, deniedChatScopesRef.current, (roomId) => parentChatScope(selectedMobileUser, selectedLink, roomId), deniedResourceScopesRef.current.has(JSON.stringify([cacheScopeKey, 'chatHistory'])))
    if (isOffline) {
      await cacheReady
      if (requestId !== requestIdRef.current) return { failed: 0, stale: true }
      return { cached: Boolean(cachedView?.cache), failed: cachedView?.cache ? 0 : resourceNames.length }
    }

    const adultWorkspace = adultLink ? loadAdultPlayerWorkspace(selectedMobileUser) : null
    if (adultWorkspace) void adultWorkspace.catch(() => {})
    const calendarEventResourcesPromise = loadParentCalendarAttachments(() => getParentCalendarEventResources(selectedMobileUser, adultWorkspace))
    const resourcesByOccurrencePromise = calendarEventResourcesPromise.then(buildCalendarResourcesByOccurrence)
    const calendarEventDetailsPromise = getParentCalendarEventDetails(selectedMobileUser, adultWorkspace)
    const calendarEventDetailsByIdPromise = calendarEventDetailsPromise.then((events) => new Map(
      events.map((event) => [normalizeText(event.id), event]),
    ))
    // A base read can fail before it consumes either shared request.
    void resourcesByOccurrencePromise.catch(() => {})
    void calendarEventDetailsByIdPromise.catch(() => {})
    const loaders = {
      calendar: () => getParentCalendarEvents(selectedMobileUser, adultWorkspace),
      chatRooms: () => getParentChatRooms(selectedMobileUser),
      development: () => getParentDevelopmentHistory(selectedMobileUser, adultWorkspace),
      invitations: () => getParentInvitations(selectedMobileUser),
      matches: () => Promise.all([
        getParentPortalMatchDays(selectedMobileUser, adultWorkspace),
        getParentPortalMatchDayPlayers(selectedMobileUser, adultWorkspace),
      ]),
      messages: () => getParentMessages(selectedMobileUser, adultWorkspace),
      notifications: () => getParentNotificationInbox(selectedMobileUser, adultWorkspace),
      polls: () => getParentPolls(selectedMobileUser, adultWorkspace),
      resources: () => getParentResources(selectedMobileUser, adultWorkspace),
    }
    const afterLoad = {
      calendar: async (calendarEvents) => {
        const [resourcesByOccurrence, detailsById] = await Promise.all([resourcesByOccurrencePromise, calendarEventDetailsByIdPromise])
        return calendarEvents.map((event) => ({
          ...event,
          notes: detailsById.get(normalizeText(event.id))?.notes || event.notes,
          notesPinned: detailsById.get(normalizeText(event.id))?.notesPinned === true,
          occurrenceDate: getParentProductDateTimeParts(event.startsAt).date,
          resources: resourcesByOccurrence.get(getCalendarResourceOccurrenceKey(event.id, event.startsAt)) || [],
        }))
      },
      invitations: async (invitations) => {
        const [resourcesByOccurrence, detailsById] = await Promise.all([resourcesByOccurrencePromise, calendarEventDetailsByIdPromise])
        return invitations.map((invitation) => ({
          ...invitation,
          notes: detailsById.get(normalizeText(invitation.eventId))?.notes || invitation.notes || '',
          notesPinned: detailsById.get(normalizeText(invitation.eventId))?.notesPinned === true,
          occurrenceDate: getParentProductDateTimeParts(invitation.eventStart || invitation.eventDate).date,
          resources: resourcesByOccurrence.get(getCalendarResourceOccurrenceKey(invitation.eventId, invitation.eventStart || invitation.eventDate, invitation.sourceEventType || 'calendar_event')) || [],
        }))
      },
      matches: async ([matches, players]) => {
        const resourcesByOccurrence = await resourcesByOccurrencePromise
        if (requestId === requestIdRef.current) setMatchDayPlayers(players)
        const verifiedAt = new Date().toISOString()
        return matches.map((match) => ({ ...match, offlineVerifiedAt: verifiedAt, resources: resourcesByOccurrence.get(getCalendarResourceOccurrenceKey(match.id, match.matchDate, 'match_day')) || [] }))
      },
    }
    const calendarDependencies = parentCalendarDependencies
    const preparedItems = {}
    let refreshedCalendar
    const buildRefreshedCalendar = () => refreshedCalendar ??= buildParentCalendarEvents({
      calendarEvents: preparedItems.calendar,
      invitations: preparedItems.invitations,
      matches: preparedItems.matches,
    })
    const deniedCachePurges = []
    const resultByName = await runPrioritizedMobileLoads(loaders, {
      afterLoad,
      priority: [...calendarDependencies, 'notifications', 'chatRooms', 'messages', 'polls'],
      concurrency: 4,
      onSettled(name, result, settled) {
        if (requestId !== requestIdRef.current) return
        if (result.status === 'fulfilled') preparedItems[name] = prepareParentResourceItems(name, result.value, selectedLink)
        if (name !== 'calendar') liveSettlements[name] = result
        if (result.status === 'rejected' && isParentAccessDenied(result.reason)) {
          const names = [name, ...(calendarDependencies.includes(name) ? ['calendar'] : []), ...(name === 'chatRooms' ? ['chatHistory'] : [])]
          names.forEach((item) => deniedResourceScopesRef.current.add(JSON.stringify([cacheScopeKey, item])))
          if (!adultLink) deniedCachePurges.push(discardParentOfflineResources(selectedMobileUser, selectedLink.id, { names }).catch((error) => { console.warn('Denied Parent cache could not be removed', error); return error }))
        }
        if (shouldClearParentChatOnSettlement(name, result)) {
          chatRequestGateRef.current.invalidate()
          setChatMessages({ error: 'Your current access does not allow this Chat to be shown.', items: [], loading: false })
        }
        if (result.status === 'fulfilled' && name !== 'calendar' && name !== 'chatHistory') deniedResourceScopesRef.current.delete(JSON.stringify([cacheScopeKey, name]))
        if (result.status === 'fulfilled' && name === 'chatRooms') deniedResourceScopesRef.current.delete(JSON.stringify([cacheScopeKey, 'chatHistory']))
        if (!adultLink && name === 'invitations' && result.status === 'fulfilled') {
          void reconcileAttendance(result.value.map(invitation => invitation.attendancePreparation))
        }
        const publishCalendar = calendarDependencies.includes(name)
        if (publishCalendar && calendarDependencies.every((key) => settled[key])) {
          liveSettlements.calendar = calendarDependencies.find((key) => settled[key].status === 'rejected')
            ? { status: 'rejected' }
            : settled.calendar
        }
        setResources((current) => {
          const next = { ...current }
          if (name !== 'calendar') next[name] = result.status === 'fulfilled'
            ? { error: '', items: preparedItems[name], loading: false }
            : resolveParentResourceFailure(current[name], result.reason, getParentFriendlyError(result.reason, resourceFallbacks[name]))
          if (shouldClearParentChatOnSettlement(name, result)) next.chatHistory = { error: 'Your current access does not allow this Chat to be shown.', items: [], loading: false }
          if (publishCalendar) next.calendar = resolveParentCalendarRefresh(current.calendar, settled, buildRefreshedCalendar)
          return next
        })
      },
    })
    await cacheReady
    resultByName.chatHistory = {
      status: 'fulfilled',
      value: previousResources?.chatHistory?.items || cachedView?.cache?.resources.chatHistory || [],
    }
    const results = resourceNames.map((name) => resultByName[name])

    if (requestId !== requestIdRef.current) return { failed: 0, stale: true }

    const chatRoomsDenied = resultByName.chatRooms?.status === 'rejected' && isParentAccessDenied(resultByName.chatRooms.reason)
    if (resultByName.matches?.status === 'rejected' && isParentAccessDenied(resultByName.matches.reason)) setMatchDayPlayers([])
    const failed = results.filter((result) => result.status === 'rejected').length
    const valueFor = (name) => resultByName[name]?.status === 'fulfilled'
      ? name === 'chatHistory' ? filterChatHistory(resultByName[name].value) : preparedItems[name]
      : isParentAccessDenied(resultByName[name]?.reason) ? []
        : previousResources?.[name]?.items || prepareParentResourceItems(name, cachedView?.cache?.resources[name], selectedLink)
    const combinedCalendar = calendarDependencies.every((name) => resultByName[name].status === 'fulfilled')
      ? buildRefreshedCalendar()
      : calendarDependencies.some((name) => isParentAccessDenied(resultByName[name]?.reason)) ? []
        : previousResources?.calendar?.items || cachedView?.cache?.resources.calendar || []
    const refreshedItems = Object.fromEntries(
      resourceNames.map((name) => [name, name === 'chatHistory' && chatRoomsDenied ? [] : name === 'calendar' ? combinedCalendar : valueFor(name)]),
    )
    const calendarDependencyFailed = ['calendar', 'invitations', 'matches']
      .some((name) => resultByName[name]?.status === 'rejected')
    if (!calendarDependencyFailed) deniedResourceScopesRef.current.delete(JSON.stringify([cacheScopeKey, 'calendar']))
    if (resultByName.chatRooms?.status === 'fulfilled') deniedResourceScopesRef.current.delete(JSON.stringify([cacheScopeKey, 'chatHistory']))
    setResources((current) => {
      const next = { ...current }
      results.forEach((result, index) => {
        const name = resourceNames[index]
        if (result.status === 'fulfilled') {
          next[name] = {
            error: name === 'calendar' && calendarDependencyFailed
              ? 'Some Calendar items could not be refreshed.'
              : '',
            items: name === 'calendar' ? combinedCalendar : valueFor(name),
            loading: false,
          }
        } else {
          next[name] = resolveParentResourceFailure(current[name], result.reason, getParentFriendlyError(result.reason, resourceFallbacks[name]))
        }
      })
      next.calendar = resolveParentCalendarRefresh(current.calendar, resultByName, buildRefreshedCalendar)
      if (chatRoomsDenied) next.chatHistory = { error: 'Your current access does not allow this Chat to be shown.', items: [], loading: false }
      return next
    })

    if (failed < resourceNames.length) {
      setLastUpdatedAt(new Date().toISOString())
      lastDataRefreshAtRef.current = Date.now()
      setOfflineCacheState({ source: failed === 0 ? 'online' : 'cache', stale: failed > 0 })
    }
    if (failed === resourceNames.length) setOfflineCacheState({ source: 'cache', stale: true })
    await Promise.allSettled(deniedCachePurges)
    if (requestId !== requestIdRef.current) return { failed: 0, stale: true }
    let reconciledSync = cachedView?.sync || null
    if (!adultLink && failed < resourceNames.length) {
      try {
        await new Promise((resolve) => {
          InteractionManager.runAfterInteractions(resolve)
        })
        if (requestId !== requestIdRef.current) return { failed: 0, stale: true }
        const resourcesToSave = Object.fromEntries(
          resourceNames.filter((name) => resultByName[name].status === 'fulfilled'
            && (name !== 'calendar' || !calendarDependencyFailed) && (name !== 'chatHistory' || !chatRoomsDenied))
            .map((name) => [name, name === 'chatHistory' ? filterChatHistory(refreshedItems[name]) : refreshedItems[name]]),
        )
        const matchesFresh = resultByName.matches?.status === 'fulfilled'
        const scorerRevision = scorerOutboxesRevisionRef.current
        const syncRevision = syncSummaryRevisionRef.current
        const saved = await commitParentRefresh(selectedMobileUser, selectedLink, resourcesToSave, {
          matches: matchesFresh ? refreshedItems.matches : null,
          reconcile: failed === 0,
          isCurrent: () => requestId === requestIdRef.current,
        })
        if (requestId === requestIdRef.current) {
          if (matchesFresh && scorerOutboxesRevisionRef.current === scorerRevision) setScorerOutboxes(saved.outboxes)
          if (saved.sync) {
            reconciledSync = saved.sync
            if (syncSummaryRevisionRef.current === syncRevision) setSyncSummary(saved.sync)
          }
        }
      } catch (error) {
        console.warn(error)
      }
    }
    return { failed, items: refreshedItems, matchesFresh: resultByName.matches?.status === 'fulfilled', sync: reconciledSync }
  }, [adultLink, isOffline, parentLinks, selectedLink, selectedMobileUser, reconcileAttendance, setScorerOutboxes, setSyncSummary])

  const parentSyncScopeRef = useRef('')
  const parentActionScopeRef = useRef(0)
  const invitationResponsesInFlight = useRef(new Set())
  const parentFeedbackSequenceRef = useRef(0)
  parentSyncScopeRef.current = `${selectedMobileUser?.id || ''}:${selectedLink?.id || ''}`
  useEffect(() => {
    setIsSyncing(false)
    setSyncSummary({ attentionItems: [], needsAttention: 0, state: 'synced', waiting: 0 })
  }, [selectedMobileUser?.id, selectedLink?.id, setSyncSummary])
  const runParentSync = useCallback(async ({ explicitRetry = false } = {}) => {
    if (adultLink || isOffline || !selectedMobileUser?.id) return null
    const scope = parentSyncScopeRef.current
    setIsSyncing(true)
    try {
      const result = await syncParentOfflineCommands(selectedMobileUser, { explicitRetry })
      const scorerResult = await syncParentScorerOutboxes(selectedMobileUser, { explicitRetry })
      if (scope !== parentSyncScopeRef.current) return null
      if (selectedLink?.id) setScorerOutboxes(await readParentScorerOutboxes(selectedMobileUser, selectedLink.id))
      if (scorerResult.saved) void loadParentData()
      setSyncSummary({
        attentionItems: result.attentionItems || [],
        needsAttention: result.needsAttention,
        state: result.state,
        waiting: result.waiting,
      })
      return result
    } catch (error) {
      console.warn(error)
      return null
    } finally {
      if (scope === parentSyncScopeRef.current) setIsSyncing(false)
    }
  }, [adultLink, isOffline, loadParentData, selectedLink?.id, selectedMobileUser, setScorerOutboxes, setSyncSummary])

  const refreshParentMatchDay = useCallback(async () => {
    if (isOffline || !selectedMobileUser?.id) return
    const scope = parentSyncScopeRef.current
    const generation = parentActionScopeRef.current
    const requestId = requestIdRef.current
    const isCurrent = () => scope === parentSyncScopeRef.current
      && generation === parentActionScopeRef.current && requestId === requestIdRef.current
    try {
      const [matches, players] = await Promise.all([
        getParentPortalMatchDays(selectedMobileUser),
        getParentPortalMatchDayPlayers(selectedMobileUser),
      ])
      if (!isCurrent()) return
      setMatchDayPlayers(players)
      const verifiedAt = new Date().toISOString()
      const verifiedMatches = matches.map(match => ({ ...match, offlineVerifiedAt: verifiedAt }))
      setResources((current) => ({
        ...current,
        matches: { error: '', items: verifiedMatches, loading: false },
      }))
      if (selectedLink && !adultLink) {
        const revision = scorerOutboxesRevisionRef.current
        const outboxes = await refreshParentScorerOutboxes(selectedMobileUser, selectedLink, verifiedMatches)
        if (isCurrent() && scorerOutboxesRevisionRef.current === revision) setScorerOutboxes(outboxes)
      }
    } catch {
      return
    }
  }, [adultLink, isOffline, selectedLink, selectedMobileUser, setScorerOutboxes])

  useEffect(() => {
    if (syncSummary.needsAttention === 0) setAttentionIndex(0)
    else if (attentionIndex >= syncSummary.needsAttention) setAttentionIndex(0)
  }, [attentionIndex, syncSummary.needsAttention])

  useEffect(() => {
    const nextSelectedLinkId = selectedLink?.id || ''
    if (selectedLinkId !== nextSelectedLinkId) {
      setSelectedLinkId(nextSelectedLinkId)
    }
  }, [selectedLink?.id, selectedLinkId])

  const recoveryCallbacksRef = useRef(null)
  const recoveryPromiseRef = useRef(null)
  const previousOfflineRef = useRef(isOffline)
  recoveryCallbacksRef.current = { isOffline, loadParentData, runParentSync, scope: `${selectedMobileUser?.id || ''}:${selectedLink?.id || ''}` }

  const recoverParentConnection = useCallback(() => {
    if (recoveryPromiseRef.current) return recoveryPromiseRef.current
    const current = recoveryCallbacksRef.current
    if (current.isOffline || AppState.currentState !== 'active') return Promise.resolve()
    const recovery = current.runParentSync().then(() => {
      const latest = recoveryCallbacksRef.current
      if (!latest.isOffline && latest.scope === current.scope && AppState.currentState === 'active') {
        return latest.loadParentData()
      }
    }).finally(() => { recoveryPromiseRef.current = null })
    recoveryPromiseRef.current = recovery
    return recovery
  }, [])

  useEffect(() => {
    const monitor = createParentConnectivityMonitor({
      onChange: (offline, unverified) => {
        if (connectivityScopeRef.current !== connectivityScope) return
        setIsOffline(offline || Boolean(connectivityUserRef.current?.isOfflineProfile))
        setConnectionUnverified(unverified && !connectivityUserRef.current?.isOfflineProfile)
      },
      probe: () => {
        const currentUser = connectivityUserRef.current
        if (connectivityScopeRef.current !== connectivityScope || !currentUser?.id || !connectivityLinkRef.current?.id || currentUser.isOfflineProfile) throw new Error('No active online player link.')
        return getParentChatRooms(currentUser)
      },
    })
    let networkRevision = 0
    const subscription = NetInfo.addEventListener((state) => { networkRevision += 1; monitor.update(state) })
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return
      const revision = networkRevision
      void NetInfo.fetch().then((network) => { if (revision === networkRevision) monitor.update(network) }).catch(() => {})
    })
    return () => { monitor.dispose(); subscription(); appStateSubscription.remove() }
  }, [connectivityScope])

  useEffect(() => {
    const wasOffline = previousOfflineRef.current
    previousOfflineRef.current = isOffline
    if (wasOffline && !isOffline && selectedMobileUser?.id) void recoverParentConnection()
  }, [isOffline, recoverParentConnection, selectedMobileUser?.id])

  useEffect(() => {
    if (isOffline || !selectedMobileUser?.id) return undefined
    const retrySavedScorerActions = () => {
      if (AppState.currentState === 'active') void runParentSync()
    }
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') retrySavedScorerActions() })
    const interval = setInterval(retrySavedScorerActions, 30000)
    return () => { subscription.remove(); clearInterval(interval) }
  }, [isOffline, runParentSync, selectedMobileUser?.id])

  useEffect(() => {
    const authorityScope = JSON.stringify([
      mobileResourceKey(selectedMobileUser, 'parent-startup'),
      parentLinks.map((link) => [link.id, link.clubId, link.teamId, link.playerId]),
    ])
    if (loadedAuthorityScopeRef.current === authorityScope) return
    loadedAuthorityScopeRef.current = authorityScope
    parentActionScopeRef.current += 1
    setActiveActionId('')
    setSelectedMatchId('')
    setSelectedInvitationId('')
    setSelectedMessageId('')
    setSelectedRoomId('')
    setPendingNotificationRoomId('')
    setMoreSection((section) => section === 'fans' ? section : '')
    setChatMessages({ error: '', items: [], loading: false })
    setPollDrafts({})
    setNotice(null)
    void loadParentData({ reset: true }).then(() => runParentSync())
  }, [loadParentData, parentLinks, runParentSync, selectedLink?.id, selectedMobileUser])

  useEffect(() => {
    let mounted = true
    void parentThemePreference.read()
      .then(() => {
        if (mounted) setThemePreference(parentThemePreference.peek())
      })
      .catch(() => {})
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    let mounted = true
    notificationResponseIdRef.current = ''
    notificationResponseHistoryRef.current = new Set()
    setNotificationResponseHistoryReady(false)
    if (!notificationResponseHistoryKey) {
      setNotificationResponseHistoryReady(true)
      return () => { mounted = false }
    }
    void AsyncStorage.getItem(notificationResponseHistoryKey)
      .then((value) => {
        if (!mounted) return
        const parsed = value ? JSON.parse(value) : []
        notificationResponseHistoryRef.current = new Set(
          Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string').slice(-PARENT_NOTIFICATION_RESPONSE_HISTORY_LIMIT) : [],
        )
      })
      .catch(() => {
        if (mounted) notificationResponseHistoryRef.current = new Set()
      })
      .finally(() => {
        if (mounted) setNotificationResponseHistoryReady(true)
      })
    return () => { mounted = false }
  }, [notificationResponseHistoryKey])

  useEffect(() => {
    let mounted = true
    if (!dismissalStorageKey) {
      setDismissedItems({ development: [], invitations: [], matches: [], messages: [], polls: [], resources: [] })
      return () => { mounted = false }
    }
    void AsyncStorage.getItem(dismissalStorageKey).then((value) => {
      if (!mounted) return
      const parsed = value ? JSON.parse(value) : {}
      setDismissedItems({
        development: Array.isArray(parsed.development) ? parsed.development : [],
        invitations: Array.isArray(parsed.invitations) ? parsed.invitations : [],
        matches: Array.isArray(parsed.matches) ? parsed.matches : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        polls: Array.isArray(parsed.polls) ? parsed.polls : [],
        resources: Array.isArray(parsed.resources) ? parsed.resources : [],
      })
    }).catch(() => {
      if (mounted) setDismissedItems({ development: [], invitations: [], matches: [], messages: [], polls: [], resources: [] })
    })
    return () => { mounted = false }
  }, [dismissalStorageKey])

  useEffect(() => {
    let mounted = true
    void Promise.all([
      getBiometricAvailability(),
      getBiometricEnabled(),
    ])
      .then(([availability, enabled]) => {
        if (mounted) {
          setBiometricAvailableState(availability.available)
          setBiometricEnabledState(enabled)
          setBiometricStateStatus(MOBILE_SETTING_LOAD_STATES.READY)
        }
      })
      .catch(() => {
        if (mounted) {
          setBiometricStateStatus(MOBILE_SETTING_LOAD_STATES.ERROR)
        }
      })
    void initializeParentNotifications().catch(() => {})

    return () => {
      mounted = false
    }
  }, [])

  useEffect(() => {
    if (!selectedMobileUser?.id) return undefined

    let mounted = true
    const requestId = notificationStateRequestRef.current + 1
    notificationStateRequestRef.current = requestId
    setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.LOADING)
    void Promise.allSettled([
      loadParentNotificationState({ apiBaseUrl: config.apiBaseUrl, adultLinkId: adultLink?.id }),
      adultLink ? Promise.resolve({ communicationChannel: 'both' }) : getParentCommunicationPreference(config.apiBaseUrl),
    ])
      .then(([notificationResult, communicationResult]) => {
        if (!mounted) return
        if (notificationStateRequestRef.current !== requestId) return
        if (notificationResult.status === 'fulfilled') {
          setNotificationState(notificationResult.value)
          setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.READY)
        } else {
          setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.ERROR)
        }
        if (communicationResult.status === 'fulfilled') setCommunicationPreference(communicationResult.value)
      })
      .catch(() => {})

    return () => {
      mounted = false
      if (notificationStateRequestRef.current === requestId) notificationStateRequestRef.current += 1
    }
  }, [adultLink, selectedMobileUser?.id])

  const retryParentBiometricState = useCallback(async () => {
    setBiometricStateStatus(MOBILE_SETTING_LOAD_STATES.LOADING)
    try {
      const [availability, enabled] = await Promise.all([
        getBiometricAvailability(),
        getBiometricEnabled(),
      ])
      setBiometricAvailableState(availability.available)
      setBiometricEnabledState(enabled)
      setBiometricStateStatus(MOBILE_SETTING_LOAD_STATES.READY)
    } catch {
      setBiometricStateStatus(MOBILE_SETTING_LOAD_STATES.ERROR)
    }
  }, [])

  const reloadParentNotificationState = useCallback(async ({ preserveKnownState = false } = {}) => {
    const requestId = notificationStateRequestRef.current + 1
    notificationStateRequestRef.current = requestId
    if (!preserveKnownState) setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.LOADING)
    try {
      const nextState = await loadParentNotificationState({ apiBaseUrl: config.apiBaseUrl, adultLinkId: adultLink?.id })
      if (notificationStateRequestRef.current !== requestId) return null
      setNotificationState(nextState)
      setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.READY)
      return nextState
    } catch {
      if (notificationStateRequestRef.current === requestId) {
        setNotificationStateStatus(preserveKnownState ? MOBILE_SETTING_LOAD_STATES.STALE : MOBILE_SETTING_LOAD_STATES.ERROR)
      }
      return null
    }
  }, [adultLink])

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const previousState = appStateRef.current
      if (nextState === 'background' && previousState !== 'background') backgroundedAtRef.current = Date.now()
      if (nextState === 'background') lastBackAtRef.current = 0
      appStateRef.current = nextState
      const returnedFromBackground = previousState === 'background' && nextState === 'active'
      const wasAwayLongEnough = Date.now() - backgroundedAtRef.current >= 1500
      if (returnedFromBackground && wasAwayLongEnough && selectedLink?.id && !resumeRefreshRef.current) {
        void refreshParentAppInstallationPresence()
        resumeRefreshRef.current = true
        const roomIdAtResume = selectedRoomId
        resumeInteractionRef.current?.cancel?.()
        resumeInteractionRef.current = InteractionManager.runAfterInteractions(() => {
          void recoverParentConnection()
            .then(() => {
              if (adultLink) setPlayerNotificationRetry(value => value + 1)
              return roomIdAtResume && roomIdAtResume === selectedRoomId ? reloadSelectedChatRoomRef.current() : null
            })
            .catch(() => {})
            .finally(() => {
              resumeRefreshRef.current = false
              resumeInteractionRef.current = null
            })
        })
      }
      if (returnedFromBackground) void reloadParentNotificationState({ preserveKnownState: true })
    })
    return () => {
      subscription.remove()
      resumeInteractionRef.current?.cancel?.()
      resumeInteractionRef.current = null
      resumeRefreshRef.current = false
    }
  }, [adultLink, recoverParentConnection, loadParentData, refreshParentAppInstallationPresence, reloadParentNotificationState, runParentSync, selectedLink?.id, selectedRoomId])

  useEffect(() => {
    if (!notificationState.enabled || !selectedLink?.id) return undefined
    const expectedPushScope = playerPushScopeRef.current
    const subscription = addParentPushTokenListener((devicePushToken) => {
      void enableParentNotifications({
        apiBaseUrl: config.apiBaseUrl,
        devicePushToken,
        requestPermission: false,
        isCurrent: () => currentAccountRef.current === user?.id && playerPushScopeRef.current === expectedPushScope,
        easProjectId: config.easProjectId,
        parentLinkId: selectedLink.id,
        adultLinkId: adultLink?.id,
      }).then(setNotificationState).catch(() => {})
    })
    return () => subscription.remove()
  }, [adultLink, notificationState.enabled, selectedLink?.id, user?.id])

  useEffect(() => {
    const request = lastNotificationResponse?.notification?.request
    if (adultLink) {
      const data = request?.content?.data
      const responseId = normalizeText(request?.identifier)
      if (!responseId || !notificationResponseHistoryReady || notificationResponseIdRef.current === responseId || notificationResponseHistoryRef.current.has(responseId) || notificationResponseProcessingRef.current === responseId) return undefined
      // The outer shared-app entry validates and switches a different mode/link.
      if (!resolveAdultPlayerNotificationOpen(data, adultLink, {}, user?.id)) return undefined
      const expectedScope = adultPlayerNotificationScope(user?.id, adultLink)
      notificationResponseProcessingRef.current = responseId
      let responseActive = true
      // Failed refreshes retain the pending response for foreground/manual retry.
      void openAdultPlayerNotification({
        data, link: adultLink, userId: user?.id,
        load: () => loadCurrentParentNotificationData(loadParentData),
        isCurrent: () => responseActive && currentAccountRef.current === user?.id && playerPushScopeRef.current === expectedScope
          && notificationResponseProcessingRef.current === responseId
          && latestNotificationResponseRef.current?.notification?.request?.identifier === responseId,
        navigate: applyParentNotificationDestination,
        // Retain the native response and use history to prevent replay. Clearing it
        // here could erase a newer notification received during the refresh.
        consume: () => consumeLastNotificationResponse(responseId, { clearResponse: false }),
      }).finally(() => { if (notificationResponseProcessingRef.current === responseId) notificationResponseProcessingRef.current = '' })
      return () => {
        responseActive = false
        if (notificationResponseProcessingRef.current === responseId) notificationResponseProcessingRef.current = ''
      }
    }
    if (request?.content?.data?.app === 'player') return undefined
    if (request?.content?.data?.type === 'parent_access_invitation') return undefined
    if (['parent_accept', 'parent_decline'].includes(lastNotificationResponse?.actionIdentifier)) {
      // Only live delivery and the background task may execute a button press.
      // Rehydrating this cached response must never retry a failed action.
      return undefined
    }
    const responseId = normalizeText(request?.identifier)
    if (
      !notificationResponseHistoryReady
      || !responseId
      || notificationResponseIdRef.current === responseId
      || notificationResponseProcessingRef.current === responseId
      || !selectedMobileUser?.id
      || !selectedLink?.id
    ) return undefined

    if (notificationResponseHistoryRef.current.has(responseId)) {
      notificationResponseIdRef.current = responseId
      void Notifications.clearLastNotificationResponseAsync().catch(() => {})
      return undefined
    }

    const notificationData = request.content?.data
    const notificationAction = normalizeText(lastNotificationResponse?.actionIdentifier)
    const requestedLinkId = resolveParentNotificationLinkId(notificationData, parentLinks)
    if (requestedLinkId === null) {
      consumeLastNotificationResponse(responseId)
      return undefined
    }
    if (requestedLinkId && requestedLinkId !== selectedLink?.id) {
      setSelectedLinkId(requestedLinkId)
      void saveParentOfflineSelection(selectedMobileUser, requestedLinkId).catch((error) => console.warn(error))
      return undefined
    }
    const currentDestination = resolveParentNotificationOpen(notificationData, {})
    if (!currentDestination) {
      consumeLastNotificationResponse(responseId)
      return undefined
    }

    notificationResponseProcessingRef.current = responseId
    applyParentNotificationDestination(currentDestination, { pending: true })
    const isInvitationAction = currentDestination.tab === 'invites' && ['parent_accept', 'parent_decline'].includes(notificationAction)
    const actionInvitationId = normalizeText(notificationData?.invitationId).replace(/^match:/, 'match_attendance:')
    if (!isInvitationAction) consumeLastNotificationResponse(responseId)
    void loadCurrentParentNotificationData(loadParentData)
      .then(async (result) => {
        if (notificationResponseProcessingRef.current !== responseId) return
        let destination = resolveParentNotificationOpen(
          notificationData,
          getParentNotificationTargets(result?.items || {}),
        )
        if (!destination) return
        const openedIds = getParentOpenedNotificationIds(notificationData, result?.items?.notifications || [])
        if (openedIds.length) {
          const openedIdSet = new Set(openedIds)
          setResources((current) => ({ ...current, notifications: { ...current.notifications, items: current.notifications.items.map((item) => openedIdSet.has(item.id) ? { ...item, isRead: true } : item) } }))
          void markParentOfflineNotificationRead(selectedMobileUser, selectedLink.id, openedIds).catch(() => {})
          void markParentNotificationRead(selectedMobileUser, openedIds).catch(() => {})
        }
        if (currentDestination.targetId && !destination.targetId) {
          applyParentNotificationDestination({ tab: currentDestination.tab, targetId: '' })
          if (isInvitationAction) notificationResponseIdRef.current = responseId
          const matchName = normalizeText(request.content?.title || notificationData?.teamName)
          const message = currentDestination.tab === 'matchday'
            ? result.matchesFresh
              ? `${matchName || 'This match'} is not available for the selected player. Matchday shows their current fixtures.`
              : `Could not check ${matchName || 'this match'} right now. Please refresh Matchday and try again.`
            : 'This update is no longer available. The latest items for this section are shown.'
          setNotice({ message, tone: 'warning' })
          return
        }
        if (destination.tab === 'messages') {
          const legacyMessage = (result?.items?.messages || []).find((message) => message.id === destination.targetId)
          if (normalizeText(legacyMessage?.body)) {
            destination = { tab: 'chat', targetId: getParentStaffMessageRoomId(legacyMessage) }
          } else if (legacyMessage?.evaluationId) {
            destination = { tab: 'development', targetId: legacyMessage.evaluationId }
          } else {
            applyParentNotificationDestination({ tab: 'messages', targetId: '' })
            setNotice({ message: 'This email update did not contain an in-app message. Open Chat or the relevant request to continue.', tone: 'warning' })
            return
          }
        }
        applyParentNotificationDestination(destination)
        if (destination.tab === 'chat') {
          const room = prepareParentChatRooms(result?.items?.chatRooms || [], result?.items?.messages || [], result?.items?.matches || [])
            .find((candidate) => candidate.id === destination.targetId)
          if (room) {
            if (isParentStaffMessageRoom(room.id)) {
              setChatMessages({ error: '', items: getParentAnnouncementMessages(result?.items?.messages || [], room.id), loading: false })
            } else {
              const chatScope = parentChatScope(selectedMobileUser, selectedLink, room.id)
              chatRequestScopeRef.current = chatScope
              if (deniedResourceScopesRef.current.has(JSON.stringify([hydratedScopeRef.current, 'chatHistory']))) return
              const chatRequest = chatRequestGateRef.current.begin(chatScope)
              setChatMessages({ error: '', items: [], loading: true })
              try {
                const items = await getParentChatMessages(selectedMobileUser, room.id)
                if (!chatRequestGateRef.current.isCurrent(chatRequest, chatRequestScopeRef.current)) return
                deniedChatScopesRef.current.delete(chatScope)
                setChatMessages({ error: '', items, loading: false })
                if (room.unreadCount > 0) await markParentChatRoomRead(selectedMobileUser, room.id)
              } catch (error) {
                if (!chatRequestGateRef.current.isCurrent(chatRequest, chatRequestScopeRef.current)) return
                if (isParentAccessDenied(error)) {
                  deniedChatScopesRef.current.add(chatScope)
                  if (!adultLink) void discardParentOfflineResources(selectedMobileUser, selectedLink.id, { roomId: room.id }).catch(() => {})
                  setResources((current) => ({ ...current, chatHistory: { ...current.chatHistory, items: current.chatHistory.items.filter((message) => message.roomId !== room.id) } }))
                }
                setChatMessages((current) => resolveParentResourceFailure(current, error, getParentFriendlyError(error, 'Chat messages could not be loaded.')))
              }
            }
          }
        }
        if (isInvitationAction) {
          const invitation = actionInvitationId
            ? (result?.items?.invitations || []).find((item) => item.invitationId === actionInvitationId)
            : null
          if (invitation && isParentInvitationActionable(invitation)) {
            const responseState = notificationAction === 'parent_accept'
              ? invitation.invitationType === 'match_role' ? 'yes' : 'available'
              : invitation.invitationType === 'match_role' ? 'no' : 'unavailable'
            try {
              await respondToParentInvitation(selectedMobileUser, invitation, responseState)
              consumeLastNotificationResponse(responseId)
              setNotice({ message: notificationAction === 'parent_accept' ? 'Request accepted.' : 'Request declined.', tone: 'success' })
              void loadParentData().catch(() => {
                setNotice({ message: 'Your response was saved. Pull to refresh the invitation list.', tone: 'warning' })
              })
            } catch (error) {
              notificationResponseIdRef.current = responseId
              setNotice({ message: getParentFriendlyError(error, 'That response could not be saved. Open the request and try again.'), tone: 'warning' })
            }
          } else {
            notificationResponseIdRef.current = responseId
            setNotice({ message: 'That request could not be confirmed. Open Invites and check its current status.', tone: 'warning' })
          }
        }
      })
      .catch(() => {
        if (notificationResponseProcessingRef.current !== responseId) return
        if (isInvitationAction) notificationResponseIdRef.current = responseId
        if (currentDestination.tab === 'chat' && currentDestination.targetId) {
          setChatMessages({ error: 'Chat messages could not be loaded. Pull to retry or return to Chat rooms.', items: [], loading: false })
        }
        setNotice({ message: 'The destination opened, but its latest information could not be refreshed. Pull to retry.', tone: 'warning' })
      })
      .finally(() => {
        if (notificationResponseProcessingRef.current === responseId) {
          notificationResponseProcessingRef.current = ''
        }
      })

    return undefined
  }, [adultLink, applyParentNotificationDestination, consumeLastNotificationResponse, lastNotificationResponse, loadParentData, notificationResponseHistoryReady, parentLinks, selectedLink, selectedMobileUser, user?.id, playerNotificationRetry])

  useEffect(() => {
    lastBackAtRef.current = 0
  }, [activeTab, childSwitcherOpen, moreSection, selectedLink?.id, selectedMatchId, selectedMessageId, selectedRoomId])

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selectedMessageId) {
        lastBackAtRef.current = 0
        setSelectedMessageId('')
        return true
      }
      if (selectedMatchId) {
        lastBackAtRef.current = 0
        setSelectedMatchId('')
        return true
      }
      if (selectedRoomId) {
        lastBackAtRef.current = 0
        setSelectedRoomId('')
        setPendingNotificationRoomId('')
        return true
      }
      if (moreSection) {
        lastBackAtRef.current = 0
        setMoreSection('')
        return true
      }
      if (childSwitcherOpen) {
        lastBackAtRef.current = 0
        setChildSwitcherOpen(false)
        return true
      }
      if (activeTab !== 'home') {
        lastBackAtRef.current = 0
        setActiveTab('home')
        return true
      }
      const action = getParentBackPressAction({ atRoot: true, lastBackAt: lastBackAtRef.current })
      lastBackAtRef.current = action.nextLastBackAt
      if (action.type === 'prompt') ToastAndroid.show(action.message, ToastAndroid.SHORT)
      else if (action.type === 'exit') BackHandler.exitApp()
      return true
    })

    return () => subscription.remove()
  }, [activeTab, childSwitcherOpen, moreSection, selectedMatchId, selectedMessageId, selectedRoomId])

  async function handleRefresh() {
    if (!selectedLink?.id || isRefreshing) return
    setIsRefreshing(true)
    setNotice(null)
    try {
      await runParentSync({ explicitRetry: true })
      const result = await loadParentData()
      if (result.stale) return
      if (adultLink && !result.failed) setPlayerNotificationRetry(value => value + 1)
      setNotice(isOffline
        ? null
        : result.failed > 0
        ? { message: 'Could not refresh. Showing saved information.', tone: 'warning', compact: true }
        : Number(result.sync?.needsAttention || 0) > 0
        ? null
        : null)
    } finally {
      setIsRefreshing(false)
    }
  }

  function handleTabChange(tab) {
    if (!parentRouteAllowed(tab)) {
      setNotice({ message: 'That section is not available for this team plan.', tone: 'warning' })
      return
    }
    setNotice(null)
    setSelectedInvitationId('')
    setSelectedMatchId('')
    setSelectedMessageId('')
    setSelectedPollId('')
    setSelectedRoomId('')
    setPendingNotificationRoomId('')
    setMoreSection('')
    setChildSwitcherOpen(false)
    setActiveTab(tab)
  }

  function handleChildChange(linkId, { stayOnFans = false } = {}) {
    if (adultLink) return
    if (!parentLinks.some((link) => link.id === linkId)) return
    parentSyncScopeRef.current = `${selectedMobileUser?.id || ''}:${linkId}`
    parentActionScopeRef.current += 1
    requestIdRef.current += 1
    setActiveActionId('')
    setNotice(null)
    setSelectedLinkId(linkId)
    void saveParentOfflineSelection(selectedMobileUser, linkId).catch((error) => console.warn(error))
    setChildSwitcherOpen(false)
    if (!stayOnFans) setActiveTab('home')
  }

  async function handleRemoveOwnPlayerAccess(link) {
    if (adultLink) return
    if (removalInFlightRef.current || activeActionId || isOffline || isSyncing) throw new Error('Connect and wait for current actions to finish, then try again.')
    const accountId = user.id
    const { profile, removedLinkIds } = buildParentProfileAfterAccessRemoval({ ...user, selectedParentLinkId: selectedLink?.id || user.selectedParentLinkId }, link.playerId)
    removalInFlightRef.current = true
    try {
      await revokeOwnParentPlayerAccess(selectedMobileUser, link)
      if (currentAccountRef.current !== accountId) return
      requestIdRef.current += 1
      parentSyncScopeRef.current = ''
      hydratedScopeRef.current = ''
      setResources(Object.fromEntries(resourceNames.map(name => [name, { error: '', items: [], loading: false }])))
      setChatMessages({ error: '', items: [], loading: false })
      setMatchDayPlayers([])
      setSelectedResourcePreview(null)
      let cleanupMessage = ''
      try {
        await replaceCurrentUserProfile(profile)
        await removeParentOfflineAccessScopes(profile, removedLinkIds)
        await AsyncStorage.multiRemove(removedLinkIds.map(id => `fp.parent.dismissed.v1.${accountId}.${id}`))
      } catch {
        // The server removal already succeeded. Do not report it as an unsent
        // request or retain the old player's encrypted profile on this phone.
        if (currentAccountRef.current !== accountId) return
        try {
          await parentOfflineProfileStore.clear()
          cleanupMessage = ' Saved offline information was cleared; reconnect to download it again.'
        } catch {
          cleanupMessage = ' This phone could not clear its saved information. Sign out before using it offline.'
        }
      }
      if (currentAccountRef.current !== accountId) return
      onAccessRemoved(`Your access to ${link.playerName} has been removed.${cleanupMessage}`)
      void refreshUserProfile().catch(() => {})
    } finally { removalInFlightRef.current = false }
  }

  async function handleOpenMessage(message) {
    setSelectedMessageId(message.id)
    if (message.readAt || activeActionId) return
    if (adultLink) {
      if (isOffline) return
      try { await markParentMessageRead(selectedMobileUser, message.id); await loadParentData() }
      catch (error) { setNotice({ message: getParentFriendlyError(error, 'This message could not be marked as read.'), tone: 'warning' }) }
      return
    }

    const scope = parentSyncScopeRef.current
    const generation = parentActionScopeRef.current
    const sequence = ++parentFeedbackSequenceRef.current
    const current = () => scope === parentSyncScopeRef.current && generation === parentActionScopeRef.current
      && sequence === parentFeedbackSequenceRef.current && currentAccountRef.current === selectedMobileUser.id
    setActiveActionId(`message:${message.id}`)
    try {
      await acceptDurableMobileAction({
        enqueue: () => queueParentMessageRead(selectedMobileUser, selectedLink.id, message),
        isCurrent: current,
        onAccepted(command) {
          requestIdRef.current += 1
          setResources(value => ({ ...releaseCancelledParentLoads(value), messages: { ...value.messages, loading: false,
            items: value.messages.items.map(item => item.id === message.id ? { ...item, readAt: command.createdAt } : item),
          } }))
          setNotice({ message: isOffline ? 'Read status saved on this phone. It will sync when online.' : 'Read status saved on this phone. Syncing in the background.', tone: 'warning' })
          void readParentOfflineView(selectedMobileUser.id, selectedLink.id, selectedMobileUser).then(view => {
            if (current()) setSyncSummary(view.sync)
          }).catch(() => {})
        },
        sync: () => isOffline ? null : runParentSync(),
        async onSynced(result, command) {
          const status = result?.results?.find(entry => entry.commandId === command.commandId)?.status
          if (result && result.waiting === 0) await loadParentData()
          if (status && status !== 'succeeded' && result.waiting === 0) {
            if (current()) setNotice({ message: 'This read update needs attention. Check the saved actions on this phone.', tone: 'warning' })
          }
        },
      })
    } catch (error) {
      if (current()) setNotice({
        message: getParentFriendlyError(error, 'This message could not be marked as read.'),
        tone: 'warning',
      })
    } finally {
      if (current()) setActiveActionId('')
    }
  }

  async function handlePollSubmit(poll, selectedOptionId = '', watchedMatch = false) {
    if (requiresWatchedMatch(poll) && watchedMatch !== true) return
    const optionId = normalizeText(selectedOptionId) || getPollDraftOption(poll, pollDrafts)
    if (!canSubmitParentPoll(poll, optionId) || activeActionId) return
    if (adultLink) {
      if (isOffline) return
      setActiveActionId(`poll:${poll.id}`)
      try { await submitParentPollVote(selectedMobileUser, poll.id, optionId, watchedMatch); await loadParentData(); setNotice({ message: 'Your response has been saved.', tone: 'success' }) }
      catch (error) { setNotice({ message: getParentFriendlyError(error, 'Your poll response could not be saved.'), tone: 'error' }) }
      finally { setActiveActionId('') }
      return
    }

    const scope = parentSyncScopeRef.current
    const generation = parentActionScopeRef.current
    const sequence = ++parentFeedbackSequenceRef.current
    const current = () => scope === parentSyncScopeRef.current && generation === parentActionScopeRef.current
      && sequence === parentFeedbackSequenceRef.current && currentAccountRef.current === selectedMobileUser.id
    setActiveActionId(`poll:${poll.id}`)
    setNotice(null)
    try {
      await acceptDurableMobileAction({
        enqueue: () => queueParentPollVote(selectedMobileUser, selectedLink.id, poll, optionId, watchedMatch),
        isCurrent: current,
        onAccepted() {
          requestIdRef.current += 1
          setResources((current) => ({
            ...releaseCancelledParentLoads(current),
            polls: {
              ...current.polls,
              loading: false,
              items: current.polls.items.map((item) => {
                if (item.id !== poll.id) return item
                const savedOptionIds = Array.isArray(item.currentOptionIds) ? item.currentOptionIds : []
                const nextOptionIds = item.allowMultiple
                  ? savedOptionIds.includes(optionId)
                    ? item.allowVoteChanges === true ? savedOptionIds.filter((id) => id !== optionId) : savedOptionIds
                    : [...new Set([...savedOptionIds, optionId])]
                  : [optionId]
                return {
                  ...item,
                  currentOptionId: nextOptionIds[0] || null,
                  currentOptionIds: nextOptionIds,
                }
              }),
            },
          }))
          setNotice({ message: isOffline ? 'Response saved on this phone. It will sync when online.' : 'Response saved on this phone. Syncing in the background.', tone: 'warning' })
          void readParentOfflineView(selectedMobileUser.id, selectedLink.id, selectedMobileUser).then(view => {
            if (current()) setSyncSummary(view.sync)
          }).catch(() => {})
        },
        sync: () => isOffline ? null : runParentSync(),
        async onSynced(result, command) {
          const commandResult = result?.results?.find(entry => entry.commandId === command.commandId)
          if (!commandResult) return
          if (result.waiting === 0) await loadParentData()
          if (!current()) return
          setNotice(commandResult.status === 'succeeded'
            ? { message: 'Your response has been saved.', tone: 'success' }
            : { message: 'This response needs attention. Check the saved actions on this phone.', tone: 'warning' })
        },
      })
    } catch (error) {
      if (current()) setNotice({
        message: getParentFriendlyError(error, 'Your poll response could not be saved.'),
        tone: 'error',
      })
    } finally {
      if (current()) setActiveActionId('')
    }
  }

  async function handleInvitationResponse(invitation, responseState, { inlineFeedback = false, independent = false } = {}) {
    if (!adultLink && invitation?.attendancePreparation && ['match_attendance', 'training_attendance'].includes(invitation.invitationType)) {
      if (invitation.attendancePending || (!independent && activeActionId) || !isParentInvitationActionable(invitation)
        || selectedLink?.linkType !== 'parent' || invitation.parentLinkId !== selectedLink.id || invitation.childId !== selectedLink.playerId) return false
      const scope = parentSyncScopeRef.current
      const generation = parentActionScopeRef.current
      const current = () => scope === parentSyncScopeRef.current && generation === parentActionScopeRef.current
      try {
        await attendanceOutbox.enqueue(invitation.attendancePreparation, responseState, invitation.eventTitle || 'Attendance')
        return current() ? { durable: true } : false
      } catch (error) {
        if (current()) {
          const message = getParentFriendlyError(error, 'This answer could not be saved on this phone. Try again before closing.')
          if (inlineFeedback) return { error: message }
          setNotice({ message, tone: 'error' })
        }
        return false
      }
    }
    // Older servers/caches keep the existing synchronous path. Never simulate durable acceptance.
    if (isOffline || activeActionId) return
    const actionScope = parentSyncScopeRef.current
    const actionGeneration = parentActionScopeRef.current
    const responseKey = JSON.stringify([actionScope, actionGeneration, invitation.invitationId])
    if (invitationResponsesInFlight.current.has(responseKey)) return
    invitationResponsesInFlight.current.add(responseKey)
    if (!independent) setActiveActionId(`invite:${invitation.invitationId}`)
    if (!inlineFeedback) setNotice(null)
    try {
      await respondToParentInvitation(selectedMobileUser, invitation, responseState)
      if (actionScope !== parentSyncScopeRef.current || actionGeneration !== parentActionScopeRef.current) return
      setResources((current) => ({ ...current, invitations: { ...current.invitations,
        items: current.invitations.items.map((item) => item.invitationId === invitation.invitationId
          ? { ...item, responseState } : item),
      } }))
      void loadParentData().catch(() => {})
      if (inlineFeedback) return { saved: true }
      setNotice({ message: 'Your invitation response has been saved.', tone: 'success' })
    } catch (error) {
      if (actionScope !== parentSyncScopeRef.current || actionGeneration !== parentActionScopeRef.current) return
      const message = getParentFriendlyError(error, 'Your invitation response could not be saved.')
      if (inlineFeedback) return { error: message }
      setNotice({ message, tone: 'error' })
    } finally {
      invitationResponsesInFlight.current.delete(responseKey)
      if (!independent && actionScope === parentSyncScopeRef.current && actionGeneration === parentActionScopeRef.current) setActiveActionId('')
    }
  }

  async function handleMatchTransport(invitation, mode, seatsOffered = 0) {
    if (adultLink) return
    if (isOffline || activeActionId) return
    const actionScope = parentSyncScopeRef.current
    const actionGeneration = parentActionScopeRef.current
    setActiveActionId(`transport:${invitation.invitationId}`)
    setNotice(null)
    try {
      await setParentMatchTransport(selectedMobileUser, invitation, mode, seatsOffered)
      if (actionScope !== parentSyncScopeRef.current || actionGeneration !== parentActionScopeRef.current) return
      void loadParentData().catch(() => {})
      setNotice({ message: 'Your carpool choice has been saved.', tone: 'success' })
    } catch (error) {
      if (actionScope !== parentSyncScopeRef.current || actionGeneration !== parentActionScopeRef.current) return
      setNotice({ message: getParentFriendlyError(error, 'Your carpool choice could not be saved.'), tone: 'error' })
    } finally {
      if (actionScope === parentSyncScopeRef.current && actionGeneration === parentActionScopeRef.current) setActiveActionId('')
    }
  }

  async function handleAddToCalendar(item) {
    if (isOffline || activeActionId || !item) return
    setActiveActionId(`calendar-google:${item.id || item.invitationId || item.eventId || 'event'}`)
    setNotice(null)
    try {
      const url = getParentGoogleCalendarUrl(item)
      if (!url) throw new Error('This event needs a confirmed date before it can be added to Google Calendar.')
      await openExternalParentUrl(url)
    } catch (error) {
      setNotice({ message: getParentFriendlyError(error, 'The calendar could not be opened.'), tone: 'warning' })
    } finally {
      setActiveActionId('')
    }
  }

  const prepareDevelopmentPdf = useCallback((item, viewIsCurrent = () => true) => {
    if (adultLink || isOffline || !selectedLink?.id || !item?.canDownloadPdf) return
    const authorityScope = reportScopeRef.current
    const navigationIsCurrent = pdfNavigationVisitRef.current.capture()
    const isCurrent = () => pdfMountedRef.current && authorityScope === reportScopeRef.current && navigationIsCurrent() && viewIsCurrent()
    // Preparation never opens another app or blocks navigation.
    void prepareParentMobileDevelopmentPdf({ apiBaseUrl: config.apiBaseUrl, storageOrigin: config.supabaseUrl, parentLinkId: selectedLink.id, authorityScope, report: item, isCurrent }).catch(() => {})
  }, [adultLink, isOffline, selectedLink?.id])

  useEffect(() => {
    const message = resources.messages.items.find(item => item.id === selectedMessageId)
    const report = resources.development.items.find(item => item.id === message?.evaluationId)
    if (report && parentRouteAllowed('development') && parentRouteAllowed('messages')) prepareDevelopmentPdf(report)
  }, [parentRouteAllowed, prepareDevelopmentPdf, resources.development.items, resources.messages.items, selectedMessageId])

  async function handleDevelopmentPdf(item, action = 'share', viewIsCurrent = () => true) {
    if (isOffline || !selectedLink?.id || !item?.id) return
    if (adultLink) {
      setActiveActionId(`development:${item.id}`)
      try {
        const result = await openParentDevelopmentReport(selectedMobileUser, item.id)
        if (result?.externalUrl) await openExternalParentUrl(result.externalUrl)
      } catch (error) { setNotice({ message: getParentFriendlyError(error, 'This Development report could not be opened.'), tone: 'warning' }) }
      finally { setActiveActionId('') }
      return
    }
    const authorityScope = reportScopeRef.current
    const navigationIsCurrent = pdfNavigationVisitRef.current.capture()
    const key = `${authorityScope}:${item.id}`
    if (pdfTasksRef.current.has(key)) return
    pdfTasksRef.current.set(key, { authorityScope, reportId: item.id })
    setPdfTasks([...pdfTasksRef.current.values()])
    const isCurrent = () => pdfMountedRef.current && authorityScope === reportScopeRef.current && navigationIsCurrent() && viewIsCurrent()
    try {
      await shareParentMobileDevelopmentPdf({ apiBaseUrl: config.apiBaseUrl, storageOrigin: config.supabaseUrl, parentLinkId: selectedLink.id, authorityScope, report: item, action, isCurrent })
    } catch (error) {
      if (isCurrent()) setNotice({ message: getParentFriendlyError(error, 'This Development PDF could not be prepared.'), tone: 'warning' })
    } finally {
      pdfTasksRef.current.delete(key)
      if (pdfMountedRef.current) setPdfTasks([...pdfTasksRef.current.values()])
    }
  }

  async function handleOpenParentItem(type, item) {
    if (type === 'development') return handleDevelopmentPdf(item, 'open')
    if (isOffline || activeActionId) return
    setActiveActionId(`${type}:${item.id}`)
    setNotice(null)
    try {
      const result = type === 'development'
        ? await shareParentMobileDevelopmentPdf({
            apiBaseUrl: config.apiBaseUrl,
            parentLinkId: selectedLink.id,
            report: item,
          })
        : await openParentResource(selectedMobileUser, item.id)
      if (result?.formationBoard) throw new Error('Ask your Coach to share a PDF.')
      if (result?.externalUrl) await openExternalParentUrl(result.externalUrl)
    } catch (error) {
      setNotice({ message: getParentFriendlyError(error, `This ${type === 'development' ? 'Development report' : 'resource'} could not be opened.`), tone: 'warning' })
    } finally {
      setActiveActionId('')
    }
  }

  async function handleDownloadMatchReport(match) {
    if (activeActionId || reportInFlightRef.current || !match) return
    if (match.clubId !== selectedLink?.clubId || match.teamId !== selectedLink?.teamId) return
    reportInFlightRef.current = true
    const reportScope = reportScopeRef.current
    const isCurrent = () => reportScope === reportScopeRef.current

    setActiveActionId(`match-report:${match.id}`)
    setNotice(null)

    try {
      const reportMatch = withParentMatchReportBranding(match, selectedLink, matchdayPlanConfig)
      const result = await saveParentMobileMatchReportPdf(reportMatch, { isCurrent, storageOrigin: config.supabaseUrl })
      if (isCurrent() && result.saved) setNotice({ message: 'Match report PDF saved to your selected folder.', tone: 'success', compact: true })
    } catch (error) {
      if (isCurrent()) setNotice({ message: getParentFriendlyError(error, 'The match report PDF could not be prepared.'), tone: 'warning', compact: true })
    } finally {
      reportInFlightRef.current = false
      setActiveActionId('')
    }
  }

  async function handleOpenCalendarResource(event, resource) {
    if (isOffline || activeActionId || !event || !resource?.id) return
    setActiveActionId(`calendar-resource:${resource.id}`)
    setNotice(null)

    try {
      const result = await openParentResource(selectedMobileUser, resource.id, {
        calendarSourceType: resource.sourceType || 'calendar_event',
        calendarEventId: event.sourceId || event.eventId || String(event.id || '').replace(/^calendar:/, ''),
        calendarOccurrenceDate: event.occurrenceDate || event.calendarDate || event.eventDate || getParentProductDateTimeParts(event.startsAt || event.eventStart).date,
      })
      if (result?.formationBoard) throw new Error('Ask your Coach to share a PDF.')
      if (result?.externalUrl) await openExternalParentUrl(result.externalUrl)
    } catch (error) {
      setNotice({ message: getParentFriendlyError(error, 'This event attachment could not be opened.'), tone: 'warning' })
    } finally {
      setActiveActionId('')
    }
  }

  async function handleOpenMessageLink(url) {
    if (isOffline || activeActionId) return
    const safeUrl = getSafeParentMessageUrl(url)

    if (!safeUrl) {
      setNotice({ message: 'This message link is not safe to open.', tone: 'warning' })
      return
    }

    setActiveActionId(`message-link:${safeUrl}`)
    setNotice(null)
    try {
      await openExternalParentUrl(safeUrl)
    } catch (error) {
      setNotice({ message: getParentFriendlyError(error, 'This message link could not be opened.'), tone: 'warning' })
    } finally {
      setActiveActionId('')
    }
  }

  async function handleOpenAttentionItem() {
    const items = syncSummary.attentionItems || []
    const item = items[attentionIndex % Math.max(items.length, 1)]
    if (!item) {
      setMoreSection('settings')
      setActiveTab('more')
      return
    }
    setNotice(null)
    if (item.type === 'poll_vote') {
      const targetPoll = visiblePolls.find((poll) => poll.id === item.entityId)
      if (!targetPoll) {
        await handleRefresh()
        setNotice({ message: 'That poll has closed. The attention list has been refreshed.', tone: 'success' })
        return
      }
      setSelectedPollId(targetPoll.id)
      setMoreSection('polls')
      setActiveTab('more')
      return
    }
    if (item.type === 'message_read') {
      const message = visibleMessages.find(message => message.id === item.entityId || message.id === item.messageId)
      const room = parentChatRooms.find((candidate) => candidate.id === getParentStaffMessageRoomId(message))
      setActiveTab('chat')
      if (room) void handleOpenChatRoom(room)
      return
    }
    setMoreSection('settings')
    setActiveTab('more')
  }

  async function handleOpenMatchLink(url, destination) {
    if (isOffline || activeActionId || !url) return
    setActiveActionId(`match-${destination}`)
    setNotice(null)
    try {
      if (destination === 'directions') await openVenueDirections(url)
      else await openExternalParentUrl(url)
    } catch (error) {
      setNotice({
        message: getParentFriendlyError(error, destination === 'calendar' ? 'The Calendar could not be opened.' : 'Directions could not be opened.'),
        tone: 'warning',
      })
    } finally {
      setActiveActionId('')
    }
  }

  async function handleOpenChatRoom(room) {
    if (deniedResourceScopesRef.current.has(JSON.stringify([hydratedScopeRef.current, 'chatHistory']))) {
      setChatMessages({ error: 'Your current access does not allow this Chat to be shown.', items: [], loading: false })
      return
    }
    setPendingNotificationRoomId('')
    setSelectedRoomId(room.id)
    const chatScope = parentChatScope(selectedMobileUser, selectedLink, room.id)
    chatRequestScopeRef.current = chatScope
    const chatRequest = chatRequestGateRef.current.begin(chatScope)
    if (isParentStaffMessageRoom(room.id)) {
      const items = getParentAnnouncementMessages(visibleMessages, room.id)
      setChatMessages({ error: '', items, loading: false })
      const unreadMessages = visibleMessages.filter((message) => items.some(item => item.legacyMessageId === message.id) && !message.readAt)
      if (unreadMessages.length) {
        const readAt = new Date().toISOString()
        try {
          await Promise.all(unreadMessages.map((message) => adultLink ? markParentMessageRead(selectedMobileUser, message.id) : queueParentMessageRead(selectedMobileUser, selectedLink.id, message)))
          setResources((current) => ({
            ...current,
            messages: {
              ...current.messages,
              items: current.messages.items.map((message) => unreadMessages.some((item) => item.id === message.id) ? { ...message, readAt } : message),
            },
          }))
          if (!isOffline) void runParentSync()
        } catch (error) {
          setNotice({ message: getParentFriendlyError(error, 'Announcement read status could not be saved.'), tone: 'warning' })
        }
      }
      return
    }
    if (isOffline) {
      setChatMessages({
        error: resources.chatHistory.error,
        items: resources.chatHistory.items.filter((message) => message.roomId === room.id),
        loading: false,
      })
      return
    }
    setChatMessages({ error: '', items: resources.chatHistory.items.filter((message) => message.roomId === room.id), loading: true })
    try {
      const items = await getParentChatMessages(selectedMobileUser, room.id)
      if (!chatRequestGateRef.current.isCurrent(chatRequest, chatRequestScopeRef.current)) return
      deniedChatScopesRef.current.delete(chatScope)
      setChatMessages({ error: '', items, loading: false })
      cacheChatRoomMessages(room.id, items)
      if (!isOffline && room.unreadCount > 0) {
        await markParentChatRoomRead(selectedMobileUser, room.id)
        if (!chatRequestGateRef.current.isCurrent(chatRequest, chatRequestScopeRef.current)) return
        setResources((current) => ({
          ...current,
          chatRooms: { ...current.chatRooms, items: current.chatRooms.items.map((item) => item.id === room.id ? { ...item, unreadCount: 0 } : item) },
        }))
      }
    } catch (error) {
      if (!chatRequestGateRef.current.isCurrent(chatRequest, chatRequestScopeRef.current)) return
      if (isParentAccessDenied(error)) clearDeniedChatHistory(room.id)
      setChatMessages((current) => resolveParentResourceFailure(current, error, getParentFriendlyError(error, 'Chat messages could not be loaded.')))
    }
  }

  async function handleToggleChatRoomNotifications(room, notificationsMuted) {
    if (isOffline || activeActionId || !room?.id || isParentStaffMessageRoom(room.id)) return
    setActiveActionId(`chat-dnd:${room.id}`)
    try {
      await setParentChatRoomNotifications(selectedMobileUser, room.id, notificationsMuted)
      setResources((current) => ({
        ...current,
        chatRooms: {
          ...current.chatRooms,
          items: current.chatRooms.items.map((item) => item.id === room.id
            ? { ...item, notificationsMuted: notificationsMuted === true }
            : item),
        },
      }))
    } catch (error) {
      setNotice({ message: getParentFriendlyError(error, 'This Chat notification setting could not be saved.'), tone: 'warning' })
    } finally {
      setActiveActionId('')
    }
  }

  async function reloadSelectedChatRoom() {
    if (!selectedRoomId || deniedResourceScopesRef.current.has(JSON.stringify([hydratedScopeRef.current, 'chatHistory']))) return
    if (isParentStaffMessageRoom(selectedRoomId)) {
      setChatMessages({ error: '', items: getParentAnnouncementMessages(visibleMessages, selectedRoomId), loading: false })
      return
    }
    const chatScope = parentChatScope(selectedMobileUser, selectedLink, selectedRoomId)
    const chatRequest = chatRequestGateRef.current.begin(chatScope)
    let items
    try {
      items = await getParentChatMessages(selectedMobileUser, selectedRoomId)
    } catch (error) {
      if (chatRequestGateRef.current.isCurrent(chatRequest, chatRequestScopeRef.current)) {
        if (isParentAccessDenied(error)) clearDeniedChatHistory(selectedRoomId)
        setChatMessages((current) => resolveParentResourceFailure(current, error, getParentFriendlyError(error, 'Chat messages could not be refreshed.')))
      }
      return
    }
    if (!chatRequestGateRef.current.isCurrent(chatRequest, chatRequestScopeRef.current)) return
    deniedChatScopesRef.current.delete(chatScope)
    const changed = getMobileChatMessagesFingerprint(items) !== getMobileChatMessagesFingerprint(chatMessagesRef.current.items)
    setChatMessages({ error: '', items, loading: false })
    chatMessagesRef.current = { error: '', items, loading: false }
    cacheChatRoomMessages(selectedRoomId, items)
    if (changed) {
      await markParentChatRoomRead(selectedMobileUser, selectedRoomId)
      if (!chatRequestGateRef.current.isCurrent(chatRequest, chatRequestScopeRef.current)) return
      const latestMessage = items[items.length - 1]
      setResources((current) => ({
        ...current,
        chatRooms: {
          ...current.chatRooms,
          items: current.chatRooms.items.map((room) => room.id === selectedRoomId
            ? {
                ...room,
                latestMessage: latestMessage?.deletedAt ? 'Message deleted' : latestMessage?.body || room.latestMessage,
                latestMessageAt: latestMessage?.createdAt || room.latestMessageAt,
                unreadCount: 0,
              }
            : room),
        },
      }))
    }
  }
  reloadSelectedChatRoomRef.current = reloadSelectedChatRoom

  useEffect(() => {
    if (activeTab !== 'chat' || !selectedRoomId || isParentStaffMessageRoom(selectedRoomId) || isOffline || !selectedLink?.id) return undefined
    const refreshOpenRoom = () => {
      if (AppState.currentState !== 'active') return
      void reloadSelectedChatRoomRef.current().catch(() => {})
    }
    const unsubscribe = subscribeToParentChatRoom(selectedMobileUser, selectedRoomId, { onChange: refreshOpenRoom })
    const interval = setInterval(refreshOpenRoom, 15000)
    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') refreshOpenRoom()
    })
    return () => {
      clearInterval(interval)
      appStateSubscription.remove()
      unsubscribe()
    }
  }, [activeTab, isOffline, selectedLink?.id, selectedMobileUser, selectedRoomId])

  function clearDeniedChatHistory(roomId) {
    deniedChatScopesRef.current.add(parentChatScope(selectedMobileUser, selectedLink, roomId))
    if (!adultLink) void discardParentOfflineResources(selectedMobileUser, selectedLink.id, { roomId }).catch(() => {})
    setResources((current) => ({
      ...current,
      chatHistory: { ...current.chatHistory, items: current.chatHistory.items.filter((message) => message.roomId !== roomId) },
    }))
  }

  function cacheChatRoomMessages(roomId, items) {
    const roomMessages = items.map((message) => ({ ...message, roomId }))
    const nextHistory = [
      ...resources.chatHistory.items.filter((message) => message.roomId !== roomId
        && !deniedChatScopesRef.current.has(parentChatScope(selectedMobileUser, selectedLink, message.roomId))),
      ...roomMessages,
    ]
    setResources((current) => ({
      ...current,
      chatHistory: { ...current.chatHistory, error: '', items: nextHistory, loading: false },
    }))
    if (!adultLink) void saveParentOfflineResources(selectedMobileUser, selectedLink.id, {
      chatHistory: nextHistory,
    }).catch(() => {})
  }

  async function handleSendChatMessage(body) {
    if (isOffline || activeActionId || !selectedRoomId || isParentStaffMessageRoom(selectedRoomId)) return
    setActiveActionId('chat-send')
    setNotice(null)
    try {
      await sendParentChatMessage(selectedMobileUser, selectedRoomId, body)
      await reloadSelectedChatRoom()
    } catch (error) {
      setNotice({ message: getParentFriendlyError(error, 'Your Chat message could not be sent.'), tone: 'error' })
      throw error
    } finally {
      setActiveActionId('')
    }
  }

  async function handleDeleteChatMessage(message) {
    if (isOffline || activeActionId) return
    setActiveActionId(`chat-delete:${message.id}`)
    try {
      await deleteParentChatMessage(selectedMobileUser, message.id)
      await reloadSelectedChatRoom()
    } catch (error) {
      setNotice({ message: getParentFriendlyError(error, 'This Chat message could not be deleted.'), tone: 'error' })
    } finally {
      setActiveActionId('')
    }
  }

  async function handleScorerAction(match, action, value) {
    if (activeActionId || scorerActionInFlightRef.current || !selectedMobileUser?.id || !selectedLink?.id
      || !match.isScorer || match.pendingReview || match.scorerReviewRequestedAt || match.concludedAt) return false
    scorerActionInFlightRef.current = true
    setActiveActionId(`scorer:${match.id}:${action}`)
    setNotice(null)
    try {
      const payload = action === 'timer' || action === 'extended' ? { action: value }
        : action === 'correct-goal' ? { participantRosterVersion: 1, eventId: value.event.id, goal: value.goal, reason: value.reason }
          : action === 'void-goal' ? { eventId: value.event.id, reason: value.reason }
          : value || {}
      const queued = await queueParentScorerAction(selectedMobileUser, selectedLink, match, action, payload)
      setScorerOutboxes(current => ({ ...current, [match.id]: queued.journal }))
      setNotice({ message: isOffline ? 'Saved on this phone. It will sync when connected.' : 'Saved on this phone. Syncing now.', tone: 'success' })
      if (!isOffline) void runParentSync()
      return true
    } catch (error) {
      const message = getParentFriendlyError(error, 'This Game Day change was not saved on this phone.')
      setNotice({ message, tone: 'error' })
      return { saved: false, message }
    } finally {
      scorerActionInFlightRef.current = false
      setActiveActionId('')
    }
  }
  async function handleRestoreRejectedShootout(match) {
    if (activeActionId || !selectedMobileUser?.id || !selectedLink?.id) return
    setActiveActionId(`scorer:${match.id}:restore`)
    try {
      const journal = await restoreParentRejectedShootout(selectedMobileUser, selectedLink, match.id)
      setScorerOutboxes(current => ({ ...current, [match.id]: journal }))
      setNotice({ message: 'Shootout controls restored. Recorded kicks are still saved.', tone: 'success' })
    } catch (error) {
      setNotice({ message: getParentFriendlyError(error, 'Could not restore the shootout controls.'), tone: 'error' })
    } finally {
      setActiveActionId('')
    }
  }
  async function handleReviewScorerActions(match) {
    if (isOffline || activeActionId || !selectedMobileUser?.id || !selectedLink?.id) return
    const savedJournal = scorerOutboxes[match.id]
    const expectedIds = (savedJournal?.pending || []).map(command => command.id)
    const archiveExpiredActions = canArchiveExpiredParentScorerActions(savedJournal)
    const hasCurrentScorerAccess = latest => latest?.isScorer && !latest.concludedAt
      && !['full_time', 'cancelled', 'postponed'].includes(latest.status)
    const scope = parentSyncScopeRef.current
    setActiveActionId(`scorer:${match.id}:review`)
    try {
      const latest = (await getParentPortalMatchDays(selectedMobileUser)).find(item => item.id === match.id)
      if (scope !== parentSyncScopeRef.current) return
      if (!latest?.updatedAt || (!archiveExpiredActions && !hasCurrentScorerAccess(latest))) {
        setNotice({ message: 'This match is closed or your scorer access changed. Your saved actions remain on this phone. Ask the Coach to review them.', tone: 'error' })
        return
      }
      const removeStart = !archiveExpiredActions && isRedundantParentStart(savedJournal, latest)
      const question = archiveExpiredActions
        ? 'Archive the saved actions on this phone and reload the fixture? You can show the actions to the Coach from this match. The server score will stay as it is.'
        : removeStart
        ? `The match is already running at ${latest.homeScore} - ${latest.awayScore}. Remove only the rejected saved start and apply the remaining actions shown on screen?`
        : `The current score is ${latest.homeScore} - ${latest.awayScore}. Review the saved actions shown on screen. Apply them to this latest match?`
      Alert.alert('Review saved actions', question, [
        { text: 'Cancel', style: 'cancel' },
        { text: archiveExpiredActions ? 'Archive saved actions' : removeStart ? 'Remove start and apply' : 'Apply actions', onPress: () => { void (async () => {
          if (scope !== parentSyncScopeRef.current) return
          try {
            const confirmed = (await getParentPortalMatchDays(selectedMobileUser)).find(item => item.id === match.id)
            if (scope !== parentSyncScopeRef.current) return
            if (!confirmed || confirmed.updatedAt !== latest.updatedAt || confirmed.clubId !== latest.clubId || confirmed.teamId !== latest.teamId
              || (!archiveExpiredActions && !hasCurrentScorerAccess(confirmed))) {
              setNotice({ message: 'The match or your access changed. Your saved actions remain on this phone. Refresh and review them again.', tone: 'error' })
              return
            }
            const journal = await reviewParentScorerSavedActions(selectedMobileUser, selectedLink, confirmed, expectedIds, { archiveExpiredActions, removeRedundantStart: removeStart })
            if (scope !== parentSyncScopeRef.current) return
            if (archiveExpiredActions) {
              setResources(current => ({ ...current, matches: { ...current.matches, items: current.matches.items.map(item => item.id === match.id
                && Date.parse(item.updatedAt) <= Date.parse(confirmed.updatedAt) ? { ...confirmed, offlineVerifiedAt: journal.verifiedAt } : item) } }))
              setScorerOutboxes(current => ({ ...current, [match.id]: journal }))
              return
            }
            setScorerOutboxes(current => ({ ...current, [match.id]: journal }))
            const result = await syncParentScorerOutboxes(selectedMobileUser)
            if (scope !== parentSyncScopeRef.current) return
            setScorerOutboxes(await readParentScorerOutboxes(selectedMobileUser, selectedLink.id))
            if (result.saved) void loadParentData()
          } catch (error) { setNotice({ message: getParentFriendlyError(error, 'Saved actions could not be reviewed.'), tone: 'error' }) }
        })() } },
      ])
    } catch (error) { setNotice({ message: getParentFriendlyError(error, 'The latest match could not be loaded.'), tone: 'error' }) }
    finally { setActiveActionId('') }
  }
  async function handleDisplayThemeChange(theme) {
    if (!['system', 'dark', 'light'].includes(theme)) return
    setThemePreference(theme)
    try {
      await parentThemePreference.write(theme)
    } catch {
      setNotice({ tone: 'error', message: 'Theme preference could not be saved on this device.' })
    }
  }

  async function handlePasswordChange(currentPassword, nextPassword) {
    if (activeActionId) return
    setActiveActionId('password')
    setNotice(null)
    try {
      await updateParentPassword(selectedMobileUser, currentPassword, nextPassword)
      setNotice({ message: 'Your password has been updated.', tone: 'success' })
    } catch (error) {
      setNotice({ message: getParentFriendlyError(error, error.message || 'Your password could not be updated.'), tone: 'error' })
      throw error
    } finally {
      setActiveActionId('')
    }
  }

  async function handleDisplayNameChange(displayName) {
    if (activeActionId) return
    setActiveActionId('display-name')
    setNotice(null)
    try {
      const authUser = await updateParentDisplayName(displayName)
      await refreshUserProfile(authUser)
      setNotice({ message: 'Your display name has been updated.', tone: 'success' })
    } catch (error) {
      setNotice({ message: getParentFriendlyError(error, error.message || 'Your display name could not be updated.'), tone: 'error' })
      throw error
    } finally {
      setActiveActionId('')
    }
  }

  async function handleBiometricChange(enabled) {
    if (activeActionId) return
    setActiveActionId('biometrics')
    setNotice(null)
    try {
      const nextValue = await setBiometricEnabled(enabled)
      setBiometricEnabledState(nextValue)
      setBiometricStateStatus(MOBILE_SETTING_LOAD_STATES.READY)
      setNotice({
        message: nextValue ? 'Biometric app lock is enabled on this device.' : 'Biometric app lock is disabled.',
        tone: 'success',
      })
    } catch (error) {
      setNotice({
        message: getParentFriendlyError(error, 'Biometric app lock could not be changed.'),
        tone: 'warning',
      })
    } finally {
      setActiveActionId('')
    }
  }

  async function handleNotificationModeChange(mode) {
    if (activeActionId || !selectedLink?.id) return
    const expectedPushScope = playerPushScopeRef.current
    const currentMode = notificationState.enabled ? notificationState.detailLevel : 'off'
    const registrationReady = notificationStateStatus === MOBILE_SETTING_LOAD_STATES.READY
      && notificationState.enabled && notificationState.registered && notificationState.permissionGranted
    if (mode === currentMode && (mode === 'off' || registrationReady)) return
    notificationStateRequestRef.current += 1
    setActiveActionId('notifications')
    setNotice(null)
    try {
      const nextState = mode === 'off'
        ? await updateParentNotificationPreference({
            apiBaseUrl: config.apiBaseUrl,
            adultLinkId: adultLink?.id,
            detailLevel: notificationState.detailLevel,
            enabled: false,
          })
        : notificationState.enabled && registrationReady
          ? await updateParentNotificationPreference({
              apiBaseUrl: config.apiBaseUrl,
              adultLinkId: adultLink?.id,
              detailLevel: mode,
              enabled: true,
            })
          : await enableParentNotifications({
              apiBaseUrl: config.apiBaseUrl,
              adultLinkId: adultLink?.id,
              detailLevel: mode,
              easProjectId: config.easProjectId,
              isCurrent: () => currentAccountRef.current === user?.id && playerPushScopeRef.current === expectedPushScope,
              parentLinkId: selectedLink.id,
            })
      if (mode === 'off' || nextState.enabled) await AsyncStorage.setItem(`${notificationExplainerKey(user.id, config.apiBaseUrl)}.paused`, mode === 'off' ? '1' : '0')
      setNotificationState(nextState)
      setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.READY)
      const shouldCheck = !adultLink && config.isProduction && !registrationReady && nextState.enabled &&
        nextState.registered && nextState.permissionGranted && nextState.visibleAlertsReady
      if (shouldCheck) {
        const isCurrent = () => currentAccountRef.current === user?.id && playerPushScopeRef.current === expectedPushScope
        const queued = await sendParentSetupConfirmation({ apiBaseUrl: config.apiBaseUrl, isCurrent }).catch(() => false)
        if (isCurrent()) setNotice({
          message: queued ? 'Test notification sent. Check this phone for a Football Player alert.' : 'Notifications are on. We couldn’t send a test alert this time.',
          tone: queued ? 'success' : 'warning',
        })
        return
      }
      setNotice({
        message: nextState.enabled
          ? nextState.visibleAlertsReady === false ? 'Phone permission is on, but visible alerts need attention in phone settings.' : `${adultLink ? 'Player' : 'Parent'} push alerts are enabled on this device.`
          : nextState.message || 'Notifications are off. The rest of the app is unchanged.',
        tone: nextState.enabled ? 'success' : 'warning',
      })
    } catch (error) {
      console.warn('Parent notification setup failed.', normalizeText(error?.code) || 'unknown')
      const message = getParentFriendlyError(error, 'Notification settings could not be changed.')
      setNotificationState((current) => preserveMobileNotificationState(current, message))
      setNotificationStateStatus(MOBILE_SETTING_LOAD_STATES.STALE)
      setNotice({
        message,
        tone: 'warning',
      })
    } finally {
      setActiveActionId('')
    }
  }

  async function handleAppBadgeEnabledChange(enabled) {
    if (activeActionId) return
    setActiveActionId('app-icon-badge')
    setNotice(null)
    try {
      const nextEnabled = await writeMobileAppBadgeEnabled('parent', enabled)
      setAppBadgeEnabled(nextEnabled)
      if (nextEnabled) {
        await syncMobileAppBadge({ appRole: 'parent', count: latestBadgeCountRef.current })
      }
      setNotice({
        message: nextEnabled ? 'App icon badge is enabled on this device.' : 'App icon badge is disabled and cleared.',
        tone: 'success',
      })
    } catch (error) {
      setNotice({
        message: getParentFriendlyError(error, 'App icon badge could not be changed.'),
        tone: 'warning',
      })
    } finally {
      setActiveActionId('')
    }
  }

  function handleDismissParentItem(kind, id, label = 'item') {
    if (!dismissalStorageKey || !['development', 'invitations', 'matches', 'messages', 'polls', 'resources'].includes(kind) || !id) return
    Alert.alert(
      `Remove this ${label}?`,
      'This hides it from lists on this device. It does not delete the club record or its audit history.',
      [
        { style: 'cancel', text: 'Cancel' },
        { style: 'destructive', text: 'Remove', onPress: () => {
          if (kind === 'messages') setChatMessages((current) => ({ ...current, items: current.items.filter((message) => message.legacyMessageId !== id) }))
          setDismissedItems((current) => {
            const next = { ...current, [kind]: [...new Set([...(current[kind] || []), id])] }
            void AsyncStorage.setItem(dismissalStorageKey, JSON.stringify(next)).catch(() => {})
            return next
          })
        } },
      ],
    )
  }

  async function handleRestoreDismissedItems() {
    if (dismissalStorageKey) await AsyncStorage.removeItem(dismissalStorageKey)
    setDismissedItems({ development: [], invitations: [], matches: [], messages: [], polls: [], resources: [] })
    setNotice({ message: `Hidden ${adultLink ? 'Player' : 'Parent'} items are visible again.`, tone: 'success' })
  }

  async function handleCommunicationChannelChange(communicationChannel) {
    if (activeActionId || communicationChannel === communicationPreference.communicationChannel) return
    setActiveActionId('communication-channel')
    setNotice(null)
    try {
      const nextPreference = await updateParentCommunicationChannel(config.apiBaseUrl, communicationChannel)
      setCommunicationPreference(nextPreference)
      setNotice({ message: 'Your communication choice has been saved for Email and app notifications.', tone: 'success' })
    } catch (error) {
      setNotice({ message: getParentFriendlyError(error, 'Your communication choice could not be saved.'), tone: 'warning' })
    } finally {
      setActiveActionId('')
    }
  }

  async function handleTestNotification(intentType) {
    if (adultLink) return
    if (activeActionId || !notificationState.enabled) return
    setActiveActionId('notification-test')
    setNotice(null)
    try {
      await sendParentTestNotification({ apiBaseUrl: config.apiBaseUrl, intentType })
      setNotice({ message: 'A controlled test notification was sent to this installation.', tone: 'success' })
    } catch (error) {
      setNotice({
        message: getParentFriendlyError(error, 'The test notification could not be sent.'),
        tone: 'warning',
      })
    } finally {
      setActiveActionId('')
    }
  }

  async function handleNotificationAction(action, notifications) {
    if (isOffline || activeActionId) return
    const notificationIds = notifications.flatMap((item) => item.notificationIds || [item.id])
    const requestId = requestIdRef.current
    const linkId = selectedLink.id
    setActiveActionId(`notifications:${action}`)
    try {
      const result = await markParentNotificationRead(selectedMobileUser, notificationIds, action === 'clear' ? 'clear_general' : 'read')
      if (!adultLink) await markParentOfflineNotificationRead(selectedMobileUser, linkId, result.notificationIds, action, result.readAt)
      if (requestId !== requestIdRef.current) return
      setResources((current) => ({ ...current, notifications: { ...current.notifications, items: applyParentNotificationAction(current.notifications.items, result.notificationIds, action, result.readAt) } }))
      setNotice({ message: action === 'clear' ? 'Notifications cleared.' : 'Marked as read.', tone: 'success' })
    } catch (error) {
      setNotice({ message: getParentFriendlyError(error, 'Notification changes could not be saved. Please try again.'), tone: 'warning' })
    } finally {
      setActiveActionId('')
    }
  }

  async function handleOpenNotification(notification) {
    const notificationIds = Array.isArray(notification?.notificationIds) && notification.notificationIds.length
      ? notification.notificationIds
      : [notification?.id].filter(Boolean)
    const notificationIdSet = new Set(notificationIds.map((id) => normalizeText(id)))
    setResources((current) => ({
      ...current,
      notifications: {
        ...current.notifications,
        items: current.notifications.items.map((item) => notificationIdSet.has(normalizeText(item.id)) ? { ...item, isRead: true } : item),
      },
    }))
    if (!adultLink) void markParentOfflineNotificationRead(selectedMobileUser, selectedLink.id, notificationIds).catch(() => {})
    void markParentNotificationRead(selectedMobileUser, notificationIds).catch(() => {})

    const currentItems = Object.fromEntries(resourceNames.map((name) => [name, resources[name].items]))
    let destination = resolveParentNotificationOpen(notification?.data, getParentNotificationTargets(currentItems))
    if (!destination) {
      setNotice({ message: 'That notification destination is not available.', tone: 'warning' })
      return
    }
    if (destination.tab === 'messages') {
      const legacyMessage = resources.messages.items.find((message) => message.id === destination.targetId)
      if (normalizeText(legacyMessage?.body)) destination = { tab: 'chat', targetId: getParentStaffMessageRoomId(legacyMessage) }
      else if (legacyMessage?.evaluationId) destination = { tab: 'development', targetId: legacyMessage.evaluationId }
    }
    applyParentNotificationDestination(destination)
    if (destination.tab !== 'chat' || !destination.targetId) return
    const room = parentChatRooms.find((candidate) => candidate.id === destination.targetId)
    if (room) void handleOpenChatRoom(room)
    else setNotice({ message: 'That Chat is no longer available. Your current Chat rooms are shown.', tone: 'warning' })
  }

  useEffect(() => {
    const unreadChatCount = parentChatRooms.reduce(
      (total, room) => total + Number(room.unreadCount || 0),
      0,
    )
    const unreadNotificationCount = countUnreadNonChatNotifications(resources.notifications.items)
    const resourcesLoaded = resources.notifications.loading === false
      && resources.chatRooms.loading === false
      && resources.messages.loading === false
      && resources.polls.loading === false
      && resources.invitations.loading === false
    const badgeCount = getParentAppBadgeUpdate({
      authenticated: Boolean(user),
      count: getParentAppBadgeCount({
        unreadChat: unreadChatCount,
        unreadNotifications: unreadNotificationCount,
      }),
      resourcesLoaded,
    })
    if (badgeCount === null) return
    latestBadgeCountRef.current = badgeCount
    void syncMobileAppBadge({ appRole: 'parent', count: badgeCount }).catch(() => {})
  }, [parentChatRooms, resources.chatRooms.loading, resources.invitations.loading, resources.messages.loading, resources.notifications.items, resources.notifications.loading, resources.polls.loading, user])

  if (isProfileLoading && !user?.id) {
    return <LoadingScreen message="Opening your family account..." />
  }

  if (!user) {
    return (
      <AccessScreen
        message={getParentFriendlyError(authError, 'Your family account could not be opened.')}
        onSignOut={signOut}
        title="Parent access unavailable"
      />
    )
  }

  if (selectedLink && !String(selectedLink.planKey || selectedLink.plan_key || '').trim()) {
    return <LoadingScreen message={adultLink ? "Checking your team access..." : "Checking your player's team access..."} />
  }

  const selectedMessage = resources.messages.items.find((message) => message.id === selectedMessageId)
  const selectedMatch = visibleMatches.find((match) => match.id === selectedMatchId)
  function openCalendarMatch(matchId) {
    if (!parentRouteAllowed('matchday') || !visibleMatches.some((match) => match.id === matchId)) return false
    setSelectedMatchId(matchId)
    setActiveTab('matchday')
    scrollViewRef.current?.scrollTo({ y: 0, animated: false })
    return true
  }
  const unansweredInvites = getParentInvitationCounts(visibleInvitationsWithMatchTimes).needsResponse
  const unreadChat = parentChatRooms.reduce((total, room) => total + Number(room.unreadCount || 0), 0)
  const unreadNotifications = countUnreadGeneralNotifications(resources.notifications.items)
  const tabs = [
    { key: 'home', label: 'Home' },
    { key: 'calendar', label: 'Calendar' },
    { key: 'matchday', label: 'Matchday', scorerGuide: visibleMatches.some(match => isParentScorerGuideMatch(match, scorerGuideDate)) },
    { count: unreadChat, key: 'chat', label: 'Chat' },
    { count: unreadNotifications + (parentRouteAllowed('polls') ? homeModel.unansweredPolls : 0) + unansweredInvites, key: 'more', label: 'More' },
  ].filter(({ key }) => parentRouteAllowed(key))
  const renderedActiveTab = parentRouteAllowed(activeTab) ? activeTab : 'home'
  const renderedMoreSection = moreSection && parentRouteAllowed(moreSection) ? moreSection : ''
  const focusedChatRoom = renderedActiveTab === 'chat' && Boolean(selectedRoom)
  const focusedScorer = renderedActiveTab === 'matchday' && selectedMatch?.isScorer && !selectedMatch?.scorerReviewRequestedAt && !selectedMatch?.concludedAt

  return (
    <MobileActivityProvider key={`${user.id}:${selectedLink?.id || ''}`} active={isRefreshing || isSyncing || Boolean(activeActionId) || pdfTasks.some(task => task.authorityScope === reportScopeRef.current) || Object.values(resources).some(resource => resource.loading)} offline={isOffline}>
    <ParentThemeContext.Provider value={themeContext}>
    <SafeAreaView style={[styles.safeArea, displayTheme === 'light' && styles.safeAreaLight]}>
      <StatusBar style={displayTheme === 'light' ? 'dark' : 'light'} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        enabled={Platform.OS === 'ios' || focusedChatRoom}
        style={styles.keyboardShell}
      >
        {!focusedChatRoom && !focusedScorer ? <AppHeader
          childCount={parentLinks.length}
          childSwitcherOpen={childSwitcherOpen}
          childNotificationBadges={childNotificationBadges}
          childNotificationBadgeError={childNotificationBadgeError}
          links={parentLinks}
          onChildChange={handleChildChange}
          notificationState={notificationState}
          notificationStateStatus={notificationStateStatus}
          onOpenNotificationSettings={openNotificationSettings}
          onToggleChildSwitcher={() => setChildSwitcherOpen((open) => !open)}
          selectedLink={selectedLink}
          theme={displayTheme}
        /> : <View style={{ height: 36, alignItems: 'flex-end', paddingRight: 16 }}><MobileHeaderActivity /></View>}

        {renderedActiveTab === 'chat' ? (
          <View style={[styles.contentColumn, styles.chatRouteContent]}>
            {!focusedChatRoom ? <SyncStatus isSyncing={isSyncing} onOpenAttention={handleOpenAttentionItem} summary={syncSummary} /> : null}
            {notice ? <Notice compact={notice.compact} message={notice.message} onDismiss={() => setNotice(null)} tone={notice.tone} /> : null}
            <ChatScreen
              activeActionId={activeActionId}
              connectionUnverified={connectionUnverified}
              isOffline={isOffline}
              link={selectedLink}
              messages={chatMessages}
              invitations={visibleInvitationsWithMatchTimes}
              onRespond={handleInvitationResponse}
              onBack={() => { setSelectedRoomId(''); setPendingNotificationRoomId('') }}
              onDelete={handleDeleteChatMessage}
              onDismissAnnouncement={(message) => handleDismissParentItem('messages', message.legacyMessageId, 'announcement')}
              onOpenRoom={handleOpenChatRoom}
              onSend={handleSendChatMessage}
              onToggleRoomNotifications={handleToggleChatRoomNotifications}
              rooms={{ ...resources.chatRooms, items: parentChatRooms }}
              selectedRoom={selectedRoom}
              theme={displayTheme}
              themeTokens={themeModel.tokens}
            />
          </View>
        ) : <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          onLayout={(event) => setContentViewportHeight(event.nativeEvent.layout.height)}
          ref={scrollViewRef}
          refreshControl={(
            <RefreshControl
              colors={['transparent']}
              progressBackgroundColor="transparent"
              onRefresh={handleRefresh}
              refreshing={isRefreshing}
              tintColor="transparent"
            />
          )}
        >
          <View ref={contentColumnRef} collapsable={false} style={styles.contentColumn}>
            <SyncStatus
              isSyncing={isSyncing}
              onOpenAttention={handleOpenAttentionItem}
              summary={syncSummary}
            />
            {notice ? <Notice compact={notice.compact} message={notice.message} onDismiss={() => setNotice(null)} tone={notice.tone} /> : null}
            <AttendancePendingRows outbox={attendanceOutbox} onRefresh={async () => { if (isOffline) return false; const result = await loadParentData(); return result?.failed === 0 && !result?.stale }} styles={styles} />

            {!adultLink && (renderedActiveTab === 'home' || (renderedActiveTab === 'more' && renderedMoreSection === 'invites')) ?
              <ParentInvitationRows palette={palette} showStatus={renderedMoreSection === 'invites' && renderedActiveTab === 'more'} /> : null}
            {!adultLink ? <NotificationExplainer
              key={user.id + selectedLink?.id}
              accountId={user.id} linkId={selectedLink?.id} config={config} palette={palette}
              onState={setNotificationState}
              settingsOpen={!isOffline && renderedActiveTab === 'more' && renderedMoreSection === 'settings'}
              homeReady={Boolean(lastUpdatedAt) && renderedActiveTab === 'home' && !isOffline && !isProfileLoading && !authError
                && parentRouteAllowed('matchday') && parentRouteAllowed('invites')
                && !activeActionId && !childSwitcherOpen && notificationResponseHistoryReady
                && !pendingNotificationRoomId && !notificationResponseProcessingRef.current
                && (!lastNotificationResponse || notificationResponseIdRef.current === lastNotificationResponse.notification?.request?.identifier)
                && Object.values(resources).every(resource => !resource.loading && !resource.error)}
            /> : null}
            {renderedActiveTab === 'home' && openOtherAccount ? <PrimaryAction label="Open Parent or Fan account" secondary onPress={openOtherAccount} /> : null}
            {renderedActiveTab === 'home' && openPlayer ? <PrimaryAction label="Open Player account" secondary onPress={openPlayer} /> : null}
            {renderedActiveTab === 'home' ? (
              <HomeScreen
                playerAccess={playerAccess}
                leagueUser={selectedMobileUser}
                userId={selectedMobileUser?.id}
                onOpenEventDetails={() => scrollViewRef.current?.scrollTo({ y: 0, animated: false })}
                themeTokens={themeModel.tokens}
                activeActionId={activeActionId}
                calendar={resources.calendar}
                homeModel={homeModel}
                invitations={visibleInvitationsWithMatchTimes}
                onRespond={handleInvitationResponse}
                link={selectedLink}
                inviteCount={unansweredInvites}
                matches={{ ...resources.matches, items: visibleMatches }}
                messages={{ ...resources.messages, items: visibleMessages }}
                notifications={resources.notifications}
                isOffline={isOffline}
                pollsVisible={parentRouteAllowed('polls')}
                onOpenInvites={() => { setMoreSection('invites'); setActiveTab('more') }}
                onOpenMatch={(match) => { setSelectedMatchId(match.id); setActiveTab('matchday'); scrollViewRef.current?.scrollTo({ y: 0, animated: false }) }}
                onOpenLink={handleOpenMatchLink}
                onOpenUpdates={() => { setMoreSection('updates'); setActiveTab('more'); scrollViewRef.current?.scrollTo({ y: 0, animated: false }) }}
                onOpenPolls={() => { setMoreSection('polls'); setActiveTab('more') }}
                onOpenResource={handleOpenCalendarResource}
                onRetry={handleRefresh}
                scorerGuideDate={scorerGuideDate}
                selectedMatch={selectedMatch}
              />
            ) : null}
            {renderedActiveTab === 'calendar' ? <CalendarScreen targetEventId={selectedCalendarTarget?.id} targetOccurrenceDate={selectedCalendarTarget?.occurrenceDate} targetRequestId={selectedCalendarTarget?.requestId} onOpenEventDetails={() => scrollViewRef.current?.scrollTo({ y: 0, animated: false })} activeActionId={activeActionId} invitations={visibleInvitationsWithMatchTimes} isOffline={isOffline} link={selectedLink} onAddToCalendar={handleAddToCalendar} onDateSelected={() => setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 50)} onOpenInvitation={(invitation) => { setSelectedInvitationId(invitation.invitationId); setMoreSection('invites'); setActiveTab('more') }} onOpenLink={handleOpenMatchLink} onOpenMatch={adultLink ? openCalendarMatch : undefined} onOpenResource={handleOpenCalendarResource} onRespond={handleInvitationResponse} onTransport={adultLink ? undefined : handleMatchTransport} resource={resources.calendar} theme={displayTheme} themeTokens={themeModel.tokens} /> : null}
            {renderedActiveTab === 'matchday' ? (
              <MatchdayScreen
                suppressParentFormation
                activeActionId={activeActionId}
                formationViewportHeight={contentViewportHeight}
                invitations={visibleInvitationsWithMatchTimes}
                isOffline={isOffline}
                link={selectedLink}
                onBack={() => setSelectedMatchId('')}
                onDismiss={(match) => handleDismissParentItem('matches', match.id, 'match')}
                onLiveRefresh={refreshParentMatchDay}
                onFocusFormation={(target) => focusParentFormationBoard(target, contentColumnRef.current, scrollViewRef.current)}
                onOpen={(match) => setSelectedMatchId(match.id)}
                onAddToCalendar={handleAddToCalendar}
                onOpenLink={handleOpenMatchLink}
                onScorerAction={adultLink ? undefined : handleScorerAction}
                onRestoreScorer={adultLink ? undefined : handleRestoreRejectedShootout}
                onReviewScorer={adultLink ? undefined : handleReviewScorerActions}
                onVolunteer={adultLink ? undefined : handleInvitationResponse}
                onRespond={handleInvitationResponse}
                onTransport={adultLink ? undefined : handleMatchTransport}
                players={matchDayPlayers}
                resource={{ ...resources.matches, items: visibleMatches }}
                scorerGuideDate={scorerGuideDate}
                scorerSync={selectedMatch ? scorerOutboxes[selectedMatch.id] : null}
                selectedMatch={selectedMatch}
                theme={displayTheme}
                themeTokens={themeModel.tokens}
              />
            ) : null}
            {renderedActiveTab === 'more' && !renderedMoreSection ? (
              <MoreScreen
                viewerKind={adultLink ? 'player' : 'parent'}
                onOpen={(section) => {
                  if (!parentRouteAllowed(section)) {
                    setNotice({ message: 'That section is not available for this team plan.', tone: 'warning' })
                    return
                  }
                  scrollViewRef.current?.scrollTo({ y: 0, animated: false })
                  setMoreSection(section)
                }}
                theme={displayTheme}
                themeTokens={themeModel.tokens}
                unansweredInvites={unansweredInvites}
                unansweredPolls={homeModel.unansweredPolls}
                unreadNotifications={unreadNotifications}
                visibleKeys={['updates', 'invites', 'results', 'stats', 'fans', 'development', 'resources', 'polls', 'feedback', 'bug', 'profile', 'settings', 'partners'].filter((key) => parentRouteAllowed(key))}
              />
            ) : null}
            {renderedActiveTab === 'more' && renderedMoreSection ? <BackButton featured={['invites', 'profile', 'resources'].includes(renderedMoreSection)} label="Back to More" onPress={() => { setMoreSection(''); setSelectedInvitationId(''); setSelectedMessageId(''); setSelectedPollId('') }} /> : null}
            {renderedActiveTab === 'more' && ['feedback', 'bug'].includes(renderedMoreSection) ? <View style={styles.listSurface}><UserFeedbackScreen key={renderedMoreSection} type={renderedMoreSection} appRole="parent" headingStyle={styles.detailTitle} textStyle={{ color: palette.text, fontSize: 16 }} /></View> : null}
            {renderedActiveTab === 'more' && renderedMoreSection === 'profile' ? <ParentProfileScreen key={`profile-${user.id}-${user.displayName || user.name || ''}`} activeActionId={activeActionId} isOffline={isOffline} isSyncing={isSyncing} onDisplayNameChange={handleDisplayNameChange} user={user} /> : null}
            {renderedActiveTab === 'more' && renderedMoreSection === 'partners' ? <View style={styles.listSurface}><PartnersScreen appRole="parent" headingStyle={styles.detailTitle} textStyle={{ color: palette.text, fontSize: 15, lineHeight: 22 }} /></View> : null}
            {renderedActiveTab === 'more' && renderedMoreSection === 'updates' ? <NotificationsScreen viewerKind={adultLink ? 'player' : 'parent'} busy={Boolean(activeActionId)} isOffline={isOffline} matches={visibleMatches} onAction={handleNotificationAction} onOpenNotification={handleOpenNotification} onRetry={handleRefresh} resource={resources.notifications} /> : null}
            {renderedActiveTab === 'more' && renderedMoreSection === 'invites' ? (
              <InvitationsScreen activeActionId={activeActionId} isOffline={isOffline} link={selectedLink} onAddToCalendar={handleAddToCalendar} onBackTarget={() => setSelectedInvitationId('')} onOpenResource={handleOpenCalendarResource} onRespond={handleInvitationResponse} onTransport={adultLink ? undefined : handleMatchTransport} resource={{ ...resources.invitations, items: visibleInvitationsWithMatchTimes }} targetInvitationId={selectedInvitationId} theme={displayTheme} themeTokens={themeModel.tokens} />
            ) : null}
            {renderedActiveTab === 'more' && renderedMoreSection === 'results' ? <ResultsScreen activeActionId={activeActionId} link={selectedLink} onDownloadPdf={handleDownloadMatchReport} resource={{ ...resources.matches, items: visibleMatches }} theme={displayTheme} themeTokens={themeModel.tokens} /> : null}
            {renderedActiveTab === 'more' && renderedMoreSection === 'stats' ? <LinkedParentPlayerStatsScreen key={selectedLink.id} isOffline={isOffline} link={selectedLink} themeTokens={themeModel.tokens} /> : null}
            {renderedActiveTab === 'more' && renderedMoreSection === 'fans' ? <FansScreen embedded scrollViewRef={scrollViewRef} themeMode={displayTheme} themeTokens={themeModel.tokens} selectedParentLinkId={selectedLink?.id} onSelectedParentLinkChange={(linkId) => handleChildChange(linkId, { stayOnFans: true })} /> : null}
            {renderedActiveTab === 'more' && renderedMoreSection === 'development' ? <DevelopmentScreen viewerKind={adultLink ? 'player' : 'parent'} isOffline={isOffline} pendingReportIds={pdfTasks.filter(task => task.authorityScope === reportScopeRef.current).map(task => task.reportId)} onDismiss={(report) => handleDismissParentItem('development', report.id, 'report')} onOpen={handleDevelopmentPdf} onPrepare={prepareDevelopmentPdf} resource={{ ...resources.development, items: visibleDevelopment }} theme={displayTheme} themeTokens={themeModel.tokens} /> : null}
            {renderedActiveTab === 'more' && renderedMoreSection === 'resources' ? <ResourcesScreen suppressParentFormation formationBoard={selectedResourcePreview} formationViewportHeight={contentViewportHeight} isOffline={isOffline} onCloseFormation={() => setSelectedResourcePreview(null)} onDismiss={(item) => handleDismissParentItem('resources', item.id, 'resource')} onOpen={(item) => handleOpenParentItem('resource', item)} resource={{ ...resources.resources, items: visibleResources }} theme={displayTheme} themeTokens={themeModel.tokens} /> : null}
            {renderedActiveTab === 'more' && renderedMoreSection === 'messages' ? (
              <MessagesScreen
                activeActionId={activeActionId}
                development={resources.development}
                isOffline={isOffline}
                link={selectedLink}
                onBack={() => setSelectedMessageId('')}
                onOpenDevelopment={(report) => handleOpenParentItem('development', report)}
                onOpenLink={handleOpenMessageLink}
                onOpen={handleOpenMessage}
                onRetry={handleRefresh}
                resource={resources.messages}
                selectedMessage={selectedMessage}
              />
            ) : null}
            {renderedActiveTab === 'more' && renderedMoreSection === 'polls' ? (
              <PollsScreen
                activeActionId={activeActionId}
                drafts={pollDrafts}
                link={selectedLink}
                onDraftChange={(pollId, optionId) => setPollDrafts((current) => ({ ...current, [pollId]: optionId }))}
                onDismiss={(poll) => handleDismissParentItem('polls', poll.id, 'poll')}
                onRetry={handleRefresh}
                onSubmit={handlePollSubmit}
                resource={{ ...resources.polls, items: visiblePolls }}
                targetPollId={selectedPollId}
              />
            ) : null}
            {renderedActiveTab === 'more' && renderedMoreSection === 'settings' ? (
              <SettingsScreen
                key={`settings-${user.id || user.email || 'parent'}-${user.displayName || user.name || ''}`}
                activeActionId={activeActionId}
                appBadgeEnabled={appBadgeEnabled}
                biometricAvailable={biometricAvailable}
                biometricEnabled={biometricEnabled}
                biometricStateStatus={biometricStateStatus}
                cacheState={offlineCacheState}
                isOffline={isOffline}
                isSyncing={isSyncing}
                lastUpdatedAt={lastUpdatedAt}
                links={parentLinks}
                selectedLink={selectedLink}
                onBiometricChange={handleBiometricChange}
                onAppBadgeEnabledChange={handleAppBadgeEnabledChange}
                displayTheme={themePreference}
                communicationPreference={communicationPreference}
                notificationState={notificationState}
                notificationStateStatus={notificationStateStatus}
                notificationCategoryKeys={[
                  ...(parentRouteAllowed('matchday') ? ['gameDay'] : []),
                  ...(parentRouteAllowed('invites') ? ['invites'] : []),
                  ...(parentRouteAllowed('chat') ? ['chats'] : []),
                  ...(parentRouteAllowed('resources') ? ['resources'] : []),
                  ...(parentRouteAllowed('development') ? ['development'] : []),
                ]}
                notificationSettingsFocusRequest={notificationSettingsFocusRequest}
                onCommunicationChannelChange={handleCommunicationChannelChange}
                onNotificationModeChange={handleNotificationModeChange}
                onNotificationSettingsFocus={focusNotificationSettings}
                onRetryBiometricState={retryParentBiometricState}
                onRetryNotificationState={() => reloadParentNotificationState()}
                onDisplayThemeChange={handleDisplayThemeChange}
                onPasswordChange={handlePasswordChange}
                onRestoreDismissedItems={handleRestoreDismissedItems}
                onRemoveOwnPlayerAccess={handleRemoveOwnPlayerAccess}
                onSendTestNotification={handleTestNotification}
                onRetrySync={async () => {
                  const result = await runParentSync({ explicitRetry: true })
                  await loadParentData()
                  setNotice(result?.needsAttention > 0
                    ? { message: 'An action still needs attention.', tone: 'warning' }
                    : { message: 'Sync is up to date.', tone: 'success' })
                }}
                onSignOut={signOut}
                syncSummary={syncSummary}
                hiddenItemCount={Object.values(dismissedItems).reduce((total, items) => total + items.length, 0)}
                user={user}
              />
            ) : null}
          </View>
        </ScrollView>}

        {!focusedChatRoom ? <BottomTabs appLabel={adultLink ? "Player" : "Parent"} activeTab={renderedActiveTab} onChange={handleTabChange} tabs={tabs} theme={displayTheme} /> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
    {!adultLink ? <NotificationSetupReminder appRole="parent" userId={user.id} state={notificationState} status={notificationStateStatus} offline={isOffline} busy={activeActionId === 'notifications'} palette={palette} onOpenSettings={openNotificationSettings} /> : null}
    </ParentThemeContext.Provider>
    </MobileActivityProvider>
  )
}

function ClubBrandLogo({ link }) {
  const { branding, styles } = useParentTheme()
  const [remoteFailed, setRemoteFailed] = useState(false)
  const remoteUrl = branding.clubLogoUrl

  return (
    <Image
      accessibilityIgnoresInvertColors
      accessibilityLabel={remoteUrl && !remoteFailed ? `${link?.clubName || 'Club'} logo` : 'Club logo'}
      onError={() => setRemoteFailed(true)}
      resizeMode="contain"
      source={remoteUrl && !remoteFailed ? { uri: remoteUrl } : require('./assets/football-player-logo.png')}
      style={styles.headerLogo}
    />
  )
}

function AppHeader({ childCount, childSwitcherOpen, childNotificationBadges, childNotificationBadgeError, links, notificationState, notificationStateStatus, onChildChange, onOpenNotificationSettings, onToggleChildSwitcher, selectedLink, theme }) {
  const { palette, styles } = useParentTheme()
  const isLight = theme === 'light'
  const accountLabel = selectedLink?.linkType === 'adult_player' ? 'Player account' : 'Parent account'
  return (
    <View style={[styles.header, isLight && styles.headerLight]}>
      <View style={styles.brandRow}>
        <ClubBrandLogo key={`${selectedLink?.id || 'default'}:${selectedLink?.clubLogoUrl || ''}`} link={selectedLink} />
        <View style={styles.brandCopy}>
          <Text numberOfLines={1} style={[styles.brandName, isLight && styles.textLight]}>{selectedLink?.clubName || 'Your club'}</Text>
        </View>
        <NotificationStatusButton
          notificationState={notificationState}
          notificationStateStatus={notificationStateStatus}
          onPress={onOpenNotificationSettings}
        />
        <MobileHeaderActivity />
      </View>

      {childCount > 0 ? (
        <>
          <Pressable
            accessibilityHint={childCount > 1 ? 'Shows your linked players' : undefined}
            accessibilityLabel={selectedLink?.playerName ? `${accountLabel} for ${selectedLink.playerName}` : accountLabel}
            accessibilityState={{ expanded: childSwitcherOpen }}
            accessibilityRole="button"
            disabled={childCount <= 1}
            onPress={onToggleChildSwitcher}
            style={({ pressed }) => [styles.childButton, isLight && styles.surfaceLight, pressed && styles.pressed]}
          >
            <View style={styles.playerIcon}><ParentIcon color={palette.ink} iconKey="child" size={25} /></View>
            <View style={styles.childButtonCopy}>
              <Text style={[styles.childButtonEyebrow, isLight && styles.textMutedLight]}>{accountLabel}</Text>
              <Text numberOfLines={1} style={[styles.childButtonName, isLight && styles.textLight]}>{selectedLink?.playerName || 'Choose a player'}</Text>
              <Text numberOfLines={1} style={[styles.childButtonTeam, isLight && styles.textMutedLight]}>{selectedLink?.teamName || 'No Team assigned'}</Text>
            </View>
            {childCount > 1 ? <Text style={styles.childButtonAction}>{childSwitcherOpen ? 'Close' : 'Change'}</Text> : null}
          </Pressable>
          {childSwitcherOpen ? (
            <ScrollView
              accessibilityLabel="Choose player and team"
              contentContainerStyle={{ gap: 8 }}
              style={{ maxHeight: 300 }}
              nestedScrollEnabled
              showsVerticalScrollIndicator
            >
              {links.map((link) => {
                const active = link.id === selectedLink?.id
                return (
                  <Pressable
                    accessibilityLabel={`${link.playerName}, ${link.teamName || 'No Team assigned'}${childNotificationBadges[link.id] > 0 ? `, ${childNotificationBadges[link.id]} unread notifications` : ''}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    key={link.id}
                    onPress={() => onChildChange(link.id)}
                    style={[styles.childOption, isLight && styles.surfaceLight, active && styles.childOptionActive]}
                  >
                    <View style={styles.childOptionNameRow}>
                      <Text style={[styles.childOptionName, isLight && styles.textLight, active && styles.childOptionNameActive]}>{link.playerName}</Text>
                      {childNotificationBadges[link.id] > 0 ? <View style={styles.childUnreadDot} /> : null}
                    </View>
                    <Text style={[styles.childOptionTeam, isLight && styles.textMutedLight, active && styles.childOptionTeamActive]}>{link.teamName || 'No Team assigned'}</Text>
                  </Pressable>
                )
              })}
            </ScrollView>
          ) : null}
          {childSwitcherOpen && childNotificationBadgeError ? <Text style={styles.sectionCopy}>{childNotificationBadgeError}</Text> : null}
        </>
      ) : null}
    </View>
  )
}

function NotificationStatusButton({ notificationState, notificationStateStatus, onPress }) {
  const { palette, styles } = useParentTheme()
  const indicator = getMobileNotificationIndicator(notificationState, notificationStateStatus)
  return (
    <Pressable
      accessibilityHint="Opens the Notifications section in Settings"
      accessibilityLabel={indicator.accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.notificationStatusButton, pressed && styles.pressed]}
    >
      <ParentIcon color={indicator.enabled ? palette.accentText : palette.textMuted} iconKey={indicator.iconKey} size={23} />
    </Pressable>
  )
}

function BottomTabs({ activeTab, appLabel = 'Parent', onChange, tabs, theme }) {
  const { palette, styles } = useParentTheme()
  const isLight = theme === 'light'
  return (
    <View accessibilityRole="tablist" accessibilityLabel={`${appLabel} app navigation`} style={[styles.tabBar, isLight && styles.tabBarLight]}>
      {tabs.map((tab) => {
        const active = activeTab === tab.key
        const showScorerGuide = tab.scorerGuide && !active
        return (
          <Pressable
            accessibilityLabel={tab.count > 0 ? `${tab.label}, ${tab.count} new` : tab.label}
            accessibilityHint={showScorerGuide ? 'You are the scorer for a match today' : undefined}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            aria-selected={active}
            key={tab.key}
            onPress={() => onChange(tab.key)}
            style={({ pressed }) => [styles.tabButton, active && styles.tabButtonActive, isLight && active && styles.tabButtonActiveLight, pressed && styles.pressed]}
          >
            <ParentIcon color={active ? palette.accentText : palette.textMuted} iconKey={getParentTabIconKey(tab.key)} size={23} />
            <Text adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1} style={[styles.tabLabel, isLight && styles.textMutedLight, active && styles.tabLabelActive]}>{tab.label}</Text>
            {tab.count > 0 ? <Text style={[styles.tabCount, styles.unreadCount]}>{tab.count}</Text> : null}
            {showScorerGuide ? <ScorerGuidePulse color={palette.accentText} /> : null}
          </Pressable>
        )
      })}
    </View>
  )
}

function getNotificationTypeLabel(intentType) {
  return ({
    matchday_update: 'MATCH',
    parent_chat: 'CHAT',
    player_invitation: 'INVITE',
    parent_message: 'NEWS',
    parent_poll: 'POLL',
    poll_results: 'RESULT',
    resource_shared: 'FILE',
    training_update: 'TRAINING',
    calendar_update: 'CALENDAR',
  })[normalizeText(intentType).toLowerCase()] || 'UPDATE'
}

function getNotificationTypeIcon(intentType) {
  return ({
    matchday_update: 'event',
    parent_chat: 'chat',
    player_invitation: 'event-available',
    parent_message: 'campaign',
    parent_poll: 'poll',
    poll_results: 'emoji-events',
    resource_shared: 'folder',
    training_update: 'event-available',
    calendar_update: 'event-repeat',
  })[normalizeText(intentType).toLowerCase()] || 'notifications'
}

function CompactIconAction({ disabled = false, iconKey, label, onPress, selected }) {
  const { palette, styles } = useParentTheme()
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }} aria-selected={selected} disabled={disabled} onPress={onPress} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 4, borderBottomWidth: 2, borderBottomColor: selected ? palette.accentText : 'transparent' }, disabled && styles.disabled, pressed && styles.pressed]}><ParentIcon color={palette.accentText} iconKey={iconKey} size={22} /><Text style={[styles.cardLink, { flexShrink: 1 }]}>{label}</Text></Pressable>
}

function HomeStatusBadges({ badges = [] }) {
  const { palette } = useParentTheme()
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>{badges.map((badge) => {
    const [color, backgroundColor] = getParentBadgeColours(palette, badge.tone)
    return <View key={badge.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 4, backgroundColor }}><ParentIcon color={color} iconKey={badge.icon} size={16} /><Text style={{ color, fontSize: 11, fontWeight: '700' }}>{badge.label}</Text></View>
  })}</View>
}

function NotificationsScreen({ viewerKind, busy, isOffline, matches, onAction, onOpenNotification, onRetry, resource }) {
  const { palette, styles } = useParentTheme()
  const [unreadOnly, setUnreadOnly] = useState(false)
  const updates = prepareParentUpdates(resource.items)
  const visible = updates.filter((item) => !unreadOnly || !item.isRead)
  return <View style={styles.screenStack}>
    <SectionHeading title="Notifications" copy={viewerKind === 'player' ? "Your invitations and Chat updates." : "Squad selection, scores and news from your club."} />
    <ResourceError onRetry={onRetry} resource={resource} title="Notifications unavailable" />
    <View style={styles.cardTopRow}>
      <CompactIconAction iconKey="notifications" selected={!unreadOnly} label={`All (${updates.length})`} onPress={() => setUnreadOnly(false)} secondary={unreadOnly} />
      <CompactIconAction iconKey="mark-email-unread" selected={unreadOnly} label={`Unread (${updates.filter((item) => !item.isRead).length})`} onPress={() => setUnreadOnly(true)} secondary={!unreadOnly} />
    </View>
    {updates.length ? <View style={styles.cardTopRow}>
      <CompactIconAction iconKey="done-all" disabled={busy || isOffline || updates.every((item) => item.isRead)} label="Mark all as read" onPress={() => onAction('read', updates.filter((item) => !item.isRead))} secondary />
      <CompactIconAction iconKey="delete-outline" disabled={busy || isOffline} label="Clear all" onPress={() => onAction('clear', updates)} secondary />
    </View> : null}
    {isOffline ? <Text style={styles.helperText}>Connect to the internet to mark notifications as read or clear them.</Text> : null}
    {resource.loading && !updates.length ? <LoadingPanel message="Loading notifications" /> : null}
    {!resource.loading && !visible.length ? <EmptyPanel title={unreadOnly ? 'All caught up' : 'No notifications'} message={unreadOnly ? 'Read notifications are still available under All.' : viewerKind === 'player' ? 'Your invitations and Chat updates will appear here.' : 'Squad decisions, match scores and club news will appear here.'} /> : null}
    {visible.map((notification) => {
      const presentation = getParentNotificationPresentation(notification, matches)
      return <View key={notification.id} style={[styles.card, styles.listSurface, !notification.isRead && styles.cardProminent]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${notification.isRead ? 'Read' : 'Unread'}: ${presentation.displayTitle}`} onPress={() => onOpenNotification(notification)} style={({ pressed }) => [pressed && styles.pressed]}>
        <View style={styles.notificationRow}>
          <View style={styles.notificationIcon}><ParentIcon color={palette.accentText} iconKey={getNotificationTypeIcon(notification.intentType)} size={23} /></View>
          <View style={styles.notificationContent}>
            <View style={styles.cardTopRow}><Badge label={getNotificationTypeLabel(notification.intentType)} tone={notification.isRead ? 'neutral' : 'accent'} />{notification.sentAt || notification.createdAt ? <Text style={styles.cardDate}>{formatDateTime(notification.sentAt || notification.createdAt)}</Text> : null}</View>
            <Text style={styles.cardTitle}>{presentation.displayTitle}</Text>
            <Text style={styles.bodyText}>{presentation.displayBody}</Text>
            <Text style={styles.cardLink}>{presentation.actionLabel}</Text>
          </View>
        </View>
      </Pressable>
      {!notification.isRead ? <CompactIconAction iconKey="done" disabled={busy || isOffline} label="Mark as read" onPress={() => onAction('read', [notification])} secondary /> : <Text style={styles.helperText}>Read</Text>}
      </View>
    })}
  </View>
}

function HomeScreen({ playerAccess, userId, leagueUser, activeActionId, calendar, homeModel, inviteCount = 0, invitations = [], onRespond, isOffline, link, matches, messages, notifications, onOpenInvites, onOpenLink, onOpenMatch, onOpenUpdates, onOpenPolls, onOpenResource, onRetry, pollsVisible = true, scorerGuideDate, selectedMatch, themeTokens, onOpenEventDetails }) {
  const { palette, styles } = useParentTheme()
  const homeSections = useParentHomeSections(userId)
  const [selectedEventKey, setSelectedEventKey] = useState('')
  const [detailPlayerId, setDetailPlayerId] = useState(link?.id)
  if (detailPlayerId !== link?.id) { setDetailPlayerId(link?.id); setSelectedEventKey('') }
  const selectedEvent = [homeModel.nextActivity?.type === 'calendar' ? homeModel.nextActivity.item : null, ...homeModel.upcomingCalendarEvents].find(event => event && getParentEventKey(event) === selectedEventKey)
  const homeFixtures = getParentHomeFixtureCards(homeModel)
  const scorerMatches = getParentScorerMatches(matches.items)
  if (!link?.id) {
    return <UnlinkedParentScreen themeTokens={themeTokens} playerAccess={playerAccess} />
  }

  if (selectedEvent) return <CalendarEventDetail activeActionId={activeActionId} backLabel="Back to Home" event={selectedEvent} invitations={invitations} onRespond={onRespond} isOffline={isOffline} onBack={() => setSelectedEventKey('')} onOpenLink={onOpenLink} onOpenResource={onOpenResource} themeTokens={themeTokens} />

  if (selectedMatch) {
    return <MatchDetail match={selectedMatch} onBack={() => onOpenMatch({ id: '' })} />
  }

  const isInitialLoading = [calendar, matches, messages].every((resource) => resource.loading && resource.items.length === 0)
  const nextDirectionsUrl = homeModel.nextActivity?.type === 'match'
    ? getParentMatchDirectionsUrl(homeModel.nextActivity.item, Platform.OS)
    : homeModel.nextActivity?.type === 'calendar'
      ? getParentCalendarDirectionsUrl(homeModel.nextActivity.item, Platform.OS)
      : ''

  return (
    <View style={styles.screenStack}>
      {isInitialLoading ? <LoadingPanel message={link?.linkType === 'adult_player' ? "Loading your team updates" : "Loading your family updates"} /> : null}
      <ResourceError onRetry={onRetry} resource={matches} title="Matchday unavailable" />
      <ResourceError onRetry={onRetry} resource={calendar} title="Calendar unavailable" />

      <View accessibilityLabel="Family actions" style={styles.summaryGrid}>
        <SummaryButton count={countUnreadGeneralNotifications(notifications.items)} iconKey="notifications" label="Notifications" onPress={onOpenUpdates} />
        {pollsVisible ? <SummaryButton count={homeModel.unansweredPolls} iconKey="parent.polls" label="Polls" onPress={onOpenPolls} /> : null}
        <SummaryButton count={inviteCount} iconKey="parent.invites" label="Invites" onPress={onOpenInvites} />
        <SummaryButton disabled={!nextDirectionsUrl} iconKey="parent.directions" label="Directions" onPress={() => onOpenLink?.(nextDirectionsUrl, 'directions')} />
      </View>

      {leagueUser?.id ? <TeamLeagueLinkRow client={leagueSupabase} palette={palette} scope={parentPlayerTeamLeagueScope(leagueUser, link, isOffline)} styles={styles} /> : null}
      {scorerMatches.map((match) => (
        <View key={`scoring:${match.id}`} style={styles.sectionStack}>
          <Text style={styles.cardTitle}>{getMatchDayDisplayName(match)}</Text>
          <Text style={styles.helperText}>{match.status === 'full_time' ? 'Check the score and events, then send them to Coach to conclude the match.' : 'You are the scorer for this match.'}</Text>
          <PrimaryAction label={getParentScorerActionLabel(match)} onPress={() => onOpenMatch(match)} scorerGuide={isParentScorerGuideMatch(match, scorerGuideDate)} />
        </View>
      ))}
      {!isInitialLoading ? (
        <>
          <SectionHeading copy="Your next fixture or event." title="Next up" />
          {homeModel.nextActivity?.type === 'match' ? (
            <MatchPreviewCard invitations={invitations} link={link} match={homeModel.nextActivity.item} onPress={onOpenMatch} prominent scorerGuide={isParentScorerGuideMatch(homeModel.nextActivity.item, scorerGuideDate)} />
          ) : homeModel.nextActivity?.type === 'calendar' ? (
            <CalendarCard invitations={invitations} matches={matches.items} link={link} onPress={event => { setSelectedEventKey(getParentEventKey(event)); onOpenEventDetails?.() }} activeActionId={activeActionId} event={homeModel.nextActivity.item} isOffline={isOffline} onOpenLink={onOpenLink} onOpenResource={onOpenResource} prominent />
          ) : (
            <EmptyPanel message="There are no upcoming fixtures or shared calendar events right now." title="Nothing scheduled" />
          )}
        </>
      ) : null}

      {homeSections.error ? <Text style={styles.helperText}>{homeSections.error}</Text> : null}

      {homeFixtures.length > 0 ? (
        <HomeCollapsibleSection copy={link?.linkType === 'adult_player' ? "Your upcoming fixtures." : "Upcoming fixtures for your player."} title="Fixtures" expanded={homeSections.sections.fixtures} disabled={!homeSections.ready} onToggle={() => homeSections.toggle('fixtures')}>
          {homeFixtures.map((match) => (
            <MatchPreviewCard invitations={invitations} link={link} key={match.id} match={match} onPress={onOpenMatch} scorerGuide={isParentScorerGuideMatch(match, scorerGuideDate)} />
          ))}
        </HomeCollapsibleSection>
      ) : null}

      {homeModel.upcomingCalendarEvents.length > 0 ? (
        <HomeCollapsibleSection copy="Training, meetings and club events shared with your family." title="Agenda" expanded={homeSections.sections.calendar} disabled={!homeSections.ready} onToggle={() => homeSections.toggle('calendar')}>
          {homeModel.upcomingCalendarEvents.slice(0, 4).map((event) => (
            <CalendarCard invitations={invitations} matches={matches.items} link={link} onPress={event => { setSelectedEventKey(getParentEventKey(event)); onOpenEventDetails?.() }} activeActionId={activeActionId} event={event} isOffline={isOffline} key={event.id} onOpenLink={onOpenLink} onOpenResource={onOpenResource} />
          ))}
        </HomeCollapsibleSection>
      ) : null}

      {homeModel.recentMatches.length > 0 ? (
        <HomeCollapsibleSection copy={link?.linkType === 'adult_player' ? "Your completed matches." : "Completed matches for your player."} title="Recent Matchday" expanded={homeSections.sections.recentMatches} disabled={!homeSections.ready} onToggle={() => homeSections.toggle('recentMatches')}>
          {homeModel.recentMatches.slice(0, 3).map((match) => (
            <MatchPreviewCard invitations={invitations} link={link} key={match.id} match={match} onPress={onOpenMatch} />
          ))}
        </HomeCollapsibleSection>
      ) : null}
    </View>
  )
}

export function PlayerHome({ busy, connection, leagueUser, matchdayPolicy, onNotifications, onOpen, requestSchedule, scheduleCache, SwitchControl, tokens }) {
  const PlayerSwitch = SwitchControl
  const theme = useMemo(() => ({ palette: createParentAppPalette(tokens), styles: createParentAppStyles(tokens) }), [tokens])
  const { palette, styles } = theme
  const homeSections = useParentHomeSections(leagueUser.id)
  const isPlayer = connection.relationship_type === 'player'
  const allowed = getFanAccessForPlan(connection, matchdayPolicy).filter(item => connection.permissions[item.key])
  const canSchedule = allowed.some(item => item.key === 'schedule')
  const additionalActions = allowed.filter(item => item.key !== 'schedule' && item.key !== 'game_day')
  const canNotify = canViewFanNotifications(connection, matchdayPolicy)

  const { schedule, failed: scheduleError, retry } = usePlayerHomeSchedule({ canSchedule, connection, requestSchedule, scheduleCache, userId: leagueUser.id })
  const items = schedule ? upcomingFanSchedule(schedule) : []
  const [next, ...following] = items
  const fixtures = following.filter(item => item.event_type === 'match_day')
  const agenda = following.filter(item => item.event_type !== 'match_day').slice(0, 4)
  const directions = getParentCalendarDirectionsUrl(next, Platform.OS)
  const hasAttendance = isPlayer && canSchedule && isFanAccessAllowedForPlan(connection, 'attendance', matchdayPolicy)
  const hasStats = isPlayer && connection.permissions.game_day && isFanAccessAllowedForPlan(connection, 'stats', matchdayPolicy)
  const notificationsLabel = isPlayer ? 'Player notifications' : 'Game Day notifications'
  const renderEvent = (item, prominent = false) => <CalendarCard
    event={{ id: item.id, title: item.title, eventType: item.event_type, startsAt: getFanScheduleStart(item), location: item.location }}
    key={item.id}
    onPress={() => item.event_type === 'match_day' && connection.permissions.game_day && isFanAccessAllowedForPlan(connection, 'matches', matchdayPolicy)
      ? onOpen('matches', { matchId: item.id })
      : onOpen('schedule', { eventId: item.id })}
    prominent={prominent}
    showResponse={false}
    shortVenue
  />

  return <ParentThemeContext.Provider value={theme}>
    <View style={styles.screenStack}>
      {canNotify || hasAttendance || hasStats || canSchedule ? <View accessibilityLabel={isPlayer ? 'Player actions' : 'Fan actions'} style={styles.summaryGrid}>
        {canNotify ? <SummaryButton accessibilityLabel="View notifications" iconKey="notifications" label="Notifications" onPress={() => onOpen('notifications')} /> : null}
        {hasAttendance ? <SummaryButton iconKey="action.calendar" label="Attendance" onPress={() => onOpen('attendance')} /> : null}
        {hasStats ? <SummaryButton accessibilityLabel={`View stats for ${connection.player_name}`} iconKey="coach.development" label="Stats" onPress={() => onOpen('stats')} /> : null}
        {canSchedule ? <SummaryButton disabled={!directions} iconKey="parent.directions" label="Directions" onPress={() => { void openVenueDirections(directions).catch(() => onOpen('schedule', { eventId: next.id })) }} /> : null}
      </View> : null}
      <TeamLeagueLinkRow client={leagueSupabase} palette={palette} scope={parentPlayerTeamLeagueScope(leagueUser, leagueUser.parentPortalLinks?.find(link => link.id === connection.id))} styles={styles} />
      {canSchedule ? <View style={styles.sectionStack}>
        <SectionHeading copy="Your next fixture or event." title="Next up" />
        {next && scheduleError ? (
          <Pressable accessibilityRole="button" onPress={retry} style={styles.backButton}>
            <Text style={styles.backButtonText}>{isPlayer ? 'Showing saved schedule. Check for updates' : 'Showing last loaded schedule. Check for updates'}</Text>
          </Pressable>
        ) : null}
        {next ? renderEvent(next, true) : requestSchedule && scheduleError ? (
          <Pressable accessibilityRole="button" onPress={retry} style={styles.backButton}>
            <Text style={styles.backButtonText}>Could not load the schedule. Try again</Text>
          </Pressable>
        ) : <Text style={styles.helperText}>{!requestSchedule ? 'Connect to check your schedule.' : schedule ? 'No upcoming fixtures or shared events.' : 'Checking the schedule...'}</Text>}
      </View> : null}
      {fixtures.length ? <HomeCollapsibleSection title="Fixtures" copy="Your upcoming fixtures." expanded={homeSections.sections.fixtures} disabled={!homeSections.ready} onToggle={() => homeSections.toggle('fixtures')}>{fixtures.map(item => renderEvent(item))}</HomeCollapsibleSection> : null}
      {agenda.length ? <HomeCollapsibleSection title="Agenda" copy="Training and other shared events." expanded={homeSections.sections.calendar} disabled={!homeSections.ready} onToggle={() => homeSections.toggle('calendar')}>{agenda.map(item => renderEvent(item))}</HomeCollapsibleSection> : null}
      {homeSections.error ? <Text style={styles.helperText}>{homeSections.error}</Text> : null}
      {additionalActions.length || canNotify ? <View style={styles.sectionStack}>
        {additionalActions.map(item => <Pressable accessibilityRole="button" accessibilityLabel={item.key === 'resources' ? 'Resources' : item.label} key={item.key} onPress={() => onOpen(item.key)} style={[styles.compactRow, { borderBottomColor: palette.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
          <ParentIcon color={palette.accentText} iconKey={item.icon} size={23} />
          <Text style={[styles.cardMeta, { flex: 1 }]}>{item.key === 'resources' ? 'Resources' : item.label}</Text>
          <ParentIcon color={palette.accentText} iconKey="action.open" size={18} />
        </Pressable>)}
        {canNotify ? <View style={styles.compactRow}>
          <ParentIcon color={palette.accentText} iconKey="notifications" size={23} />
          <Text style={[styles.cardMeta, { flex: 1 }]}>{notificationsLabel}</Text>
          <PlayerSwitch inline accessibilityLabel={`${notificationsLabel} for ${connection.player_name}`} disabled={busy} value={connection.notifications_enabled} onValueChange={onNotifications} />
        </View> : null}
      </View> : null}
    </View>
  </ParentThemeContext.Provider>
}

function HomeCollapsibleSection({ title, copy, expanded, disabled, onToggle, children }) {
  const { palette, styles } = useParentTheme()
  return (
    <View style={styles.sectionStack}>
      <Pressable accessibilityRole="button" accessibilityLabel={title}
        aria-expanded={expanded}
        accessibilityHint={expanded ? 'Collapse section' : 'Expand section'}
        accessibilityState={{ expanded, disabled }} disabled={disabled} onPress={onToggle}
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', minHeight: 48 }, pressed && styles.pressed]}>
        <View style={{ flex: 1 }}><SectionHeading copy={copy} title={title} /></View>
        <ParentIcon color={palette.accentText} iconKey={expanded ? 'section.collapse' : 'section.expand'} size={26} />
      </Pressable>
      {expanded ? children : null}
    </View>
  )
}

function MatchPreviewCard({ match, onPress, prominent = false, invitations = [], link = {}, scorerGuide = false }) {
  const { palette, styles } = useParentTheme()
  const status = getParentMatchStatusLabel(match)
  const isFinished = match.status === 'full_time'
  const score = isFinished || ['live', 'half_time', 'second_half', 'extra_time', 'penalties'].includes(match.status)
    ? getMatchDayDisplayScore(match)
    : ''
  const shootoutScore = score ? getMatchDayShootoutScore(match) : ''
  const { firstScore, secondScore } = getMatchDayDisplayParts(match)

  return (
    <Pressable
      accessibilityHint={scorerGuide ? 'Opens the scoring controls' : 'Opens fixture details'}
      accessibilityLabel={`${getMatchDayDisplayName(match)}, ${status}${score ? `, ${score}` : ''}`}
      accessibilityRole="button"
      onPress={() => onPress(match)}
      style={({ pressed }) => [styles.card, styles.homeCard, prominent && styles.cardProminent, pressed && styles.pressed]}
    >
      <View style={styles.compactRow}>
        <View style={styles.homeItemIcon}>{getParentMatchResult(match) ? <MatchResultIcon match={match} textStyle={styles.cardMeta} /> : <ParentIcon color={palette.accentText} iconKey="football" size={25} />}</View>
        <View style={styles.compactCopy}><View style={[styles.cardTopRow, shootoutScore && styles.homeShootoutTopRow]}>{status.toLowerCase() !== 'scheduled' ? <Badge label={status} tone={match.status === 'cancelled' ? 'danger' : match.status === 'live' ? 'accent' : 'neutral'} /> : null}<Text style={styles.cardDate}>{formatDateOnly(match.matchDate)}</Text></View><Text style={styles.cardTitle}>{getMatchDayDisplayName(match)}</Text>{!isFinished && !match.isFanView ? <HomeStatusBadges badges={getParentMatchStatusBadges(match, invitations, link)} /> : null}<Text style={styles.cardMeta}>{match.arrivalTime ? `Arrive ${formatTime(match.arrivalTime)}` : `Kick-off ${formatTime(match.kickoffTime, match.kickoffTimeTbc)}`} | {getMatchDayShirtChoiceLabel(match.shirtChoice)}</Text></View>
        {shootoutScore ? <View style={styles.homeShootoutScoreColumn}><Text numberOfLines={1} adjustsFontSizeToFit style={styles.score}>{firstScore} - {secondScore}</Text><Text numberOfLines={1} adjustsFontSizeToFit style={styles.homeShootoutScore}>({shootoutScore} pens)</Text></View> : score ? <Text style={styles.score}>{score}</Text> : <ParentIcon color={palette.accentText} iconKey="action.open" size={22} />}
      </View>
      {scorerGuide ? <ScorerGuidePulse color={palette.accentText} /> : null}
    </Pressable>
  )
}

function MatchDetail({ match, onBack }) {
  const { styles } = useParentTheme()
  const [squadOpen, setSquadOpen] = useState(false)
  const squadNames = (match.confirmedTeam || []).map(normalizeText).filter(Boolean)
  const selectionLabel = match.squadDecisionState && match.squadDecisionState !== 'undecided'
    ? labelize(match.squadDecisionState)
    : 'Not confirmed'
  const showScore = ['extra_time', 'full_time', 'half_time', 'live', 'penalties', 'second_half'].includes(match.status)

  return (
    <View style={styles.screenStack}>
      <BackButton label="Back to Home" onPress={onBack} />
      <View style={styles.heroCard}>
        <View style={styles.cardTopRow}>
          <Badge label={getParentMatchStatusLabel(match)} tone={match.status === 'live' ? 'accent' : 'neutral'} />
          <Text style={styles.cardDate}>{formatDateOnly(match.matchDate)}</Text>
        </View>
        <Text accessibilityRole="header" style={styles.detailTitle}>{getMatchDayDisplayName(match)}</Text>
        {showScore ? <Text style={styles.detailScore}>{getMatchDayDisplayScore(match)}</Text> : null}
      </View>

      <InfoPanel title="Fixture details">
        <InfoRow label="Kick-off" value={formatTime(match.kickoffTime, match.kickoffTimeTbc)} />
        {match.arrivalTime ? <InfoRow label="Arrival" value={formatTime(match.arrivalTime)} /> : null}
        <InfoRow label="Team" value={match.teamName || 'Team not set'} />
        <InfoRow label="Kits" value={getMatchDayShirtChoiceLabel(match.shirtChoice)} />
        <InfoRow label="Location" value={[match.venueName, match.venueAddress].filter(Boolean).join(', ') || 'Location not shared'} />
        <PitchTypeIcon pitchType={match.pitchType} textStyle={styles.bodyText} />
        <InfoRow label="Availability" value={labelize(match.availabilityStatus) || 'No response requested'} />
        <InfoRow label="Selection" value={selectionLabel} />
      </InfoPanel>

      <PrimaryAction
        label={squadOpen ? 'Hide squad' : `See squad (${squadNames.length})`}
        onPress={() => setSquadOpen((open) => !open)}
        secondary
      />
      {squadOpen ? (
        <InfoPanel title="Selected squad">
          <Text style={styles.helperText}>Players selected by the coach for this match.</Text>
          {squadNames.length
            ? squadNames.map((playerName, index) => <Text key={`${playerName}-${index}`} style={styles.bodyText}>{playerName}</Text>)
            : <Text style={styles.bodyText}>No players have been selected yet.</Text>}
        </InfoPanel>
      ) : null}

      {match.notes ? (
        <InfoPanel title="Shared notes">
          <Text selectable style={styles.bodyText}>{match.notes}</Text>
        </InfoPanel>
      ) : null}

    </View>
  )
}

function CalendarCard({ event, onPress, prominent = false, invitations = [], matches = [], link = {}, showResponse = true, shortVenue = false }) {
  const { palette, styles } = useParentTheme()
  const presentation = getParentEventPresentation(event)
  const fixture = event.sourceType === 'match_day' ? matches.find(match => match.id === event.sourceId) : null
  const responseBadges = !showResponse ? [] : fixture ? (fixture.isFanView ? [] : getParentMatchStatusBadges(fixture, invitations, link)) : [getParentAgendaResponseBadge(event, invitations)].filter(Boolean)
  const eventColor = palette[presentation.tone]
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={event.title} accessibilityHint="Opens event details" onPress={() => onPress(event)} style={({ pressed }) => [styles.card, styles.homeCard, prominent && styles.cardProminent, pressed && styles.pressed]}>
      <View style={styles.compactRow}>
        <View style={[styles.homeItemIcon, presentation.tone === 'success' && styles.trainingItemIcon]}><ParentIcon color={eventColor} iconKey={presentation.iconKey} size={25} /></View>
        <View style={styles.compactCopy}>
          <View style={styles.cardTopRow}><Text style={[styles.eventLabel, { color: eventColor }]}>{presentation.label}</Text><Text style={styles.cardDate}>{getParentEventDateTimeLabel(event)}</Text></View>
          <Text style={styles.cardTitle}>{event.title}</Text>
          {showResponse ? <HomeStatusBadges badges={responseBadges} /> : null}
          {event.location ? <View style={styles.locationLine}><ParentIcon color={palette.textMuted} iconKey="location" size={14} /><Text numberOfLines={1} style={[styles.cardMeta, { flex: 1 }]}>{shortVenue ? event.location.split(',')[0].trim() || event.location : event.location}</Text></View> : null}
        </View>
        <ParentIcon color={palette.accentText} iconKey="action.open" size={22} />
      </View>
    </Pressable>
  )
}

function MessagesScreen({ activeActionId, development = { items: [] }, isOffline, link, onBack, onOpen, onOpenDevelopment, onOpenLink, onRetry, resource, selectedMessage }) {
  const { palette, styles } = useParentTheme()
  if (!link?.id) return <EmptyPanel message="No active player link is available for announcements." title="Club announcements unavailable" />
  if (selectedMessage) {
    const linkedReport = development.items.find((report) => String(report.id) === String(selectedMessage.evaluationId)) || null
    const developmentPdfAvailable = linkedReport?.canDownloadPdf === true
    const developmentPdfUnavailable = Boolean(selectedMessage.evaluationId) && !developmentPdfAvailable

    return (
      <View style={styles.screenStack}>
        <BackButton label="Back to Club Announcements" onPress={onBack} />
        <View style={styles.heroCard}>
          <View style={styles.cardTopRow}>
            <Badge label={selectedMessage.readAt ? 'Read' : 'Unread'} tone={selectedMessage.readAt ? 'neutral' : 'accent'} />
            <Text style={styles.cardDate}>{formatDateTime(selectedMessage.createdAt)}</Text>
          </View>
          <Text accessibilityRole="header" style={styles.detailTitle}>{selectedMessage.subject}</Text>
          <Text style={styles.cardMeta}>From {selectedMessage.senderName || 'Your club'}</Text>
          {activeActionId === `message:${selectedMessage.id}` ? <LoadingLine label="Updating read status" /> : null}
        </View>
        <InfoPanel title="Announcement">
          <Text selectable style={styles.messageBody}>{selectedMessage.body || 'No message text was provided.'}</Text>
        </InfoPanel>
        {(selectedMessage.links || []).map((url) => (
          <PrimaryAction
            disabled={isOffline}
            key={url}
            label="Open secure link"
            loading={activeActionId === `message-link:${url}`}
            onPress={() => onOpenLink(url)}
            secondary
          />
        ))}
        {developmentPdfAvailable ? (
          <PrimaryAction
            disabled={isOffline}
            label="View Development PDF"
            loading={activeActionId === `development:${linkedReport.id}`}
            onPress={() => onOpenDevelopment(linkedReport)}
          />
        ) : null}
        {developmentPdfUnavailable ? (
          <Text style={styles.helperText}>Development PDF unavailable. Open Development history later to check for an authorised report.</Text>
        ) : null}
      </View>
    )
  }

  return (
    <View style={styles.screenStack}>
      <ScreenIntro copy={`Updates shared for ${link.playerName}.`} title="Club Announcements" />
      <ResourceError onRetry={onRetry} resource={resource} title="Club announcements unavailable" />
      {resource.loading && resource.items.length === 0 ? <LoadingPanel message="Loading Club announcements" /> : null}
      {!resource.loading && !resource.error && resource.items.length === 0 ? (
        <EmptyPanel message="Your club has not shared any announcements for this player yet." title="No announcements" />
      ) : null}
      {resource.items.map((message) => (
        <Pressable
          accessibilityHint="Opens the full message"
          accessibilityLabel={`${message.readAt ? 'Read' : 'Unread'} message, ${message.subject}`}
          accessibilityRole="button"
          key={message.id}
          onPress={() => onOpen(message)}
          style={({ pressed }) => [styles.card, styles.listSurface, !message.readAt && styles.unreadCard, pressed && styles.pressed]}
        >
          <View style={styles.compactRow}><ParentIcon color={message.readAt ? palette.textMuted : palette.accentText} iconKey="message" size={29} /><View style={styles.compactCopy}><View style={styles.cardTopRow}><Badge label={message.readAt ? 'Read' : 'Unread'} tone={message.readAt ? 'neutral' : 'accent'} /><Text style={styles.cardDate}>{formatDateTime(message.createdAt)}</Text></View><Text style={styles.cardTitle}>{message.subject}</Text><Text style={styles.cardMeta}>From {message.senderName || 'Your club'}</Text></View><ParentIcon color={palette.accentText} iconKey="action.open" size={22} /></View>
        </Pressable>
      ))}
    </View>
  )
}

function PollsScreen({ activeActionId, drafts, link, onDismiss, onDraftChange, onRetry, onSubmit, resource, targetPollId = '' }) {
  const { styles } = useParentTheme()
  const [viewMode, setViewMode] = useState('open')
  const [watched, setWatched] = useState({})
  if (!link?.id) return <EmptyPanel message="No active player link is available for polls." title="Polls unavailable" />
  const targetPoll = targetPollId ? resource.items.find((poll) => poll.id === targetPollId) : null
  const isOpenPoll = (poll) => poll.status === 'open' && !poll.isExpired
  const openPolls = resource.items.filter(isOpenPoll)
  const resultPolls = resource.items.filter((poll) => !isOpenPoll(poll))
  const activeView = targetPoll && !isOpenPoll(targetPoll) ? 'results' : viewMode
  const visibleItems = targetPoll ? [targetPoll] : activeView === 'results' ? resultPolls : openPolls

  return (
    <View style={styles.screenStack}>
      <ScreenIntro copy={`Parent responses for ${link.playerName}.`} title="Polls" />
      <ResourceError onRetry={onRetry} resource={resource} title="Polls unavailable" />
      {!targetPoll ? <View accessibilityLabel="Poll view" style={styles.notificationChoices}>
        <CompactIconAction iconKey="poll" selected={activeView === 'open'} label={`Open (${openPolls.length})`} onPress={() => setViewMode('open')} secondary={activeView !== 'open'} />
        <CompactIconAction iconKey="bar-chart" selected={activeView === 'results'} label={`Results (${resultPolls.length})`} onPress={() => setViewMode('results')} secondary={activeView !== 'results'} />
      </View> : null}
      {resource.loading && resource.items.length === 0 ? <LoadingPanel message="Loading polls" /> : null}
      {!resource.loading && !resource.error && visibleItems.length === 0 ? (
        <EmptyPanel message={activeView === 'results' ? 'No completed Poll results are available.' : 'There are no active Parent Polls right now.'} title={activeView === 'results' ? 'No Poll results' : 'No Polls to answer'} />
      ) : null}
      {visibleItems.map((poll) => {
        const draftOptionId = getPollDraftOption(poll, drafts)
        const currentOptionIds = Array.isArray(poll.currentOptionIds)
          ? poll.currentOptionIds.map(normalizeText).filter(Boolean)
          : normalizeText(poll.currentOptionId) ? [normalizeText(poll.currentOptionId)] : []
        const currentOptionId = currentOptionIds[0] || ''
        const busy = activeActionId === `poll:${poll.id}`
        const watchedKey = `${link.id}:${poll.id}`
        const watchedMatch = watched[watchedKey] === true
        const needsConfirmation = requiresWatchedMatch(poll)
        const submitEnabled = canSubmitParentPoll(poll, draftOptionId) && (!needsConfirmation || watchedMatch)
        const rankedResults = rankParentPollResults(poll.options, poll.votes).filter(option => option.count > 0)

        return (
          <View key={poll.id} style={[styles.listSurface, { gap: 12, borderBottomColor: PARENT_POLL_SEPARATOR_COLOUR }]}>
            <View style={styles.cardTopRow}>
              <Badge label={poll.status === 'open' && !poll.isExpired ? 'Open' : 'Closed'} tone={poll.status === 'open' && !poll.isExpired ? 'accent' : 'neutral'} />
              {poll.closesAt ? <Text style={styles.cardDate}>Closes {formatDateTime(poll.closesAt)}</Text> : null}
            </View>
            <Text accessibilityRole="header" style={styles.cardTitle}>{poll.title}</Text>
            {poll.description ? <Text style={styles.bodyText}>{poll.description}</Text> : null}
            {!isOpenPoll(poll) ? <View style={styles.optionStack}>
              {rankedResults.length === 0 ? <Text style={styles.helperText}>No votes were cast.</Text> : null}
              {rankedResults.map((option) => <View key={option.id} style={styles.optionButton}>
                <Badge label={`${option.rank}`} tone={option.rank === 1 && option.count > 0 ? 'accent' : 'neutral'} />
                <Text style={styles.optionLabel}>{option.label}</Text>
                <Text style={styles.cardMeta}>{option.count} vote{option.count === 1 ? '' : 's'}</Text>
              </View>)}
            </View> : null}
            {isOpenPoll(poll) && needsConfirmation ? <Pressable accessibilityRole="checkbox" accessibilityLabel="I watched the match" accessibilityState={{ checked: watchedMatch, disabled: busy }} disabled={busy} onPress={() => setWatched(current => ({ ...current, [watchedKey]: !watchedMatch }))} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 }}>
              <Text style={styles.bodyText}>{watchedMatch ? '☑' : '☐'}</Text><Text style={styles.bodyText}>I watched the match</Text>
            </Pressable> : null}
            {isOpenPoll(poll) && poll.allowMultiple ? (
              <Text style={styles.helperText}>
                {poll.maxChoices ? `Choose up to ${poll.maxChoices} answers. Each change is saved separately.` : 'Choose one or more answers. Each change is saved separately.'}
              </Text>
            ) : null}
            {isOpenPoll(poll) ? <View accessibilityLabel={`Response options for ${poll.title}`} style={styles.optionStack}>
              {poll.options.map((option) => {
                const selected = poll.allowMultiple ? currentOptionIds.includes(option.id) : draftOptionId === option.id
                const saved = currentOptionIds.includes(option.id)
                const ownChildOption = poll.allowOwnChildVotes === false
                  && normalizeText(link.playerId)
                  && normalizeText(option.playerId) === normalizeText(link.playerId)
                const atChoiceLimit = poll.allowMultiple
                  && Number(poll.maxChoices || 0) > 0
                  && currentOptionIds.length >= Number(poll.maxChoices)
                  && !selected
                const optionDisabled = (needsConfirmation && !watchedMatch) || !canSubmitParentPoll(poll, option.id) || busy || ownChildOption || atChoiceLimit
                return (
                  <Pressable
                    accessibilityHint={ownChildOption ? link?.linkType === 'adult_player' ? 'You cannot vote for yourself in this poll' : 'Your own player is not available for this poll' : poll.allowMultiple ? 'Adds or removes this saved response' : 'Selects this response'}
                    accessibilityRole={poll.allowMultiple ? 'checkbox' : 'radio'}
                    accessibilityState={{ checked: selected, disabled: optionDisabled }}
                    disabled={optionDisabled}
                    key={option.id}
                    onPress={() => poll.allowMultiple ? onSubmit(poll, option.id, watchedMatch) : onDraftChange(poll.id, option.id)}
                    style={({ pressed }) => [styles.optionButton, selected && styles.optionButtonSelected, optionDisabled && styles.optionButtonDisabled, pressed && styles.pressed]}
                  >
                    <View style={[styles.radio, selected && styles.radioSelected]} />
                    <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>
                      {option.label}{ownChildOption ? ' (unavailable)' : ''}
                    </Text>
                    {selected ? <Badge label={saved ? 'Saved' : 'Selected'} tone="accent" /> : null}
                  </Pressable>
                )
              })}
            </View> : null}
            {isOpenPoll(poll) && currentOptionId ? (
              <Text style={styles.helperText}>
                {poll.allowMultiple
                  ? poll.allowVoteChanges
                    ? 'Your saved answers are selected. Tap one again to remove it.'
                    : 'Your saved answers cannot be removed. You can still add another answer within the choice limit.'
                  : poll.allowVoteChanges
                    ? 'Your current response is selected. Choose another option to change it.'
                    : 'Your response has been recorded and cannot be changed.'}
              </Text>
            ) : null}
            {isOpenPoll(poll) && (poll.allowMultiple ? (
              busy ? <LoadingLine label="Saving response" /> : null
            ) : (
              <PrimaryAction
                disabled={!submitEnabled}
                label={currentOptionId ? 'Save changed response' : 'Submit response'}
                loading={busy}
                onPress={() => onSubmit(poll, '', watchedMatch)}
              />
            ))}
            <PrimaryAction label="Remove from this list" onPress={() => onDismiss(poll)} secondary />
          </View>
        )
      })}
    </View>
  )
}

function SyncStatus({ isSyncing, onOpenAttention, summary }) {
  useMobileActivity(isSyncing)
  return <>
    <MobileFailureNotice message={summary.needsAttention > 0 ? `${summary.needsAttention} saved ${summary.needsAttention === 1 ? 'action needs' : 'actions need'} attention. Your entries are retained on this phone.` : ''}
      scopeKey={summary.attentionItems?.map(item => item.id).join(':') || 'saved-actions'} actionLabel="Review" onRetry={onOpenAttention} />
  </>
}

function ParentProfileScreen({ activeActionId, isOffline, isSyncing, onDisplayNameChange, user }) {
  const { palette, styles } = useParentTheme()
  const currentName = user.displayName || user.name || ''
  const [displayName, setDisplayName] = useState(currentName)
  const normalizedName = displayName.trim()
  const canSave = normalizedName.length >= 2 && normalizedName.length <= 80 && normalizedName !== currentName.trim()

  return <View style={styles.screenStack}>
    <View style={[styles.profileHeading, { minHeight: 50 }]}>
      <ClubFeatureWave color={palette.accent} />
      <View style={styles.profileIcon}><ParentIcon color={palette.accentText} iconKey="child" size={26} /></View>
      <ScreenIntro title="Profile" />
    </View>
    <Text style={styles.bodyText}>Your display name is shared across your Football Player account, including other clubs, teams, apps and the website.</Text>
    <View style={styles.profileCard}>
      <Text style={styles.profileLabel}>Display name</Text>
      <TextInput accessibilityLabel="Profile name" autoCapitalize="words" editable={!isOffline && !isSyncing && activeActionId !== 'display-name'} maxLength={80} onChangeText={setDisplayName} placeholder="Your name" placeholderTextColor={palette.textMuted} style={styles.settingsInput} value={displayName} />
      <PrimaryAction disabled={!canSave || isOffline || isSyncing || Boolean(activeActionId)} label="Save display name" loading={activeActionId === 'display-name'} onPress={() => { void onDisplayNameChange(normalizedName).catch(() => {}) }} />
    </View>
    <View style={styles.profileCard}>
      <View style={styles.profileHeading}><ParentIcon color={palette.accentText} iconKey="mail-outline" size={21} /><Text style={styles.profileLabel}>Email</Text></View>
      <Text selectable style={styles.bodyText}>{user.email || 'Email unavailable'}</Text>
    </View>
  </View>
}

function SettingsScreen({
  activeActionId,
  appBadgeEnabled,
  biometricAvailable,
  biometricEnabled,
  biometricStateStatus,
  cacheState,
  communicationPreference,
  displayTheme,
  hiddenItemCount,
  isOffline,
  isSyncing,
  lastUpdatedAt,
  links,
  selectedLink,
  notificationState,
  notificationStateStatus,
  notificationCategoryKeys,
  notificationSettingsFocusRequest,
  onBiometricChange,
  onAppBadgeEnabledChange,
  onCommunicationChannelChange,
  onDisplayThemeChange,
  onNotificationModeChange,
  onNotificationSettingsFocus,
  onRetryBiometricState,
  onRetryNotificationState,
  onPasswordChange,
  onRestoreDismissedItems,
  onRemoveOwnPlayerAccess,
  onRetrySync,
  onSendTestNotification,
  onSignOut,
  syncSummary,
  user,
}) {
  const { palette, styles } = useParentTheme()
  const [currentPassword, setCurrentPassword] = useState('')
  const [nextPassword, setNextPassword] = useState('')
  const isAdultPlayer = selectedLink?.linkType === 'adult_player'
  const [calendarFeed, setCalendarFeed] = useState({ userId: '', linkId: '', url: '' })
  const [visibleCalendarLink, setVisibleCalendarLink] = useState(null)
  const [calendarHelpExpanded, setCalendarHelpExpanded] = useState(false)
  const [calendarManageExpanded, setCalendarManageExpanded] = useState(false)
  const calendarFeedUrl = calendarFeed.userId === user?.id && calendarFeed.linkId === selectedLink?.id ? calendarFeed.url : ''
  const calendarLinkVisible = visibleCalendarLink?.userId === user?.id && visibleCalendarLink?.linkId === selectedLink?.id
  const [calendarBusy, setCalendarBusy] = useState(false)
  const [calendarError, setCalendarError] = useState('')
  const [calendarNotice, setCalendarNotice] = useState('')
  const calendarScopeRef = useRef('')
  calendarScopeRef.current = `${user?.id || ''}:${selectedLink?.id || ''}`
  useEffect(() => () => { calendarScopeRef.current = '' }, [])
  useEffect(() => {
    let current = true
    if (!isAdultPlayer && user?.id && selectedLink?.id) {
      void getStoredParentCalendarFeedUrl(user, selectedLink).then((url) => {
        if (!current) return
        setCalendarFeed({ userId: user.id, linkId: selectedLink.id, url })
        setCalendarError('')
        setCalendarNotice('')
      }).catch((error) => { if (current) setCalendarError(error.message) })
    }
    return () => { current = false }
  }, [isAdultPlayer, selectedLink, user])
  async function showPhoneCalendarLink(connectToApple = false) {
    const scope = calendarScopeRef.current
    if (calendarBusy) return
    setCalendarBusy(true)
    setCalendarError('')
    setCalendarNotice('')
    try {
      if (!selectedLink?.id || isOffline) throw new Error('Connect and choose a linked player first.')
      const storedUrl = calendarFeedUrl || await getStoredParentCalendarFeedUrl(user, selectedLink)
      const url = storedUrl || await changeParentCalendarFeed(user, selectedLink, 'generate')
      if (!/^https:\/\//i.test(url)) throw new Error('The calendar subscription link is invalid. Replace it and try again.')
      if (scope !== calendarScopeRef.current) return
      setCalendarFeed({ userId: user.id, linkId: selectedLink.id, url })
      if (connectToApple) {
        await Linking.openURL(getAppleCalendarSubscriptionUrl(url))
        if (scope === calendarScopeRef.current) setCalendarNotice('Confirm the subscription in Apple Calendar. Accepted events and later changes sync when Apple refreshes the calendar.')
        return
      }
      setVisibleCalendarLink({ userId: user.id, linkId: selectedLink.id })
      setCalendarNotice('Press and hold the link below to copy it.')
    } catch (error) {
      setCalendarError(error.message)
    } finally {
      setCalendarBusy(false)
    }
  }
  async function changeCalendarSubscription(action) {
    if (calendarBusy || isOffline || !selectedLink?.id) return
    setCalendarBusy(true)
    setCalendarError('')
    setCalendarNotice('')
    try {
      const url = await changeParentCalendarFeed(user, selectedLink, action)
      setCalendarFeed({ userId: user.id, linkId: selectedLink.id, url })
      setVisibleCalendarLink(null)
      setCalendarNotice(action === 'revoke' ? 'Calendar link revoked.' : 'Calendar link replaced. Add the new link in your calendar app.')
    } catch (error) {
      setCalendarError(error.message)
    } finally {
      setCalendarBusy(false)
    }
  }
  const appVersion = Application.nativeApplicationVersion || Constants.expoConfig?.version || '1.0.6'
  const buildNumber = Application.nativeBuildVersion || (Platform.OS === 'ios'
    ? Constants.expoConfig?.ios?.buildNumber || '1'
    : Constants.expoConfig?.android?.versionCode || '1')
  const biometricStateReady = biometricStateStatus === MOBILE_SETTING_LOAD_STATES.READY
  const biometricStateLoading = biometricStateStatus === MOBILE_SETTING_LOAD_STATES.LOADING
  const notificationStateKnown = [MOBILE_SETTING_LOAD_STATES.READY, MOBILE_SETTING_LOAD_STATES.STALE].includes(notificationStateStatus)
  const notificationStateLoading = notificationStateStatus === MOBILE_SETTING_LOAD_STATES.LOADING
  const [settingsRootY, setSettingsRootY] = useState(null)

  return (
    <View onLayout={(event) => setSettingsRootY(event.nativeEvent.layout.y)} style={styles.screenStack}>
      <ScreenIntro title="Settings" />
      <IconSettings palette={palette} Icon={ParentIcon} focusRequest={notificationSettingsFocusRequest}
        onNavigate={() => { setCurrentPassword(''); setNextPassword(''); onNotificationSettingsFocus?.(settingsRootY || 0) }}
        footer={<PrimaryAction label="Sign out" onPress={onSignOut} secondary />}>

      <SettingsSection id="children" label="Players" iconKey="more.team">
      <InfoPanel iconKey="more.team" title="Linked players">
        <ParentPlayerAccessControls links={links} disabled={isOffline || isSyncing || Boolean(activeActionId)} onRemove={isAdultPlayer ? undefined : onRemoveOwnPlayerAccess} palette={palette} />
        {isAdultPlayer ? <Text style={styles.helperText}>This is your own Player account. Ask your club to update your team access.</Text> : null}
      </InfoPanel>
      </SettingsSection>

      <SettingsSection id="display" label="Display" iconKey="settings.appearance">
      <InfoPanel iconKey="settings.appearance" title="Display">
        <Text style={styles.bodyText}>System follows this device's appearance. Your choice is remembered on this device.</Text>
        <DeviceThemeChoices value={displayTheme} onChange={onDisplayThemeChange} palette={palette} />
      </InfoPanel>
      </SettingsSection>

      <SettingsSection id="security" label="Security" iconKey="settings.security">
      <InfoPanel iconKey="settings.security" title="Password security">
        <Text style={styles.bodyText}>Confirm your current password before choosing a new one.</Text>
        <PasswordInput
          accessibilityLabel="Current password"
          autoCapitalize="none"
          autoComplete="current-password"
          editable={activeActionId !== 'password'}
          onChangeText={setCurrentPassword}
          placeholder="Current password"
          placeholderTextColor={palette.textMuted}
          style={styles.settingsInput}
          value={currentPassword}
        />
        <PasswordInput
          accessibilityLabel="New password"
          autoCapitalize="none"
          autoComplete="new-password"
          editable={activeActionId !== 'password'}
          onChangeText={setNextPassword}
          placeholder="New password, at least 8 characters"
          placeholderTextColor={palette.textMuted}
          style={styles.settingsInput}
          value={nextPassword}
        />
        <PrimaryAction
          disabled={!currentPassword || nextPassword.length < 8}
          label="Update password"
          loading={activeActionId === 'password'}
          onPress={() => {
            void onPasswordChange(currentPassword, nextPassword)
              .then(() => { setCurrentPassword(''); setNextPassword('') })
              .catch(() => {})
          }}
          secondary
        />
      </InfoPanel>

      <View style={styles.card}>
        <View style={styles.settingRow}>
          <View style={styles.settingCopy}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><ParentIcon iconKey="settings.security" color={palette.accentText} size={26} /><Text style={styles.cardTitle}>Biometric app lock</Text></View>
            <Text style={styles.bodyText}>
              Use Face ID or your fingerprint to unlock this app.
            </Text>
            {biometricStateReady && !biometricAvailable ? <Text style={styles.helperText}>No enrolled biometric security is available on this device.</Text> : null}
            {biometricStateLoading ? <Text style={styles.helperText}>Checking this device...</Text> : null}
            {biometricStateStatus === MOBILE_SETTING_LOAD_STATES.ERROR ? <Text style={styles.helperText}>The saved biometric setting could not be read. It has not been changed.</Text> : null}
          </View>
          {activeActionId === 'biometrics' || biometricStateLoading ? <BrandLoader /> : biometricStateReady ? (
            <Switch
              accessibilityLabel="Biometric app lock"
              disabled={!biometricAvailable}
              onValueChange={onBiometricChange}
              trackColor={{ false: palette.borderStrong, true: palette.nativeSwitchTrackOn }}
              thumbColor={biometricEnabled ? palette.nativeSwitchThumb : palette.textMuted}
              value={biometricEnabled}
            />
          ) : null}
        </View>
        {biometricStateStatus === MOBILE_SETTING_LOAD_STATES.ERROR ? <PrimaryAction label="Retry biometric check" onPress={onRetryBiometricState} secondary /> : null}
      </View>

      </SettingsSection>

      {!isAdultPlayer ? <SettingsSection id="communication" label="Email & app" iconKey="more.chat">
      <InfoPanel iconKey="more.chat" title="Communication choice">
        <Text style={styles.bodyText}>Choose how Football Player sends club updates and requests. Email and app notifications are delivered independently.</Text>
        <View style={styles.notificationChoices}>
          {[
            { copy: 'Push alerts on this device.', iconKey: 'notifications', key: 'app', label: 'App notifications' },
            { copy: 'Updates to your account email.', iconKey: 'email', key: 'email', label: 'Email' },
            { copy: 'Send through both channels.', iconKey: 'mark-email-read', key: 'both', label: 'Both' },
          ].map((choice) => {
            const selected = communicationPreference.communicationChannel === choice.key
            return (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                disabled={activeActionId === 'communication-channel'}
                key={choice.key}
                onPress={() => onCommunicationChannelChange(choice.key)}
                style={({ pressed }) => [styles.notificationChoice, selected && styles.notificationChoiceSelected, pressed && styles.pressed]}
              >
                <ParentIcon color={selected ? palette.accentText : palette.textMuted} iconKey={choice.iconKey} size={28} />
                <Text style={[styles.notificationChoiceTitle, selected && styles.notificationChoiceTitleSelected]}>{choice.label}</Text>
                <Text style={styles.helperText}>{choice.copy}</Text>
              </Pressable>
            )
          })}
        </View>
      </InfoPanel>
      </SettingsSection> : null}

      <SettingsSection id="notifications" label="Notifications" iconKey="settings.notifications">
      <InfoPanel iconKey="settings.notifications" title="Notifications">
        {isAdultPlayer ? <Text style={styles.helperText}>Receive invitations and Chat alerts on this device. Chat room mute settings still apply.</Text> : null}
        <InfoRow
          label="Status"
          value={notificationStateStatus === MOBILE_SETTING_LOAD_STATES.READY
            ? getParentNotificationStatusLabel(notificationState)
            : notificationStateLoading ? 'Checking this device' : 'Unable to verify'}
        />
        {notificationStateStatus === MOBILE_SETTING_LOAD_STATES.STALE ? <Text style={styles.helperText}>Unable to confirm push alerts. Retry the check or enable alerts again. Your saved preference has not been changed.</Text> : null}
        {notificationStateStatus === MOBILE_SETTING_LOAD_STATES.ERROR ? <Text style={styles.helperText}>Notification status could not be read. No setting has been changed.</Text> : null}
        {!isAdultPlayer && communicationPreference.communicationChannel === 'email' ? <Text style={styles.helperText}>Your communication choice is Email. Choose App notifications or Both in Email &amp; app to receive push alerts.</Text> : null}
        {notificationStateKnown && !notificationState.permissionGranted && notificationState.permissionStatus === 'denied' && !notificationState.canAskAgain ? (
          <Text style={styles.helperText}>Permission is blocked in device settings. The app remains fully usable.</Text>
        ) : null}
        {notificationStateKnown && notificationState.message ? <Text style={styles.helperText}>{notificationState.message}</Text> : null}
        {[MOBILE_SETTING_LOAD_STATES.ERROR, MOBILE_SETTING_LOAD_STATES.STALE].includes(notificationStateStatus) ? <PrimaryAction iconKey="action.retry" disabled={activeActionId === 'notifications'} label="Retry notification check" onPress={onRetryNotificationState} secondary /> : null}
        {!notificationStateLoading ? <PrimaryAction iconKey="settings.notifications" secondary disabled={activeActionId === 'notifications'} label={notificationStateStatus === MOBILE_SETTING_LOAD_STATES.READY && notificationState.enabled && notificationState.permissionGranted ? 'Pause all push alerts on this device' : 'Enable push alerts on this device'} onPress={() => onNotificationModeChange(notificationStateStatus === MOBILE_SETTING_LOAD_STATES.READY && notificationState.enabled && notificationState.permissionGranted ? 'off' : 'minimal')} /> : null}
        <PrimaryAction iconKey="settings.app" label="Open device notification settings" onPress={() => Linking.openSettings()} secondary />

        <View style={styles.settingRow}>
          <View style={styles.settingCopy}>
            <Text style={styles.cardTitle}>App icon badge</Text>
            <Text style={styles.bodyText}>Show unread updates on the app icon.</Text>
          </View>
          {activeActionId === 'app-icon-badge' ? <BrandLoader /> : (
            <Switch
              accessibilityLabel="App icon badge"
              onValueChange={onAppBadgeEnabledChange}
              trackColor={{ false: palette.borderStrong, true: palette.nativeSwitchTrackOn }}
              thumbColor={appBadgeEnabled ? palette.nativeSwitchThumb : palette.textMuted}
              value={appBadgeEnabled}
            />
          )}
        </View>

        {activeActionId === 'notifications' || notificationStateLoading ? <BrandLoader /> : null}
        {!isAdultPlayer ? <NotificationCategorySettings allowedKeys={notificationCategoryKeys} key={user.id} app="parent" userId={user.id} palette={palette} Icon={ParentIcon} /> : null}

        {!isAdultPlayer && notificationState.enabled && !config.isProduction ? (
          <View style={styles.notificationTestActions}>
            <Text style={styles.helperText}>Controlled tests send only to this authorised test installation.</Text>
            <PrimaryAction label="Try message alert" loading={activeActionId === 'notification-test'} onPress={() => onSendTestNotification('parent_message')} secondary />
            <PrimaryAction label="Try poll alert" loading={activeActionId === 'notification-test'} onPress={() => onSendTestNotification('parent_poll')} secondary />
            <PrimaryAction label="Try Matchday alert" loading={activeActionId === 'notification-test'} onPress={() => onSendTestNotification('matchday_update')} secondary />
          </View>
        ) : null}
      </InfoPanel>
      </SettingsSection>

      <SettingsSection id="app" label="App info" iconKey="settings.app">
      <InfoPanel iconKey="settings.app" title="App information">
        <InfoRow label="Build" value={getBuildClassification(config.buildProfile)} />
        <InfoRow label="Connection" value={config.isUsable ? config.isProduction ? 'Live service ready' : 'Test service ready' : 'Connection needs attention'} />
        <InfoRow label="Version" value={`${appVersion} (${buildNumber})`} />
        {lastUpdatedAt ? <InfoRow label="Last refreshed" value={formatDateTime(lastUpdatedAt)} /> : null}
        <Text style={styles.helperText}>
          {config.isProduction
            ? 'Connected to Football Player.'
            : 'This test build cannot connect to the live Football Player service.'}
        </Text>
      </InfoPanel>
      </SettingsSection>

      <SettingsSection id="hidden" label="Hidden items" iconKey="settings.hidden">
      <InfoPanel iconKey="settings.hidden" title="Hidden items">
        <InfoRow label="Removed from lists" value={String(hiddenItemCount || 0)} />
        <Text style={styles.helperText}>Removing an item hides it on this device. Club records and audit history are not deleted.</Text>
        <PrimaryAction disabled={!hiddenItemCount} label="Restore hidden items" onPress={onRestoreDismissedItems} secondary />
      </InfoPanel>
      </SettingsSection>

      <SettingsSection id="sync" label="Offline & sync" iconKey="settings.sync">
      <InfoPanel iconKey="settings.sync" title="Offline and sync">
        <InfoRow label="Connection" value={isOffline ? 'Offline' : 'Online'} />
        <InfoRow label="Saved information" value={cacheState.source === 'cache' ? cacheState.stale ? 'Saved, may be out of date' : 'Saved on this device' : 'Up to date'} />
        <InfoRow label="Actions waiting" value={String(syncSummary.waiting)} />
        <InfoRow label="Needs attention" value={String(syncSummary.needsAttention)} />
        <Text style={styles.helperText}>{isAdultPlayer ? 'Connect to view current Player information and save responses. Player actions are sent directly to your club.' : 'Saved family information and waiting actions are encrypted on this device and removed when you sign out.'}</Text>
        {!isOffline && (syncSummary.waiting > 0 || syncSummary.needsAttention > 0) ? (
          <PrimaryAction label="Retry sync" loading={isSyncing} onPress={onRetrySync} secondary />
        ) : null}
      </InfoPanel>
      </SettingsSection>

      {!isAdultPlayer ? <SettingsSection id="calendar-sync" label="Calendar sync" iconKey="action.calendar">
        <Text accessibilityRole="header" style={styles.cardTitle}>Calendar sync</Text>
        <Text style={styles.helperText}>Accepted events for {selectedLink?.playerName || 'the selected player'}, updated in your calendar.</Text>
        <View style={styles.calendarActions}>
          {Platform.OS === 'ios' ? <PrimaryAction iconKey="action.calendar" disabled={calendarBusy || isOffline || !selectedLink?.id} label="Connect Apple Calendar" onPress={() => { void showPhoneCalendarLink(true) }} secondary /> : null}
          <PrimaryAction iconKey="link" disabled={calendarBusy || isOffline || !selectedLink?.id} label={calendarLinkVisible && calendarFeedUrl ? 'Hide secure calendar link' : 'Show secure calendar link'} onPress={() => { if (calendarLinkVisible) { setVisibleCalendarLink(null); setCalendarNotice('') } else { void showPhoneCalendarLink() } }} secondary />
          {calendarLinkVisible && calendarFeedUrl ? <Text selectable accessibilityLabel="Private calendar link" style={styles.bodyText}>{calendarFeedUrl}</Text> : null}
          {calendarFeedUrl ? <PrimaryAction iconKey="fan.share" disabled={calendarBusy} label="Share calendar link" onPress={() => { void Share.share({ message: calendarFeedUrl, url: calendarFeedUrl }).catch((error) => setCalendarError(error.message)) }} secondary /> : null}
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: calendarHelpExpanded }} onPress={() => setCalendarHelpExpanded((value) => !value)} style={styles.calendarDisclosure}><ParentIcon iconKey="help-outline" color={palette.accentText} size={23} /><Text style={styles.calendarActionText}>How to add your calendar</Text><ParentIcon iconKey={calendarHelpExpanded ? 'keyboard-arrow-up' : 'keyboard-arrow-down'} color={palette.accentText} size={22} /></Pressable>
          {calendarHelpExpanded ? <View style={styles.infoStack}><Text style={styles.helperText}>{Platform.OS === 'ios' ? 'In iPhone Calendar, choose Calendars, Add Calendar, then Add Subscription Calendar and paste the link.' : 'In Google Calendar on a computer, choose Other calendars, then From URL. The added calendar can then sync to your phone.'}</Text><Text style={styles.helperText}>Only accepted events appear in the rolling 90 day view. Unanswered, declined and cancelled events stay out. Your calendar app controls when updates appear. Keep the link private.</Text><Text style={styles.helperText}>Use the linked calendar for updates to times and cancellations. Events added individually to your own calendar are separate copies. Remove any old copies there if a match changes or is cancelled.</Text><Text style={styles.helperText}>To remove the calendar from your phone, remove it in your calendar app.</Text></View> : null}
          {calendarFeedUrl ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: calendarManageExpanded }} onPress={() => setCalendarManageExpanded((value) => !value)} style={styles.calendarDisclosure}><ParentIcon iconKey="settings" color={palette.accentText} size={23} /><Text style={styles.calendarActionText}>Manage calendar link</Text><ParentIcon iconKey={calendarManageExpanded ? 'keyboard-arrow-up' : 'keyboard-arrow-down'} color={palette.accentText} size={22} /></Pressable> : null}
          {calendarFeedUrl && calendarManageExpanded ? <View style={styles.infoStack}><Text style={styles.helperText}>Replacing or revoking this link stops the previous link working.</Text><PrimaryAction iconKey="refresh" disabled={calendarBusy || isOffline} label="Replace calendar link" onPress={() => Alert.alert('Replace calendar link?', 'The previous link will stop working. Add the new link in your calendar app.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Replace link', onPress: () => { void changeCalendarSubscription('generate') } }])} secondary /><PrimaryAction iconKey="link-off" disabled={calendarBusy || isOffline} label="Revoke calendar link" onPress={() => Alert.alert('Revoke calendar link?', 'This stops calendar updates through the current link.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Revoke link', style: 'destructive', onPress: () => { void changeCalendarSubscription('revoke') } }])} secondary /></View> : null}
        </View>
        {calendarNotice ? <Text accessibilityLiveRegion="polite" style={styles.helperText}>{calendarNotice}</Text> : null}
        {calendarError ? <Text accessibilityLiveRegion="polite" style={styles.errorText}>{calendarError}</Text> : null}
      </SettingsSection> : null}

      </IconSettings>
    </View>
  )
}

function ScreenIntro({ copy, title }) {
  const { styles } = useParentTheme()
  return (
    <View style={styles.screenIntro}>
      <Text accessibilityRole="header" style={styles.screenTitle}>{title}</Text>
      {copy ? <Text style={styles.screenCopy}>{copy}</Text> : null}
    </View>
  )
}

function SectionHeading({ copy, title }) {
  const { styles } = useParentTheme()
  return (
    <View style={styles.sectionHeading}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      {copy ? <Text style={styles.sectionCopy}>{copy}</Text> : null}
    </View>
  )
}

function SummaryButton({ accessibilityLabel, count = null, disabled = false, iconKey, label, onPress }) {
  const { palette, styles } = useParentTheme()
  const { width } = useWindowDimensions()
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel || (count === null ? label : `${count} ${label}`)}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.summaryCard, label === 'Notifications' && { flex: 1.3 }, disabled && styles.disabled, pressed && styles.pressed]}
    >
      <View style={styles.summaryIconWrap}>
      <ParentIcon color={palette.accentText} iconKey={iconKey} size={28} />
        {count !== null ? <Text style={[styles.summaryCount, count > 0 && styles.unreadCount]}>{count}</Text> : null}
      </View>
      <Text adjustsFontSizeToFit minimumFontScale={0.85} numberOfLines={1} style={[styles.summaryLabel, width < 360 && { fontSize: 9 }]}>{label}</Text>
    </Pressable>
  )
}

function InfoPanel({ children, iconKey, onLayout, title }) {
  const { palette, styles } = useParentTheme()
  return (
    <View onLayout={onLayout} style={[styles.card, styles.listSurface]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>{iconKey ? <ParentIcon iconKey={iconKey} color={palette.accentText} size={26} /> : null}<Text accessibilityRole="header" style={[styles.cardTitle, { flex: 1 }]}>{title}</Text></View>
      <View style={styles.infoStack}>{children}</View>
    </View>
  )
}

function InfoRow({ label, value }) {
  const { styles } = useParentTheme()
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text selectable style={styles.infoValue}>{value}</Text>
    </View>
  )
}

function Badge({ label, tone = 'neutral' }) {
  const { styles } = useParentTheme()
  return (
    <View style={[styles.badge, tone === 'accent' && styles.badgeAccent, tone === 'danger' && styles.badgeDanger]}>
      <Text style={[styles.badgeText, tone === 'accent' && styles.badgeTextAccent, tone === 'danger' && styles.badgeTextDanger]}>{label}</Text>
    </View>
  )
}

function Notice({ message, tone = 'success' }) {
  const routine = tone === 'success' || /saved on this phone|syncing in the background|waiting to sync/i.test(message)
  return <MobileFailureNotice message={routine ? '' : message} />
}

function ResourceError({ onRetry, resource, title }) {
  return <MobileFailureNotice title={title} message={resource.error || ''} onRetry={onRetry} />
}

function EmptyPanel({ message, title }) {
  const { styles } = useParentTheme()
  return (
    <View style={styles.emptyPanel}>
      <Text accessibilityRole="header" style={styles.cardTitle}>{title}</Text>
      <Text style={styles.bodyText}>{message}</Text>
    </View>
  )
}

function LoadingPanel({ message }) {
  return <MobileLoadingStatus message={message} />
}

function LoadingLine({ label }) {
  return <MobileLoadingStatus message={label} />
}

function PrimaryAction({ disabled = false, iconKey, label, loading = false, onPress, scorerGuide = false, secondary = false }) {
  const { palette, styles } = useParentTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryAction,
        secondary && styles.secondaryAction,
        iconKey && { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0, flexDirection: 'row', justifyContent: 'flex-start', gap: 10, minHeight: 44, paddingHorizontal: 0, paddingVertical: 8 },
        (disabled || loading) && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      {loading ? <BrandLoader accessible={false} /> : null}
      {iconKey ? <ParentIcon iconKey={iconKey} color={palette.accentText} size={23} /> : null}<Text style={[styles.primaryActionText, secondary && styles.secondaryActionText, iconKey && { flex: 1, textAlign: 'left', fontSize: 14 }]}>{label}</Text>
      {scorerGuide && !disabled && !loading ? <ScorerGuidePulse color={palette.accentForeground} rounded /> : null}
    </Pressable>
  )
}

function BackButton({ featured = false, label, onPress }) {
  const { palette, styles } = useParentTheme()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.backButton, featured && styles.featuredBackButton, pressed && styles.pressed]}>
      {featured ? <ParentIcon color={palette.accentText} iconKey="action.back" size={18} /> : null}
      <Text style={styles.backButtonText}>{label}</Text>
    </Pressable>
  )
}

function AppContent() {
  const fanLink = useFanAppLink()
  const [fanSignInRoute, setFanSignInRoute] = useState(null)
  const signingInForFan = fanLink.route != null && fanSignInRoute === fanLink.route
  const fanNotification = Notifications.useLastNotificationResponse()
  const [dismissedFanNotification, setDismissedFanNotification] = useState('')
  const wasPlayerNotificationHandled = useCallback(async (userId, responseId) => {
    try {
      const stored = JSON.parse(await AsyncStorage.getItem(`${PARENT_NOTIFICATION_RESPONSE_HISTORY_PREFIX}.${userId}`) || '[]')
      return Array.isArray(stored) && stored.includes(responseId)
    } catch { return false }
  }, [])
  const rejectPlayerNotification = useCallback(async responseId => {
    const latest = await Notifications.getLastNotificationResponseAsync().catch(() => null)
    if (latest?.notification?.request?.identifier === responseId) await Notifications.clearLastNotificationResponseAsync().catch(() => {})
  }, [])
  const fanNotificationId = fanNotification?.notification?.request?.identifier || ''
  const showFanNotification = fanNotification?.notification?.request?.content?.data?.route === 'fans' && fanNotificationId !== dismissedFanNotification
  const {
    authError,
    isProfileLoading,
    user,
    isLocked,
    resetLocalAppData,
    retryStartup,
    session,
    signOut,
    startupDiagnosticCode,
    startupState,
    unlockWithBiometrics,
  } = useMobileAuth()

  if ([MOBILE_STARTUP_STATES.BOOTING, MOBILE_STARTUP_STATES.RESTORING_SESSION].includes(startupState)) {
    return <LoadingScreen message="Loading your club..." />
  }
  if (startupState === MOBILE_STARTUP_STATES.RECOVERABLE_ERROR) {
    return (
      <StartupRecoveryScreen
        diagnosticCode={startupDiagnosticCode}
        message={authError}
        onReset={resetLocalAppData}
        onRetry={retryStartup}
      />
    )
  }
  if (!session?.user) {
    if (fanLink.route?.kind === 'invite' && !signingInForFan) return <FanInvitationScreen token={fanLink.route.token} session={session} onSignIn={() => setFanSignInRoute(fanLink.route)} onClose={fanLink.close} onAccepted={fanLink.accepted} />
    if (fanLink.route?.kind === 'invite') return <View style={{ flex: 1 }}><Pressable accessibilityRole="button" accessibilityLabel="Back to Fan invitation" onPress={() => setFanSignInRoute(null)} style={{ minHeight: 48, padding: 14, backgroundColor: PARENT_FAN_SIGN_IN_COLOURS.background }}><Text style={{ color: PARENT_FAN_SIGN_IN_COLOURS.text, fontWeight: '700' }}>Back to Fan invitation</Text></Pressable><LoginScreen /></View>
    return <LoginScreen />
  }
  if (isLocked) {
    return (
      <LockedScreen
        errorMessage={authError}
        logoSource={require('./assets/football-player-logo.png')}
        onUnlock={unlockWithBiometrics}
      />
    )
  }
  if (!fanLink.ready) return <LoadingScreen message="Checking app invitation..." />
  if (fanLink.route?.kind === 'invite') return <FanInvitationScreen key={`${session.user.id}:${fanLink.route.token}`} token={fanLink.route.token} session={session} onSignIn={() => setFanSignInRoute(fanLink.route)} onClose={fanLink.close} onAccepted={fanLink.accepted} />
  if (fanLink.route?.kind === 'fans') return <FansScreen PlayerHomeComponent={PlayerHome} onBack={fanLink.close} />
  if (showFanNotification) return <FansScreen PlayerHomeComponent={PlayerHome} onBack={() => setDismissedFanNotification(fanNotificationId)} />
  const content = (
    <AdultPlayerEntry key={session.user.id} notificationResponse={fanNotification} wasPlayerNotificationHandled={wasPlayerNotificationHandled} onRejectPlayerNotification={rejectPlayerNotification} userId={session.user.id} links={user?.id === session.user.id ? user.parentPortalLinks || [] : []} parentProfilePending={user?.id !== session.user.id && isProfileLoading}
      onSignOut={signOut}
      renderPlayer={({ link, openOtherAccount }) => <ParentHome key={`player:${link.id}`} adultLink={link} openOtherAccount={openOtherAccount} />}
      renderParent={({ openPlayer, playerAccess }) => <ParentHome openPlayer={openPlayer} playerAccess={playerAccess} />}
      renderFan={(openPlayer) => <FansScreen PlayerHomeComponent={PlayerHome} onBack={openPlayer} backLabel="Open Player account" />} />
  )
  if (!config.isProduction) return content
  return <ParentTeamInvitations key={session.user.id} response={fanNotification} onHandled={rejectPlayerNotification}
    hasParent={user?.id === session.user.id && user.parentPortalLinks?.some(link => link.linkType === 'parent')}>
    {content}
  </ParentTeamInvitations>
}

function StartupRecoveryScreen({ diagnosticCode, message, onReset, onRetry, showReset = true }) {
  const version = Constants.expoConfig?.version || Application.nativeApplicationVersion || 'unknown'
  const buildNumber = Application.nativeBuildVersion || 'unknown'
  return (
    <SafeAreaView style={styles.startupRecovery}>
      <View accessibilityLiveRegion="assertive" style={styles.startupRecoveryCard}>
        <Text style={styles.startupRecoveryKicker}>Your club</Text>
        <Text style={styles.startupRecoveryTitle}>Something went wrong</Text>
        <Text style={styles.bodyText}>{message || 'The app could not finish starting safely.'}</Text>
        <Text style={styles.startupDiagnostic}>Code {diagnosticCode || 'PARENT_STARTUP_FAILED'} | Version {version} ({buildNumber})</Text>
        <PrimaryAction label="Try again" onPress={onRetry} />
        {showReset ? <PrimaryAction label="Reset local app data" onPress={onReset} secondary /> : null}
        {showReset ? <Text style={styles.helperText}>This reset affects only saved information on this device. It does not change Football Player records.</Text> : null}
      </View>
    </SafeAreaView>
  )
}

class ParentRootErrorBoundary extends Component {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error) {
    console.error('Parent root render failed.', error?.name || 'unknown')
  }

  render() {
    if (this.state.hasError) {
      return (
        <StartupRecoveryScreen
          diagnosticCode="PARENT_ROOT_RENDER_FAILED"
          message="The app could not display its first screen safely."
          onReset={() => this.setState({ hasError: false })}
          onRetry={() => this.setState({ hasError: false })}
          showReset={false}
        />
      )
    }
    return this.props.children
  }
}

async function clearParentNotificationsBeforeSignOut({ accessToken, apiBaseUrl }) {
  await Promise.allSettled([
    clearFanNotificationDevice(),
    unbindParentNotifications({ accessToken, apiBaseUrl }),
  ])
}

export default function App() {
  const mobileUpdate = useMobileAutomaticUpdates()
  return (
    <SafeAreaProvider>
      <ParentRootErrorBoundary>
        <AuthProvider
          appRole="parent"
          offlineProfileStore={parentOfflineProfileStore}
          prepareStartup={prepareParentMobileStartup}
          onBeforeSignOut={clearParentNotificationsBeforeSignOut}
        >
          <FeedbackReplyInbox appRole="parent"><AppContent /></FeedbackReplyInbox>
        </AuthProvider>
      </ParentRootErrorBoundary>
      <MobileUpdateNotice compact update={mobileUpdate} />
    </SafeAreaProvider>
  )
}

function createParentAppPalette(tokens) {
  return {
    accent: tokens.buttonPrimary,
    accentMuted: tokens.accentMuted,
    accentText: tokens.accentText,
    background: tokens.portalBackground,
    border: tokens.border,
    borderStrong: tokens.borderStrong,
    card: tokens.surface,
    cardRaised: tokens.surfaceRaised,
    danger: tokens.danger,
    dangerBackground: tokens.dangerSurface,
    ink: tokens.accentForeground,
    notificationFill: tokens.notificationFill,
    notificationForeground: tokens.notificationForeground,
    selectedSurface: tokens.selectedSurface,
    success: tokens.success,
    successBackground: tokens.successSurface,
    text: tokens.textPrimary,
    textMuted: tokens.textSecondary,
    warning: tokens.warning,
    warningBackground: tokens.warningSurface,
  }
}

function createParentAppStyles(tokens) {
  const palette = createParentAppPalette(tokens)
  const surface = { backgroundColor: palette.card, borderColor: palette.border, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 15, shadowColor: palette.accentText, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.1, shadowRadius: 7, elevation: 2 }
  return StyleSheet.create({
  featuredBackButton: { alignItems: 'center', backgroundColor: palette.selectedSurface, borderRadius: 22, flexDirection: 'row', gap: 7, minHeight: 44, paddingHorizontal: 12 },

  playerIcon: { alignItems: 'center', backgroundColor: palette.accent, borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  profileCard: { ...surface, gap: 8, padding: 13 },
  profileHeading: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  profileIcon: { alignItems: 'center', backgroundColor: palette.selectedSurface, borderRadius: 12, height: 42, justifyContent: 'center', width: 42 },
  profileLabel: { color: palette.accentText, fontSize: 15, fontWeight: '800' },
  backButton: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 48, paddingHorizontal: 4 },
  backButtonText: { color: palette.accentText, fontSize: 15, fontWeight: '800' },
  badge: { alignSelf: 'flex-start', backgroundColor: palette.cardRaised, borderColor: palette.borderStrong, borderRadius: 999, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 5 },
  badgeAccent: { backgroundColor: palette.accent, borderColor: palette.accentText },
  badgeDanger: { backgroundColor: palette.dangerBackground, borderColor: palette.danger },
  badgeText: { color: palette.textMuted, fontSize: 11, fontWeight: '900' },
  badgeTextAccent: { color: palette.ink },
  badgeTextDanger: { color: palette.danger },
  bodyText: { color: palette.textMuted, fontSize: 15, lineHeight: 22 },
  brandCopy: { flex: 1, minWidth: 0 },
  brandMeta: { color: palette.textMuted, fontSize: 12, fontWeight: '700', marginTop: 2 },
  brandName: { color: palette.text, fontSize: 17, fontWeight: '900' },
  brandRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  card: { backgroundColor: 'transparent', borderBottomColor: palette.border, borderBottomWidth: 1, gap: 8, paddingHorizontal: 0, paddingVertical: 11 },
  cardDate: { color: palette.textMuted, flexShrink: 1, fontSize: 12, fontWeight: '700', marginLeft: 'auto', textAlign: 'right' },
  cardFooter: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', marginTop: 4 },
  cardLink: { color: palette.accentText, fontSize: 13, fontWeight: '900' },
  cardMeta: { color: palette.textMuted, fontSize: 14, fontWeight: '700', lineHeight: 20 },
  cardProminent: { borderColor: palette.accentMuted },
  cardTitle: { color: palette.text, flexShrink: 1, fontSize: 18, fontWeight: '900', lineHeight: 23 },
  cardTopRow: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
  homeCard: { ...surface, gap: 6, paddingHorizontal: 11, paddingVertical: 10 },
  homeShootoutTopRow: { flexWrap: 'wrap', columnGap: 6, rowGap: 4 },
  homeShootoutScoreColumn: { alignItems: 'flex-end', flexShrink: 0, maxWidth: '36%', gap: 2 },
  homeShootoutScore: { color: palette.accentText, fontSize: 13, fontWeight: '700', textAlign: 'right' },
  homeItemIcon: { alignItems: 'center', backgroundColor: palette.selectedSurface, borderRadius: 12, height: 42, justifyContent: 'center', width: 42 },
  trainingItemIcon: { backgroundColor: palette.successBackground },
  listSurface: { ...surface, paddingHorizontal: 12, paddingVertical: 11 },
  locationLine: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  leagueRow: { ...surface, minHeight: 62, padding: 10 },
  eventLabel: { fontSize: 11, fontWeight: '800' },
  homeCardTitleRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  homeInlineAction: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 6, justifyContent: 'center', minHeight: 44, minWidth: 44 },
  homeInlineActionText: { color: palette.text, fontSize: 12, fontWeight: '900' },
  notificationContent: { flex: 1, gap: 8 },
  notificationIcon: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  notificationRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 12 },
  childButton: { ...surface, alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between', marginTop: 8, minHeight: 60, paddingHorizontal: 11, paddingVertical: 7 },
  childButtonAction: { backgroundColor: palette.selectedSurface, borderRadius: 20, color: palette.accentText, fontSize: 13, fontWeight: '900', overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 6 },
  childButtonCopy: { flex: 1, minWidth: 0 },
  childButtonEyebrow: { color: palette.textMuted, fontSize: 10, fontWeight: '900', textTransform: 'uppercase' },
  childButtonName: { color: palette.text, fontSize: 15, fontWeight: '900', marginTop: 2 },
  childButtonTeam: { color: palette.textMuted, fontSize: 12, fontWeight: '700', marginTop: 1 },
  childOption: { ...surface, justifyContent: 'center', minHeight: 58, minWidth: 160, paddingHorizontal: 10, paddingVertical: 9 },
  childOptionActive: { borderBottomColor: palette.accentText, borderBottomWidth: 2 },
  childOptionName: { color: palette.text, fontSize: 14, fontWeight: '900' },
  childOptionNameActive: { color: palette.accentText },
  childOptions: { gap: 8, paddingTop: 8 },
  childOptionTeam: { color: palette.textMuted, fontSize: 12, fontWeight: '700', marginTop: 3 },
  childOptionTeamActive: { color: palette.accentText },
  chatRouteContent: { flex: 1, gap: 10, paddingHorizontal: 16, paddingTop: 12 },
  compactCopy: { flex: 1, gap: 3, minWidth: 0 },
  calendarActions: { borderTopColor: palette.border, borderTopWidth: 1, gap: 4, paddingTop: 4 },
  calendarDisclosure: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 44, paddingVertical: 8 },
  calendarActionText: { color: palette.accentText, flex: 1, fontSize: 14, fontWeight: '800' },
  compactRow: { alignItems: 'center', flexDirection: 'row', gap: 11, minHeight: 58 },
  contentColumn: { alignSelf: 'center', maxWidth: 680, width: '100%' },
  detailScore: { color: palette.accentText, fontSize: 40, fontWeight: '900', letterSpacing: -1 },
  detailTitle: { color: palette.text, fontSize: 28, fontWeight: '900', letterSpacing: -0.5, lineHeight: 34 },
  disabled: { opacity: 0.45 },
  emptyPanel: { ...surface, gap: 8, padding: 14 },
  errorPanel: { backgroundColor: palette.dangerBackground, borderColor: palette.danger, borderRadius: 16, borderWidth: 1, gap: 6, padding: 14 },
  errorTitle: { color: palette.danger, fontSize: 15, fontWeight: '900' },
  eyebrow: { color: palette.accentText, fontSize: 12, fontWeight: '900', letterSpacing: 0.8, textTransform: 'uppercase' },
  header: { backgroundColor: palette.background, paddingBottom: 10, paddingHorizontal: 14, paddingTop: 8 },
  headerLight: { backgroundColor: palette.background, borderBottomColor: palette.border },
  headerLogo: { height: 42, width: 42 },
  helperText: { color: palette.textMuted, fontSize: 12, fontWeight: '700', lineHeight: 18 },
  heroCard: { borderBottomColor: palette.borderStrong, borderBottomWidth: 1, gap: 10, paddingHorizontal: 0, paddingVertical: 16 },
  heroTitle: { color: palette.text, fontSize: 34, fontWeight: '900', letterSpacing: -1, lineHeight: 39 },
  identityRow: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  identityValue: { color: palette.text, flex: 1, fontSize: 14, fontWeight: '800' },
  infoLabel: { color: palette.textMuted, fontSize: 13, fontWeight: '700' },
  infoRow: { alignItems: 'flex-start', borderTopColor: palette.border, borderTopWidth: 1, flexDirection: 'row', gap: 12, justifyContent: 'space-between', paddingTop: 11 },
  infoStack: { gap: 11 },
  infoValue: { color: palette.text, flex: 1, fontSize: 14, fontWeight: '800', textAlign: 'right' },
  keyboardShell: { flex: 1 },
  legalText: { color: palette.textMuted, fontSize: 12, fontWeight: '700', paddingBottom: 8, textAlign: 'center' },
  linkSummary: { gap: 8 },
  loadingLine: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  loadingPanel: { alignItems: 'center', borderBottomColor: palette.border, borderBottomWidth: 1, flexDirection: 'row', gap: 12, minHeight: 76, paddingHorizontal: 0, paddingVertical: 16 },
  messageBody: { color: palette.text, fontSize: 16, lineHeight: 25 },
  notice: { backgroundColor: palette.successBackground, borderColor: palette.accentMuted, borderRadius: 16, borderWidth: 1, gap: 8, padding: 14 },
  noticeDismiss: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 40 },
  noticeDismissText: { color: palette.accentText, fontSize: 13, fontWeight: '900' },
  noticeError: { backgroundColor: palette.dangerBackground, borderColor: palette.danger },
  noticeText: { color: palette.text, fontSize: 14, fontWeight: '800', lineHeight: 20 },
  noticeWarning: { backgroundColor: palette.warningBackground, borderColor: palette.warning },
  notificationChoice: { alignItems: 'center', borderBottomColor: palette.border, borderBottomWidth: 1, flex: 1, gap: 5, minHeight: 72, minWidth: 138, paddingHorizontal: 4, paddingVertical: 10 },
  notificationChoiceSelected: { borderBottomColor: palette.accentText, borderBottomWidth: 2 },
  notificationChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  notificationChoiceTitle: { color: palette.text, fontSize: 15, fontWeight: '900', textAlign: 'center' },
  notificationChoiceTitleSelected: { color: palette.accentText },
  notificationStatusButton: { alignItems: 'center', backgroundColor: palette.selectedSurface, borderRadius: 13, height: 44, justifyContent: 'center', width: 44 },
  notificationTestActions: { gap: 9 },
  optionButton: { alignItems: 'center', borderBottomColor: palette.border, borderBottomWidth: 1, flexDirection: 'row', gap: 12, minHeight: 52, paddingHorizontal: 2, paddingVertical: 10 },
  optionButtonDisabled: { opacity: 0.55 },
  optionButtonSelected: { borderBottomColor: palette.accentText, borderBottomWidth: 2 },
  optionLabel: { color: palette.text, flex: 1, fontSize: 15, fontWeight: '800' },
  optionLabelSelected: { color: palette.accentText },
  optionStack: { gap: 8 },
  pressed: { opacity: 0.78 },
  primaryAction: { alignItems: 'center', backgroundColor: palette.accent, borderColor: palette.accentText, borderRadius: 14, borderWidth: 1, justifyContent: 'center', minHeight: 52, paddingHorizontal: 16, paddingVertical: 13 },
  primaryActionText: { color: palette.ink, fontSize: 15, fontWeight: '900' },
  radio: { borderColor: palette.borderStrong, borderRadius: 999, borderWidth: 2, height: 20, width: 20 },
  radioSelected: { backgroundColor: palette.accent, borderColor: palette.accentText, borderWidth: 5 },
  safeArea: { backgroundColor: palette.background, flex: 1 },
  safeAreaLight: { backgroundColor: palette.background },
  score: { color: palette.accentText, fontSize: 28, fontWeight: '900' },
  screenCopy: { color: palette.textMuted, fontSize: 15, lineHeight: 22 },
  screenIntro: { gap: 4 },
  screenStack: { gap: 14 },
  screenTitle: { color: palette.text, fontSize: 30, fontWeight: '900', letterSpacing: -0.5 },
  scrollContent: { paddingBottom: 24, paddingHorizontal: 16, paddingTop: 10 },
  secondaryAction: { backgroundColor: palette.card, borderColor: palette.borderStrong },
  secondaryActionText: { color: palette.text },
  sectionCopy: { color: palette.textMuted, fontSize: 13, lineHeight: 19 },
  sectionHeading: { gap: 2, marginTop: 4 },
  sectionStack: { gap: 10 },
  sectionTitle: { color: palette.text, fontSize: 21, fontWeight: '900' },
  startupDiagnostic: { color: palette.textMuted, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 12 },
  startupRecovery: { alignItems: 'center', backgroundColor: palette.background, flex: 1, justifyContent: 'center', padding: 20 },
  startupRecoveryCard: { backgroundColor: palette.card, borderColor: palette.border, borderRadius: 20, borderWidth: 1, gap: 14, maxWidth: 520, padding: 22, width: '100%' },
  startupRecoveryKicker: { color: palette.accentText, fontSize: 13, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase' },
  startupRecoveryTitle: { color: palette.text, fontSize: 28, fontWeight: '900' },
  settingCopy: { flex: 1, gap: 6 },
  settingRow: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  settingsInput: { backgroundColor: palette.background, borderColor: palette.borderStrong, borderRadius: 12, borderWidth: 1, color: palette.text, fontSize: 16, minHeight: 50, paddingHorizontal: 14, paddingVertical: 11 },
  summaryCard: { alignItems: 'center', flex: 1, gap: 4, justifyContent: 'center', minHeight: 76, minWidth: 0, paddingHorizontal: 2, paddingVertical: 7 },
  summaryCount: { backgroundColor: palette.card, borderColor: palette.accentText, borderRadius: 999, borderWidth: 1, color: palette.accentText, fontSize: 9, fontWeight: '900', minWidth: 17, overflow: 'hidden', paddingHorizontal: 4, paddingVertical: 1, position: 'absolute', right: -8, textAlign: 'center', top: -5 },
  unreadCount: { backgroundColor: palette.notificationFill, borderColor: palette.notificationFill, color: palette.notificationForeground },
  childOptionNameRow: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  childUnreadDot: { backgroundColor: palette.notificationFill, borderRadius: 5, height: 10, width: 10 },
  summaryDetail: { color: palette.textMuted, fontSize: 12, lineHeight: 17 },
  summaryGrid: { ...surface, flexDirection: 'row', gap: 2, justifyContent: 'space-between', paddingHorizontal: 5, paddingVertical: 3 },
  summaryIconWrap: { alignItems: 'center', backgroundColor: palette.selectedSurface, borderRadius: 12, height: 37, justifyContent: 'center', position: 'relative', width: 47 },
  summaryLabel: { color: palette.text, fontSize: 10, fontWeight: '900', textAlign: 'center' },
  syncStatus: { alignItems: 'center', borderBottomColor: palette.borderStrong, borderBottomWidth: 1, flexDirection: 'row', gap: 10, marginBottom: 12, minHeight: 48, paddingHorizontal: 2, paddingVertical: 10 },
  syncStatusAction: { alignItems: 'center', borderColor: palette.warning, borderRadius: 10, borderWidth: 1, justifyContent: 'center', minHeight: 34, paddingHorizontal: 10 },
  syncStatusActionText: { color: palette.text, fontSize: 12, fontWeight: '900' },
  syncStatusText: { color: palette.text, flex: 1, fontSize: 13, fontWeight: '800', lineHeight: 18 },
  syncStatusWarning: { backgroundColor: palette.warningBackground, borderColor: palette.warning },
  tabBar: { ...surface, alignSelf: 'center', borderRadius: 16, flexDirection: 'row', gap: 2, maxWidth: 680, marginBottom: 8, padding: 5, width: '96%' },
  tabBarLight: { backgroundColor: palette.card, borderTopColor: palette.border },
  tabButton: { alignItems: 'center', borderRadius: 12, flex: 1, gap: 3, justifyContent: 'center', minHeight: 52, minWidth: 0, paddingHorizontal: 2, paddingVertical: 7 },
  tabButtonActive: { backgroundColor: palette.selectedSurface },
  tabButtonActiveLight: { backgroundColor: palette.selectedSurface },
  tabCount: { backgroundColor: palette.accent, borderRadius: 999, color: palette.ink, fontSize: 10, fontWeight: '900', minWidth: 19, overflow: 'hidden', paddingHorizontal: 5, paddingVertical: 2, textAlign: 'center' },
  tabCountActive: { backgroundColor: palette.accent, color: palette.ink },
  tabLabel: { color: palette.textMuted, fontSize: 11, fontWeight: '800', textAlign: 'center', width: '100%' },
  tabLabelActive: { color: palette.accentText },
  surfaceLight: { backgroundColor: palette.card, borderColor: palette.border },
  textLight: { color: palette.text },
  textMutedLight: { color: palette.textMuted },
  unreadCard: { borderColor: palette.accentMuted },
  })
}

const styles = createParentAppStyles(DEFAULT_PARENT_MOBILE_THEME.tokens)
