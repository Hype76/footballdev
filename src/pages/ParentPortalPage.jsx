import { expandInvitedParentCalendarSeries } from '../lib/parent-cancelled-series.js'
import { VenueDirectionsLinks } from '../components/club-settings/VenueDirectionsLinks.jsx'
import { FanIcon } from '../components/parent-portal/FanIcon.jsx'
import { ClubKitDisplay } from '../components/club-settings/ClubKitDisplay.jsx'
import { getResourceDisplayTitle, sortResourcesNewestFirst } from '../lib/resource-date-presentation.js'
import { formatUkDateTime } from '../lib/date-format.js'
import { PasswordInput } from '../components/ui/PasswordInput.jsx'
import { ParentAppPrompt } from '../components/parent-portal/ParentAppPrompt.jsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { PreviousGameCard, PreviousGameDetailModal } from '../components/match-day/PreviousGameCard.jsx'
import { MatchDayWakeLockControl } from '../components/match-day/MatchDayWakeLockControl.jsx'
import { FormationBoardPitch } from '../components/formation-board/FormationBoardPitch.jsx'
import { FormationPlayerMarkerVisual } from '../components/formation-board/FormationPlayerMarkerVisual.jsx'
import { DemoGameDayEntryCard } from '../components/match-day/DemoGameDayEntryCard.jsx'
import { StartMatchConfirmModal } from '../components/match-day/StartMatchConfirmModal.jsx'
import {
  ParentPortalRouteShell,
} from '../components/parent-portal/ParentPortalShell.jsx'
import { ParentDevelopmentPanel } from '../components/parent-portal/ParentDevelopmentPanel.jsx'
import { FootballCalendar } from '../components/sessions/FootballCalendar.jsx'
import { ConfirmModal } from '../components/ui/ConfirmModal.jsx'
import { NoticeBanner } from '../components/ui/NoticeBanner.jsx'
import { useToast } from '../components/ui/toast-context.js'
import { MatchDayPage } from './MatchDayPage.jsx'
import { buildMainAppUrl } from '../lib/app-origins.js'
import { useAuth } from '../lib/auth.js'
import { fanRequest } from '../lib/fans-client.js'
import { getOwnParentPortalFanLinks, revokeOwnParentPlayerAccess, updateParentPortalDisplayName } from '../lib/domain/parent-portal.js'
import { recordAnalyticsEvent } from '../lib/domain/platform-analytics.js'
import {
  getParentCommunicationPreference,
  getCurrentPushSubscription,
  getPushSupportState,
  sendMatchDayPushNotification,
  subscribeToParentPush,
  unsubscribeFromParentPush,
  updateParentCommunicationPreference,
} from '../lib/push-notifications.js'
import {
  addMatchDayGoalAsScorer,
  correctMatchDayGoalAsScorer,
  expressMatchDayScorerInterest,
  getParentCalendarVisualState,
  getParentInvitationResponseOptions,
  getParentInvitationStatus,
  getParentSquadDecisionStatus,
  getParentInvitationTypeLabel,
  getParentPortalInvitationState,
  getParentPortalDevelopmentHistory,
  getParentPortalMatchDays,
  getParentPortalMatchDayPlayers,
  getParentPortalPlayerResources,
  getParentPortalResourceAccessUrl,
  getParentPortalSharedCalendarEvents,
  groupParentInvitationsByEvent,
  isParentInvitationPending,
  PARENT_INVITATION_VIEWS,
  respondToParentPortalInvitation,
  requestPasswordReauthentication,
  recordParentScorerShootoutKick,
  setParentScorerMatchDayExtendedState,
  setParentScorerMatchDayTimerState,
  sortMatchDayPresentation,
  startParentScorerMatchDay,
  splitParentInvitationsForViews,
  updateMatchDayScoreAsScorer,
  updateSignedInPassword,
  voidParentScorerShootoutKick,
} from '../lib/supabase.js'
import { PASSWORD_MIN_LENGTH, PASSWORD_POLICY_SUMMARY } from '../lib/password-policy.js'
import { getStoredThemeMode, normalizeThemeMode, saveThemePreferences, THEME_CHANGED_EVENT } from '../lib/theme.js'
import { resolveParentPortalBranding } from '../lib/parent-portal-branding.js'
import { isParentSectionAllowed } from '../lib/parent-plan-access.js'
import { useMatchdayPolicy } from '../lib/use-matchday-policy.js'
import { getMatchDayDisplayName, getMatchDayDisplayParts, getMatchDayDisplayScore } from '../lib/matchday-display.js'
import { getMatchCalendarLocation, getMatchVenueDisplay } from '../lib/match-location.js'
import { sortParentResultsNewestFirst } from '../lib/parent-results-order.js'
import { formatMatchTimerClock, getMatchTimerMinute } from '../lib/matchday-timer.js'
import { getMatchDayLifecycleState, getParentScorerTimerActions } from '../lib/matchday-lifecycle.js'
import { useServerSyncedClock } from '../hooks/use-server-synced-clock.js'
import { useParentPortalNavigationState } from '../hooks/use-parent-portal-navigation-state.js'
import {
  getParentMatchDayErrorMessage,
  parentMatchDayActionErrorTitle,
  parentMatchDayLoadErrorMessage,
  parentMatchDayLoadErrorTitle,
} from '../lib/parent-matchday-errors.js'
import {
  formatFixtureDateTime,
  getFixtureKickoffLabel,
  isFixtureKickoffTimeTbc,
} from '../lib/calendar-datetime-integrity.js'
import { getMatchDaySquadDecisionLabel } from '../lib/matchday-squad-selection.js'
import { getMatchDayShirtChoiceLabel } from '../lib/matchday-model.js'
import {
  getMatchDayPhaseLabel,
  MATCH_DAY_SHOOTOUT_NO_GOAL_OUTCOME,
} from '../lib/matchday-extended-ops.js'

const EMPTY_GOAL_FORM = {
  teamSide: 'club',
  minute: '',
  scorerName: '',
  scorerShirtNumber: '',
  assistName: '',
  assistShirtNumber: '',
  notes: '',
  isPenaltyGoal: false,
}
const EMPTY_GOAL_CORRECTION_FORM = {
  ...EMPTY_GOAL_FORM,
  reason: 'Corrected goal details',
}

const eyebrowClass = 'text-xs font-black uppercase tracking-[0.18em] text-[#047857]'
const bodyTextClass = 'text-sm font-semibold leading-6 text-[#4b5f55]'
const panelClass = 'rounded-lg border border-[#d7e5dc] bg-white p-4 shadow-sm shadow-[#047857]/10'
const softPanelClass = 'rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-4 shadow-sm shadow-[#047857]/10'
const primaryButtonClass = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-[#047857] px-5 py-3 text-sm font-black text-white transition hover:bg-[#065f46] disabled:cursor-not-allowed disabled:opacity-60'
const secondaryButtonClass = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-[#d7e5dc] bg-white px-5 py-3 text-sm font-black text-[#101828] transition hover:border-[#047857] hover:bg-[#ecfdf5] disabled:cursor-not-allowed disabled:opacity-60'
const fieldClass = 'min-h-10 w-full rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-2 text-sm font-semibold text-[#101828] outline-none transition focus:border-[#047857] focus:bg-white focus:ring-2 focus:ring-[#bbf7d0]'
const emptyClass = 'rounded-lg border border-[#d7e5dc] bg-white px-4 py-5 text-sm font-semibold text-[#4b5f55] shadow-sm shadow-[#047857]/10'
const noChildMessage = 'No player is linked to this parent account yet. Ask your club or team contact to send a parent invite to the email you use for this portal.'
const parentPortalSectionIds = new Set(['overview', 'calendar', 'invites', 'matches', 'results', 'development', 'resources', 'settings'])
const PARENT_DEMO_GAME_DAY_OPEN_KEY = 'footballplayer.online:parent-demo-game-day:open:v1'
const parentSettingsAreas = [
  { id: 'account', label: 'Account' },
  { id: 'security', label: 'Security' },
  { id: 'display', label: 'Display and alerts' },
]
const EXTENDED_MATCH_ACTIONS = new Set([
  'normal_time_complete',
  'start_extra_time',
  'extra_time_half_time',
  'start_extra_time_second_half',
  'complete_extra_time',
  'start_penalties',
])

function formatMatchDate(match) {
  return formatFixtureDateTime(match)
}

function formatPublishedDateTime(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'recently' : formatUkDateTime(date)
}

function formatParentEventDate(invite) {
  if (invite.kickoffTimeTbc && invite.eventDate) {
    return formatFixtureDateTime({
      kickoffTimeTbc: true,
      matchDate: invite.eventDate,
    })
  }

  const startsAt = invite.eventStart || invite.startsAt

  if (!startsAt) {
    return 'Date not set'
  }

  const date = new Date(startsAt)

  if (Number.isNaN(date.getTime())) {
    return startsAt
  }

  return date.toLocaleString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getCurrentMatchMinute(match, now = Date.now()) {
  return getMatchTimerMinute(match, now)
}

function getParentMatchEventTitle(event) {
  const eventLabels = {
    goal: 'Goal',
    yellow_card: 'Yellow card',
    red_card: 'Red card',
    substitution: 'Substitution',
    water_break: 'Hydration break',
  }
  const eventLabel = event.eventType === 'goal' && event.isPenaltyGoal === true
    ? 'Penalty'
    : eventLabels[event.eventType] || 'Match event'

  if (event.eventStatus === 'voided') {
    return `${eventLabel} voided, Score: ${event.homeScore} - ${event.awayScore}`
  }

  if (event.eventType === 'goal' && event.eventStatus === 'corrected') {
    return `${eventLabel} corrected, Score: ${event.homeScore} - ${event.awayScore}`
  }

  return `${eventLabel}, Score: ${event.homeScore} - ${event.awayScore}`
}

function getParentMatchEventDetail(event) {
  const detailParts = [
    event.minute !== null ? `Minute: ${event.minute}` : '',
    `Player: ${event.scorerInitials || event.scorerName || 'Score update'}${event.scorerShirtNumber ? ` #${event.scorerShirtNumber}` : ''}`,
    event.assistInitials || event.assistName
      ? `Assist: ${event.assistInitials || event.assistName}${event.assistShirtNumber ? ` #${event.assistShirtNumber}` : ''}`
      : '',
    event.eventStatus === 'voided' ? `Reason: ${event.correctionReason || 'Event voided'}` : '',
    event.eventStatus === 'corrected' ? `Correction: ${event.correctionReason || 'Goal details corrected'}` : '',
  ]

  return detailParts.filter(Boolean).join(', ')
}

function getGoalCorrectionFormFromEvent(event) {
  return {
    teamSide: event.teamSide || 'club',
    minute: event.minute ?? '',
    scorerName: event.scorerName || '',
    scorerShirtNumber: event.scorerShirtNumber || '',
    assistName: event.assistName || '',
    assistShirtNumber: event.assistShirtNumber || '',
    notes: event.notes || '',
    reason: event.correctionReason || 'Corrected goal details',
  }
}

function getValidatedGoalInput(form) {
  const normalizedTeamSide = String(form.teamSide || '').trim().toLowerCase()
  const trimmedMinute = String(form.minute ?? '').trim()

  if (!['club', 'opponent'].includes(normalizedTeamSide)) {
    throw new Error('Goal side must be club or opponent.')
  }

  if (trimmedMinute && (Number(trimmedMinute) < 0 || Number(trimmedMinute) > 130)) {
    throw new Error('Minute must be between 0 and 130.')
  }

  return {
    teamSide: normalizedTeamSide,
    scorerName: form.scorerName || '',
    scorerShirtNumber: form.scorerShirtNumber || '',
    assistName: form.assistName || '',
    assistShirtNumber: form.assistShirtNumber || '',
    minute: trimmedMinute,
    notes: form.notes || '',
  }
}

function getParentMatchActionModalCopy(action) {
  if (!action) {
    return {
      title: 'Confirm Match Day action',
      message: '',
      confirmLabel: 'Confirm',
      items: [],
    }
  }

  if (action.type === 'volunteer') {
    return {
      title: 'Volunteer as scorer',
      message: 'Send your interest to become the Match Day scorer for this game?',
      confirmLabel: 'Send interest',
      items: [getMatchDayDisplayName(action.match)],
    }
  }

  if (action.type === 'enableNotifications') {
    return {
      title: 'Enable Match Day notifications',
      message: 'Allow this device to receive Match Day updates for the selected player.',
      confirmLabel: 'Enable notifications',
      items: [],
    }
  }

  if (action.type === 'disableNotifications') {
    return {
      title: 'Disable Match Day notifications',
      message: 'This device will stop receiving Match Day updates for the selected player.',
      confirmLabel: 'Disable notifications',
      items: [],
    }
  }

  if (action.type === 'score') {
    const draft = action.draft || {}

    return {
      title: 'Save live score',
      message: 'Save this score for everyone following the match?',
      confirmLabel: 'Save score',
      items: [
        getMatchDayDisplayName(action.match),
        `Score: ${draft.homeScore || 0} - ${draft.awayScore || 0}`,
      ],
    }
  }

  if (action.type === 'timer') {
    const actionLabels = {
      start: 'Start match',
      pause: 'Pause match',
      hydration: 'Start hydration break',
      resume: action.match?.status === 'half_time' ? 'Start second half' : 'Resume match',
      half_time: 'Set half time',
      normal_time_complete: 'End normal time',
      start_extra_time: 'Start extra time',
      extra_time_half_time: 'Set extra time half time',
      start_extra_time_second_half: 'Start extra time second half',
      complete_extra_time: 'End extra time',
      start_penalties: 'Start penalty shootout',
      full_time: 'Set full time',
      conclude: 'Conclude match',
    }
    const label = actionLabels[action.timerAction] || 'Update match clock'

    return {
      title: label,
      message: `${label} through the shared Match Day clock?`,
      confirmLabel: label,
      items: [getMatchDayDisplayName(action.match)],
    }
  }

  if (action.type === 'addGoal') {
    return {
      title: 'Add goal',
      message: 'Add this goal to the live Match Day feed?',
      confirmLabel: 'Add goal',
      items: [getMatchDayDisplayName(action.match)],
    }
  }

  if (action.type === 'shootoutKick') {
    const kick = action.kick || {}
    const sideLabel = kick.teamSide === 'opponent' ? 'Opponent' : 'Our team'
    const outcomeLabel = kick.outcome === MATCH_DAY_SHOOTOUT_NO_GOAL_OUTCOME ? 'saved or off target' : 'scored'
    return {
      title: 'Record shootout kick',
      message: 'Record this kick in the separate penalty shootout score?',
      confirmLabel: 'Record kick',
      items: [getMatchDayDisplayName(action.match), `${sideLabel}: ${outcomeLabel}`],
    }
  }

  if (action.type === 'voidShootoutKick') {
    return {
      title: 'Undo latest shootout kick',
      message: 'Void the latest kick and recalculate the separate shootout score?',
      confirmLabel: 'Undo kick',
      items: [getMatchDayDisplayName(action.match)],
    }
  }

  if (action.type === 'correctGoal') {
    return {
      title: 'Edit goal',
      message: 'Update this goal and keep the score consistent.',
      confirmLabel: 'Save correction',
      items: [getParentMatchEventTitle(action.goalEvent)],
    }
  }

  return {
    title: 'Confirm Match Day action',
    message: '',
    confirmLabel: 'Confirm',
    items: [],
  }
}

function formatParentChildTeamLabel(link) {
  const childName = String(link?.playerName ?? '').trim() || 'Linked player'
  const teamName = String(link?.teamName ?? '').trim() || 'Team not available'
  return `${childName} - ${teamName}`
}

function isPreviousMatch(match) {
  if (match.status === 'full_time') {
    return true
  }

  if (!match.matchDate) {
    return false
  }

  return new Date(`${match.matchDate}T23:59:59`).getTime() < Date.now()
}

function getParentDisplayName(user) {
  const candidates = [
    user?.displayName,
    user?.parentName,
    user?.name,
    user?.fullName,
  ]

  const displayName = candidates
    .map((value) => String(value ?? '').trim())
    .find((value) => value && !value.includes('@'))

  return displayName || 'Parent or guardian'
}

function getParentEmail(user) {
  return String(user?.email ?? user?.authEmail ?? '').trim()
}

function normalizeContactEmail(value) {
  const email = String(value ?? '').trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : ''
}

function getArrayContactEmails(value) {
  return Array.isArray(value) ? value.map(normalizeContactEmail).filter(Boolean) : []
}

function getTeamAdminContactEmails(selectedLink) {
  const directEmails = [
    selectedLink?.teamAdminEmail,
    selectedLink?.teamAdminContactEmail,
    selectedLink?.teamAdminContact,
  ].map(normalizeContactEmail).filter(Boolean)
  const listEmails = [
    ...getArrayContactEmails(selectedLink?.teamAdminEmails),
    ...getArrayContactEmails(selectedLink?.teamAdminContactEmails),
    ...getArrayContactEmails(selectedLink?.teamAdminContacts),
  ]
  const objectEmails = Array.isArray(selectedLink?.teamAdmins)
    ? selectedLink.teamAdmins.map((admin) => normalizeContactEmail(admin?.email ?? admin?.contactEmail)).filter(Boolean)
    : []

  return [...new Set([...directEmails, ...listEmails, ...objectEmails])]
}

function getParentSettingsContact(selectedLink) {
  const teamAdminEmails = getTeamAdminContactEmails(selectedLink)

  if (teamAdminEmails.length > 0) {
    return {
      label: 'Team Admin',
      emails: teamAdminEmails,
      message: 'Please contact your Team Admin if these details need updating.',
    }
  }

  const clubAdminEmail = normalizeContactEmail(
    selectedLink?.clubAdminEmail ??
    selectedLink?.clubContactEmail ??
    selectedLink?.contactEmail,
  )

  if (clubAdminEmail) {
    return {
      label: 'Club Admin',
      emails: [clubAdminEmail],
      message: 'Please contact your Club Admin if these details need updating.',
    }
  }

  return {
    label: '',
    emails: [],
    message: 'Please contact your club directly.',
  }
}

function getParentEngagementSummary(matches = []) {
  const helperOffers = matches.filter((match) => match.status === 'scorer_request' || Boolean(match.scorerRequestMessage))
  const interestSent = matches.filter((match) => match.hasInterest)
  const selectedScorer = matches.filter((match) => match.isScorer)

  return {
    helperOffersReceived: helperOffers.length,
    helperOffersAnswered: interestSent.length,
    selectedScorerCount: selectedScorer.length,
  }
}

function getPlayerSortName(player) {
  return String(player.playerName ?? '').trim().toLowerCase()
}

function orderPlayersWithRecentScorers(players, match) {
  const recentScorerNames = new Map()

  ;(match.events ?? [])
    .filter((event) => event.eventType === 'goal')
    .forEach((event) => {
      const scorerName = String(event.scorerName ?? '').trim().toLowerCase()

      if (scorerName && !recentScorerNames.has(scorerName)) {
        recentScorerNames.set(scorerName, recentScorerNames.size)
      }
    })

  return [...players].sort((left, right) => {
    const leftRecentRank = recentScorerNames.get(getPlayerSortName(left))
    const rightRecentRank = recentScorerNames.get(getPlayerSortName(right))

    if (leftRecentRank !== undefined || rightRecentRank !== undefined) {
      if (leftRecentRank === undefined) return 1
      if (rightRecentRank === undefined) return -1
      return leftRecentRank - rightRecentRank
    }

    return getPlayerSortName(left).localeCompare(getPlayerSortName(right))
  })
}

export function ParentPortalPage({ demoGameDay = false } = {}) {
  const [accessRevision, setAccessRevision] = useState(0)
  const { authUser, session, user } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const practiceParentIdentity = String(authUser?.id || session?.user?.id || user?.id || user?.email || 'parent-demo-session').trim()
  const [isDemoGameDayOpen, setIsDemoGameDayOpen] = useState(() => (
    demoGameDay
    || searchParams.get('practice') === 'match-scoring'
    || window.sessionStorage.getItem(PARENT_DEMO_GAME_DAY_OPEN_KEY) === 'true'
  ))
  const isPracticeMatchOpen = isDemoGameDayOpen && Boolean(practiceParentIdentity)

  useEffect(() => {
    const closeDemoForHistoryNavigation = () => {
      window.sessionStorage.removeItem(PARENT_DEMO_GAME_DAY_OPEN_KEY)
      setIsDemoGameDayOpen(false)
    }
    window.addEventListener('popstate', closeDemoForHistoryNavigation)
    return () => window.removeEventListener('popstate', closeDemoForHistoryNavigation)
  }, [])

  if (isPracticeMatchOpen) {
    return (
      <MatchDayPage
        demoStorageScope={practiceParentIdentity}
        experienceMode="demo"
        key={practiceParentIdentity}
        onExit={() => {
          window.sessionStorage.removeItem(PARENT_DEMO_GAME_DAY_OPEN_KEY)
          setIsDemoGameDayOpen(false)
          navigate('/parent-portal')
        }}
      />
    )
  }

  return <ParentPortalExperience key={accessRevision} onAccessRemoved={() => setAccessRevision((revision) => revision + 1)} onOpenDemoGameDay={() => {
    window.sessionStorage.setItem(PARENT_DEMO_GAME_DAY_OPEN_KEY, 'true')
    setIsDemoGameDayOpen(true)
    navigate('/parent-portal?practice=match-scoring')
  }} />
}

function ParentPortalExperience({ onAccessRemoved, onOpenDemoGameDay }) {
  const { authUser, resetPassword, session, signOut, updateCurrentUserDetails, user } = useAuth()
  const { showToast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const links = useMemo(() => (Array.isArray(user?.parentPortalLinks) ? user.parentPortalLinks : []), [user?.parentPortalLinks])
  const [selectedLinkId, setSelectedLinkId] = useState('')
  const [removeAccessTarget, setRemoveAccessTarget] = useState(null)
  const [removeAccessError, setRemoveAccessError] = useState('')
  const [isRemovingAccess, setIsRemovingAccess] = useState(false)
  const removingAccessRef = useRef(false)
  const accessOwnerId = String(authUser?.id || session?.user?.id || '')
  const accessOwnerRef = useRef(accessOwnerId)
  accessOwnerRef.current = accessOwnerId
  useEffect(() => () => { if (accessOwnerRef.current === accessOwnerId) accessOwnerRef.current = '' }, [accessOwnerId])
  const accessLinksRef = useRef(links)
  accessLinksRef.current = links
  const [calendarCursor, setCalendarCursor] = useState(() => new Date())
  const [calendarView, setCalendarView] = useState('month')
  const [selectedCalendarEventId, setSelectedCalendarEventId] = useState('')
  const [parentInvitations, setParentInvitations] = useState([])
  const [matches, setMatches] = useState([])
  const [players, setPlayers] = useState([])
  const [playerResources, setPlayerResources] = useState([])
  const [developmentReports, setDevelopmentReports] = useState([])
  const [developmentReportsLinkId, setDevelopmentReportsLinkId] = useState('')
  const [developmentLoadError, setDevelopmentLoadError] = useState('')
  const [isLoadingDevelopment, setIsLoadingDevelopment] = useState(false)
  const [sharedCalendarEvents, setSharedCalendarEvents] = useState([])
  const [goalForms, setGoalForms] = useState({})
  const [parentMatchAction, setParentMatchAction] = useState(null)
  const [goalCorrectionForm, setGoalCorrectionForm] = useState(EMPTY_GOAL_CORRECTION_FORM)
  const [scoreDrafts, setScoreDrafts] = useState({})
  const [scorerGameModeMatchId, setScorerGameModeMatchId] = useState('')
  const clockNow = useServerSyncedClock({
    syncIntervalMs: 60000,
    tickIntervalMs: 1000,
  })
  const [activeMatchId, setActiveMatchId] = useState('')
  const matchMutationRef = useRef(new Set())
  const [isLoadingMatches, setIsLoadingMatches] = useState(false)
  const [pushState, setPushState] = useState(() => getPushSupportState())
  const [hasPushSubscription, setHasPushSubscription] = useState(false)
  const [isUpdatingPush, setIsUpdatingPush] = useState(false)
  const [matchError, setMatchError] = useState('')
  const [matchErrorTitle, setMatchErrorTitle] = useState(parentMatchDayActionErrorTitle)
  const [selectedPreviousMatch, setSelectedPreviousMatch] = useState(null)
  const [activeSection, setActiveSection] = useState('overview')
  const [calendarScope, setCalendarScope] = useState('selected')
  const [allLinkedCalendarItems, setAllLinkedCalendarItems] = useState({})
  const [isLoadingAllLinkedCalendar, setIsLoadingAllLinkedCalendar] = useState(false)
  const [parentThemePreference, setParentThemePreference] = useState(() => normalizeThemeMode(getStoredThemeMode()))
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const [activeInvitationId, setActiveInvitationId] = useState('')
  const [availableEventId, setAvailableEventId] = useState('')
  const [invitationError, setInvitationError] = useState('')
  const requestedParentLinkId = String(searchParams.get('parentLinkId') ?? '').trim()
  const requestedMatchDayId = String(searchParams.get('matchDayId') ?? '').trim()
  const requestedDevelopmentReportId = String(searchParams.get('reportId') ?? '').trim()
  const selectedLink = links.find((link) => link.id === requestedParentLinkId)
    ?? links.find((link) => link.id === selectedLinkId)
    ?? links.find((link) => link.id === user?.selectedParentLinkId)
    ?? links[0]
  const justLinked = searchParams.get('linked') === '1' && requestedParentLinkId && selectedLink?.id === requestedParentLinkId
  const matchdayPolicy = useMatchdayPolicy(selectedLink)
  const canViewMatches = isParentSectionAllowed(selectedLink, 'matches', matchdayPolicy)
  const {
    activityByCategory,
    captureActivityState,
    markCategoryViewed,
    newStateByCategory: parentNavNewState,
  } = useParentPortalNavigationState({
    parentLinkId: selectedLink?.id,
    refreshOnMount: false,
  })
  const activityByCategoryRef = useRef(activityByCategory)
  activityByCategoryRef.current = activityByCategory
  const [successfulCategoryLoad, setSuccessfulCategoryLoad] = useState({
    activitySnapshot: {},
    linkId: '',
    revision: 0,
  })
  const activeMatches = useMemo(() => matches.filter((match) => !isPreviousMatch(match)), [matches])
  const previousMatches = useMemo(
    () => sortParentResultsNewestFirst(matches.filter(isPreviousMatch)),
    [matches],
  )
  const todayMatches = useMemo(
    () => sortMatchDayPresentation(matches.filter((match) => match.isToday)),
    [matches],
  )
  const invitationEvents = useMemo(() => groupParentInvitationsByEvent(parentInvitations), [parentInvitations])
  const parentCalendarEvents = useMemo(
    () => buildParentCalendarEvents({
      childName: selectedLink?.playerName,
      invitationEvents,
      matches,
      sharedCalendarEvents,
    }),
    [invitationEvents, matches, selectedLink?.playerName, sharedCalendarEvents],
  )
  const allLinkedParentCalendarEvents = useMemo(
    () => buildAllLinkedParentCalendarEvents({ calendarItemsByLinkId: allLinkedCalendarItems, links }),
    [allLinkedCalendarItems, links],
  )
  const visibleCalendarEvents = calendarScope === 'all' ? allLinkedParentCalendarEvents : parentCalendarEvents
  const selectedCalendarEvent = visibleCalendarEvents.find((event) => event.id === selectedCalendarEventId)
    ?? parentCalendarEvents.find((event) => event.id === selectedCalendarEventId)
    ?? null
  const isCalendarLoading = isLoadingMatches || (calendarScope === 'all' && isLoadingAllLinkedCalendar)
  const pendingParentInvitations = useMemo(
    () => parentInvitations.filter(isParentInvitationPending),
    [parentInvitations],
  )
  const squadPlayers = useMemo(
    () =>
      players
        .filter((player) => String(player.status ?? 'active') !== 'archived')
        .sort((left, right) => String(left.playerName ?? '').localeCompare(String(right.playerName ?? ''))),
    [players],
  )

  useEffect(() => {
    const requestedSection = String(searchParams.get('section') ?? '').trim()
    if (parentPortalSectionIds.has(requestedSection)) {
      setActiveSection(requestedSection)
    }
  }, [searchParams])

  useEffect(() => {
    if (requestedParentLinkId && links.some((link) => link.id === requestedParentLinkId)) {
      setSelectedLinkId(requestedParentLinkId)
    }
  }, [links, requestedParentLinkId])

  useEffect(() => {
    const requestedEventId = String(searchParams.get('eventId') ?? '').trim()
    const requestedOccurrenceDate = String(searchParams.get('occurrenceDate') ?? '').trim()

    if (!requestedEventId) {
      return
    }

    const matchingEvents = parentCalendarEvents.filter((event) => String(event.sourceId) === requestedEventId)
    const requestedEvent = matchingEvents.find((event) => String(event.occurrenceDate || event.date || '') === requestedOccurrenceDate) || matchingEvents[0]

    if (requestedEvent) {
      setActiveSection('calendar')
      setCalendarScope('selected')
      setSelectedCalendarEventId(requestedEvent.id)
    }
  }, [parentCalendarEvents, searchParams])

  useEffect(() => {
    const requestedMatch = matches.find((match) => match.id === requestedMatchDayId)
    if (requestedMatch?.isScorer && requestedMatch?.isToday) {
      setActiveSection('matches')
      setScorerGameModeMatchId(requestedMatch.id)
    }
  }, [matches, requestedMatchDayId])

  const handleSectionSelect = (sectionId) => {
    if (!parentPortalSectionIds.has(sectionId)) {
      return
    }

    setActiveSection(sectionId)
  }

  const handleOpenTodayGameMode = (match) => {
    if (!match?.isToday || !match?.isScorer) {
      return
    }

    setActiveSection('matches')
    setScorerGameModeMatchId(match.id)
    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.set('section', 'matches')
    nextSearchParams.set('parentLinkId', selectedLink?.id || '')
    nextSearchParams.set('matchDayId', match.id)
    setSearchParams(nextSearchParams)
  }

  const handleSelectParentMatch = (match) => {
    if (!match?.id) {
      return
    }

    setActiveSection('matches')
    setScorerGameModeMatchId('')
    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.set('section', 'matches')
    nextSearchParams.set('parentLinkId', selectedLink?.id || '')
    nextSearchParams.set('matchDayId', match.id)
    setSearchParams(nextSearchParams)
  }

  const handleBackToParentMatches = () => {
    setScorerGameModeMatchId('')
    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.set('section', 'matches')
    nextSearchParams.delete('matchDayId')
    setSearchParams(nextSearchParams)
  }

  const handleOpenParentMatchSection = (sectionId) => {
    if (!['calendar', 'invites', 'results'].includes(sectionId)) {
      return
    }

    setActiveSection(sectionId)
    setScorerGameModeMatchId('')
    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.set('section', sectionId)
    nextSearchParams.delete('matchDayId')
    setSearchParams(nextSearchParams)
  }

  const handleParentLinkSelect = (parentLinkId) => {
    const normalizedParentLinkId = String(parentLinkId ?? '').trim()

    if (!normalizedParentLinkId || !links.some((link) => link.id === normalizedParentLinkId)) {
      return
    }

    setDevelopmentReports([])
    setDevelopmentReportsLinkId('')
    setDevelopmentLoadError('')
    setSelectedLinkId(normalizedParentLinkId)
    setScorerGameModeMatchId('')

    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.set('parentLinkId', normalizedParentLinkId)
    nextSearchParams.delete('matchDayId')
    nextSearchParams.delete('reportId')
    setSearchParams(nextSearchParams)
    const selected = links.find((link) => link.id === normalizedParentLinkId)
    void recordAnalyticsEvent({
      accessToken: session?.access_token,
      eventName: 'child.switch',
      route: '/parent-portal',
      teamId: selected?.teamId,
      workspaceRole: 'parent_portal',
    }).catch(() => {})
  }

  const handleOpenDevelopmentReport = (reportId) => {
    if (!selectedLink?.id || !reportId) {
      return
    }

    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.set('section', 'development')
    nextSearchParams.set('parentLinkId', selectedLink.id)
    nextSearchParams.set('reportId', reportId)
    setSearchParams(nextSearchParams)
  }

  const handleShowDevelopmentHistory = () => {
    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.set('section', 'development')

    if (selectedLink?.id) {
      nextSearchParams.set('parentLinkId', selectedLink.id)
    }

    nextSearchParams.delete('reportId')
    setSearchParams(nextSearchParams)
  }

  useEffect(() => {
    if (!selectedLink?.id) {
      return
    }

    const branding = resolveParentPortalBranding({ selectedLink, links, matchdayPolicy })

    saveThemePreferences({
      mode: parentThemePreference,
      accent: branding.accent,
      buttonStyle: branding.buttonStyle,
    })
  }, [links, matchdayPolicy, parentThemePreference, selectedLink])

  const handleParentThemePreferenceChange = (mode) => {
    const nextMode = normalizeThemeMode(mode)
    setParentThemePreference(nextMode)

    if (selectedLink?.id) {
      const branding = resolveParentPortalBranding({ selectedLink, links, matchdayPolicy })
      saveThemePreferences({
        mode: nextMode,
        accent: branding.accent,
        buttonStyle: branding.buttonStyle,
      })
    } else {
      window.dispatchEvent(
        new CustomEvent(THEME_CHANGED_EVENT, {
          detail: { mode: nextMode },
        }),
      )
    }
  }

  const handleParentSignOut = async () => {
    setIsSigningOut(true)
    setSignOutError('')

    try {
      await signOut()
      window.sessionStorage.clear()
      window.location.replace(buildMainAppUrl('/sign-in?tab=parent'))
    } catch (error) {
      console.error(error)
      const message = 'We could not sign you out. Please try again.'
      setSignOutError(message)
      showToast({ title: 'Sign out failed', message, tone: 'error' })
    } finally {
      setIsSigningOut(false)
    }
  }

  async function loadMatches() {
    if (!selectedLink?.id) {
      setMatches([])
      return
    }

    const nextMatches = await getParentPortalMatchDays({ parentLinkId: selectedLink.id, clubName: selectedLink.clubName })
    setMatches(nextMatches)
  }

  async function refreshInvitationViews() {
    if (!selectedLink?.id) {
      return
    }

    const [nextMatches, nextParentInvitations] = await Promise.all([
      getParentPortalMatchDays({ parentLinkId: selectedLink.id, clubName: selectedLink.clubName }),
      getParentPortalInvitationState({ parentLinkId: selectedLink.id }),
    ])

    setMatches(nextMatches)
    setParentInvitations(nextParentInvitations)
    setAllLinkedCalendarItems((currentItems) => {
      if (!currentItems[selectedLink.id]) {
        return currentItems
      }

      return {
        ...currentItems,
        [selectedLink.id]: {
          ...currentItems[selectedLink.id],
          matches: nextMatches,
          invitationEvents: groupParentInvitationsByEvent(nextParentInvitations),
        },
      }
    })
  }

  const handleParentInvitationResponse = async (invitation, responseState) => {
    if (!selectedLink?.id || !invitation?.canChangeResponse) {
      return
    }

    setActiveInvitationId(invitation.invitationId)
    setInvitationError('')

    try {
      await respondToParentPortalInvitation({
        parentLinkId: selectedLink.id,
        invitation,
        responseState,
      })
      await refreshInvitationViews()
      if (invitation.invitationType === 'match_attendance') {
        setAvailableEventId(responseState === 'available' ? selectedCalendarEventId : '')
      }
      showToast({
        title: invitation.invitationType === 'match_attendance' ? 'Availability submitted' : 'Response updated',
        message: invitation.invitationType === 'match_attendance' && responseState === 'available'
          ? 'Your player is marked as available. The coaching team will confirm the final squad.'
          : 'Calendar and Invites now show the latest response.',
      })
    } catch (error) {
      console.error(error)
      setInvitationError(getParentMatchDayErrorMessage(error, 'This response could not be changed. Refresh the Parent Portal and try again.'))
    } finally {
      setActiveInvitationId('')
    }
  }

  useEffect(() => {
    let isCurrent = true

    let inFlight = false
    async function runLoad({ showLoading = false } = {}) {
      if (inFlight || (!showLoading && (navigator.onLine === false || document.visibilityState === 'hidden'))) return
      if (!selectedLink?.id) {
        setMatches([])
        setParentInvitations([])
        setPlayers([])
        setPlayerResources([])
        setSharedCalendarEvents([])
        setMatchError('')
        setMatchErrorTitle(parentMatchDayLoadErrorTitle)
        setSuccessfulCategoryLoad({
          activitySnapshot: {},
          linkId: '',
          revision: 0,
        })
        return
      }

      if (showLoading) {
        setIsLoadingMatches(true)
        setSelectedCalendarEventId('')
        setInvitationError('')
        setMatches([])
        setParentInvitations([])
        setPlayers([])
        setPlayerResources([])
        setSharedCalendarEvents([])
        setMatchError('')
        setMatchErrorTitle(parentMatchDayLoadErrorTitle)
        setSuccessfulCategoryLoad((currentLoad) => ({
          activitySnapshot: {},
          linkId: '',
          revision: currentLoad.revision,
        }))
      }

      inFlight = true
      try {
        let activitySnapshot = activityByCategoryRef.current

        if (showLoading) {
          try {
            activitySnapshot = await captureActivityState()
          } catch {
            activitySnapshot = {}
          }
        }

        const groups = [
          [() => getParentPortalMatchDays({ parentLinkId: selectedLink.id, clubName: selectedLink.clubName }), setMatches],
          [() => getParentPortalMatchDayPlayers({ parentLinkId: selectedLink.id }), setPlayers],
          [() => getParentPortalInvitationState({ parentLinkId: selectedLink.id }), setParentInvitations],
          [() => getParentPortalSharedCalendarEvents({ parentLinkId: selectedLink.id }), setSharedCalendarEvents],
          [() => getParentPortalPlayerResources({ parentLinkId: selectedLink.id }), setPlayerResources],
        ]
        const results = await Promise.allSettled(groups.map(async ([read, publish]) => {
          const value = await read()
          if (isCurrent) publish(value)
          return value
        }))
        if (isCurrent) {
          const failed = results.find((result) => result.status === 'rejected')
          if (failed) {
            setMatchErrorTitle(parentMatchDayLoadErrorTitle)
            setMatchError(getParentMatchDayErrorMessage(failed.reason, parentMatchDayLoadErrorMessage))
          } else {
            setMatchError('')
            setSuccessfulCategoryLoad((currentLoad) => ({ activitySnapshot, linkId: selectedLink.id, revision: currentLoad.revision + 1 }))
          }
        }
      } catch (error) {
        console.error(error)

        if (isCurrent) {
          if (showLoading) {
            setMatches([])
            setParentInvitations([])
            setPlayers([])
            setPlayerResources([])
            setSharedCalendarEvents([])
          }
          setMatchErrorTitle(parentMatchDayLoadErrorTitle)
          setMatchError(getParentMatchDayErrorMessage(error, parentMatchDayLoadErrorMessage))
        }
      } finally {
        inFlight = false
        if (isCurrent && showLoading) {
          setIsLoadingMatches(false)
        }
      }
    }

    const refresh = () => { void runLoad() }
    void runLoad({ showLoading: true })
    const intervalId = window.setInterval(refresh, 60000)
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      isCurrent = false
      window.clearInterval(intervalId)
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [captureActivityState, selectedLink?.id, selectedLink?.clubName])

  useEffect(() => {
    let isCurrent = true

    setDevelopmentReports([])
    setDevelopmentReportsLinkId('')
    setDevelopmentLoadError('')

    if (!selectedLink?.id) {
      setIsLoadingDevelopment(false)
      return () => {
        isCurrent = false
      }
    }

    setIsLoadingDevelopment(true)

    void getParentPortalDevelopmentHistory({
      accessToken: session?.access_token,
      parentLinkId: selectedLink.id,
    }).then((reports) => {
      if (isCurrent) {
        setDevelopmentReports(reports)
        setDevelopmentReportsLinkId(selectedLink.id)
      }
    }).catch((error) => {
      console.error(error)

      if (isCurrent) {
        setDevelopmentReportsLinkId(selectedLink.id)
        setDevelopmentLoadError(
          error.message || 'Development history could not be loaded.',
        )
      }
    }).finally(() => {
      if (isCurrent) {
        setIsLoadingDevelopment(false)
      }
    })

    return () => {
      isCurrent = false
    }
  }, [selectedLink?.id, session?.access_token])

  useEffect(() => {
    if (
      !selectedLink?.id
      || successfulCategoryLoad.linkId !== selectedLink.id
      || !successfulCategoryLoad.activitySnapshot?.[activeSection]
    ) {
      return
    }

    void markCategoryViewed({
      categoryKey: activeSection,
      snapshot: successfulCategoryLoad.activitySnapshot,
    }).catch(() => {})
  }, [
    activeSection,
    markCategoryViewed,
    selectedLink?.id,
    successfulCategoryLoad,
  ])

  useEffect(() => {
    let isCurrent = true

    async function runLoadAllLinkedCalendar() {
      if (calendarScope !== 'all' || links.length === 0) {
        setAllLinkedCalendarItems({})
        setIsLoadingAllLinkedCalendar(false)
        return
      }

      setIsLoadingAllLinkedCalendar(true)
      setMatchError('')
      setMatchErrorTitle(parentMatchDayLoadErrorTitle)

      try {
        const entries = await Promise.all(
          links.map(async (link) => {
            const [nextMatches, nextParentInvitations, nextSharedCalendarEvents] = await Promise.all([
              getParentPortalMatchDays({ parentLinkId: link.id, clubName: link.clubName }),
              getParentPortalInvitationState({ parentLinkId: link.id }),
              getParentPortalSharedCalendarEvents({ parentLinkId: link.id }),
            ])

            return [
              link.id,
              {
                invitationEvents: groupParentInvitationsByEvent(nextParentInvitations),
                matches: nextMatches,
                sharedCalendarEvents: nextSharedCalendarEvents,
                childName: link.playerName,
              },
            ]
          }),
        )

        if (isCurrent) {
          setAllLinkedCalendarItems(Object.fromEntries(entries))
        }
      } catch (error) {
        console.error(error)

        if (isCurrent) {
          setAllLinkedCalendarItems({})
          setMatchErrorTitle(parentMatchDayLoadErrorTitle)
          setMatchError(getParentMatchDayErrorMessage(error, parentMatchDayLoadErrorMessage))
        }
      } finally {
        if (isCurrent) {
          setIsLoadingAllLinkedCalendar(false)
        }
      }
    }

    void runLoadAllLinkedCalendar()

    return () => {
      isCurrent = false
    }
  }, [calendarScope, links])

  useEffect(() => {
    let isCurrent = true

    async function loadPushState() {
      const nextSupportState = getPushSupportState()
      setPushState(nextSupportState)

      if (!nextSupportState.isSupported) {
        setHasPushSubscription(false)
        return
      }

      try {
        const subscription = await getCurrentPushSubscription()

        if (isCurrent) {
          setHasPushSubscription(Boolean(subscription))
        }
      } catch (error) {
        console.error(error)

        if (isCurrent) {
          setHasPushSubscription(false)
        }
      }
    }

    void loadPushState()

    return () => {
      isCurrent = false
    }
  }, [selectedLink?.id])

  const openParentMatchActionModal = (action) => {
    setParentMatchAction(action)
  }

  const closeParentMatchActionModal = () => {
    setParentMatchAction(null)
    setGoalCorrectionForm(EMPTY_GOAL_CORRECTION_FORM)
  }

  const beginMatchMutation = (matchId) => {
    if (!matchId || matchMutationRef.current.has(matchId)) {
      return false
    }

    matchMutationRef.current.add(matchId)
    setActiveMatchId(matchId)
    return true
  }

  const finishMatchMutation = (matchId) => {
    matchMutationRef.current.delete(matchId)
    setActiveMatchId((currentMatchId) => currentMatchId === matchId ? '' : currentMatchId)
  }

  const performVolunteer = async (match) => {
    if (!selectedLink?.id) {
      return
    }

    setActiveMatchId(match.id)
    setMatchError('')
    setMatchErrorTitle(parentMatchDayActionErrorTitle)

    try {
      await expressMatchDayScorerInterest({
        parentLinkId: selectedLink.id,
        matchDayId: match.id,
      })
      await loadMatches()
      showToast({ title: 'Interest sent', message: 'The coach or manager can now select you as scorer.' })
    } catch (error) {
      console.error(error)
      setMatchError(getParentMatchDayErrorMessage(error, 'Your scorer interest could not be saved. Please refresh or try again.'))
    } finally {
      setActiveMatchId('')
    }
  }

  const performEnableNotifications = async () => {
    if (!selectedLink?.id) {
      return
    }

    setIsUpdatingPush(true)
    setMatchError('')
    setMatchErrorTitle(parentMatchDayActionErrorTitle)

    try {
      await subscribeToParentPush({ parentLinkId: selectedLink.id })
      setHasPushSubscription(true)
      setPushState(getPushSupportState())
      showToast({ title: 'Notifications enabled', message: 'Match Day updates can now appear on this device.' })
    } catch (error) {
      console.error(error)
      setMatchError(getParentMatchDayErrorMessage(error, 'Notifications could not be enabled. Please refresh or try again.'))
      setPushState(getPushSupportState())
    } finally {
      setIsUpdatingPush(false)
    }
  }

  const performDisableNotifications = async () => {
    if (!selectedLink?.id) {
      return
    }

    setIsUpdatingPush(true)
    setMatchError('')
    setMatchErrorTitle(parentMatchDayActionErrorTitle)

    try {
      await unsubscribeFromParentPush({ parentLinkId: selectedLink.id })
      setHasPushSubscription(false)
      showToast({ title: 'Notifications disabled', message: 'This device will no longer receive Match Day push notifications.' })
    } catch (error) {
      console.error(error)
      setMatchError(getParentMatchDayErrorMessage(error, 'Notifications could not be disabled. Please refresh or try again.'))
    } finally {
      setIsUpdatingPush(false)
    }
  }

  const performScoreSave = async (match, draft) => {
    if (!selectedLink?.id || !beginMatchMutation(match.id)) {
      return
    }

    setMatchError('')
    setMatchErrorTitle(parentMatchDayActionErrorTitle)

    try {
      await updateMatchDayScoreAsScorer({
        parentLinkId: selectedLink.id,
        matchDayId: match.id,
        homeScore: draft.homeScore,
        awayScore: draft.awayScore,
      })
      await loadMatches()
      showToast({ title: 'Score updated', message: 'The live score has been updated.' })
    } catch (error) {
      console.error(error)
      setMatchError(getParentMatchDayErrorMessage(error, 'Score could not be updated. Please refresh or try again.'))
    } finally {
      finishMatchMutation(match.id)
    }
  }

  const performTimerAction = async (match, timerAction) => {
    if (!selectedLink?.id || !match.isScorer || !beginMatchMutation(match.id)) {
      return
    }

    setMatchError('')
    setMatchErrorTitle(parentMatchDayActionErrorTitle)

    try {
      if (timerAction === 'start') {
        await startParentScorerMatchDay({ match })
      } else {
        const saveTimerAction = EXTENDED_MATCH_ACTIONS.has(timerAction)
          ? setParentScorerMatchDayExtendedState
          : setParentScorerMatchDayTimerState
        await saveTimerAction({ match, action: timerAction })
      }

      const transitionNotificationType = timerAction === 'start'
        ? 'live'
        : ['half_time', 'full_time'].includes(timerAction)
          ? timerAction
          : timerAction === 'start_penalties'
            ? 'penalties'
          : ''

      if (transitionNotificationType) {
        void sendMatchDayPushNotification({
          matchDayId: match.id,
          type: transitionNotificationType,
          parentLinkId: selectedLink.id,
        })
      }

      await loadMatches()
      showToast({ title: 'Match clock updated', message: 'The shared Match Day clock has been updated.' })
    } catch (error) {
      console.error(error)
      setMatchError(getParentMatchDayErrorMessage(error, 'Match could not be started. Please refresh or try again.'))
    } finally {
      finishMatchMutation(match.id)
    }
  }

  const performShootoutKick = async (match, kick) => {
    if (!selectedLink?.id || !match.isScorer || !beginMatchMutation(match.id)) {
      return
    }

    setMatchError('')
    setMatchErrorTitle(parentMatchDayActionErrorTitle)

    try {
      const savedKick = await recordParentScorerShootoutKick({ match, kick })
      if (savedKick?.id) void sendMatchDayPushNotification({ matchDayId: match.id, type: 'shootout_kick', eventId: savedKick.id, parentLinkId: selectedLink.id })
      await loadMatches()
      showToast({ title: 'Shootout updated', message: 'The shootout score was updated without changing the regulation score.' })
    } catch (error) {
      console.error(error)
      setMatchError(getParentMatchDayErrorMessage(error, 'Shootout kick could not be saved. Please refresh or try again.'))
    } finally {
      finishMatchMutation(match.id)
    }
  }

  const performVoidShootoutKick = async (match, kickId) => {
    if (!selectedLink?.id || !match.isScorer || !beginMatchMutation(match.id)) return
    setMatchError('')
    setMatchErrorTitle(parentMatchDayActionErrorTitle)
    try {
      await voidParentScorerShootoutKick({ match, kickId })
      await loadMatches()
      showToast({ title: 'Shootout corrected', message: 'The latest kick was voided and the shootout score was recalculated.' })
    } catch (error) {
      console.error(error)
      setMatchError(getParentMatchDayErrorMessage(error, 'Shootout kick could not be corrected. Please refresh or try again.'))
    } finally {
      finishMatchMutation(match.id)
    }
  }

  const updateGoalForm = (matchId, updates) => {
    setGoalForms((currentForms) => ({
      ...currentForms,
      [matchId]: {
        ...EMPTY_GOAL_FORM,
        ...(currentForms[matchId] ?? {}),
        ...updates,
      },
    }))
  }

  const handlePlayerPick = (matchId, fieldPrefix, playerId) => {
    const player = squadPlayers.find((candidate) => String(candidate.id) === String(playerId))

    if (!player) {
      return
    }

    updateGoalForm(matchId, {
      [`${fieldPrefix}Name`]: player.playerName,
      [`${fieldPrefix}ShirtNumber`]: player.shirtNumber || '',
    })
  }

  const performAddGoal = async (match) => {
    if (!selectedLink?.id || !beginMatchMutation(match.id)) {
      return
    }

    setMatchError('')
    setMatchErrorTitle(parentMatchDayActionErrorTitle)

    try {
      const eventId = await addMatchDayGoalAsScorer({
        parentLinkId: selectedLink.id,
        matchDayId: match.id,
        goal: {
          ...(goalForms[match.id] ?? EMPTY_GOAL_FORM),
          minute: getCurrentMatchMinute(match, clockNow) ?? '',
        },
      })
      void sendMatchDayPushNotification({
        matchDayId: match.id,
        type: 'goal',
        eventId,
        parentLinkId: selectedLink.id,
      })
      setGoalForms((currentForms) => ({
        ...currentForms,
        [match.id]: EMPTY_GOAL_FORM,
      }))
      await loadMatches()
      showToast({ title: 'Goal added', message: 'The live feed has been updated.' })
    } catch (error) {
      console.error(error)
      setMatchError(getParentMatchDayErrorMessage(error, 'Goal could not be added. Please refresh or try again.'))
    } finally {
      finishMatchMutation(match.id)
    }
  }

  const performCorrectGoal = async (match, goalEvent) => {
    if (!selectedLink?.id || !match.isScorer) {
      return
    }

    const goal = getValidatedGoalInput(goalCorrectionForm)
    const reason = String(goalCorrectionForm.reason || '').trim() || 'Corrected goal details'

    if (!beginMatchMutation(match.id)) {
      return
    }
    setMatchError('')
    setMatchErrorTitle(parentMatchDayActionErrorTitle)

    try {
      await correctMatchDayGoalAsScorer({
        parentLinkId: selectedLink.id,
        match,
        event: goalEvent,
        goal,
        reason,
      })
      await loadMatches()
      showToast({ title: 'Goal corrected', message: 'The live feed has been updated.' })
    } catch (error) {
      console.error(error)
      setMatchError(getParentMatchDayErrorMessage(error, 'Goal could not be corrected. Please refresh or try again.'))
    } finally {
      finishMatchMutation(match.id)
    }
  }

  const handleVolunteer = (match) => {
    openParentMatchActionModal({ type: 'volunteer', match })
  }

  const handleEnableNotifications = () => {
    openParentMatchActionModal({ type: 'enableNotifications' })
  }

  const handleDisableNotifications = () => {
    openParentMatchActionModal({ type: 'disableNotifications' })
  }

  const handleScoreSave = (match) => {
    const draft = scoreDrafts[match.id] ?? { homeScore: match.homeScore, awayScore: match.awayScore }
    openParentMatchActionModal({ type: 'score', match, draft })
  }

  const handleTimerAction = (match, timerAction) => {
    openParentMatchActionModal({ type: 'timer', match, timerAction })
  }

  const handleRemoveOwnAccess = async () => {
    const requestOwnerId = accessOwnerRef.current
    if (!removeAccessTarget?.playerId || removingAccessRef.current || !requestOwnerId) return
    removingAccessRef.current = true
    setIsRemovingAccess(true)
    setRemoveAccessError('')
    try {
      await revokeOwnParentPlayerAccess({ playerId: removeAccessTarget.playerId })
      if (accessOwnerRef.current !== requestOwnerId) return
      let fanRefreshFailed = false
      const hadFanLinks = accessLinksRef.current.some((link) => link.linkType === 'fan')
      const fanLinks = hadFanLinks ? await getOwnParentPortalFanLinks().catch(() => { fanRefreshFailed = true; return [] }) : []
      if (accessOwnerRef.current !== requestOwnerId) return
      const remaining = [...accessLinksRef.current.filter((link) => link.linkType !== 'fan'
        && !(link.playerId === removeAccessTarget.playerId && ['parent', 'family'].includes(link.linkType || 'parent'))), ...fanLinks]
      const next = remaining.find((link) => link.id === selectedLink?.id) || remaining[0]
      const applied = updateCurrentUserDetails({
        parentPortalLinks: remaining,
        selectedParentLinkId: next?.id || '', selectedPlayerId: next?.playerId || '',
        selectedPlayerName: next?.playerName || '', selectedPlayerSection: next?.playerSection || '',
        ...(user?.role === 'parent_portal' ? {
          clubId: next?.clubId || '', clubName: next?.clubName || 'Family portal', clubLogoUrl: next?.clubLogoUrl || '',
          activeTeamId: next?.teamId || '', activeTeamName: next?.teamName || '',
        } : {}),
      }, { invalidateProfileSync: true, expectedAuthUserId: requestOwnerId })
      if (applied === false) return
      const params = new URLSearchParams({ section: 'settings', settingsArea: 'account' })
      if (next?.id) params.set('parentLinkId', next.id)
      setSearchParams(params, { replace: true })
      showToast({ title: 'Player access removed', message: `Your access to ${removeAccessTarget.playerName || 'this player'} has been removed.${fanRefreshFailed ? ' Refresh the page to reload your Fan connections.' : ''}`, tone: fanRefreshFailed ? 'warning' : 'success' })
      // Remount the experience to cancel all in-flight player loads and clear every scoped view.
      onAccessRemoved()
    } catch (error) {
      if (accessOwnerRef.current === requestOwnerId) setRemoveAccessError(error.message || 'Your access could not be removed. Please try again.')
    } finally {
      removingAccessRef.current = false
      if (accessOwnerRef.current === requestOwnerId) setIsRemovingAccess(false)
    }
  }

  const handleAddGoal = (event, match) => {
    event.preventDefault()
    openParentMatchActionModal({ type: 'addGoal', match })
  }

  const handleShootoutKick = (match, kick) => {
    openParentMatchActionModal({ type: 'shootoutKick', match, kick })
  }

  const handleVoidShootoutKick = (match, kickId) => {
    openParentMatchActionModal({ type: 'voidShootoutKick', match, kickId })
  }

  const handleOpenPracticeMatch = () => {
    onOpenDemoGameDay()
  }

  const handleCorrectGoal = (match, goalEvent) => {
    if (!selectedLink?.id || !match.isScorer) {
      return
    }

    setGoalCorrectionForm(getGoalCorrectionFormFromEvent(goalEvent))
    openParentMatchActionModal({ type: 'correctGoal', match, goalEvent })
  }

  const handleParentMatchActionConfirm = async () => {
    if (!parentMatchAction) {
      return
    }

    const { draft, goalEvent, kick, kickId, match, timerAction, type } = parentMatchAction

    if (type === 'volunteer') {
      await performVolunteer(match)
    } else if (type === 'enableNotifications') {
      await performEnableNotifications()
    } else if (type === 'disableNotifications') {
      await performDisableNotifications()
    } else if (type === 'score') {
      await performScoreSave(match, draft)
    } else if (type === 'timer') {
      await performTimerAction(match, timerAction)
    } else if (type === 'addGoal') {
      await performAddGoal(match)
    } else if (type === 'shootoutKick') {
      await performShootoutKick(match, kick)
    } else if (type === 'voidShootoutKick') {
      await performVoidShootoutKick(match, kickId)
    } else if (type === 'correctGoal') {
      await performCorrectGoal(match, goalEvent)
    }

    closeParentMatchActionModal()
  }

  return (
    <>
      <ParentPortalRouteShell
        activeSection={activeSection}
        isSigningOut={isSigningOut}
        links={links}
        newStateByCategory={parentNavNewState}
        onSelectedParentLinkChange={handleParentLinkSelect}
        onSelect={handleSectionSelect}
        onSignOut={handleParentSignOut}
        selectedLink={selectedLink}
        selectedParentLinkId={selectedLink?.id}
        user={user}
      >
        <div
          className="space-y-4 sm:space-y-5 lg:pb-1"
          data-testid="parent-portal-page"
        >
          <header className="flex flex-col gap-3 rounded-lg border border-[#d7e5dc] bg-white px-4 py-4 shadow-sm shadow-[#047857]/10 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="min-w-0">
              <p className={eyebrowClass}>Family Portal</p>
              <h1 className="mt-1 truncate text-2xl font-black tracking-tight text-[#101828] sm:text-3xl">
                {selectedLink?.playerName || 'Parent portal'}
              </h1>
              <p className="mt-1 truncate text-sm font-semibold text-[#4b5f55]">
                {selectedLink?.teamName || 'No team assigned'}
              </p>
            </div>
            <p className="inline-flex max-w-xl items-center rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-2 text-xs font-semibold leading-5 text-[#4b5f55]">
              Private family view. You only see information the club has shared for this player.
            </p>
          </header>

      {justLinked ? (
        <NoticeBanner
          title="Player linked"
          message={`${selectedLink.playerName || 'Your player'} is now available in your family portal.`}
        />
      ) : null}
      {selectedLink && (selectedLink.linkType || 'parent') === 'parent' && activeSection === 'overview' && !selectedCalendarEvent ? (
        <ParentAppPrompt
          key={accessOwnerId}
          linked={Boolean(justLinked)}
          teamName={selectedLink.teamName}
          accessToken={session?.access_token}
          onContinue={() => {
            if (!justLinked) return
            const next = new URLSearchParams(searchParams)
            next.delete('linked')
            setSearchParams(next, { replace: true })
          }}
        />
      ) : null}
      {signOutError ? <NoticeBanner title="Sign out failed" message={signOutError} /> : null}
      {matchError ? <NoticeBanner title={matchErrorTitle} message={matchError} /> : null}
      {invitationError ? <NoticeBanner title="Response not changed" message={invitationError} /> : null}

      {activeSection === 'overview' && canViewMatches && todayMatches.length > 0 && !scorerGameModeMatchId ? (
        <ParentMatchDayHero
          matches={todayMatches}
          onOpenGameMode={handleOpenTodayGameMode}
          selectedLink={selectedLink}
        />
      ) : null}

      {activeSection === 'overview' && canViewMatches ? (
        <DemoGameDayEntryCard
          hasTodayMatch={todayMatches.length > 0}
          onOpen={handleOpenPracticeMatch}
        />
      ) : null}

          <section className="min-w-0">
          {activeSection === 'overview' ? (
            <ParentOverviewPanel
              matchdayPolicy={matchdayPolicy}
              activeMatches={activeMatches}
              calendarEvents={parentCalendarEvents}
              eventInvites={pendingParentInvitations}
              isLoading={isLoadingMatches}
              onSelectSection={setActiveSection}
              playerResources={playerResources}
              previousMatches={previousMatches}
              selectedLink={selectedLink}
            />
          ) : null}

          {activeSection === 'calendar' ? (
            <ParentCalendarPanel
              calendarCursor={calendarCursor}
              calendarEvents={visibleCalendarEvents}
              calendarScope={calendarScope}
              calendarView={calendarView}
              isLoading={isCalendarLoading}
              links={links}
              onCursorChange={setCalendarCursor}
              onOpenEvent={(event) => setSelectedCalendarEventId(event.id)}
              onScopeChange={setCalendarScope}
              onViewChange={setCalendarView}
              selectedLink={selectedLink}
            />
          ) : null}

          {activeSection === 'invites' ? (
            <ParentUpcomingEvents
              key={selectedLink?.id || 'no-linked-child'}
              calendarEvents={parentCalendarEvents}
              invitations={parentInvitations}
              isLoading={isLoadingMatches}
              onOpenEvent={(event) => setSelectedCalendarEventId(event.id)}
              selectedLink={selectedLink}
            />
          ) : null}

          {activeSection === 'matches' ? (
            <ParentMatchCardsPanel
              activeMatchId={activeMatchId}
              activeMatches={activeMatches}
              clockNow={clockNow}
              goalForms={goalForms}
              handleAddGoal={handleAddGoal}
              handleCorrectGoal={handleCorrectGoal}
              handlePlayerPick={handlePlayerPick}
              handleScoreSave={handleScoreSave}
              handleShootoutKick={handleShootoutKick}
              handleVoidShootoutKick={handleVoidShootoutKick}
              handleTimerAction={handleTimerAction}
              handleVolunteer={handleVolunteer}
              hideTodayMatches={!scorerGameModeMatchId}
              isLoading={isLoadingMatches}
              onBackToMatches={handleBackToParentMatches}
              onOpenGameMode={handleOpenTodayGameMode}
              onOpenSection={handleOpenParentMatchSection}
              onSelectMatch={handleSelectParentMatch}
              previousMatches={previousMatches}
              requestedMatchDayId={requestedMatchDayId}
              selectedLink={selectedLink}
              setScoreDrafts={setScoreDrafts}
              scoreDrafts={scoreDrafts}
              scorerGameModeMatchId={scorerGameModeMatchId}
              setScorerGameModeMatchId={setScorerGameModeMatchId}
              squadPlayers={squadPlayers}
              todayMatches={todayMatches}
              updateGoalForm={updateGoalForm}
            />
          ) : null}

          {activeSection === 'results' ? (
            <>
              {selectedLink?.linkType === 'parent' ? <LinkedPlayerStats key={selectedLink.id} link={selectedLink} /> : null}
              <ParentResultsPanel
                isLoading={isLoadingMatches}
                previousMatches={previousMatches}
                onOpen={setSelectedPreviousMatch}
              />
            </>
          ) : null}

          {activeSection === 'development' ? (
            <ParentDevelopmentPanel
              accessToken={session?.access_token}
              isLoading={isLoadingDevelopment || (
                Boolean(selectedLink?.id)
                && developmentReportsLinkId !== selectedLink.id
                && !developmentLoadError
              )}
              loadError={developmentLoadError}
              onOpenReport={handleOpenDevelopmentReport}
              onShowHistory={handleShowDevelopmentHistory}
              reports={developmentReportsLinkId === selectedLink?.id ? developmentReports : []}
              requestedReportId={requestedDevelopmentReportId}
              selectedLink={selectedLink}
            />
          ) : null}

          {activeSection === 'resources' ? (
            <ParentResourcesPanel
              isLoading={isLoadingMatches}
              resources={playerResources}
              selectedLink={selectedLink}
            />
          ) : null}

          {activeSection === 'settings' ? (
            <ParentSettingsPanel
              linkedPlayers={links}
              onRemoveAccess={(link) => { setRemoveAccessTarget(link); setRemoveAccessError('') }}
              authUser={authUser}
              hasPushSubscription={hasPushSubscription}
              isUpdatingPush={isUpdatingPush}
              isSigningOut={isSigningOut}
              onDisableNotifications={handleDisableNotifications}
              onEnableNotifications={handleEnableNotifications}
              onSignOut={handleParentSignOut}
              onThemePreferenceChange={handleParentThemePreferenceChange}
              resetPassword={resetPassword}
              parentEmail={getParentEmail(user)}
              parentName={getParentDisplayName(user)}
              onNameSaved={(profile) => updateCurrentUserDetails(profile, { expectedAuthUserId: authUser?.id || '' })}
              pushState={pushState}
              selectedLink={selectedLink}
              themePreference={parentThemePreference}
            />
          ) : null}
          </section>
        </div>
      </ParentPortalRouteShell>
      <ConfirmModal
        isOpen={Boolean(removeAccessTarget)}
        title={`Remove my access to ${removeAccessTarget?.playerName || 'this player'}?`}
        message="You will lose Parent portal access to this player. Your account and access to other players will stay. Your saved contact details remain with the club. Ask the club for a new invitation if you need access again."
        confirmLabel="Remove my access"
        cancelLabel="Keep my access"
        isBusy={isRemovingAccess}
        errorMessage={removeAccessError}
        onConfirm={handleRemoveOwnAccess}
        onCancel={() => { if (!isRemovingAccess) setRemoveAccessTarget(null) }}
      />
      <PreviousGameDetailModal
        match={selectedPreviousMatch ? {
          ...selectedPreviousMatch,
          clubLogoUrl: selectedLink?.clubLogoUrl || '',
          clubName: selectedLink?.clubName || '',
          themeAccent: selectedLink?.themeAccent || '',
        } : null}
        onClose={() => setSelectedPreviousMatch(null)}
      />
      <ParentCalendarEventModal
        activeInvitationId={activeInvitationId}
        event={selectedCalendarEvent}
        onClose={() => { setSelectedCalendarEventId(''); setAvailableEventId('') }}
        onRespond={handleParentInvitationResponse}
        appPrompt={availableEventId && availableEventId === selectedCalendarEventId
          ? <ParentAppPrompt key={accessOwnerId} availability accessToken={session?.access_token} teamName={selectedLink?.teamName} />
          : null}
      />
      <ParentMatchActionModal
        action={parentMatchAction}
        goalCorrectionForm={goalCorrectionForm}
        isBusy={Boolean(activeMatchId) || isUpdatingPush}
        onCancel={closeParentMatchActionModal}
        onConfirm={handleParentMatchActionConfirm}
        onGoalCorrectionFormChange={(updates) => setGoalCorrectionForm((current) => ({ ...current, ...updates }))}
      />
    </>
  )
}

function ParentMatchActionModal({
  action,
  goalCorrectionForm,
  isBusy,
  onCancel,
  onConfirm,
  onGoalCorrectionFormChange,
}) {
  const modalCopy = getParentMatchActionModalCopy(action)
  const isGoalCorrection = action?.type === 'correctGoal'

  if (action?.type === 'timer' && action?.timerAction === 'start') {
    return (
      <StartMatchConfirmModal
        isBusy={isBusy}
        isOpen
        match={action.match}
        onCancel={onCancel}
        onConfirm={onConfirm}
        scorerLabel="Selected parent scorer"
      />
    )
  }

  return (
    <ConfirmModal
      cancelLabel="Cancel"
      confirmLabel={modalCopy.confirmLabel}
      isBusy={isBusy}
      isOpen={Boolean(action)}
      items={modalCopy.items}
      itemsTitle="Match Day action"
      message={modalCopy.message}
      onCancel={onCancel}
      onClose={onCancel}
      onConfirm={onConfirm}
      title={modalCopy.title}
    >
      {isGoalCorrection ? (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-black text-[#4b5f55]">Goal side</span>
            <select
              value={goalCorrectionForm.teamSide}
              onChange={(event) => onGoalCorrectionFormChange({ teamSide: event.target.value })}
              className={fieldClass}
            >
              <option value="club">Club</option>
              <option value="opponent">Opponent</option>
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-black text-[#4b5f55]">Scorer name</span>
              <input
                type="text"
                value={goalCorrectionForm.scorerName}
                onChange={(event) => onGoalCorrectionFormChange({ scorerName: event.target.value })}
                className={fieldClass}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-black text-[#4b5f55]">Scorer shirt number</span>
              <input
                type="text"
                value={goalCorrectionForm.scorerShirtNumber}
                onChange={(event) => onGoalCorrectionFormChange({ scorerShirtNumber: event.target.value })}
                className={fieldClass}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-black text-[#4b5f55]">Assist name</span>
              <input
                type="text"
                value={goalCorrectionForm.assistName}
                onChange={(event) => onGoalCorrectionFormChange({ assistName: event.target.value })}
                className={fieldClass}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-black text-[#4b5f55]">Assist shirt number</span>
              <input
                type="text"
                value={goalCorrectionForm.assistShirtNumber}
                onChange={(event) => onGoalCorrectionFormChange({ assistShirtNumber: event.target.value })}
                className={fieldClass}
              />
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-xs font-black text-[#4b5f55]">Minute</span>
            <input
              type="number"
              min="0"
              max="130"
              value={goalCorrectionForm.minute}
              onChange={(event) => onGoalCorrectionFormChange({ minute: event.target.value })}
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-black text-[#4b5f55]">Notes</span>
            <textarea
              rows={3}
              value={goalCorrectionForm.notes}
              onChange={(event) => onGoalCorrectionFormChange({ notes: event.target.value })}
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-black text-[#4b5f55]">Correction reason</span>
            <textarea
              rows={3}
              value={goalCorrectionForm.reason}
              onChange={(event) => onGoalCorrectionFormChange({ reason: event.target.value })}
              className={fieldClass}
            />
          </label>
        </div>
      ) : null}

    </ConfirmModal>
  )
}

function ParentMatchDayHero({ matches, onOpenGameMode, selectedLink }) {
  return (
    <section
      aria-labelledby="parent-match-day-hero-title"
      className="overflow-hidden rounded-xl border border-[var(--accent)] bg-[var(--panel-bg)] shadow-lg shadow-[#047857]/10"
      data-testid="parent-match-day-hero"
    >
      <div className="bg-[var(--accent-soft)] px-4 py-4 sm:px-6">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]">Today&apos;s Game Day</p>
        <h2 id="parent-match-day-hero-title" className="mt-1 text-2xl font-black tracking-tight text-[var(--text-primary)]">
          {matches.length === 1 ? 'Your match is ready' : `${matches.length} matches today`}
        </h2>
        <p className="mt-2 text-sm font-semibold leading-6 text-[var(--text-muted)]">
          Today&apos;s fixtures are ordered live first, then by upcoming kick-off, with completed matches last.
        </p>
      </div>
      <div className="grid gap-3 p-4 sm:p-5 lg:grid-cols-2">
        {matches.map((match, index) => {
          const venue = getMatchVenueDisplay(match)
          return (
            <article
              key={match.id}
              className={`rounded-lg border p-4 ${index === 0 ? 'border-[var(--accent)] bg-[var(--panel-soft)]' : 'border-[var(--border-color)] bg-[var(--panel-bg)]'}`}
              data-testid={`parent-match-day-hero-card-${match.id}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                  {String(match.status || 'scheduled').replace(/_/g, ' ')}
                </span>
                {match.isScorer ? (
                  <span className="rounded-full bg-[#047857] px-3 py-1 text-xs font-black text-white">You are today&apos;s scorer</span>
                ) : null}
              </div>
              <h3 className="mt-3 text-xl font-black text-[var(--text-primary)]">{getMatchDayDisplayName(match)}</h3>
              <dl className="mt-3 grid gap-2 text-sm font-semibold text-[var(--text-muted)] sm:grid-cols-2">
                <div><dt className="font-black text-[var(--text-primary)]">Kick-off</dt><dd>{getFixtureKickoffLabel(match)}</dd></div>
                <div><dt className="font-black text-[var(--text-primary)]">Home or away</dt><dd>{match.homeAway || 'To be confirmed'}</dd></div>
                <div><dt className="font-black text-[var(--text-primary)]">Kits</dt><dd><ClubKitDisplay clubId={selectedLink?.clubId || match.clubId} shirtChoice={match.shirtChoice} /><VenueDirectionsLinks match={match} /></dd></div>
                <div><dt className="font-black text-[var(--text-primary)]">Venue</dt><dd>{venue || 'To be confirmed'}</dd></div>
                <div><dt className="font-black text-[var(--text-primary)]">Player</dt><dd>{selectedLink?.playerName || 'Linked player'}</dd></div>
              </dl>
              {match.isScorer ? (
                <button
                  type="button"
                  onClick={() => onOpenGameMode(match)}
                  className={`${primaryButtonClass} mt-4 w-full sm:w-auto`}
                >
                  Open Game Mode
                </button>
              ) : (
                <p className="mt-4 rounded-lg border border-[var(--border-color)] bg-[var(--panel-soft)] px-3 py-2 text-sm font-semibold text-[var(--text-muted)]">
                  Fixture information only. Live scoring controls are available only to the selected scorer.
                </p>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}

function ParentSettingsPanel({
  linkedPlayers = [],
  onRemoveAccess,
  authUser,
  hasPushSubscription,
  isUpdatingPush,
  isSigningOut,
  onDisableNotifications,
  onEnableNotifications,
  onSignOut,
  onThemePreferenceChange,
  parentEmail,
  parentName,
  onNameSaved,
  pushState,
  resetPassword,
  selectedLink,
  themePreference,
}) {
  const { showToast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const themeOptions = ['system', 'light', 'dark']
  const requestedSettingsArea = String(searchParams.get('settingsArea') ?? '').trim()
  const settingsArea = parentSettingsAreas.some((area) => area.id === requestedSettingsArea)
    ? requestedSettingsArea
    : 'account'
  const [passwordData, setPasswordData] = useState({ password: '', confirmPassword: '' })
  const [statusMessage, setStatusMessage] = useState('')
  const [settingsError, setSettingsError] = useState('')
  const [isSavingPassword, setIsSavingPassword] = useState(false)
  const [isSendingReset, setIsSendingReset] = useState(false)
  const [isSendingVerification, setIsSendingVerification] = useState(false)
  const [communicationChannel, setCommunicationChannel] = useState('both')
  const [isLoadingCommunicationChannel, setIsLoadingCommunicationChannel] = useState(true)
  const [isSavingCommunicationChannel, setIsSavingCommunicationChannel] = useState(false)
  const [reauthenticationNonce, setReauthenticationNonce] = useState('')

  useEffect(() => {
    let mounted = true
    setIsLoadingCommunicationChannel(true)
    getParentCommunicationPreference()
      .then((preference) => {
        if (mounted) setCommunicationChannel(preference.communicationChannel || 'both')
      })
      .catch((error) => {
        if (mounted) setSettingsError(error.message || 'Communication settings could not be loaded.')
      })
      .finally(() => {
        if (mounted) setIsLoadingCommunicationChannel(false)
      })
    return () => { mounted = false }
  }, [])

  const clearMessages = () => {
    setStatusMessage('')
    setSettingsError('')
  }

  const handleSettingsAreaChange = (areaId) => {
    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.set('section', 'settings')
    nextSearchParams.set('settingsArea', areaId)
    setSearchParams(nextSearchParams)
  }

  const handlePasswordSubmit = async (event) => {
    event.preventDefault()

    setIsSavingPassword(true)
    clearMessages()

    try {
      if (passwordData.password !== passwordData.confirmPassword) {
        throw new Error('Passwords do not match.')
      }

      await updateSignedInPassword(passwordData.password, { nonce: reauthenticationNonce })
      setPasswordData({ password: '', confirmPassword: '' })
      setReauthenticationNonce('')
      setStatusMessage('Password updated.')
      showToast({ title: 'Password updated', message: 'Your password has been changed.' })
    } catch (error) {
      console.error(error)
      setSettingsError(error.message || 'Password could not be updated.')
      showToast({ title: 'Password not updated', message: error.message || 'Password could not be updated.', tone: 'error' })
    } finally {
      setIsSavingPassword(false)
    }
  }

  const handlePasswordReset = async () => {
    setIsSendingReset(true)
    clearMessages()

    try {
      await resetPassword(parentEmail || authUser?.email, 'parent')
      setStatusMessage('Password reset email sent if that account exists.')
      showToast({ title: 'Reset email sent', message: 'Check your inbox for the password reset link.' })
    } catch (error) {
      console.error(error)
      setSettingsError(error.message || 'Password reset email could not be sent.')
      showToast({ title: 'Reset email failed', message: error.message || 'Password reset email could not be sent.', tone: 'error' })
    } finally {
      setIsSendingReset(false)
    }
  }

  const handlePasswordVerification = async () => {
    setIsSendingVerification(true)
    clearMessages()

    try {
      await requestPasswordReauthentication()
      setStatusMessage('Verification code sent. Enter it before updating your password.')
    } catch (error) {
      console.error(error)
      setSettingsError(error.message || 'Verification code could not be sent.')
    } finally {
      setIsSendingVerification(false)
    }
  }

  const handleCommunicationChannelChange = async (nextChannel) => {
    if (isSavingCommunicationChannel || nextChannel === communicationChannel) return
    setIsSavingCommunicationChannel(true)
    clearMessages()
    try {
      const preference = await updateParentCommunicationPreference(nextChannel)
      setCommunicationChannel(preference.communicationChannel || nextChannel)
      setStatusMessage('Communication choice saved for your Parent account.')
      showToast({ title: 'Communication choice saved', message: 'The same choice now applies in the Parent portal and app.' })
    } catch (error) {
      setSettingsError(error.message || 'Communication settings could not be saved.')
    } finally {
      setIsSavingCommunicationChannel(false)
    }
  }

  return (
    <section className="space-y-4">
      <div className="space-y-4">
        <div className="rounded-lg border border-[#d7e5dc] bg-white p-4 shadow-sm shadow-[#047857]/10 sm:p-5">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
            <div className="min-w-0">
              <p className={eyebrowClass}>Settings</p>
              <h3 className="mt-2 text-2xl font-black tracking-tight text-[#101828]">Parent settings</h3>
              <p className={`mt-3 ${bodyTextClass}`}>
                Manage your family portal account, linked players, notifications, and display preference.
              </p>
            </div>
            <ParentPortalSignOutButton
              className="w-full sm:w-auto"
              isSigningOut={isSigningOut}
              onSignOut={onSignOut}
            />
          </div>
        </div>

        {statusMessage ? (
          <p className="rounded-lg border border-[#bbf7d0] bg-[#ecfdf5] px-4 py-3 text-sm font-black text-[#047857]">
            {statusMessage}
          </p>
        ) : null}

        {settingsError ? <NoticeBanner title="Settings not saved" message={settingsError} /> : null}

        <div className="flex max-w-full gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Parent settings areas">
          {parentSettingsAreas.map((area) => (
            <button
              key={area.id}
              type="button"
              role="tab"
              aria-selected={settingsArea === area.id}
              onClick={() => handleSettingsAreaChange(area.id)}
              className={`${settingsArea === area.id ? primaryButtonClass : secondaryButtonClass} shrink-0`}
            >
              {area.label}
            </button>
          ))}
        </div>

        {settingsArea === 'account' ? (
          <>
            <ParentAccountContactPanel
              parentEmail={parentEmail}
              parentName={parentName}
              onNameSaved={onNameSaved}
              selectedLink={selectedLink}
            />

            <div className={panelClass}>
              <p className="text-xs font-black uppercase tracking-[0.16em] text-[#4b5f55]">Linked players</p>
              {linkedPlayers.filter((link, index, list) => ['parent', 'family'].includes(link.linkType || 'parent') && list.findIndex((item) => item.playerId === link.playerId && ['parent', 'family'].includes(item.linkType || 'parent')) === index).map((link) => (
                <div key={link.playerId} className="mt-3 flex items-center gap-3 rounded-lg border border-[#d7e5dc] p-4">
                  <div className="min-w-0 flex-1">
                  <p className="text-lg font-black text-[#101828]">{link.playerName || 'Linked player'}</p>
                  <p className={bodyTextClass}>{link.clubName} {link.teamName ? `| ${link.teamName}` : ''}</p>
                  </div>
                  <button type="button" onClick={() => onRemoveAccess?.(link)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" title={`Remove my access to ${link.playerName || 'this player'}`} aria-label={`Remove my access to ${link.playerName || 'this player'}`}><FanIcon name="remove" /></button>
                </div>
              ))}
              {!linkedPlayers.some((link) => ['parent', 'family'].includes(link.linkType || 'parent')) ? <p className={`mt-2 ${bodyTextClass}`}>No linked players. Your account is still available. Ask your club for an invitation to link a player.</p> : null}
            </div>
          </>
        ) : null}

        {settingsArea === 'security' ? (
          <form className={panelClass} onSubmit={handlePasswordSubmit}>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-[#4b5f55]">Password</p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-black text-[#4b5f55]">New password</span>
                <PasswordInput label="New password"
                  value={passwordData.password}
                  onChange={(event) => setPasswordData((current) => ({ ...current, password: event.target.value }))}
                  minLength={PASSWORD_MIN_LENGTH}
                  autoComplete="new-password"
                  className={fieldClass}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-black text-[#4b5f55]">Confirm password</span>
                <PasswordInput label="Confirm password"
                  value={passwordData.confirmPassword}
                  onChange={(event) => setPasswordData((current) => ({ ...current, confirmPassword: event.target.value }))}
                  minLength={PASSWORD_MIN_LENGTH}
                  autoComplete="new-password"
                  className={fieldClass}
                />
              </label>
            </div>
            <p className={`mt-3 ${bodyTextClass}`}>{PASSWORD_POLICY_SUMMARY}</p>
            <label className="mt-3 block">
              <span className="mb-1 block text-xs font-black text-[#4b5f55]">Verification code, when requested</span>
              <input
                type="text"
                inputMode="numeric"
                value={reauthenticationNonce}
                onChange={(event) => setReauthenticationNonce(event.target.value.replace(/\D/g, '').slice(0, 8))}
                autoComplete="one-time-code"
                className={fieldClass}
              />
            </label>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <button type="submit" disabled={isSavingPassword || !passwordData.password || !passwordData.confirmPassword} className={primaryButtonClass}>
                {isSavingPassword ? 'Updating...' : 'Update password'}
              </button>
              <button type="button" onClick={handlePasswordVerification} disabled={isSendingVerification} className={secondaryButtonClass}>
                {isSendingVerification ? 'Sending...' : 'Send verification code'}
              </button>
              <button type="button" onClick={handlePasswordReset} disabled={isSendingReset} className={secondaryButtonClass}>
                {isSendingReset ? 'Sending...' : 'Send reset email'}
              </button>
            </div>
          </form>
        ) : null}

        {settingsArea === 'display' ? (
          <div className="space-y-4">
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
              <div className={panelClass}>
              <p className="text-xs font-black uppercase tracking-[0.16em] text-[#4b5f55]">Theme preference</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {themeOptions.map((option) => {
                  const isSelected = themePreference === option
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => onThemePreferenceChange(option)}
                      aria-pressed={isSelected}
                      className={[
                        'min-h-11 rounded-lg border px-3 py-2 text-sm font-black capitalize transition',
                        isSelected
                          ? 'border-[#047857] bg-[#ecfdf5] text-[#101828]'
                          : 'border-[#d7e5dc] bg-[#f7faf8] text-[#4b5f55] hover:border-[#047857] hover:bg-white',
                      ].join(' ')}
                    >
                      {option}
                    </button>
                  )
                })}
              </div>
              <p className={`mt-3 ${bodyTextClass}`}>
                System, Light, and Dark only change this device preference. Club colours still come from the linked player workspace.
              </p>
              </div>
              <PushNotificationPanel
                hasPushSubscription={hasPushSubscription}
                isUpdatingPush={isUpdatingPush}
                onDisable={onDisableNotifications}
                onEnable={onEnableNotifications}
                pushState={pushState}
              />
            </div>

            <div className={panelClass}>
              <p className="text-xs font-black uppercase tracking-[0.16em] text-[#4b5f55]">Communication choice</p>
              <h4 className="mt-2 text-xl font-black text-[#101828]">How should the club contact you?</h4>
              <p className={`mt-2 ${bodyTextClass}`}>This account-wide choice is shared with the Football Player Parents app. Existing accounts use Both unless changed.</p>
              <div className="mt-4 grid gap-2 sm:grid-cols-3" role="group" aria-label="Parent communication choice">
                {[
                  { id: 'app', label: 'App notifications', copy: 'Use Parent app alerts only.' },
                  { id: 'email', label: 'Email', copy: 'Use email only.' },
                  { id: 'both', label: 'Both', copy: 'Use app alerts and email.' },
                ].map((option) => {
                  const isSelected = communicationChannel === option.id
                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={isLoadingCommunicationChannel || isSavingCommunicationChannel}
                      aria-pressed={isSelected}
                      onClick={() => void handleCommunicationChannelChange(option.id)}
                      className={`min-h-24 rounded-xl border p-3 text-left transition focus:outline-none focus:ring-2 focus:ring-[#bbf7d0] disabled:cursor-not-allowed disabled:opacity-60 ${isSelected ? 'border-[#047857] bg-[#ecfdf5]' : 'border-[#d7e5dc] bg-[#f7faf8] hover:border-[#047857]'}`}
                    >
                      <span className="block text-sm font-black text-[#101828]">{option.label}</span>
                      <span className="mt-1 block text-xs font-semibold leading-5 text-[#60756a]">{option.copy}</span>
                    </button>
                  )
                })}
              </div>
              {communicationChannel !== 'email' && !hasPushSubscription ? <p className="mt-3 text-sm font-bold text-[#92400e]">App notifications are selected, but notifications are not enabled on this browser. You can enable them above or use the Parent app.</p> : null}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}

function ParentAccountContactPanel({ parentEmail, parentName, onNameSaved, selectedLink }) {
  const contact = getParentSettingsContact(selectedLink)
  const displayName = String(parentName ?? '').trim() || 'Parent or guardian'
  const email = String(parentEmail ?? selectedLink?.email ?? '').trim() || 'No email shown'
  const [nameDraft, setNameDraft] = useState(displayName)
  const [isSavingName, setIsSavingName] = useState(false)
  const [nameError, setNameError] = useState('')

  useEffect(() => { setNameDraft(displayName) }, [displayName])

  async function saveName(event) {
    event.preventDefault()
    if (isSavingName) return
    setIsSavingName(true)
    setNameError('')
    try {
      const profile = await updateParentPortalDisplayName({ displayName: nameDraft })
      onNameSaved?.(profile)
    } catch (error) {
      setNameError(error?.message || 'Your name could not be updated.')
    } finally {
      setIsSavingName(false)
    }
  }

  return (
    <section className={softPanelClass} aria-labelledby="parent-account-contact-heading">
      <p className={eyebrowClass}>Account details</p>
      <h4 id="parent-account-contact-heading" className="mt-2 text-xl font-black text-[#101828]">
        Profile and contact details
      </h4>
      <p className={`mt-3 ${bodyTextClass}`}>
        Your name is shared across your Football Player account. The club manages contact details.
      </p>
      <p className={`mt-1 ${bodyTextClass}`}>{contact.message}</p>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-[#d7e5dc] bg-white px-4 py-3">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[#4b5f55]">Display name</p>
          <form className="mt-2 space-y-2" onSubmit={saveName}>
            <input aria-label="Profile name" className="min-h-12 w-full border-b border-[#d7e5dc] bg-white px-2 text-sm text-[#101828]" maxLength={80} minLength={2} onChange={(event) => setNameDraft(event.target.value)} required value={nameDraft} />
            <button className={secondaryButtonClass} disabled={isSavingName || nameDraft.trim() === displayName} type="submit">{isSavingName ? 'Saving...' : 'Save name'}</button>
            {nameError ? <p role="alert" className="text-sm text-red-700">{nameError}</p> : null}
          </form>
        </div>
        <div className="rounded-lg border border-[#d7e5dc] bg-white px-4 py-3">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[#4b5f55]">Email address</p>
          <p className="mt-2 break-words text-sm font-black text-[#101828]">{email}</p>
          <p className="mt-1 text-xs font-semibold text-[#60756a]">Read-only</p>
        </div>
      </div>

      {contact.emails.length > 0 ? (
        <div className="mt-4 rounded-lg border border-[#d7e5dc] bg-white px-4 py-3">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[#4b5f55]">{contact.label} contact</p>
          <div className="mt-2 flex flex-col gap-2">
            {contact.emails.map((emailAddress) => (
              <a
                key={emailAddress}
                href={`mailto:${emailAddress}`}
                className="break-words text-sm font-black text-[#047857] underline-offset-4 hover:underline"
              >
                {emailAddress}
              </a>
            ))}
          </div>
        </div>
      ) : (
        <p className={`mt-4 rounded-lg border border-[#d7e5dc] bg-white px-4 py-3 ${bodyTextClass}`}>
          No contact email is available in the portal yet.
        </p>
      )}
    </section>
  )
}

function toDateOnly(value) {
  const parsedDate = new Date(value)
  return Number.isNaN(parsedDate.getTime()) ? '' : parsedDate.toISOString().slice(0, 10)
}

function toTimeOnly(value) {
  const normalizedValue = String(value ?? '').trim()
  return /^\d{2}:\d{2}/.test(normalizedValue) ? normalizedValue.slice(0, 5) : ''
}

function buildParentCalendarEvents({ childName = '', invitationEvents = [], matches = [], sharedCalendarEvents = [] }) {
  const invitationGroupsByEventId = new Map(
    invitationEvents.map((group) => [String(group.eventId), group]),
  )
  const sharedEventIds = new Set(sharedCalendarEvents.map((event) => String(event.id)))

  const sharedEvents = expandInvitedParentCalendarSeries(sharedCalendarEvents)
    .map((event) => {
      const invitationGroup = invitationGroupsByEventId.get(String(event.id))

      return {
        id: `calendar:${event.id}${event.occurrenceKey ? `:${event.occurrenceKey}` : ''}`,
        sourceId: event.id,
        sourceType: 'parent-calendar-event',
        date: toDateOnly(event.startsAt),
        time: toTimeOnly(event.startsAt),
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        eventStatus: event.cancelledAt ? 'cancelled' : 'scheduled',
        cancelledAt: event.cancelledAt,
        type: event.eventType === 'general' ? 'club-event' : event.eventType,
        title: event.title || 'Shared event',
        description: [event.location, event.notes].filter(Boolean).join(', '),
        isClubWide: event.isClubWide === true,
        location: event.location,
        teamName: event.teamName || invitationGroup?.teamName || '',
        childId: invitationGroup?.childId || '',
        childName: invitationGroup?.childName || childName || 'Linked player',
        invitations: (invitationGroup?.invitations || []).filter(invitation =>
          !event.occurrenceKey || invitation.invitationType !== 'training_attendance'
          || toDateOnly(invitation.eventStart) === event.occurrenceKey),
        editable: false,
        data: event,
      }
    })
    .filter((event) => event.date)

  const inviteEvents = invitationEvents
    .filter((group) => group.sourceEventType !== 'match_day')
    .filter((group) => !sharedEventIds.has(String(group.eventId)))
    .map((group) => ({
      id: `invitation-event:${group.eventId}:${group.childId}:${group.eventStatus === 'cancelled' ? String(group.eventStart).slice(0, 10) : ''}`,
      sourceId: group.eventId,
      sourceType: 'parent-invitation-event',
      date: toDateOnly(group.eventStart),
      time: toTimeOnly(group.eventStart),
      startsAt: group.eventStart,
      endsAt: group.eventEnd,
      eventStatus: group.eventStatus,
      cancellationReason: group.cancellationReason,
      type: group.eventType === 'general' ? 'club-event' : group.eventType,
      title: group.eventTitle || 'Invited event',
      description: [group.eventLocation, group.teamName].filter(Boolean).join(', '),
      location: group.eventLocation,
      teamName: group.teamName || '',
      childId: group.childId || '',
      childName: group.childName || childName || 'Linked player',
      invitations: group.invitations,
      editable: false,
      data: group,
    }))
    .filter((event) => event.date)

  const matchEvents = matches
    .filter((match) => match.status !== 'cancelled' || match.showCancelled === true)
    .map((match) => {
      const invitationGroup = invitationGroupsByEventId.get(String(match.id))
      const kickoffTimeTbc = isFixtureKickoffTimeTbc(match.kickoffTimeTbc)
      const kickoffLabel = getFixtureKickoffLabel(match)

      return {
        id: `match:${match.id}`,
        sourceId: match.id,
        sourceType: 'parent-match-day',
        date: match.matchDate || '',
        time: kickoffLabel,
        startsAt: kickoffTimeTbc ? '' : invitationGroup?.eventStart || (match.matchDate && match.kickoffTime ? `${match.matchDate}T${match.kickoffTime}` : ''),
        endsAt: kickoffTimeTbc ? '' : invitationGroup?.eventEnd || '',
        eventStatus: match.status,
        type: 'match-day',
        title: getMatchDayDisplayName(match),
        description: [!kickoffTimeTbc && match.arrivalTime ? `Meet ${match.arrivalTime}` : '', kickoffLabel ? `Kick-off ${kickoffLabel}` : '', getMatchDayShirtChoiceLabel(match.shirtChoice), getMatchVenueDisplay(match)].filter(Boolean).join(', '),
        location: getMatchCalendarLocation(match),
        teamName: match.teamName || invitationGroup?.teamName || '',
        childId: invitationGroup?.childId || '',
        childName: invitationGroup?.childName || childName || 'Linked player',
        invitations: invitationGroup?.invitations || [],
        editable: false,
        data: match,
      }
    })
    .filter((event) => event.date)

  const uniqueEvents = new Map()
  ;[...sharedEvents, ...inviteEvents, ...matchEvents].forEach((event) => {
    uniqueEvents.set(event.id, event)
  })

  return Array.from(uniqueEvents.values())
    .map((event) => ({
      ...event,
      calendarVisualState: getParentCalendarVisualState(event),
    }))
    .sort((left, right) =>
      left.date.localeCompare(right.date) ||
      String(left.time || '').localeCompare(String(right.time || '')) ||
      left.title.localeCompare(right.title),
    )
}

function getMatchVolunteerRequestLabels(match = {}) {
  return [
    match.requestScorer !== false ? 'Scorer' : '',
    match.requestLinesman === true ? 'Linesman' : '',
    match.requestReferee === true ? 'Referee' : '',
  ].filter(Boolean)
}

const parentAvailabilityStatusLabels = {
  pending: 'Awaiting response',
  available: 'Available',
  unavailable: 'Unavailable',
  maybe: 'Maybe',
  expired: 'Expired',
}

const parentVolunteerResponseLabels = {
  yes: 'Yes',
  no: 'No',
  no_response: 'No response',
}

const parentVolunteerRoleConfigs = [
  {
    key: 'scorer',
    label: 'Scorer',
    requestKey: 'requestScorer',
    responseKey: 'volunteerScorerResponse',
  },
  {
    key: 'linesman',
    label: 'Linesman',
    requestKey: 'requestLinesman',
    responseKey: 'volunteerLinesmanResponse',
  },
  {
    key: 'referee',
    label: 'Referee',
    requestKey: 'requestReferee',
    responseKey: 'volunteerRefereeResponse',
  },
]

function getParentAvailabilityStatusLabel(value) {
  return parentAvailabilityStatusLabels[String(value || 'pending').toLowerCase()] || 'Awaiting response'
}

function getParentVolunteerResponseLabel(value) {
  return parentVolunteerResponseLabels[String(value || 'no_response').toLowerCase()] || 'No response'
}

function getParentMatchResponseRows(match = {}) {
  const rows = [
    ['Availability', getParentAvailabilityStatusLabel(match.availabilityStatus)],
    ['Squad decision', getMatchDaySquadDecisionLabel(match.squadDecisionState, { parent: true })],
  ]

  if (match.requestScorer !== false) {
    rows.push(['Scorer', getParentVolunteerResponseLabel(match.volunteerScorerResponse)])
  }

  if (match.requestLinesman === true) {
    rows.push(['Linesman', getParentVolunteerResponseLabel(match.volunteerLinesmanResponse)])
  }

  if (match.requestReferee === true) {
    rows.push(['Referee', getParentVolunteerResponseLabel(match.volunteerRefereeResponse)])
  }

  return rows
}

function isRoleRequested(match = {}, roleConfig) {
  if (roleConfig.key === 'scorer') {
    return match.requestScorer !== false
  }

  return match[roleConfig.requestKey] === true
}

function getParentSelectedRoleAssignment(match = {}, roleKey) {
  const assignments = Array.isArray(match.roleAssignments) ? match.roleAssignments : []
  return assignments.find((assignment) => assignment.role === roleKey) || null
}

function isParentSelectedForRole(match = {}, selectedLink = null, roleConfig) {
  const assignment = getParentSelectedRoleAssignment(match, roleConfig.key)
  const selectedLinkId = String(selectedLink?.id || '')

  if (assignment?.isCurrentParent === true) {
    return true
  }

  if (selectedLinkId && String(assignment?.parentLinkId || '') === selectedLinkId) {
    return true
  }

  return roleConfig.key === 'scorer' && match.isScorer === true
}

function getParentRoleSelectionRows(match = {}, selectedLink = null) {
  return parentVolunteerRoleConfigs
    .filter((roleConfig) => isRoleRequested(match, roleConfig))
    .map((roleConfig) => {
      const response = String(match[roleConfig.responseKey] || 'no_response').toLowerCase()
      const assignment = getParentSelectedRoleAssignment(match, roleConfig.key)
      const isSelected = isParentSelectedForRole(match, selectedLink, roleConfig)
      const roleLabel = roleConfig.label.toLowerCase()

      if (isSelected) {
        return {
          key: roleConfig.key,
          label: roleConfig.label,
          badge: 'Selected',
          tone: 'selected',
          detail: `You have been selected as ${roleLabel} for this fixture.`,
          isSelected: true,
        }
      }

      if (response === 'yes' && assignment) {
        return {
          key: roleConfig.key,
          label: roleConfig.label,
          badge: 'Not selected',
          tone: 'waiting',
          detail: `You volunteered for ${roleLabel}. Another volunteer has been selected.`,
          isSelected: false,
        }
      }

      if (response === 'yes') {
        return {
          key: roleConfig.key,
          label: roleConfig.label,
          badge: 'Waiting',
          tone: 'waiting',
          detail: `You volunteered for ${roleLabel}. The team has not selected anyone yet.`,
          isSelected: false,
        }
      }

      if (response === 'no') {
        return {
          key: roleConfig.key,
          label: roleConfig.label,
          badge: 'Not available',
          tone: 'quiet',
          detail: `You said you cannot help as ${roleLabel}.`,
          isSelected: false,
        }
      }

      return {
        key: roleConfig.key,
        label: roleConfig.label,
        badge: 'No response',
        tone: 'quiet',
        detail: `No ${roleLabel} volunteer response has been recorded yet.`,
        isSelected: false,
      }
    })
}

function attachParentCalendarContext(event, link) {
  const contextLabel = event.isClubWide ? 'Club-wide' : formatParentChildTeamLabel(link)

  return {
    ...event,
    id: `${link.id}:${event.id}`,
    contextLabel,
    childName: String(link?.playerName ?? '').trim() || 'Linked player',
    teamName: event.teamName || String(link?.teamName ?? '').trim() || '',
  }
}

function getAllLinkedParentCalendarDedupeKey(event) {
  if (event?.sourceType === 'parent-calendar-event' && event?.isClubWide === true) {
    return `${event.sourceType}:${event.sourceId}`
  }

  return ''
}

function buildAllLinkedParentCalendarEvents({ calendarItemsByLinkId = {}, links = [] } = {}) {
  const allEvents = []
  const clubWideEventsBySource = new Map()

  links.forEach((link) => {
    const items = calendarItemsByLinkId[link.id]

    if (!items) {
      return
    }

    buildParentCalendarEvents(items).forEach((event) => {
      const calendarEvent = attachParentCalendarContext(event, link)
      const dedupeKey = getAllLinkedParentCalendarDedupeKey(calendarEvent)

      if (dedupeKey) {
        clubWideEventsBySource.set(dedupeKey, {
          ...calendarEvent,
          id: `club-wide:${calendarEvent.sourceType}:${calendarEvent.sourceId}`,
        })
        return
      }

      allEvents.push(calendarEvent)
    })
  })

  clubWideEventsBySource.forEach((event) => {
    allEvents.push(event)
  })

  return allEvents.sort((left, right) =>
    left.date.localeCompare(right.date) ||
    String(left.time || '').localeCompare(String(right.time || '')) ||
    left.contextLabel.localeCompare(right.contextLabel) ||
    left.title.localeCompare(right.title),
  )
}

function ParentOverviewPanel({
  matchdayPolicy,
  activeMatches,
  calendarEvents,
  eventInvites,
  isLoading,
  onSelectSection,
  playerResources,
  previousMatches,
  selectedLink,
}) {
  const nextMatch = activeMatches[0]
  const nextCalendarEvent = calendarEvents[0]
  const engagementSummary = getParentEngagementSummary([...activeMatches, ...previousMatches])
  const overviewItems = [
    {
      id: 'calendar',
      label: 'Calendar',
      count: calendarEvents.length,
      title: nextCalendarEvent ? nextCalendarEvent.title : 'No shared dates yet',
      detail: nextCalendarEvent ? [nextCalendarEvent.date, nextCalendarEvent.time].filter(Boolean).join(', ') : 'Shared dates will appear when the club opens them to parents.',
    },
    {
      id: 'invites',
      label: 'Invites',
      count: eventInvites.length,
      title: eventInvites.length > 0 ? `${eventInvites.length} invite${eventInvites.length === 1 ? '' : 's'} available` : 'No invites waiting',
      detail: eventInvites.length > 0 ? 'Open invites to review session and event details.' : 'Invites stay quiet until the club shares one.',
    },
    {
      id: 'matches',
      label: 'Match cards',
      count: activeMatches.length,
      title: nextMatch ? getMatchDayDisplayName(nextMatch) : 'No active match card',
      detail: nextMatch
        ? `${formatMatchDate(nextMatch)} | Availability: ${getParentAvailabilityStatusLabel(nextMatch.availabilityStatus)} | Squad: ${getMatchDaySquadDecisionLabel(nextMatch.squadDecisionState, { parent: true })}`
        : 'Live and upcoming match cards appear only when shared.',
    },
    {
      id: 'results',
      label: 'Results',
      count: previousMatches.length,
      title: previousMatches.length > 0 ? `${previousMatches.length} previous result${previousMatches.length === 1 ? '' : 's'}` : 'No shared results yet',
      detail: previousMatches.length > 0 ? 'Open results to review completed match cards.' : 'Completed shared match cards will appear here.',
    },
    {
      id: 'resources',
      label: 'Resources',
      count: playerResources.length,
      title: playerResources.length > 0 ? `${playerResources.length} resource${playerResources.length === 1 ? '' : 's'} shared` : 'No shared resources yet',
      detail: playerResources.length > 0 ? 'Open resources to view links shared for this player.' : 'Coach-only resources stay hidden until the club shares them.',
    },
  ]
  const allowedOverviewItems = overviewItems.filter((item) => isParentSectionAllowed(selectedLink, item.id, matchdayPolicy))
  const sharedItemCount = allowedOverviewItems.reduce((total, item) => total + item.count, 0)
  const visibleOverviewItems = isLoading ? allowedOverviewItems : allowedOverviewItems.filter((item) => item.count > 0)

  return (
    <section className="rounded-lg border border-[#d7e5dc] bg-white p-4 shadow-sm shadow-[#047857]/10 sm:p-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className={eyebrowClass}>Overview</p>
          <h3 className="mt-2 text-2xl font-black tracking-tight text-[#101828]">What's shared</h3>
          <p className={`mt-3 ${bodyTextClass}`}>
            {selectedLink
              ? 'Dates, invites, match cards, resources, and results appear here when the club shares them.'
              : noChildMessage}
          </p>
        </div>
        <p className="rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-2 text-sm font-black text-[#4b5f55]">
          {isLoading ? 'Loading...' : `${sharedItemCount} shared items`}
        </p>
      </div>

      {!isLoading && selectedLink && sharedItemCount === 0 ? (
        <div className="mt-5 rounded-lg border border-dashed border-[#b8cbc0] bg-[#f7faf8] p-4">
          <p className="text-base font-black text-[#101828]">Nothing has been shared yet.</p>
          <p className={`mt-2 ${bodyTextClass}`}>
            When the club shares dates, invites, match cards, resources, messages, or results, they'll appear here.
          </p>
        </div>
      ) : null}

      {visibleOverviewItems.length > 0 ? (
        <div className="mt-5 grid gap-2">
          {visibleOverviewItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className="flex w-full items-start justify-between gap-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-3 text-left transition hover:border-[#047857] hover:bg-white"
            >
              <span className="min-w-0">
                <span className="block text-sm font-black text-[#101828]">{item.label}</span>
                <span className="mt-1 block text-sm font-semibold leading-6 text-[#4b5f55]">{item.title}</span>
                <span className="mt-1 block text-xs font-semibold leading-5 text-[#60756a]">{item.detail}</span>
              </span>
              <span className="shrink-0 rounded-full border border-[#d7e5dc] bg-white px-2 py-1 text-xs font-black text-[#047857]">
                {isLoading ? '...' : item.count}
              </span>
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-5 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-[#4b5f55]">Family activity</p>
            <h4 className="mt-2 text-lg font-black text-[#101828]">Helper summary</h4>
          </div>
          <p className="text-sm font-black text-[#4b5f55]">Only parent-visible match cards are counted.</p>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <div className="rounded-lg border border-[#d7e5dc] bg-white px-3 py-3">
            <p className="text-2xl font-black text-[#101828]">{engagementSummary.helperOffersReceived}</p>
            <p className="mt-1 text-xs font-black uppercase tracking-[0.12em] text-[#4b5f55]">Scorer offers received</p>
          </div>
          <div className="rounded-lg border border-[#d7e5dc] bg-white px-3 py-3">
            <p className="text-2xl font-black text-[#101828]">{engagementSummary.helperOffersAnswered}</p>
            <p className="mt-1 text-xs font-black uppercase tracking-[0.12em] text-[#4b5f55]">Interest sent</p>
          </div>
          <div className="rounded-lg border border-[#d7e5dc] bg-white px-3 py-3">
            <p className="text-2xl font-black text-[#101828]">{engagementSummary.selectedScorerCount}</p>
            <p className="mt-1 text-xs font-black uppercase tracking-[0.12em] text-[#4b5f55]">Selected scorer roles</p>
          </div>
        </div>
      </div>
    </section>
  )
}

function ParentCalendarPanel({
  calendarCursor,
  calendarEvents,
  calendarScope,
  calendarView,
  isLoading,
  links,
  onCursorChange,
  onOpenEvent,
  onScopeChange,
  onViewChange,
  selectedLink,
}) {
  if (!selectedLink) {
    return (
      <section className="rounded-lg border border-[#d7e5dc] bg-white p-4 shadow-sm shadow-[#047857]/10 sm:p-5">
        <p className={eyebrowClass}>Calendar</p>
        <h3 className="mt-2 text-2xl font-black tracking-tight text-[#101828]">Family calendar</h3>
        <p className={`mt-4 ${emptyClass}`}>{noChildMessage}</p>
      </section>
    )
  }

  return (
    <section className="space-y-3">
      <div className="rounded-lg border border-[#d7e5dc] bg-white p-3 shadow-sm shadow-[#047857]/10">
        <p className="text-xs font-black uppercase tracking-[0.16em] text-[#4b5f55]">Calendar view</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {[
            { id: 'selected', label: 'Selected player/team only' },
            { id: 'all', label: 'All linked players' },
          ].map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => onScopeChange(option.id)}
              aria-pressed={calendarScope === option.id}
              disabled={option.id === 'all' && links.length < 2}
              className={[
                'min-h-11 rounded-lg border px-3 py-2 text-sm font-black transition disabled:cursor-not-allowed disabled:opacity-60',
                calendarScope === option.id
                  ? 'border-[#047857] bg-[#047857] text-white'
                  : 'border-[#d7e5dc] bg-[#f7faf8] text-[#101828] hover:border-[#047857] hover:bg-white',
              ].join(' ')}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className={`mt-3 ${bodyTextClass}`}>
          {calendarScope === 'all'
            ? 'Showing parent-visible calendar items across every linked player/team context.'
            : `Showing parent-visible calendar items for ${formatParentChildTeamLabel(selectedLink)}.`}
        </p>
      </div>
      <FootballCalendar
        cursor={calendarCursor}
        description={calendarScope === 'all'
          ? 'Sessions, match days, response deadlines, and shared development updates for all linked players.'
          : 'Sessions, match days, response deadlines, and shared development updates.'}
        events={calendarEvents}
        isLoading={isLoading}
        onCursorChange={onCursorChange}
        onOpenEvent={onOpenEvent}
        onViewChange={onViewChange}
        title="Activity"
        view={calendarView}
      />
      {!isLoading && calendarEvents.length === 0 ? (
        <p className={emptyClass}>
          {calendarScope === 'all'
            ? 'No shared calendar activity is available for linked players yet. When the club shares parent-visible dates, they will appear here.'
            : 'No shared calendar activity is available for this player yet. When the club shares a parent-visible date, it will appear here.'}
        </p>
      ) : null}
    </section>
  )
}

function ParentMatchCardsPanel({
  activeMatchId,
  activeMatches,
  clockNow,
  goalForms,
  handleAddGoal,
  handleCorrectGoal,
  handlePlayerPick,
  handleScoreSave,
  handleShootoutKick,
  handleVoidShootoutKick,
  handleTimerAction,
  handleVolunteer,
  hideTodayMatches,
  isLoading,
  onBackToMatches,
  onOpenGameMode,
  onOpenSection,
  onSelectMatch,
  previousMatches,
  requestedMatchDayId,
  selectedLink,
  setScoreDrafts,
  scoreDrafts,
  scorerGameModeMatchId,
  setScorerGameModeMatchId,
  squadPlayers,
  todayMatches,
  updateGoalForm,
}) {
  const visibleActiveMatches = sortParentMatchWorkspace(activeMatches)
  const requestedMatch = visibleActiveMatches.find((match) => match.id === requestedMatchDayId) ?? null
  const selectedMatch = requestedMatch ?? visibleActiveMatches[0] ?? null
  const showMobileDetail = Boolean(requestedMatch) || visibleActiveMatches.length === 1
  const priorityMatch = visibleActiveMatches[0] ?? null

  return (
    <section className="space-y-3" aria-labelledby="parent-match-workspace-title">
      <header className="rounded-lg border border-[#d7e5dc] bg-white p-4 shadow-sm shadow-[#047857]/10 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className={eyebrowClass}>Live and upcoming</p>
            <h3 id="parent-match-workspace-title" className="mt-2 text-2xl font-black tracking-tight text-[#101828]">Match cards</h3>
            <p className={`mt-2 ${bodyTextClass}`}>Choose one match to review. Your response and match status stay near the top.</p>
          </div>
          <p className="text-sm font-black text-[#4b5f55]">{activeMatches.length} active</p>
        </div>
      </header>

      {todayMatches.length > 0 && !scorerGameModeMatchId ? (
        <ParentMatchPrioritySummary
          match={priorityMatch}
          onOpenGameMode={onOpenGameMode}
          onSelectMatch={onSelectMatch}
          selectedLink={selectedLink}
        />
      ) : null}

      {!selectedLink ? (
        <p className={emptyClass}>{noChildMessage}</p>
      ) : isLoading ? (
        <p className={emptyClass}>Loading match cards...</p>
      ) : visibleActiveMatches.length > 0 ? (
        <div className="grid items-start gap-3 md:grid-cols-[minmax(15rem,20rem)_minmax(0,1fr)]">
          <aside className={showMobileDetail ? 'hidden md:block' : 'block'} aria-label="Match list">
            <div className="rounded-lg border border-[#d7e5dc] bg-white p-3 shadow-sm shadow-[#047857]/10 md:max-h-[42rem] md:overflow-y-auto">
              <div className="flex items-center justify-between gap-3 px-1 pb-3">
                <div>
                  <p className="text-sm font-black text-[#101828]">Upcoming matches</p>
                  <p className="mt-1 text-xs font-semibold text-[#4b5f55]">Response needs appear first.</p>
                </div>
                <span className="rounded-full border border-[#d7e5dc] bg-[#f7faf8] px-2 py-1 text-xs font-black text-[#047857]">
                  {visibleActiveMatches.length}
                </span>
              </div>
              <div className="grid gap-2">
                {visibleActiveMatches.map((match) => (
                  <ParentMatchListItem
                    key={match.id}
                    isSelected={selectedMatch?.id === match.id}
                    match={match}
                    onSelect={onSelectMatch}
                  />
                ))}
              </div>
              <div className="mt-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-black text-[#101828]">Previous matches</p>
                    <p className="mt-1 text-xs font-semibold text-[#4b5f55]">{previousMatches.length} shared result{previousMatches.length === 1 ? '' : 's'}</p>
                  </div>
                  <button type="button" onClick={() => onOpenSection('results')} className={secondaryButtonClass}>
                    Open history
                  </button>
                </div>
              </div>
            </div>
          </aside>

          <div className={showMobileDetail ? 'block' : 'hidden md:block'}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 md:hidden">
              <button type="button" onClick={onBackToMatches} className={secondaryButtonClass}>
                Back to matches
              </button>
              <button type="button" onClick={() => onOpenSection('results')} className={secondaryButtonClass}>
                Previous matches
              </button>
            </div>
            {selectedMatch ? (
              <ParentMatchCard
                activeMatchId={activeMatchId}
                goalForm={goalForms[selectedMatch.id] ?? EMPTY_GOAL_FORM}
                match={selectedMatch}
                onAddGoal={handleAddGoal}
                onCorrectGoal={handleCorrectGoal}
                onGoalFormChange={updateGoalForm}
                onOpenResponses={() => onOpenSection('invites')}
                onPlayerPick={handlePlayerPick}
                onScoreDraftChange={(updates) => setScoreDrafts((currentDrafts) => ({
                  ...currentDrafts,
                  [selectedMatch.id]: {
                    homeScore: selectedMatch.homeScore,
                    awayScore: selectedMatch.awayScore,
                    ...(currentDrafts[selectedMatch.id] ?? {}),
                    ...updates,
                  },
                }))}
                onScoreSave={handleScoreSave}
                onShootoutKick={handleShootoutKick}
                onVoidShootoutKick={handleVoidShootoutKick}
                onTimerAction={handleTimerAction}
                onToggleGameMode={() => setScorerGameModeMatchId((currentMatchId) => currentMatchId === selectedMatch.id ? '' : selectedMatch.id)}
                onVolunteer={handleVolunteer}
                now={clockNow}
                players={squadPlayers}
                scoreDraft={scoreDrafts[selectedMatch.id] ?? { homeScore: selectedMatch.homeScore, awayScore: selectedMatch.awayScore }}
                isGameMode={scorerGameModeMatchId === selectedMatch.id}
                selectedLink={selectedLink}
                suppressGameModeEntry={hideTodayMatches && selectedMatch.isToday}
              />
            ) : null}
          </div>
        </div>
      ) : (
        <div className="grid gap-3">
          <p className={emptyClass}>
            No match cards are shared for this player right now. When Coaches open a match card for parents, it will appear here.
          </p>
          {previousMatches.length > 0 ? (
            <button type="button" onClick={() => onOpenSection('results')} className={secondaryButtonClass}>
              Open {previousMatches.length} previous match{previousMatches.length === 1 ? '' : 'es'}
            </button>
          ) : null}
        </div>
      )}
    </section>
  )
}

function parentMatchRequiresResponse(match = {}) {
  const availabilityStatus = String(match.availabilityStatus || 'pending').toLowerCase()
  if (['', 'pending', 'awaiting_response', 'no_response'].includes(availabilityStatus)) {
    return true
  }

  return parentVolunteerRoleConfigs.some((role) =>
    isRoleRequested(match, role) && String(match[role.responseKey] || 'no_response').toLowerCase() === 'no_response')
}

function sortParentMatchWorkspace(matches = []) {
  return matches
    .map((match, index) => ({ index, match }))
    .sort((left, right) =>
      Number(Boolean(right.match.isToday)) - Number(Boolean(left.match.isToday))
      || Number(parentMatchRequiresResponse(right.match)) - Number(parentMatchRequiresResponse(left.match))
      || left.index - right.index)
    .map(({ match }) => match)
}

function ParentMatchPrioritySummary({ match, onOpenGameMode, onSelectMatch, selectedLink }) {
  if (!match) {
    return null
  }

  const needsResponse = parentMatchRequiresResponse(match)
  return (
    <section
      className="rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] p-4 shadow-sm shadow-[#047857]/10"
      data-testid="parent-match-day-hero"
      aria-labelledby="parent-match-priority-title"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
            {needsResponse ? 'Response needs attention' : match.isToday ? "Today's Game Day" : 'Next relevant match'}
          </p>
          <h4 id="parent-match-priority-title" className="mt-1 text-lg font-black text-[var(--text-primary)]">{getMatchDayDisplayName(match)}</h4>
          <p className="mt-1 text-sm font-semibold text-[var(--text-muted)]">{formatMatchDate(match)} | {selectedLink?.playerName || 'Linked player'}</p>
          {!match.isScorer ? (
            <p className="mt-2 text-sm font-semibold text-[var(--text-muted)]">Fixture information only. Live scoring controls are available only to the selected scorer.</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onSelectMatch(match)} className={secondaryButtonClass}>View match</button>
          {match.isScorer && match.isToday ? (
            <button type="button" onClick={() => onOpenGameMode(match)} className={primaryButtonClass}>Open Game Mode</button>
          ) : null}
        </div>
      </div>
    </section>
  )
}

function ParentMatchListItem({ isSelected, match, onSelect }) {
  const needsResponse = parentMatchRequiresResponse(match)
  return (
    <button
      type="button"
      onClick={() => onSelect(match)}
      aria-current={isSelected ? 'true' : undefined}
      className={[
        'w-full rounded-lg border p-3 text-left transition',
        isSelected
          ? 'border-[#047857] bg-[#ecfdf5]'
          : 'border-[#d7e5dc] bg-white hover:border-[#047857] hover:bg-[#f7faf8]',
      ].join(' ')}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block truncate text-sm font-black text-[#101828]">{getMatchDayDisplayName(match)}</span>
          <span className="mt-1 block text-xs font-semibold leading-5 text-[#4b5f55]">{formatMatchDate(match)}</span>
        </span>
        {needsResponse ? (
          <span className="shrink-0 rounded-full border border-[#fedf89] bg-[#fffaeb] px-2 py-1 text-[0.6875rem] font-black text-[#92400e]">Respond</span>
        ) : null}
      </span>
      <span className="mt-2 flex flex-wrap gap-2 text-xs font-black text-[#4b5f55]">
        <span>{getParentAvailabilityStatusLabel(match.availabilityStatus)}</span>
        <span>{String(match.status || 'scheduled').replace(/_/g, ' ')}</span>
        <ClubKitDisplay clubId={match.clubId} shirtChoice={match.shirtChoice} />
      </span>
    </button>
  )
}

const parentResultsPageSize = 3

function LinkedPlayerStats({ link }) {
  const [stats, setStats] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    fanRequest({ action: 'parent_stats', parentLinkId: link.id })
      .then(result => { if (current) setStats(result.stats) })
      .catch(() => { if (current) setFailed(true) })
    return () => { current = false }
  }, [attempt, link.id])
  const personal = stats?.personal
  return <section className="mb-4 border-b border-[#d7e5dc] py-4" aria-label="Linked player stats">
    <h2 className="text-xl font-black">Player stats</h2>
    <p className={bodyTextClass}>{link.playerName}{stats?.period ? ` | ${stats.period}` : ''}</p>
    {personal ? <dl className="mt-2">
      {[
        ['Matches selected', personal.matches],
        ['Goals', personal.goals],
        ['Assists', personal.assists],
        ['Player of the Match (POM)', personal.playerOfTheMatch],
        ...(personal.playingTimeMatches ? [['Recorded playing time', `${personal.playingMinutes} min`]] : []),
      ].map(([label, value]) => <div className="flex justify-between gap-3 border-b border-[#d7e5dc] py-2" key={label}><dt>{label}</dt><dd className="font-bold">{value}</dd></div>)}
    </dl> : <p role="status" className={bodyTextClass}>{failed ? 'Player stats could not be loaded.' : 'Loading player stats...'}</p>}
    {failed ? <button type="button" className={secondaryButtonClass} onClick={() => { setFailed(false); setAttempt(value => value + 1) }}>Try again</button> : null}
  </section>
}

function ParentResultsPanel({ isLoading, onOpen, previousMatches }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedPage = Number.parseInt(searchParams.get('resultPage') || '1', 10)
  const pageCount = Math.max(1, Math.ceil(previousMatches.length / parentResultsPageSize))
  const currentPage = Number.isFinite(requestedPage) ? Math.min(Math.max(requestedPage, 1), pageCount) : 1
  const visibleMatches = previousMatches.slice(
    (currentPage - 1) * parentResultsPageSize,
    currentPage * parentResultsPageSize,
  )

  const handlePageChange = (nextPage) => {
    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.set('section', 'results')
    nextSearchParams.set('resultPage', String(nextPage))
    setSearchParams(nextSearchParams)
  }

  return (
    <section className="rounded-lg border border-[#d7e5dc] bg-white p-4 shadow-sm shadow-[#047857]/10 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className={eyebrowClass}>Previous games</p>
          <h3 className="mt-2 text-2xl font-black tracking-tight text-[#101828]">Shared results</h3>
        </div>
        <p className="text-sm font-black text-[#4b5f55]">{previousMatches.length} complete</p>
      </div>

      {isLoading ? (
        <p className={`mt-4 ${emptyClass}`}>Loading results...</p>
      ) : previousMatches.length > 0 ? (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {visibleMatches.map((match) => (
            <PreviousGameCard key={match.id} match={match} onOpen={onOpen} />
          ))}
          {pageCount > 1 ? (
            <div className="flex items-center justify-between gap-3 md:col-span-2" aria-label="Shared results pages">
              <button type="button" className={secondaryButtonClass} disabled={currentPage === 1} onClick={() => handlePageChange(currentPage - 1)}>
                Previous
              </button>
              <p className="text-sm font-black text-[#4b5f55]">Page {currentPage} of {pageCount}</p>
              <button type="button" className={secondaryButtonClass} disabled={currentPage === pageCount} onClick={() => handlePageChange(currentPage + 1)}>
                Next
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <p className={`mt-4 ${emptyClass}`}>
          Previous shared results will appear here after the club completes and shares match cards.
        </p>
      )}
    </section>
  )
}

function ParentResourcesPanel({ isLoading, resources, selectedLink }) {
  const [openingResourceId, setOpeningResourceId] = useState('')
  const [resourceAccessError, setResourceAccessError] = useState('')

  const openResource = async (resource) => {
    if (!selectedLink?.id || !resource?.id) {
      return
    }

    const pendingWindow = window.open('', '_blank')

    if (pendingWindow) {
      pendingWindow.opener = null
    }

    setOpeningResourceId(resource.id)
    setResourceAccessError('')

    try {
      const accessUrl = await getParentPortalResourceAccessUrl({
        parentLinkId: selectedLink.id,
        resourceId: resource.id,
      })

      if (pendingWindow) {
        pendingWindow.location.replace(accessUrl)
      } else {
        window.location.assign(accessUrl)
      }
    } catch (error) {
      pendingWindow?.close()
      console.error(error)
      setResourceAccessError(error.message || 'This resource could not be opened.')
    } finally {
      setOpeningResourceId('')
    }
  }

  return (
    <section className="rounded-lg border border-[#d7e5dc] bg-white p-4 shadow-sm shadow-[#047857]/10 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className={eyebrowClass}>Resources</p>
          <h3 className="mt-2 text-2xl font-black tracking-tight text-[#101828]">Shared player resources</h3>
        </div>
        <p className="text-sm font-black text-[#4b5f55]">{resources.length} shared</p>
      </div>

      {resourceAccessError ? (
        <div className="mt-4">
          <NoticeBanner tone="error" title="Resource not opened" message={resourceAccessError} />
        </div>
      ) : null}

      <div className="mt-4">
        {!selectedLink ? (
          <p className={emptyClass}>{noChildMessage}</p>
        ) : isLoading ? (
          <p className="rounded-lg border border-[#d7e5dc] bg-white px-4 py-5 text-sm font-semibold text-[#4b5f55] shadow-sm shadow-[#047857]/10">
            Loading resources...
          </p>
        ) : resources.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2">
            {sortResourcesNewestFirst(resources).map((resource) => (
              <article key={resource.link?.id || resource.id} className="rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-4">
                <p className="text-xs font-black uppercase tracking-[0.14em] text-[#047857]">
                  {resource.category.replace(/_/g, ' ')}
                </p>
                <h4 className="mt-2 text-lg font-black text-[#101828]">{getResourceDisplayTitle(resource)}</h4>
                {resource.link?.shareDescription ? <p className="mt-2 text-sm font-semibold leading-6 text-[#101828]">{resource.link.shareDescription}</p> : null}
                <button
                  type="button"
                  onClick={() => void openResource(resource)}
                  disabled={openingResourceId === resource.id}
                  className={`${secondaryButtonClass} mt-4 w-full sm:w-auto`}
                >
                  {openingResourceId === resource.id
                    ? 'Preparing...'
                    : resource.resourceType === 'external_link'
                      ? 'Open resource'
                      : 'Download resource'}
                </button>
              </article>
            ))}
          </div>
        ) : (
          <p className={emptyClass}>
            No resources have been shared for this player yet. Coach-only resources do not appear here.
          </p>
        )}
      </div>
    </section>
  )
}

function formatParentInvitationDeadline(invitation) {
  if (!invitation?.responseDeadline) {
    return ''
  }

  const deadline = new Date(invitation.responseDeadline)
  if (Number.isNaN(deadline.getTime())) {
    return ''
  }

  return deadline.toLocaleString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function ParentInvitationResponseBlock({ activeInvitationId, invitation, onRespond }) {
  const status = getParentInvitationStatus(invitation)
  const isPlayerAvailability = invitation.invitationType === 'match_attendance'
  const squadDecision = getParentSquadDecisionStatus(invitation)
  const responseOptions = getParentInvitationResponseOptions(invitation)
  const deadline = formatParentInvitationDeadline(invitation)
  const isBusy = activeInvitationId === invitation.invitationId

  return (
    <article className="rounded-lg border border-[#d7e5dc] bg-white p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-black text-[#101828]">{getParentInvitationTypeLabel(invitation)}</p>
          <p className="mt-1 text-xs font-semibold text-[#60756a]">Player: {invitation.childName}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="w-fit rounded-full border border-[#d7e5dc] bg-[#f7faf8] px-2 py-1 text-xs font-black text-[#047857]">
            {isPlayerAvailability ? `Availability: ${status.label}` : status.label}
          </span>
          {isPlayerAvailability ? (
            <span className="w-fit rounded-full border border-[#bbf7d0] bg-[#ecfdf5] px-2 py-1 text-xs font-black text-[#047857]">
              Squad: {squadDecision.label}
            </span>
          ) : null}
        </div>
      </div>

      {status.detail ? <p className="mt-3 text-sm font-semibold leading-6 text-[#4b5f55]">{status.detail}</p> : null}
      {isPlayerAvailability ? <p className="mt-2 text-sm font-semibold leading-6 text-[#4b5f55]">{squadDecision.detail}</p> : null}
      {deadline ? <p className="mt-2 text-xs font-semibold text-[#60756a]">Response deadline: {deadline}</p> : null}

      {invitation.canChangeResponse && responseOptions.length > 0 ? (
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {responseOptions.map((option) => {
            const isCurrent = invitation.responseState === option.value
              || (option.value === 'yes' && invitation.responseState === 'accepted')
              || (option.value === 'no' && invitation.responseState === 'declined')

            return (
              <button
                key={option.value}
                type="button"
                onClick={() => onRespond(invitation, option.value)}
                disabled={isBusy || isCurrent}
                className={isCurrent ? primaryButtonClass : secondaryButtonClass}
              >
                {isBusy ? 'Saving...' : option.label}
              </button>
            )
          })}
        </div>
      ) : null}
    </article>
  )
}

function ParentCalendarEventModal({ activeInvitationId, appPrompt, event, onClose, onRespond }) {
  if (!event) {
    return null
  }

  const data = event.data || {}
  const invitations = Array.isArray(event.invitations) ? event.invitations : []
  const attendanceInvitations = invitations.filter((invitation) => invitation.invitationType !== 'match_role')
  const roleInvitations = invitations.filter((invitation) => invitation.invitationType === 'match_role')
  const isMatch = event.sourceType === 'parent-match-day'
  const isCancelled = event.eventStatus === 'cancelled' || Boolean(event.cancelledAt) || data.status === 'cancelled'
  const cancellationReason = event.cancellationReason || data.cancellationReason || ''
  const kickoffTimeTbc = isMatch && isFixtureKickoffTimeTbc(data.kickoffTimeTbc)
  const startLabel = kickoffTimeTbc ? 'TBC' : event.time || data.kickoffTime || ''
  const meetLabel = !kickoffTimeTbc && data.arrivalTime ? `Meet time: ${data.arrivalTime}` : ''
  const typeLabel = isMatch
    ? 'Match day'
    : event.type === 'training'
      ? 'Training'
      : event.type === 'deadline'
        ? 'Deadline'
        : 'Club event'

  return (
    <div className="fixed inset-0 z-[90] flex items-stretch justify-center bg-[#101828]/45 px-3 py-3 sm:items-center sm:px-4 sm:py-4">
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-[#d7e5dc] bg-white shadow-xl shadow-[#047857]/15"
      >
        <div className="shrink-0 flex items-start justify-between gap-4 border-b border-[#d7e5dc] p-4 sm:p-5">
          <div>
            <p className={eyebrowClass}>{typeLabel}</p>
            <h3 className="mt-2 text-xl font-black tracking-tight text-[#101828]">{event.title}</h3>
            {event.contextLabel ? (
              <p className="mt-2 inline-flex rounded-full border border-[#bbf7d0] bg-[#ecfdf5] px-2 py-1 text-xs font-black text-[#047857]">
                {event.contextLabel}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className={secondaryButtonClass}
          >
            Close
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-pb-28 p-4 sm:p-5">
          <div className="space-y-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-4">
            <p className="text-sm font-black text-[#101828]">
              {[event.date, startLabel ? `Time: ${startLabel}` : '', meetLabel].filter(Boolean).join(', ')}
            </p>
            {isCancelled ? <p className="text-sm font-black text-red-700">Cancelled{cancellationReason ? `: ${cancellationReason}` : ''}</p> : null}
            {event.location ? <p className="text-sm font-semibold text-[#4b5f55]">{event.location}</p> : null}
            {event.description ? <p className="text-sm font-semibold leading-6 text-[#4b5f55]">{event.description}</p> : null}
            {isMatch && data.opponent ? (
              <p className="text-sm font-semibold leading-6 text-[#4b5f55]">
                Opponent: {data.opponent}
              </p>
            ) : null}
            <p className="text-sm font-semibold leading-6 text-[#4b5f55]">
              Player: {event.childName || invitations[0]?.childName || 'Linked player'}
            </p>
          </div>

          {!isCancelled ? <section className="mt-4 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-4">
            <p className={eyebrowClass}>Player availability</p>
            <p className="mt-2 text-sm font-semibold leading-6 text-[#4b5f55]">
              An Available response confirms availability only. The coaching team will confirm the final squad separately.
            </p>
            <div className="mt-3 space-y-3">
              {attendanceInvitations.length > 0 ? attendanceInvitations.map((invitation) => (
                <ParentInvitationResponseBlock
                  key={invitation.invitationId}
                  activeInvitationId={activeInvitationId}
                  invitation={invitation}
                  onRespond={onRespond}
                />
              )) : (
                <p className="rounded-lg border border-[#d7e5dc] bg-white p-4 text-sm font-semibold leading-6 text-[#4b5f55]">
                  No attendance response is required for this event.
                </p>
              )}
            </div>
          </section> : null}

          {!isCancelled ? appPrompt : null}
          {!isCancelled ? <section className="mt-4 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-4">
            <p className={eyebrowClass}>Match Day roles</p>
            <div className="mt-3 space-y-3">
              {roleInvitations.length > 0 ? roleInvitations.map((invitation) => (
                <ParentInvitationResponseBlock
                  key={invitation.invitationId}
                  activeInvitationId={activeInvitationId}
                  invitation={invitation}
                  onRespond={onRespond}
                />
              )) : (
                <p className="rounded-lg border border-[#d7e5dc] bg-white p-4 text-sm font-semibold leading-6 text-[#4b5f55]">
                  No Match Day role has been offered for this event.
                </p>
              )}
            </div>
          </section> : null}
        </div>
      </div>
    </div>
  )
}

const parentInvitationTabs = [
  { id: PARENT_INVITATION_VIEWS.pending, label: 'Pending' },
  { id: PARENT_INVITATION_VIEWS.upcoming, label: 'Responded or Upcoming' },
  { id: PARENT_INVITATION_VIEWS.history, label: 'History' },
]

const parentInvitationPageSize = 3

function ParentUpcomingEvents({ calendarEvents, invitations, isLoading, onOpenEvent, selectedLink }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedView = String(searchParams.get('inviteView') ?? '').trim()
  const activeTab = parentInvitationTabs.some((tab) => tab.id === requestedView)
    ? requestedView
    : PARENT_INVITATION_VIEWS.pending
  const invitationViews = useMemo(() => splitParentInvitationsForViews(invitations), [invitations])
  const requestedPage = Number.parseInt(searchParams.get('invitePage') || '1', 10)
  const pageCount = Math.max(1, Math.ceil(invitationViews[activeTab].length / parentInvitationPageSize))
  const currentPage = Number.isFinite(requestedPage) ? Math.min(Math.max(requestedPage, 1), pageCount) : 1
  const activeInvitations = invitationViews[activeTab].slice(
    (currentPage - 1) * parentInvitationPageSize,
    currentPage * parentInvitationPageSize,
  )
  const currentCount = invitationViews[PARENT_INVITATION_VIEWS.pending].length

  const handleViewChange = (viewId) => {
    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.set('section', 'invites')
    nextSearchParams.set('inviteView', viewId)
    nextSearchParams.set('invitePage', '1')
    setSearchParams(nextSearchParams)
  }

  const handlePageChange = (nextPage) => {
    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.set('section', 'invites')
    nextSearchParams.set('inviteView', activeTab)
    nextSearchParams.set('invitePage', String(nextPage))
    setSearchParams(nextSearchParams)
  }

  const openInvitationEvent = (invitation) => {
    const event = calendarEvents.find((calendarEvent) =>
      calendarEvent.invitations?.some((candidate) => candidate.invitationId === invitation.invitationId))

    if (event) {
      onOpenEvent(event)
    }
  }

  return (
    <section className="rounded-lg border border-[#d7e5dc] bg-white p-4 shadow-sm shadow-[#047857]/10 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className={eyebrowClass}>Parent invites</p>
          <h3 className="mt-2 text-2xl font-black tracking-tight text-[#101828]">Invites and responses</h3>
        </div>
        <p className="text-sm font-black text-[#4b5f55]">{currentCount} waiting</p>
      </div>

      <div className="mt-4 flex max-w-full gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Parent invitation views">
        {parentInvitationTabs.map((tab) => {
          const isActive = activeTab === tab.id
          const count = invitationViews[tab.id].length

          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleViewChange(tab.id)}
              className={`${isActive ? primaryButtonClass : secondaryButtonClass} shrink-0`}
            >
              {tab.label} ({count})
            </button>
          )
        })}
      </div>

      <div className="mt-4">
        {!selectedLink ? (
          <p className={emptyClass}>{noChildMessage}</p>
        ) : isLoading ? (
          <p className="rounded-lg border border-[#d7e5dc] bg-white px-4 py-5 text-sm font-semibold text-[#4b5f55] shadow-sm shadow-[#047857]/10">
            Loading event invites...
          </p>
        ) : activeInvitations.length > 0 ? (
          <div className="grid min-w-0 gap-3 md:grid-cols-2">
                  {activeInvitations.map((invitation) => {
                    const status = getParentInvitationStatus(invitation)
                    const squadDecision = getParentSquadDecisionStatus(invitation)
                    const isPlayerAvailability = invitation.invitationType === 'match_attendance'
                    const hasEvent = calendarEvents.some((calendarEvent) =>
                      calendarEvent.invitations?.some((candidate) => candidate.invitationId === invitation.invitationId))

                    return (
                      <article key={invitation.invitationId} className="min-w-0 overflow-hidden rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-4">
                        <p className="text-xs font-black uppercase tracking-[0.14em] text-[#047857]">
                          {getParentInvitationTypeLabel(invitation)}
                        </p>
                        <h5 className="mt-2 break-words text-base font-black text-[#101828]">{invitation.eventTitle}</h5>
                        <p className="mt-2 text-sm font-semibold text-[#4b5f55]">{formatParentEventDate(invitation)}</p>
                        <p className="mt-1 text-sm font-semibold text-[#4b5f55]">
                          {invitation.childName}{invitation.teamName ? `, ${invitation.teamName}` : ''}
                        </p>
                        {invitation.eventLocation ? <p className="mt-1 break-words text-sm font-semibold text-[#4b5f55]">{invitation.eventLocation}</p> : null}
                        <p className="mt-3 text-sm font-black text-[#101828]">
                          {isPlayerAvailability ? `Availability: ${status.label}` : status.label}
                        </p>
                        {isPlayerAvailability ? (
                          <p className="mt-1 text-sm font-black text-[#047857]">Squad: {squadDecision.label}</p>
                        ) : null}
                        {activeTab === PARENT_INVITATION_VIEWS.pending && status.detail ? <p className="mt-1 text-sm font-semibold leading-6 text-[#4b5f55]">{status.detail}</p> : null}
                        <button
                          type="button"
                          onClick={() => openInvitationEvent(invitation)}
                          disabled={!hasEvent}
                          className={`${activeTab === PARENT_INVITATION_VIEWS.pending ? primaryButtonClass : secondaryButtonClass} mt-4 w-full sm:w-auto`}
                        >
                          {activeTab === PARENT_INVITATION_VIEWS.pending ? 'Respond now' : 'View event'}
                        </button>
                      </article>
                    )
                  })}
            {pageCount > 1 ? (
              <div className="flex items-center justify-between gap-3 md:col-span-2" aria-label="Invitation pages">
                <button type="button" className={secondaryButtonClass} disabled={currentPage === 1} onClick={() => handlePageChange(currentPage - 1)}>
                  Previous
                </button>
                <p className="text-sm font-black text-[#4b5f55]">Page {currentPage} of {pageCount}</p>
                <button type="button" className={secondaryButtonClass} disabled={currentPage === pageCount} onClick={() => handlePageChange(currentPage + 1)}>
                  Next
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <p className={emptyClass}>
            {activeTab === PARENT_INVITATION_VIEWS.pending
              ? "You're all caught up. There are no invitations waiting for your response."
              : activeTab === PARENT_INVITATION_VIEWS.upcoming
                ? 'No answered or upcoming invitations are available for this player.'
                : 'No invitation history is available for this player.'}
          </p>
        )}
      </div>
    </section>
  )
}

function ParentPortalSignOutButton({ className = '', isSigningOut, onSignOut }) {
  return (
    <button
      type="button"
      onClick={onSignOut}
      disabled={isSigningOut}
      className={`${secondaryButtonClass} ${className}`.trim()}
    >
      {isSigningOut ? 'Signing out...' : 'Sign out'}
    </button>
  )
}

function PushNotificationPanel({
  hasPushSubscription,
  isUpdatingPush,
  onDisable,
  onEnable,
  pushState,
}) {
  if (!pushState.isSupported) {
    return (
      <div className="rounded-lg border border-[#d7e5dc] bg-white px-4 py-4 shadow-sm shadow-[#047857]/10">
        <p className="text-xs font-black uppercase tracking-[0.16em] text-[#4b5f55]">Notifications</p>
        <p className="mt-2 text-sm font-black text-[#101828]">Not available on this device yet.</p>
        <p className={`mt-2 ${bodyTextClass}`}>{pushState.reason}</p>
      </div>
    )
  }

  return (
    <div className="rounded-lg border border-[#d7e5dc] bg-white px-4 py-4 shadow-sm shadow-[#047857]/10">
      <div className="min-w-0">
        <p className="text-xs font-black uppercase tracking-[0.16em] text-[#4b5f55]">Notifications</p>
        <p className="mt-2 text-sm font-black text-[#101828]">
          {hasPushSubscription ? 'Notifications are enabled on this device.' : 'Enable Match Day notifications on this device.'}
        </p>
        <p className={`mt-2 ${bodyTextClass}`}>
          {pushState.permission === 'denied'
            ? 'Notifications are blocked in your browser settings.'
            : 'You can receive native phone notifications for goals and match status updates.'}
        </p>
      </div>
      {hasPushSubscription ? (
        <button
          type="button"
          onClick={onDisable}
          disabled={isUpdatingPush}
          className={`mt-4 w-full ${secondaryButtonClass}`}
        >
          {isUpdatingPush ? 'Disabling...' : 'Disable'}
        </button>
      ) : (
        <button
          type="button"
          onClick={onEnable}
          disabled={isUpdatingPush || pushState.permission === 'denied'}
          className={`mt-4 w-full ${primaryButtonClass}`}
        >
          {isUpdatingPush ? 'Enabling...' : 'Enable notifications'}
        </button>
      )}
    </div>
  )
}

function ParentMatchCard({
  activeMatchId,
  goalForm,
  match,
  onAddGoal,
  onCorrectGoal,
  onGoalFormChange,
  onOpenResponses,
  onPlayerPick,
  onScoreDraftChange,
  onScoreSave,
  onShootoutKick,
  onVoidShootoutKick,
  onTimerAction,
  onToggleGameMode,
  onVolunteer,
  now,
  players,
  scoreDraft,
  isGameMode,
  selectedLink,
  suppressGameModeEntry = false,
}) {
  const isBusy = activeMatchId === match.id
  const orderedPlayers = useMemo(() => orderPlayersWithRecentScorers(players, match), [match, players])
  const currentMinute = getCurrentMatchMinute(match, now)
  const volunteerRequestLabels = getMatchVolunteerRequestLabels(match)
  const canVolunteerAsScorer = match.requestScorer !== false
  const responseRows = getParentMatchResponseRows(match)
  const roleSelectionRows = getParentRoleSelectionRows(match, selectedLink)
  const selectedRoleLabels = roleSelectionRows.filter((row) => row.isSelected).map((row) => row.label)
  const displayParts = getMatchDayDisplayParts(match)
  const lifecycleState = getMatchDayLifecycleState(match)
  const timerActions = getParentScorerTimerActions(match)
  const timerClock = formatMatchTimerClock(match, now)
  const currentMatchPhase = String(match.currentMatchPhase || '')
  const isShootout = currentMatchPhase === 'penalties'
  const canRecordLiveEvents = ['playing', 'paused', 'full_time'].includes(lifecycleState)
    && !['penalties', 'normal_time_complete', 'extra_time_half_time', 'extra_time_complete'].includes(currentMatchPhase)

  return (
    <article className="rounded-lg border border-[#d7e5dc] bg-white p-4 shadow-sm shadow-[#047857]/10">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex w-fit whitespace-nowrap rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-1 text-xs font-black text-[#4b5f55]">
              {match.status.replace(/_/g, ' ')}
            </span>
            {selectedRoleLabels.map((label) => (
              <span key={label} className="inline-flex w-fit whitespace-nowrap rounded-lg border border-[#d7e5dc] bg-[#ecfdf5] px-3 py-1 text-xs font-black text-[#047857]">
                Selected {label.toLowerCase()}
              </span>
            ))}
          </div>
          <h4 className="mt-3 text-lg font-black text-[#101828]">{getMatchDayDisplayName(match)}</h4>
          <p className="mt-1 text-sm font-semibold text-[#4b5f55]">{formatMatchDate(match)}</p>
          <div className="mt-1 text-sm font-semibold text-[#4b5f55]"><ClubKitDisplay clubId={match.clubId} shirtChoice={match.shirtChoice} /></div>
          {match.venueName ? <p className="mt-1 text-sm font-semibold text-[#4b5f55]">{match.venueName}</p> : null}
          {match.notes ? (
            <div className="mt-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-3">
              <p className="text-xs font-black uppercase tracking-[0.14em] text-[#4b5f55]">Match notes</p>
              <p className="mt-1 whitespace-pre-wrap text-sm font-semibold leading-6 text-[#4b5f55]">{match.notes}</p>
            </div>
          ) : null}
          {match.scorerRequestMessage && !match.isScorer ? (
            <p className={`mt-3 whitespace-pre-wrap ${bodyTextClass}`}>{match.scorerRequestMessage}</p>
          ) : null}
          {volunteerRequestLabels.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {volunteerRequestLabels.map((label) => (
                <span key={label} className="inline-flex w-fit whitespace-nowrap rounded-lg border border-[#bbf7d0] bg-[#ecfdf5] px-3 py-1 text-xs font-black text-[#047857]">
                  {label} requested
                </span>
              ))}
            </div>
          ) : null}
        </div>

        <div className="rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-4 text-center shadow-sm shadow-[#047857]/10">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[#4b5f55]">Live score</p>
          <p className="mt-2 text-4xl font-black text-[#101828]">
            {getMatchDayDisplayScore(match)}
          </p>
          {currentMinute ? (
            <p className="mt-2 text-sm font-bold text-[#4b5f55]">{currentMinute} min</p>
          ) : null}
          {match.shootoutEvents?.length > 0 ? (
            <p className="mt-2 text-sm font-black text-[#047857]">Shootout {match.homeShootoutScore || 0} to {match.awayShootoutScore || 0}</p>
          ) : null}
        </div>
      </div>



      {responseRows.length > 0 ? (
        <div className="mt-4 rounded-lg border border-[#bbf7d0] bg-[#ecfdf5] p-4 shadow-sm shadow-[#047857]/10">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h5 className="text-sm font-black text-[#101828]">Your fixture response</h5>
              <p className="mt-1 text-xs font-semibold leading-5 text-[#4b5f55]">Review availability and volunteer responses without leaving this match context.</p>
            </div>
            <button type="button" onClick={onOpenResponses} className={secondaryButtonClass}>
              Review response
            </button>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {responseRows.map(([label, value]) => (
              <div key={label} className="rounded-lg border border-[#d7e5dc] bg-white px-3 py-2">
                <p className="text-xs font-black uppercase tracking-[0.14em] text-[#4b5f55]">{label}</p>
                <p className="mt-1 text-sm font-black text-[#101828]">{value}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs font-semibold leading-5 text-[#4b5f55]">
            Open this fixture in Calendar or Invites to review and change active responses. Existing email response links continue to work.
          </p>
        </div>
      ) : null}

      <section className={`${softPanelClass} mt-4`} aria-labelledby={`confirmed-team-${match.id}`}>
        <h5 id={`confirmed-team-${match.id}`} className="text-sm font-black text-[#101828]">Selected squad</h5>
        {match.confirmedTeam?.length > 0 ? (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {match.confirmedTeam.map((playerName, index) => (
              <li
                key={`${playerName}-${index}`}
                className="rounded-lg border border-[#d7e5dc] bg-white px-3 py-2 text-sm font-black text-[#101828]"
              >
                {playerName}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm font-semibold leading-6 text-[#4b5f55]">No players have been selected yet.</p>
        )}
      </section>

      {roleSelectionRows.length > 0 ? (
        <details className={`${softPanelClass} mt-4`}>
          <summary className="cursor-pointer text-sm font-black text-[#101828]">Volunteer role status</summary>
          <div className="mt-3 grid gap-2" data-testid="parent-volunteer-role-status">
            {roleSelectionRows.map((row) => (
              <div key={row.key} className="rounded-lg border border-[#d7e5dc] bg-white px-3 py-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <p className="text-sm font-black text-[#101828]">{row.label}</p>
                  <span
                    className={[
                      'inline-flex w-fit whitespace-nowrap rounded-full border px-2 py-1 text-xs font-black',
                      row.tone === 'selected'
                        ? 'border-[#bbf7d0] bg-[#ecfdf5] text-[#047857]'
                        : row.tone === 'waiting'
                          ? 'border-[#fedf89] bg-[#fffaeb] text-[#92400e]'
                          : 'border-[#d7e5dc] bg-[#f7faf8] text-[#4b5f55]',
                    ].join(' ')}
                  >
                    {row.badge}
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold leading-6 text-[#4b5f55]">{row.detail}</p>
              </div>
            ))}
          </div>
        </details>
      ) : null}

      {!match.isScorer ? (
        <div className="mt-4">
          {canVolunteerAsScorer ? (
            <button
              type="button"
              onClick={() => onVolunteer(match)}
              disabled={isBusy || match.hasInterest}
              className={`w-full sm:w-auto ${primaryButtonClass}`}
            >
              {match.hasInterest ? 'Interest sent' : 'Volunteer as scorer'}
            </button>
          ) : (
            <p className={bodyTextClass}>Match controls are available only to the current selected scorer.</p>
          )}
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          <div className="flex flex-col gap-3 rounded-lg border border-[#bbf7d0] bg-[#ecfdf5] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-black text-[#101828]">Scorer Game Mode</p>
              <p className="mt-1 text-xs font-semibold text-[#4b5f55]">Opening this view does not start or change the match.</p>
            </div>
            {suppressGameModeEntry ? (
              <p className="text-sm font-black text-[#047857]">Use Open Game Mode in today&apos;s hero above.</p>
            ) : (
              <button
                type="button"
                onClick={onToggleGameMode}
                className={secondaryButtonClass}
              >
                {isGameMode ? 'Close Game Mode' : 'Open Game Mode'}
              </button>
            )}
          </div>

          {isGameMode ? (
            <div className="space-y-4">
              <div className={softPanelClass}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.16em] text-[#4b5f55]">Authoritative match clock</p>
                    <p className="mt-1 text-4xl font-black text-[#101828]">{timerClock}</p>
                    <p className="mt-1 text-sm font-bold text-[#4b5f55]">{getMatchDayPhaseLabel(match) || match.status.replace(/_/g, ' ')}</p>
                    {['extra_time', 'extra_time_then_penalties'].includes(match.conclusionRule) ? (
                      <p className="mt-1 text-xs font-semibold text-[#4b5f55]">Cumulative clock, {match.extraTimePeriodCount} x {match.extraTimeHalfMinutes} extra-time minutes.</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {timerActions.map((timerAction) => (
                      <button
                        key={timerAction.action}
                        type="button"
                        onClick={() => onTimerAction(match, timerAction.action)}
                        disabled={isBusy || timerAction.disabled}
                        className={timerAction.action === 'conclude' ? secondaryButtonClass : primaryButtonClass}
                      >
                        {timerAction.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <MatchDayWakeLockControl active={match.status !== 'full_time'} />

              {isShootout ? (
                <ParentShootoutControls isBusy={isBusy} match={match} onRecordKick={onShootoutKick} onVoidKick={onVoidShootoutKick} players={orderedPlayers} />
              ) : null}

          <div className={softPanelClass}>
            <h5 className="text-sm font-black text-[#101828]">Update score</h5>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-xs font-black text-[#4b5f55]">Home ({displayParts.firstSide === 'home' ? displayParts.firstTeam : 'home team'})</span>
                <input
                  type="number"
                  min="0"
                  value={scoreDraft.homeScore}
                  onChange={(event) => onScoreDraftChange({ homeScore: event.target.value })}
                  className={fieldClass}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-black text-[#4b5f55]">Away ({displayParts.secondSide === 'away' ? displayParts.secondTeam : 'away team'})</span>
                <input
                  type="number"
                  min="0"
                  value={scoreDraft.awayScore}
                  onChange={(event) => onScoreDraftChange({ awayScore: event.target.value })}
                  className={fieldClass}
                />
              </label>
              <button
                type="button"
                onClick={() => onScoreSave(match)}
                disabled={isBusy || isShootout}
                className="mt-auto inline-flex min-h-10 items-center justify-center rounded-lg bg-[#047857] px-4 py-2 text-sm font-black text-white transition hover:bg-[#065f46] disabled:cursor-not-allowed disabled:opacity-60"
              >
                Save
              </button>
            </div>
          </div>

          <form className="rounded-lg border border-[#d7e5dc] bg-white p-4 shadow-sm shadow-[#047857]/10" onSubmit={(event) => onAddGoal(event, match)}>
            <h5 className="text-sm font-black text-[#101828]">Add goal</h5>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-xs font-black text-[#047857]">Team</span>
                <select
                  value={goalForm.teamSide}
                  onChange={(event) => onGoalFormChange(match.id, { teamSide: event.target.value })}
                  className={fieldClass}
                >
                  <option value="club">Our team</option>
                  <option value="opponent">Opponent</option>
                </select>
              </label>
              <label className="flex min-h-10 items-center gap-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-2">
                <input
                  type="checkbox"
                  checked={goalForm.isPenaltyGoal === true}
                  onChange={(event) => onGoalFormChange(match.id, { isPenaltyGoal: event.target.checked })}
                  className="h-5 w-5 shrink-0 accent-[#047857]"
                />
                <span className="text-sm font-black text-[#101828]">Penalty</span>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-black text-[#047857]">Scorer player</span>
                <select
                  value=""
                  onChange={(event) => onPlayerPick(match.id, 'scorer', event.target.value)}
                  className={fieldClass}
                >
                  <option value="">Choose player</option>
                  {orderedPlayers.map((player) => (
                    <option key={player.id} value={player.id}>{player.playerName}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-black text-[#047857]">Scorer name</span>
                <input
                  value={goalForm.scorerName}
                  onChange={(event) => onGoalFormChange(match.id, { scorerName: event.target.value })}
                  className={fieldClass}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-black text-[#047857]">Scorer shirt</span>
                <input
                  value={goalForm.scorerShirtNumber}
                  onChange={(event) => onGoalFormChange(match.id, { scorerShirtNumber: event.target.value })}
                  className={fieldClass}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-black text-[#047857]">Assist player</span>
                <select
                  value=""
                  onChange={(event) => onPlayerPick(match.id, 'assist', event.target.value)}
                  className={fieldClass}
                >
                  <option value="">Choose player</option>
                  {orderedPlayers.map((player) => (
                    <option key={player.id} value={player.id}>{player.playerName}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-black text-[#047857]">Assist name</span>
                <input
                  value={goalForm.assistName}
                  onChange={(event) => onGoalFormChange(match.id, { assistName: event.target.value })}
                  className={fieldClass}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-black text-[#047857]">Assist shirt</span>
                <input
                  value={goalForm.assistShirtNumber}
                  onChange={(event) => onGoalFormChange(match.id, { assistShirtNumber: event.target.value })}
                  className={fieldClass}
                />
              </label>
              <button
                type="submit"
                disabled={isBusy || !canRecordLiveEvents}
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[#047857] px-4 py-2 text-sm font-black text-white transition hover:bg-[#065f46] disabled:cursor-not-allowed disabled:opacity-60"
              >
                Add goal
              </button>
            </div>
          </form>
            </div>
          ) : (
            <p className={`${softPanelClass} text-sm font-semibold leading-6 text-[#4b5f55]`}>
              Open Game Mode to use the shared clock, score, and goal controls.
            </p>
          )}
        </div>
      )}

      {match.events.length > 0 ? (
        <details className={`${softPanelClass} mt-4`}>
          <summary className="cursor-pointer text-sm font-black text-[#101828]">Match timeline ({match.events.length})</summary>
          <div className="mt-3 space-y-2">
            {match.events.slice(0, 8).map((event) => (
              <div key={event.id} className="rounded-lg border border-[#d7e5dc] bg-white px-4 py-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-sm font-semibold text-[#101828]">
                      {getParentMatchEventTitle(event)}
                    </p>
                    <p className="mt-1 text-xs font-semibold text-[#4b5f55]">
                      {getParentMatchEventDetail(event)}
                    </p>
                  </div>
                  {match.isScorer && event.eventType === 'goal' && event.eventStatus !== 'voided' ? (
                    <button
                      type="button"
                      onClick={() => onCorrectGoal(match, event)}
                      className="inline-flex min-h-8 shrink-0 items-center justify-center rounded-lg border border-[#d7e5dc] bg-white px-3 py-1 text-xs font-black text-[#101828] transition hover:border-[#0f9f6e] hover:bg-[#ecfdf5]"
                    >
                      Edit
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </article>
  )
}

function ParentFormationPlans({ plan = null, plans = [] }) {
  const availablePlans = plans.length ? plans : (plan ? [plan] : [])
  return <div className="mt-4 space-y-2" data-testid="parent-match-formation-plans">
    {availablePlans.map((currentPlan, index) => <ParentFormationPlan key={currentPlan.id || currentPlan.boardId || index} plan={currentPlan} />)}
  </div>
}

function ParentFormationPlan({ plan }) {
  return (
    <details className={softPanelClass} data-testid="parent-match-formation-plan">
      <summary className="cursor-pointer text-sm font-black text-[#101828]">{plan.title || plan.formationPresetKey || 'Match plan'}</summary>
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,24rem)_minmax(12rem,1fr)] lg:items-start">
        <FormationBoardPitch
          canEdit={false}
          hasPlacementSource={false}
          onMove={() => {}}
          onPitchPress={() => {}}
          onRemove={() => {}}
          onSelectMarker={() => {}}
          placements={plan.placements}
          shirtKit={plan.shirtKit}
          selectedPlayerName=""
          selectedMarkerId=""
        />
        <section aria-label="Match plan Bench" className="rounded-lg border border-[#d7e5dc] bg-white p-4">
          <div className="flex items-center justify-between gap-3">
            <h5 className="text-sm font-black text-[#101828]">Bench</h5>
            <span className="rounded-full bg-[#ecfdf5] px-2.5 py-1 text-xs font-black text-[#047857]">{plan.bench.length}</span>
          </div>
          {plan.bench.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {plan.bench.map((player) => (
                <li key={player.playerId} className="flex items-center gap-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-2 text-sm font-black text-[#101828]">
                  <FormationPlayerMarkerVisual size="sm" shirtKit={plan.shirtKit} shirtNumber={player.shirtNumber} />
                  <span className="min-w-0 truncate">{player.displayName}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm font-semibold text-[#4b5f55]">No Players on the Bench.</p>}
        </section>
      </div>
      <p className="mt-3 text-xs font-semibold text-[#4b5f55]">Published {formatPublishedDateTime(plan.publishedAt)}. Only the shared pitch and Bench are shown.</p>
    </details>
  )
}

function ParentShootoutControls({ isBusy, match, onRecordKick, onVoidKick, players = [] }) {
  const [playerName, setPlayerName] = useState('')
  const [opponentName, setOpponentName] = useState('')
  const shootoutEvents = Array.isArray(match.shootoutEvents) ? match.shootoutEvents : []
  const latestActiveKick = shootoutEvents.filter((kick) => kick.eventStatus !== 'voided').at(-1)

  const recordKick = (teamSide, outcome) => {
    onRecordKick(match, { teamSide, outcome, playerName: teamSide === 'club' ? playerName : opponentName })
    if (teamSide === 'club') setPlayerName('')
    else setOpponentName('')
  }

  return (
    <section className={softPanelClass} aria-label="Penalty shootout controls">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[#4b5f55]">Penalty shootout</p>
          <p className="mt-1 text-2xl font-black text-[#101828]">{match.homeShootoutScore || 0} to {match.awayShootoutScore || 0}</p>
          <p className="mt-1 text-xs font-semibold text-[#4b5f55]">These kicks do not change the regulation score or player goal totals.</p>
        </div>
        <p className="text-xs font-black text-[#4b5f55]">{shootoutEvents.length} kicks recorded</p>
      </div>
      <label className="mt-3 block">
        <span className="mb-1 block text-xs font-black text-[#047857]">Our team's penalty taker</span>
        <select disabled={isBusy} value={players.some(player => player.playerName === playerName) ? playerName : ''} onChange={event => setPlayerName(event.target.value)} className={fieldClass}>
          <option value="">Choose player</option>
          {players.map(player => <option key={player.id} value={player.playerName}>{player.playerName}{player.shirtNumber ? ` #${player.shirtNumber}` : ''}</option>)}
        </select>
        <input value={playerName} onChange={(event) => setPlayerName(event.target.value)} className={fieldClass} />
      </label>
      <label className="mt-3 block"><span className="mb-1 block text-xs font-black text-[#047857]">Opponent penalty taker (optional)</span><input value={opponentName} onChange={event => setOpponentName(event.target.value)} className={fieldClass} /></label>
      <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <button type="button" onClick={() => recordKick('club', 'scored')} disabled={isBusy} className={primaryButtonClass}>Our team scored</button>
        <button type="button" onClick={() => recordKick('club', MATCH_DAY_SHOOTOUT_NO_GOAL_OUTCOME)} disabled={isBusy} className={secondaryButtonClass}>Our team saved or off target</button>
        <button type="button" onClick={() => recordKick('opponent', 'scored')} disabled={isBusy} className={primaryButtonClass}>Opponent scored</button>
        <button type="button" onClick={() => recordKick('opponent', MATCH_DAY_SHOOTOUT_NO_GOAL_OUTCOME)} disabled={isBusy} className={secondaryButtonClass}>Opponent saved or off target</button>
      </div>
      {latestActiveKick ? (
        <button type="button" onClick={() => onVoidKick(match, latestActiveKick.id)} disabled={isBusy} className={`${secondaryButtonClass} mt-3`}>
          Undo latest kick
        </button>
      ) : null}
    </section>
  )
}
