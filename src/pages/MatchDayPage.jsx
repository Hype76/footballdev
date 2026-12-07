import { VenueDirectionsLinks } from '../components/club-settings/VenueDirectionsLinks.jsx'
import { ClubKitDisplay } from '../components/club-settings/ClubKitDisplay.jsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { ConfirmModal } from '../components/ui/ConfirmModal.jsx'
import { NoticeBanner } from '../components/ui/NoticeBanner.jsx'
import { MatchMinutesPanel } from '../components/match-day/MatchMinutesPanel.jsx'
import { CompletedMatchEventReport } from '../components/match-day/CompletedMatchEventReport.jsx'
import { CompletedMatchReportExportActions } from '../components/match-day/CompletedMatchReportExportActions.jsx'
import { MatchDayWakeLockControl } from '../components/match-day/MatchDayWakeLockControl.jsx'
import { StartMatchConfirmModal } from '../components/match-day/StartMatchConfirmModal.jsx'
import { FixtureNavigationCard } from '../components/match-day/FixtureNavigationCard.jsx'
import { GuestScorerManager } from '../components/match-day/GuestScorerManager.jsx'
import {
  MatchDayWorkspaceTabs,
} from '../components/match-day/MatchDayWorkspaceTabs.jsx'
import { useToast } from '../components/ui/toast-context.js'
import { canManageMatchDay, useAuth } from '../lib/auth.js'
import {
  shouldSendMatchdayAvailabilityRequests,
} from '../lib/matchday-communication-safety.js'
import { sendMatchDayPushNotification } from '../lib/push-notifications.js'
import { getMatchDayDisplayName, getMatchDayDisplayParts, getMatchDayDisplayScore } from '../lib/matchday-display.js'
import { canPlayerJoinFixture } from '../lib/player-participation.js'
import { loadMatchDayAutoSelectDefault, readMatchDayAutoSelectDefault, rememberMatchDayAutoSelectDefault } from '../lib/matchday-auto-select-default.js'
import {
  commitCalendarChangeNotification,
  prepareCalendarChangeNotification,
} from '../lib/calendar-change-notifications.js'
import { getMatchLocationSummary } from '../lib/match-location.js'
import {
  EMAIL_TEMPLATE_AUDIENCES,
  resolveMatchDayVolunteerRequestMessages,
} from '../lib/email-templates.js'
import {
  addStaffMatchDayEvent as liveAddStaffMatchDayEvent,
  addStaffMatchDayGoal as liveAddStaffMatchDayGoal,
  archiveMatchLocation as liveArchiveMatchLocation,
  calculateArrivalTime,
  correctStaffMatchDayGoal as liveCorrectStaffMatchDayGoal,
  correctStaffConcludedMatchDaySubstitution,
  createMatchDay as liveCreateMatchDay,
  createMatchDayEventLogEntry as liveCreateMatchDayEventLogEntry,
  deletePreviousMatchDay as liveDeletePreviousMatchDay,
  deleteMatchDayFixture,
  getTodayMatchDayDateValue,
  getMatchDay as liveGetMatchDay,
  getMatchDays as liveGetMatchDays,
  getMatchLocations as liveGetMatchLocations,
  getParentEmailTemplates as liveGetParentEmailTemplates,
  getPlayers as liveGetPlayers,
  getTeams as liveGetTeams,
  getOwnTeamFixturePreferences,
  getOwnMatchSelectionPreference,
  isPastMatchDayDateTime,
  MATCH_CLOCK_MODE_OPTIONS,
  MATCH_DAY_ARRIVAL_OPTIONS,
  MATCH_DAY_HOME_AWAY_OPTIONS,
  MATCH_DAY_SHIRT_CHOICE_OPTIONS,
  MATCH_DAY_STATUS_OPTIONS,
  resetPreviousMatchDayResults as liveResetPreviousMatchDayResults,
  recordMatchDayShootoutKick as liveRecordMatchDayShootoutKick,
  saveMatchDayFinalReport as liveSaveMatchDayFinalReport,
  selectMatchDayVolunteer as liveSelectMatchDayVolunteer,
  setMatchDayPlayerSquadDecision as liveSetMatchDayPlayerSquadDecision,
  setMatchDayExtendedState as liveSetMatchDayExtendedState,
  setMatchDayTimerState as liveSetMatchDayTimerState,
  sortMatchDayPresentation,
  startMatchDay as liveStartMatchDay,
  syncCalendarEventParentScope,
  updateMatchDay as liveUpdateMatchDay,
  updateTeamNotificationDisplayName,
  updateOwnTeamFixturePreferences,
  updateStaffMatchDayScore as liveUpdateStaffMatchDayScore,
  voidMatchDayShootoutKick as liveVoidMatchDayShootoutKick,
  voidStaffMatchDayEvent as liveVoidStaffMatchDayEvent,
  withRequestTimeout,
} from '../lib/supabase.js'
import {
  deriveTeamNotificationDisplayName,
  resolveTeamNotificationDisplayName,
} from '../lib/team-notification-display.js'
import {
  DEMO_MATCH_DAY_CLUB_ID,
  DEMO_MATCH_DAY_FIXTURE_ID,
  DEMO_MATCH_DAY_TEAM_ID,
} from '../lib/demo-matchday-adapter.js'
import { DEMO_EMAIL } from '../lib/demo.js'
import { createMatchDayExperienceAdapter } from '../lib/matchday-experience-adapter.js'
import {
  consumeFixtureSetupIntent,
  FIXTURE_SETUP_EVENT,
} from '../lib/matchday-workflow.js'
import { FIXTURE_CALENDAR_AUDIENCE_OPTIONS, getFixtureCalendarAudience } from '../lib/matchday-parent-visibility.js'
import { getPitchTypeLabel, PITCH_TYPE_OPTIONS } from '../lib/pitch-type.js'
import {
  getMatchDayVolunteerActionKey,
  reconcileMatchDayVolunteerSelectionInList,
} from '../lib/matchday-volunteer-state.js'
import {
  reconcileMatchDayEventInList,
  reconcileMatchDayEventVoidInList,
  reconcileMatchDayGoalCorrectionInList,
  reconcileMatchDayGoalInList,
} from '../lib/matchday-goal-state.js'
import {
  reconcileCreatedMatchDayInList,
  reconcileMatchDayUpdateInList,
  replaceMatchDayDetailInList,
} from '../lib/matchday-update-state.js'
import {
  getMatchDayEventSaveErrorMessage,
  MATCH_DAY_EVENT_MINUTE_VALIDATION_MESSAGE,
  resolveMatchDayEventMinute,
} from '../lib/matchday-event-minute.js'
import { useServerSyncedClock } from '../hooks/use-server-synced-clock.js'
import { normalizeMatchDayWorkspaceSection } from '../lib/matchday-workspace.js'
import { sendEventPlayerInvitationAction } from '../lib/domain/event-player-invitation-actions.js'
import {
  formatMatchTimerClock,
  getMatchTimerDisplayLabel,
  isMatchTimerPaused,
} from '../lib/matchday-timer.js'
import {
  getMatchDurationValidationError,
  getRequiredMatchDurationValidationError,
  isContinuousMatchClock,
  MATCH_CLOCK_MODE_FIXED,
} from '../lib/matchday-model.js'
import {
  canResumeMatchDay,
  isMatchDayAtFullTime,
  isMatchDayConcluded,
} from '../lib/matchday-lifecycle.js'
import {
  getMatchDayUndoReasonOptions,
  isMatchDayEventUndoSupported,
  MATCH_DAY_UNDO_NOTE_MAX_LENGTH,
  validateMatchDayEventUndoInput,
} from '../lib/matchday-event-undo.js'
import {
  buildFinalMatchReportSummary,
  MATCH_DAY_FINAL_REPORT_NOTES_MAX_LENGTH,
} from '../lib/matchday-final-report.js'
import {
  formatFixtureDateTime,
  validateFixtureDateTime,
} from '../lib/calendar-datetime-integrity.js'
import {
  getMatchDaySquadDecisionLabel,
  getSquadDecisionChangeBlockReason,
  MATCH_DAY_SQUAD_DECISION_OPTIONS,
  normalizeMatchDaySquadDecision,
} from '../lib/matchday-squad-selection.js'
import {
  getMatchDayFixtureTypeLabel,
  MATCH_DAY_FIXTURE_TYPE_OPTIONS,
  normalizeMatchDayFixtureType,
} from '../lib/matchday-fixture-type.js'
import {
  canFinishPenaltyShootout,
  getMatchDayExtendedTimerActions,
  getMatchDayPhaseLabel,
  getNormalTimeCompletionAction,
  MATCH_DAY_CONCLUSION_RULE_OPTIONS,
  MATCH_DAY_EXTRA_TIME_PERIOD_COUNT_OPTIONS,
  matchUsesExtraTime,
} from '../lib/matchday-extended-ops.js'
import { MATCH_DAY_LIVE_EVENT_ACTIONS } from '../lib/matchday-capability-manifest.js'
import {
  DEFAULT_EXPIRY_DURATION,
  motmExpiryDurationToHours,
  parseExpiryDuration,
} from '../lib/expiry-duration.js'

const LIVE_MATCH_DAY_ADAPTER = Object.freeze({
  addStaffMatchDayEvent: liveAddStaffMatchDayEvent,
  addStaffMatchDayGoal: liveAddStaffMatchDayGoal,
  archiveMatchLocation: liveArchiveMatchLocation,
  correctStaffMatchDayGoal: liveCorrectStaffMatchDayGoal,
  createMatchDay: liveCreateMatchDay,
  createMatchDayEventLogEntry: liveCreateMatchDayEventLogEntry,
  deletePreviousMatchDay: liveDeletePreviousMatchDay,
  getMatchDay: liveGetMatchDay,
  getMatchDays: liveGetMatchDays,
  getMatchLocations: liveGetMatchLocations,
  getParentEmailTemplates: liveGetParentEmailTemplates,
  getPlayers: liveGetPlayers,
  getTeams: liveGetTeams,
  recordMatchDayShootoutKick: liveRecordMatchDayShootoutKick,
  resetPreviousMatchDayResults: liveResetPreviousMatchDayResults,
  saveMatchDayFinalReport: liveSaveMatchDayFinalReport,
  selectMatchDayVolunteer: liveSelectMatchDayVolunteer,
  setMatchDayExtendedState: liveSetMatchDayExtendedState,
  setMatchDayPlayerSquadDecision: liveSetMatchDayPlayerSquadDecision,
  setMatchDayTimerState: liveSetMatchDayTimerState,
  startMatchDay: liveStartMatchDay,
  updateMatchDay: liveUpdateMatchDay,
  updateStaffMatchDayScore: liveUpdateStaffMatchDayScore,
  voidMatchDayShootoutKick: liveVoidMatchDayShootoutKick,
  voidStaffMatchDayEvent: liveVoidStaffMatchDayEvent,
})

function createDemoExperienceUser(user = {}) {
  return {
    ...user,
    id: user.id || 'demo-gameday-user',
    email: DEMO_EMAIL,
    clubId: DEMO_MATCH_DAY_CLUB_ID,
    clubName: 'Demo Academy',
    activeTeamId: DEMO_MATCH_DAY_TEAM_ID,
    activeTeamName: 'Demo Academy U16',
    role: 'manager',
    roleLabel: 'Manager',
    roleRank: 50,
    planKey: 'pilot',
    planStatus: 'active',
    isPlanComped: true,
    isDemoAccount: true,
  }
}

const EMPTY_MATCH_FORM = {
  opponent: '',
  autoSelectAvailablePlayers: false,
  fixtureType: '',
  matchDate: '',
  kickoffTime: '',
  kickoffTimeTbc: false,
  arrivalTime: '',
  arrivalPreset: '30',
  homeAway: 'home',
  shirtChoice: 'home',
  clockMode: MATCH_CLOCK_MODE_FIXED,
  matchDurationPreset: '90',
  matchDurationMinutes: 90,
  customMatchDurationMinutes: '',
  conclusionRule: 'normal_time',
  extraTimePeriodCount: 2,
  extraTimeHalfMinutes: 15,
  teamId: '',
  venueName: '',
  venueAddress: '',
  pitchType: '',
  notes: '',
  parentAudience: 'involved_players',
  parentVisible: true,
  requestScorer: false,
  requestLinesman: false,
  requestReferee: false,
  scorerRequestMessage: 'Can anyone help as live scorer for this match?',
  status: 'scheduled',
  enableMotmPoll: false,
  motmNotifyResultsOnClose: false,
  motmPollExpiryDuration: DEFAULT_EXPIRY_DURATION,
  notificationTeamName: '',
  rememberNotificationTeamName: true,
  saveDurationAsDefault: false,
  saveArrivalAsDefault: false,
  saveMotmExpiryAsDefault: false,
}

const MATCH_DAY_FIXTURE_PREFERENCES_KEY = 'fp.matchday.fixture.preferences.v1'

function readMatchDayFixturePreferences() {
  if (typeof window === 'undefined') return { arrivalPreset: '30', arrivalTime: '', duration: 90, location: null, motmPollExpiryDuration: DEFAULT_EXPIRY_DURATION }
  try {
    const value = JSON.parse(window.localStorage.getItem(MATCH_DAY_FIXTURE_PREFERENCES_KEY) || '{}')
    const duration = Number(value.duration)
    const arrivalPreset = MATCH_DAY_ARRIVAL_OPTIONS.some((option) => option.value === String(value.arrivalPreset))
      ? String(value.arrivalPreset)
      : '30'
    let motmPollExpiryDuration = DEFAULT_EXPIRY_DURATION
    try {
      parseExpiryDuration(value.motmPollExpiryDuration)
      motmPollExpiryDuration = String(value.motmPollExpiryDuration)
    } catch {
      motmPollExpiryDuration = DEFAULT_EXPIRY_DURATION
    }
    return {
      arrivalPreset,
      arrivalTime: arrivalPreset === 'custom' ? String(value.arrivalTime || '') : '',
      duration: !getRequiredMatchDurationValidationError(duration) ? duration : 90,
      location: value.location && typeof value.location === 'object'
        ? { address: String(value.location.address || ''), name: String(value.location.name || '') }
        : null,
      motmPollExpiryDuration,
    }
  } catch {
    return { arrivalPreset: '30', arrivalTime: '', duration: 90, location: null, motmPollExpiryDuration: DEFAULT_EXPIRY_DURATION }
  }
}

function writeMatchDayFixturePreferences(form) {
  if (typeof window === 'undefined') return
  const current = readMatchDayFixturePreferences()
  window.localStorage.setItem(MATCH_DAY_FIXTURE_PREFERENCES_KEY, JSON.stringify({
    arrivalPreset: form.saveArrivalAsDefault ? String(form.arrivalPreset || '30') : current.arrivalPreset,
    arrivalTime: form.saveArrivalAsDefault && form.arrivalPreset === 'custom'
      ? String(form.arrivalTime || '')
      : current.arrivalTime,
    duration: form.saveDurationAsDefault ? Number(form.matchDurationMinutes) : current.duration,
    location: form.venueName ? { address: String(form.venueAddress || ''), name: String(form.venueName || '') } : null,
    motmPollExpiryDuration: form.saveMotmExpiryAsDefault
      ? String(form.motmPollExpiryDuration || DEFAULT_EXPIRY_DURATION)
      : current.motmPollExpiryDuration,
  }))
}

const EMPTY_GOAL_FORM = {
  teamSide: 'club',
  scorerParticipantType: 'player',
  minute: '',
  scorerName: '',
  scorerShirtNumber: '',
  assistName: '',
  assistShirtNumber: '',
  notes: '',
  isPenaltyGoal: false,
}

const EMPTY_SQUAD_SELECTION = {
  isOpen: false,
  selectedPlayerIds: [],
  mode: 'full',
}

const labelClass = 'mb-2 block text-sm font-black text-[var(--text-primary)]'
const smallLabelClass = 'mb-1 block text-xs font-black uppercase tracking-[0.14em] text-[var(--text-muted)]'
const inputClass = 'min-h-11 w-full rounded-lg border border-[var(--border-color)] bg-[var(--panel-alt)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:bg-[var(--panel-bg)] focus:ring-2 focus:ring-[var(--accent-soft)] disabled:cursor-not-allowed disabled:opacity-60'
const compactInputClass = 'min-h-10 w-full rounded-lg border border-[var(--border-color)] bg-[var(--panel-alt)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)] focus:bg-[var(--panel-bg)] focus:ring-2 focus:ring-[var(--accent-soft)] disabled:cursor-not-allowed disabled:opacity-60'
const primaryButtonClass = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-[var(--button-primary)] px-5 py-3 text-sm font-black text-[var(--button-primary-text)] shadow-sm transition hover:bg-[var(--button-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--panel-bg)] disabled:cursor-not-allowed disabled:opacity-60'
const secondaryButtonClass = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--panel-bg)] px-4 py-2 text-sm font-black text-[var(--text-primary)] shadow-sm shadow-black/10 transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-60'
const panelClass = 'rounded-lg border border-[var(--border-color)] bg-[var(--panel-alt)] p-4 text-[var(--text-primary)] shadow-sm shadow-black/10'
const eyebrowClass = 'text-xs font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]'
const bodyTextClass = 'text-sm font-semibold leading-6 text-[var(--text-muted)]'
const modalValidationClass = 'mx-4 mb-3 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm font-bold leading-6 text-[var(--danger-text)] sm:mx-6'
const fixtureModalViewportBaseStyle = {
  '--fixture-modal-viewport-height': '100dvh',
  '--fixture-modal-viewport-top': '0px',
}
const fixtureModalViewportBaseState = {
  viewportStyle: fixtureModalViewportBaseStyle,
  isKeyboardOpen: false,
}
const LIVE_MATCH_REFRESH_INTERVAL_MS = 15000
const LIVE_MATCH_CLOCK_INTERVAL_MS = 1000
const RUNNING_MATCH_STATUSES = new Set(['live', 'second_half', 'extra_time', 'penalties'])
const PAUSED_MATCH_STATUSES = new Set(['half_time'])
const MATCH_DAY_DURATION_PRESETS = [60, 70, 80, 90]
const MATCH_DAY_CUSTOM_DURATION_VALUE = 'custom'
const MATCH_DAY_DURATION_PRESET_VALUES = new Set(MATCH_DAY_DURATION_PRESETS.map(String))
const EXTENDED_MATCH_ACTIONS = new Set([
  'normal_time_complete',
  'start_extra_time',
  'extra_time_half_time',
  'start_extra_time_second_half',
  'complete_extra_time',
  'start_penalties',
])

const availabilityStatusLabels = {
  pending: 'No response',
  available: 'Available',
  unavailable: 'Not available',
  maybe: 'Maybe',
  expired: 'Expired',
}

const volunteerResponseLabels = {
  yes: 'Yes',
  no: 'No',
  no_response: 'No response',
}

const EMPTY_MATCH_EVENT_FORM = {
  eventType: 'yellow_card',
  teamSide: 'club',
  participantType: 'player',
  minute: '',
  playerId: '',
  playerName: '',
  playerShirtNumber: '',
  playerOnId: '',
  playerOnParticipantType: 'player',
  playerOnName: '',
  playerOnShirtNumber: '',
  notes: '',
}

const MATCH_EVENT_TYPE_OPTIONS = MATCH_DAY_LIVE_EVENT_ACTIONS
  .filter((action) => action.eventType !== 'goal')
  .map((action) => ({
    value: action.eventType,
    label: action.label,
    confirmLabel: action.label.toLowerCase(),
  }))

function getGoalSideFormReset(teamSide) {
  return {
    teamSide: teamSide === 'opponent' ? 'opponent' : 'club',
    scorerParticipantType: 'player',
    scorerName: '',
    scorerShirtNumber: '',
    assistName: '',
    assistShirtNumber: '',
  }
}

function getMatchEventTeamSideFormReset(teamSide) {
  return {
    teamSide: teamSide === 'opponent' ? 'opponent' : 'club',
    participantType: 'player',
    playerId: '',
    playerName: '',
    playerShirtNumber: '',
    playerOnId: '',
    playerOnParticipantType: 'player',
    playerOnName: '',
    playerOnShirtNumber: '',
  }
}

function formatMatchOnlyParticipantName(participantType, value) {
  const name = String(value || '').trim()
  if (participantType === 'coach') return name ? `Coach: ${name}` : ''
  if (participantType === 'other') return name ? `Other: ${name}` : ''
  return name
}

function getMatchEventPlayerLabels(eventType, isOpponentTeamSide) {
  if (eventType === 'water_break') {
    return {
      playerSelect: null,
      playerName: null,
      playerShirt: null,
      playerOnSelect: null,
      playerOnName: null,
      playerOnShirt: null,
      notes: 'Note',
    }
  }

  if (eventType === 'substitution') {
    return isOpponentTeamSide
      ? {
          playerSelect: null,
          playerName: 'Opponent player off optional',
          playerShirt: 'Opponent player off shirt',
          playerOnSelect: null,
          playerOnName: 'Opponent player on optional',
          playerOnShirt: 'Opponent player on shirt',
          notes: 'Note',
        }
      : {
          playerSelect: 'Player Off',
          playerName: 'Player Off name',
          playerShirt: 'Player Off shirt',
          playerOnSelect: 'Player On',
          playerOnName: 'Player On name',
          playerOnShirt: 'Player On shirt',
          notes: 'Note',
        }
  }

  return isOpponentTeamSide
    ? {
        playerSelect: null,
        playerName: 'Opponent player name optional',
        playerShirt: 'Opponent player shirt',
        playerOnSelect: null,
        playerOnName: null,
        playerOnShirt: null,
        notes: 'Note',
      }
    : {
        playerSelect: 'Player',
        playerName: 'Player name',
        playerShirt: 'Player shirt',
        playerOnSelect: null,
        playerOnName: null,
        playerOnShirt: null,
        notes: 'Note',
      }
}

const MATCH_DAY_ACTIVE_FIXTURE_MODE_STORAGE_KEY = 'football-player:match-day-active-fixture-mode'

function getStoredActiveFixtureMode() {
  if (typeof window === 'undefined') {
    return 'next'
  }

  const storedValue = window.localStorage.getItem(MATCH_DAY_ACTIVE_FIXTURE_MODE_STORAGE_KEY)
  return storedValue === 'all' ? 'all' : 'next'
}

function saveActiveFixtureMode(mode) {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.setItem(MATCH_DAY_ACTIVE_FIXTURE_MODE_STORAGE_KEY, mode === 'all' ? 'all' : 'next')
}

const parentAudienceLabels = {
  all_club_parents: 'All club parents',
  all_team_parents: 'All team parents',
  involved_players: 'Involved players',
  none: 'Coach only',
}

const volunteerRoleConfigs = [
  {
    key: 'scorer',
    label: 'Scorer',
    requestKey: 'requestScorer',
    responseKey: 'volunteerScorerResponse',
  },
  {
    key: 'referee',
    label: 'Referee',
    requestKey: 'requestReferee',
    responseKey: 'volunteerRefereeResponse',
  },
  {
    key: 'linesman',
    label: 'Linesman',
    requestKey: 'requestLinesman',
    responseKey: 'volunteerLinesmanResponse',
  },
]

function normalizeVolunteerText(value) {
  return String(value ?? '').trim().toLowerCase()
}

function getVolunteerConfirmationCopy({ match, roleLabel, selected, volunteer }) {
  const parentName = volunteer.parentName || volunteer.parentEmail || 'this parent'
  const currentAssignment = getSelectedRoleAssignment(match, roleLabel.key)
  const isReplacing = Boolean(selected && currentAssignment && !isSelectedRoleVolunteer(currentAssignment, volunteer))
  const title = selected
    ? isReplacing
      ? `Replace ${roleLabel.label.toLowerCase()}`
      : `Select ${roleLabel.label.toLowerCase()}`
    : `Deselect ${roleLabel.label.toLowerCase()}`
  const message = selected
    ? isReplacing
      ? `Replace the selected ${roleLabel.label.toLowerCase()} with ${parentName}?`
      : `Select ${parentName} as ${roleLabel.label.toLowerCase()}?`
    : `Deselect ${parentName} as ${roleLabel.label.toLowerCase()}?`

  if (selected && volunteer.confirmedByCoach === true) {
    return {
      title: `Assign confirmed ${roleLabel.label.toLowerCase()}`,
      message: `Assign ${parentName} as ${roleLabel.label.toLowerCase()} based on the coach's direct confirmation? The Parent has not volunteered through the app.`,
      confirmLabel: 'Confirm coach assignment',
    }
  }

  return {
    title,
    message,
    confirmLabel: selected ? 'Confirm selection' : 'Confirm deselect',
  }
}

function formatResponseDateTime(value) {
  if (!value) {
    return 'Not replied yet'
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getAvailabilityStatusLabel(status) {
  return availabilityStatusLabels[String(status || 'pending').toLowerCase()] || 'No response'
}

function getVolunteerResponseLabel(response) {
  return volunteerResponseLabels[String(response || 'no_response').toLowerCase()] || 'No response'
}

function getRequestedVolunteerRoles(match) {
  return volunteerRoleConfigs.filter((role) => match?.[role.requestKey] === true)
}

function getRoleResponseRows(match, role) {
  return (match.availabilityRequests || [])
    .filter((request) => String(request.status || '').toLowerCase() !== 'expired')
    .map((request) => ({
      id: `${role.key}:${request.id}`,
      requestId: request.id,
      parentLinkId: request.parentLinkId,
      authUserId: request.authUserId,
      eligible: role.key === 'scorer' ? request.scorerEligible === true : true,
      eligibilityReason: role.key === 'scorer' ? request.scorerEligibilityReason : '',
      playerName: request.playerName || 'Player',
      parentName: request.recipientName,
      parentEmail: request.recipientEmail,
      parentLabel: request.recipientName || request.recipientEmail || 'Parent',
      response: request[role.responseKey],
      respondedAt: request.volunteerRespondedAt || request.respondedAt,
    }))
}

function hasTransportResponse(row) {
  return row?.transportNeedsLift === true
    || row?.transportCanOfferLift === true
    || Number(row?.transportSeatsOffered || 0) > 0
    || Boolean(row?.transportRespondedAt)
}

function getLatestTransportResponseForPlayer(match, row) {
  const playerKey = getAvailabilityPlayerKey(row)

  return (match.availabilityRequests || [])
    .filter((request) => getAvailabilityPlayerKey(request) === playerKey && hasTransportResponse(request))
    .sort((first, second) => {
      const firstTime = first.transportRespondedAt || first.updatedAt || first.respondedAt || first.createdAt || ''
      const secondTime = second.transportRespondedAt || second.updatedAt || second.respondedAt || second.createdAt || ''
      return String(secondTime).localeCompare(String(firstTime))
    })[0] || null
}

function mergeTransportResponse(match, row) {
  const transportResponse = hasTransportResponse(row) ? row : getLatestTransportResponseForPlayer(match, row)
  const canOfferLift = transportResponse?.transportCanOfferLift === true

  return {
    ...row,
    transportNeedsLift: transportResponse?.transportNeedsLift === true,
    transportCanOfferLift: canOfferLift,
    transportSeatsOffered: canOfferLift ? Number(transportResponse?.transportSeatsOffered || 0) : 0,
    transportRespondedAt: transportResponse?.transportRespondedAt || '',
  }
}

function getCurrentAvailabilityRows(match) {
  const latestByPlayer = new Map()

  for (const invite of match.invitedPlayers || []) {
    if (invite.cancelledAt || invite.inviteStatus === 'cancelled') {
      continue
    }

    const key = invite.playerId || invite.playerName || invite.id
    latestByPlayer.set(key, {
      id: invite.id,
      inviteId: invite.id,
      playerId: invite.playerId,
      playerName: invite.playerName,
      status: 'pending',
      hasAvailabilityRequest: false,
      invitationRequestCount: 0,
      lastSentAt: '',
    })
  }

  for (const request of match.availabilityRequests || []) {
    const key = request.playerId || request.playerName || request.id
    const current = latestByPlayer.get(key)
    const currentTime = current?.respondedAt || current?.createdAt || ''
    const requestTime = request.respondedAt || request.createdAt || ''
    const latestSentAt = [current?.lastSentAt, request.sentAt].filter(Boolean).sort().at(-1) || ''
    const requestSummary = {
      ...(current || {}),
      hasAvailabilityRequest: true,
      invitationRequestCount: Number(current?.invitationRequestCount || 0) + 1,
      lastSentAt: latestSentAt,
    }

    if (!current || String(requestTime) > String(currentTime)) {
      latestByPlayer.set(key, {
        ...requestSummary,
        id: request.id,
        playerId: request.playerId,
        playerName: request.playerName,
        status: request.status,
        selectedByName: request.recipientName,
        selectedByEmail: request.recipientEmail,
        selectedAt: request.respondedAt,
        transportNeedsLift: request.transportNeedsLift,
        transportCanOfferLift: request.transportCanOfferLift,
        transportSeatsOffered: request.transportSeatsOffered,
        transportRespondedAt: request.transportRespondedAt,
      })
    } else {
      latestByPlayer.set(key, requestSummary)
    }
  }

  for (const availability of match.playerAvailability || []) {
    const key = availability.playerId || availability.playerName || availability.id
    const request = latestByPlayer.get(key)

    latestByPlayer.set(key, {
      ...request,
      ...availability,
      id: availability.id || request?.id,
      playerId: availability.playerId || request?.playerId,
      playerName: availability.playerName || request?.playerName,
    })
  }

  return Array.from(latestByPlayer.values()).map((row) => mergeTransportResponse(match, row))
}

function getPlayerSquadDecision(match, row) {
  const playerId = String(row?.playerId || '')
  const decision = (match?.squadDecisions || []).find((candidate) => String(candidate.playerId || '') === playerId)

  return {
    status: normalizeMatchDaySquadDecision(decision?.status),
    decidedAt: decision?.decidedAt || '',
    decidedByName: decision?.decidedByName || '',
  }
}

function getPlayerAvailabilityInvitationAction(row) {
  const availabilityStatus = String(row?.status || 'pending').toLowerCase()

  if (['available', 'maybe', 'unavailable'].includes(availabilityStatus) && row?.selectedAt) {
    return ''
  }

  return row?.hasAvailabilityRequest ? 'resend' : 'send'
}

function getPlayerAvailabilityLastSentAt(row) {
  return row?.lastSentAt || ''
}

function getPlayerAvailabilityLastQueuedAt(match, row) {
  return (match?.eventLog || [])
    .filter((entry) => entry.eventType === 'invite_queued' && String(entry.playerId || '') === String(row?.playerId || ''))
    .map((entry) => entry.createdAt || '')
    .filter(Boolean)
    .sort()
    .at(-1) || ''
}

function getSquadDecisionStats(match, rows = []) {
  return rows.reduce((stats, row) => {
    const decision = getPlayerSquadDecision(match, row).status
    const key = decision === 'not_selected' ? 'notSelected' : decision
    stats[key] += 1
    stats.total += 1
    return stats
  }, { selected: 0, waiting: 0, notSelected: 0, undecided: 0, total: 0 })
}

function getSquadAvailabilityConflict(match, row) {
  const decision = getPlayerSquadDecision(match, row).status
  const availability = String(row?.status || 'pending').toLowerCase()

  if (decision === 'selected' && availability === 'unavailable') {
    return 'Selected while the Player is Unavailable. Review both facts before match day.'
  }

  if (decision === 'selected' && !['available', 'maybe', 'unavailable'].includes(availability)) {
    return 'Selected while availability is awaiting a response.'
  }

  if (decision === 'not_selected' && availability === 'available') {
    return 'Available but marked Not selected.'
  }

  return ''
}

function getParticipatingMatchPlayers(match, players = []) {
  const selectedPlayerIds = new Set(
    (match?.squadDecisions || [])
      .filter((decision) => normalizeMatchDaySquadDecision(decision?.status) === 'selected')
      .map((decision) => String(decision.playerId || ''))
      .filter(Boolean),
  )
  const matchTeamId = String(match?.teamId || '')

  return players.filter((player) => (
    selectedPlayerIds.has(String(player.id || ''))
    && (!matchTeamId || String(player.teamId || '') === matchTeamId)
  ))
}

function getAutomaticSelectionFailure(match, row) {
  if (
    match?.autoSelectAvailablePlayers !== true
    || String(row?.status || '').toLowerCase() !== 'available'
  ) {
    return null
  }

  const latestAutomaticSelection = (match?.eventLog || [])
    .filter((entry) => (
      String(entry.playerId || '') === String(row?.playerId || '')
      && entry.metadata?.source === 'availability_auto_selection'
    ))
    .sort((left, right) => String(right.createdAt || '').localeCompare(String(left.createdAt || '')))[0] || null

  return latestAutomaticSelection?.metadata?.automaticSelectionSucceeded === false
    ? latestAutomaticSelection
    : null
}

function getAvailabilityHistoryForPlayer(match, row) {
  return (match.availabilityHistory || [])
    .filter((entry) => String(entry.playerId || '') === String(row.playerId || ''))
    .slice(0, 3)
}

function getSelectedRoleAssignment(match, roleKey) {
  return (match.roleAssignments || []).find((assignment) => assignment.role === roleKey) || null
}

function isSelectedRoleVolunteer(selectedAssignment, row) {
  if (!selectedAssignment || !row) {
    return false
  }

  if (selectedAssignment.parentLinkId && row.parentLinkId) {
    return String(selectedAssignment.parentLinkId) === String(row.parentLinkId)
  }

  const selectedEmail = normalizeVolunteerText(selectedAssignment.parentEmail)
  const rowEmail = normalizeVolunteerText(row.parentEmail)
  const selectedPlayerName = normalizeVolunteerText(selectedAssignment.playerName)
  const rowPlayerName = normalizeVolunteerText(row.playerName)
  return Boolean(
    selectedEmail
      && rowEmail
      && selectedEmail === rowEmail
      && selectedPlayerName
      && rowPlayerName
      && selectedPlayerName === rowPlayerName,
  )
}

function getVolunteerSelectionReason(row) {
  const isYesReply = normalizeVolunteerText(row?.response) === 'yes'

  if (!isYesReply) {
    return 'Only parents who replied Yes can be selected.'
  }

  if (!row?.requestId) {
    return 'This response cannot be assigned because the request record is missing.'
  }

  if (row?.eligible === false) {
    return row.eligibilityReason || 'This parent is not currently eligible to score this fixture.'
  }

  return ''
}

function getVolunteerRowStatus({ isSelected, response, selectedAssignment }) {
  const normalizedResponse = normalizeVolunteerText(response)

  if (isSelected) {
    return 'Selected'
  }

  if (normalizedResponse === 'yes') {
    return selectedAssignment ? 'Not selected, another volunteer selected' : 'Available volunteer'
  }

  if (normalizedResponse === 'no') {
    return 'Not available'
  }

  return 'No response'
}

function useModalPageScrollLock(isLocked) {
  useEffect(() => {
    if (!isLocked || typeof document === 'undefined' || typeof window === 'undefined') {
      return undefined
    }

    const scrollY = window.scrollY || 0
    const { body, documentElement } = document
    const previousBodyStyle = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
    }
    const previousOverscrollBehavior = documentElement.style.overscrollBehavior

    body.style.overflow = 'hidden'
    body.style.position = 'fixed'
    body.style.top = `-${scrollY}px`
    body.style.width = '100%'
    documentElement.style.overscrollBehavior = 'none'

    return () => {
      body.style.overflow = previousBodyStyle.overflow
      body.style.position = previousBodyStyle.position
      body.style.top = previousBodyStyle.top
      body.style.width = previousBodyStyle.width
      documentElement.style.overscrollBehavior = previousOverscrollBehavior
      window.scrollTo(0, scrollY)
    }
  }, [isLocked])
}

function useFixtureModalViewportStyle() {
  const [viewportState, setViewportState] = useState(fixtureModalViewportBaseState)

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined
    }

    const updateViewportStyle = () => {
      const visualViewport = window.visualViewport
      const viewportHeight = Math.max(320, Math.round(visualViewport?.height || window.innerHeight || 0))
      const viewportTop = Math.max(0, Math.round(visualViewport?.offsetTop || 0))
      const layoutViewportHeight = Math.max(viewportHeight, Math.round(window.innerHeight || viewportHeight))
      const keyboardInset = Math.max(0, layoutViewportHeight - viewportHeight - viewportTop)
      const isKeyboardOpen = keyboardInset > 120

      setViewportState({
        viewportStyle: {
          '--fixture-modal-viewport-height': `${viewportHeight}px`,
          '--fixture-modal-viewport-top': `${viewportTop}px`,
        },
        isKeyboardOpen,
      })
    }

    updateViewportStyle()
    window.addEventListener('resize', updateViewportStyle)
    window.visualViewport?.addEventListener('resize', updateViewportStyle)
    window.visualViewport?.addEventListener('scroll', updateViewportStyle)

    return () => {
      window.removeEventListener('resize', updateViewportStyle)
      window.visualViewport?.removeEventListener('resize', updateViewportStyle)
      window.visualViewport?.removeEventListener('scroll', updateViewportStyle)
    }
  }, [])

  return viewportState
}

function getMatchDurationPresetValue(value) {
  const durationText = String(value ?? '').trim()
  return MATCH_DAY_DURATION_PRESET_VALUES.has(durationText) ? durationText : MATCH_DAY_CUSTOM_DURATION_VALUE
}

function getMatchDurationCustomValue(value) {
  const durationText = String(value ?? '').trim()
  return MATCH_DAY_DURATION_PRESET_VALUES.has(durationText) ? '' : durationText
}

function getMatchDurationFormFields(value) {
  return {
    matchDurationPreset: getMatchDurationPresetValue(value),
    matchDurationMinutes: value,
    customMatchDurationMinutes: getMatchDurationCustomValue(value),
  }
}

function isFixtureEditableElement(element) {
  if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(element?.tagName)) {
    return false
  }

  return element?.type !== 'checkbox' && element?.type !== 'radio'
}

function blurActiveFixtureControl() {
  if (typeof document === 'undefined') {
    return
  }

  const activeElement = document.activeElement

  if (isFixtureEditableElement(activeElement) && typeof activeElement.blur === 'function') {
    activeElement.blur()
  }
}

function scrollFixtureControlIntoView(element) {
  if (!isFixtureEditableElement(element) || typeof element.scrollIntoView !== 'function') {
    return
  }

  const scrollControl = () => element.scrollIntoView({ block: 'center', inline: 'nearest' })
  window.setTimeout(scrollControl, 80)
  window.setTimeout(scrollControl, 320)
}

function useFixtureKeyboardFocusState() {
  const [isFixtureControlFocused, setIsFixtureControlFocused] = useState(false)

  const handleFocusCapture = (event) => {
    setIsFixtureControlFocused(isFixtureEditableElement(event.target))
    scrollFixtureControlIntoView(event.target)
  }

  const handleBlurCapture = (event) => {
    const currentTarget = event.currentTarget

    window.setTimeout(() => {
      if (currentTarget?.contains?.(document.activeElement) && isFixtureEditableElement(document.activeElement)) {
        return
      }

      setIsFixtureControlFocused(false)
    }, 40)
  }

  return {
    isFixtureControlFocused,
    handleFocusCapture,
    handleBlurCapture,
  }
}

function getFixtureSetupValidationMessage({ availablePlayerIds, form }) {
  if (!String(form.opponent ?? '').trim()) {
    return 'Add an opponent before continuing to squad selection.'
  }

  if (!normalizeMatchDayFixtureType(form.fixtureType)) {
    return 'Choose Friendly, League, Cup, or Tournament before continuing.'
  }

  try {
    validateFixtureDateTime({
      kickoffTime: form.kickoffTime,
      kickoffTimeTbc: form.kickoffTimeTbc,
      matchDate: form.matchDate,
    })
  } catch (error) {
    return error.message
  }

  if (isPastMatchDayDateTime(form.matchDate, form.kickoffTime)) {
    return 'Fixture date and time cannot be in the past.'
  }

  const durationValidationMessage = isContinuousMatchClock(form)
    ? ''
    : form.matchDurationPreset === MATCH_DAY_CUSTOM_DURATION_VALUE
      ? getRequiredMatchDurationValidationError(form.customMatchDurationMinutes ?? form.matchDurationMinutes)
      : getMatchDurationValidationError(form.matchDurationMinutes)

  if (durationValidationMessage) {
    return durationValidationMessage
  }

  if (matchUsesExtraTime(form)) {
    const extraTimeHalfMinutes = Number(form.extraTimeHalfMinutes)
    if (!Number.isInteger(extraTimeHalfMinutes) || extraTimeHalfMinutes < 5 || extraTimeHalfMinutes > 30) {
      return 'Extra-time period length must be a whole number from 5 to 30 minutes.'
    }
  }

  if (form.enableMotmPoll) {
    try {
      motmExpiryDurationToHours(form.motmPollExpiryDuration)
    } catch (error) {
      return error.message
    }
  }

  if (availablePlayerIds.length === 0) {
    return 'Add active squad players to this team before continuing to squad selection.'
  }

  return ''
}

function formatMatchDate(match) {
  return formatFixtureDateTime(match)
}

function formatMatchEventTimestamp(value) {
  if (!value) {
    return 'Time not recorded'
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getOpponentMatchName(match) {
  return normalizeStaffGoalText(match?.opponent) || 'Opponent'
}

function getMatchEventTypeLabel(event, match = {}) {
  const opponentName = getOpponentMatchName(match)

  if (event.eventType === 'goal') {
    if (event.eventStatus === 'voided') {
      return event.teamSide === 'opponent' ? `${opponentName} goal voided` : 'Our goal voided'
    }

    if (event.isPenaltyGoal === true) {
      return event.teamSide === 'opponent' ? `${opponentName} penalty goal` : 'Our penalty goal'
    }

    return event.teamSide === 'opponent' ? `${opponentName} goal` : 'Our goal'
  }

  if (event.eventType === 'score_correction') {
    return 'Score correction'
  }

  if (event.eventType === 'status_change') {
    return 'Status update'
  }

  if (event.eventType === 'note') {
    return 'Match note'
  }

  if (event.eventType === 'yellow_card') {
    return event.teamSide === 'opponent' ? `${opponentName} yellow card` : 'Yellow card'
  }

  if (event.eventType === 'red_card') {
    return event.teamSide === 'opponent' ? `${opponentName} red card` : 'Red card'
  }

  if (event.eventType === 'substitution') {
    return event.teamSide === 'opponent' ? `${opponentName} substitution` : 'Substitution'
  }

  if (event.eventType === 'water_break') {
    return 'Hydration break'
  }

  return 'Match update'
}

function getMatchEventToneClass(event) {
  if (event.eventStatus === 'voided') {
    return 'border-[#cbd5e1] bg-[#f8fafc] text-[#475569]'
  }

  if (event.eventType === 'yellow_card') {
    return 'border-[#facc15] bg-[#fefce8] text-[#854d0e]'
  }

  if (event.eventType === 'red_card') {
    return 'border-[#fecaca] bg-[#fef2f2] text-[#991b1b]'
  }

  if (event.eventType === 'substitution') {
    return 'border-[#bfdbfe] bg-[#eff6ff] text-[#1d4ed8]'
  }

  if (event.eventType === 'water_break') {
    return 'border-[#bae6fd] bg-[#f0f9ff] text-[#0369a1]'
  }

  if (event.eventType === 'score_correction') {
    return 'border-[#facc15] bg-[#fefce8] text-[#854d0e]'
  }

  if (event.eventType === 'goal' && event.teamSide === 'opponent') {
    return 'border-[#fed7aa] bg-[#fff7ed] text-[#92400e]'
  }

  if (event.eventType === 'goal') {
    return 'border-[#bbf7d0] bg-[#ecfdf5] text-[#047857]'
  }

  return 'border-[#d7e5dc] bg-[#f7faf8] text-[#101828]'
}

function getMatchEventBadge(event) {
  const badges = {
    yellow_card: { label: 'Yellow card', text: '', className: 'border-[#ca8a04] bg-[#facc15]' },
    red_card: { label: 'Red card', text: '', className: 'border-[#b91c1c] bg-[#dc2626]' },
    substitution: { label: 'Substitution', text: 'Swap', className: 'border-[#1d4ed8] bg-[#dbeafe] text-[#1d4ed8]' },
    water_break: { label: 'Hydration break', text: 'Hydration', className: 'border-[#0284c7] bg-[#e0f2fe] text-[#0369a1]' },
  }

  return badges[event.eventType] || null
}

function getMatchEventScoreLabel(event) {
  const homeScore = Number(event.homeScore)
  const awayScore = Number(event.awayScore)

  if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) {
    return 'Score not recorded'
  }

  return `${homeScore} - ${awayScore}`
}

function getMatchEventDetailItems(event) {
  const scorerLabel = event.scorerInitials || event.scorerName
  const assistLabel = event.assistInitials || event.assistName
  const playerLabel = scorerLabel ? `${scorerLabel}${event.scorerShirtNumber ? ` #${event.scorerShirtNumber}` : ''}` : ''
  const playerOnLabel = assistLabel ? `${assistLabel}${event.assistShirtNumber ? ` #${event.assistShirtNumber}` : ''}` : ''
  const voidedItems = event.eventStatus === 'voided'
    ? [
        { label: 'Reason', value: event.correctionReason || 'Event voided' },
        event.correctionMetadata?.undoNote ? { label: 'Undo note', value: event.correctionMetadata.undoNote } : null,
        event.voidedByName ? { label: 'Voided by', value: event.voidedByName } : null,
        event.voidedAt ? { label: 'Voided at', value: formatMatchEventTimestamp(event.voidedAt) } : null,
      ].filter(Boolean)
    : []

  if (event.eventType === 'substitution') {
    const substitutionItems = [
      event.minute !== null && event.minute !== undefined ? { label: 'Minute', value: `${event.minute}` } : null,
      scorerLabel ? { label: 'Player Off', value: playerLabel } : null,
      assistLabel ? { label: 'Player On', value: playerOnLabel } : null,
      event.notes ? { label: 'Note', value: event.notes } : null,
      ...voidedItems,
      event.createdByName ? { label: 'Recorded by', value: event.createdByName } : null,
      { label: 'Time', value: formatMatchEventTimestamp(event.createdAt) },
    ]

    return substitutionItems.filter(Boolean)
  }

  const items = [
    event.minute !== null && event.minute !== undefined ? { label: 'Minute', value: `${event.minute}` } : null,
    scorerLabel ? { label: event.eventType === 'goal' ? 'Scorer' : 'Player', value: playerLabel } : null,
    event.assistInitials || event.assistName
      ? { label: 'Assist', value: `${assistLabel}${event.assistShirtNumber ? ` #${event.assistShirtNumber}` : ''}` }
      : null,
    event.notes ? { label: 'Note', value: event.notes } : null,
    event.eventStatus === 'corrected' ? { label: 'Correction', value: event.correctionReason || 'Goal details corrected' } : null,
    ...voidedItems,
    event.createdByName ? { label: 'Recorded by', value: event.createdByName } : null,
    event.correctedByName ? { label: 'Corrected by', value: event.correctedByName } : null,
    { label: 'Time', value: formatMatchEventTimestamp(event.createdAt) },
  ]

  return items.filter(Boolean)
}

function normalizeStaffGoalText(value) {
  return String(value ?? '').trim()
}

function normalizeStaffGoalScore(value) {
  const score = Number(value ?? 0)
  return Number.isFinite(score) ? score : 0
}

function getStaffGoalScoreImpact(match = {}, teamSide = 'club') {
  const normalizedTeamSide = normalizeStaffGoalText(teamSide) === 'opponent' ? 'opponent' : 'club'
  let nextHomeScore = normalizeStaffGoalScore(match.homeScore ?? match.home_score)
  let nextAwayScore = normalizeStaffGoalScore(match.awayScore ?? match.away_score)
  const homeAway = normalizeStaffGoalText(match.homeAway ?? match.home_away)

  if (normalizedTeamSide === 'club') {
    if (homeAway === 'away') {
      nextAwayScore += 1
    } else {
      nextHomeScore += 1
    }
  } else if (homeAway === 'away') {
    nextHomeScore += 1
  } else {
    nextAwayScore += 1
  }

  return {
    homeScore: nextHomeScore,
    awayScore: nextAwayScore,
    teamSide: normalizedTeamSide,
  }
}

function formatStaffGoalPersonPreview(name, shirtNumber, fallback) {
  const normalizedName = normalizeStaffGoalText(name)
  const normalizedShirtNumber = normalizeStaffGoalText(shirtNumber)

  if (normalizedName && normalizedShirtNumber) {
    return `${normalizedName} #${normalizedShirtNumber}`
  }

  if (normalizedName) {
    return normalizedName
  }

  if (normalizedShirtNumber) {
    return `Shirt #${normalizedShirtNumber}`
  }

  return fallback
}

function buildStaffGoalPreview(match = {}, goalForm = {}) {
  const scoreImpact = getStaffGoalScoreImpact(match, goalForm.teamSide)
  const previewMatch = {
    ...match,
    homeScore: scoreImpact.homeScore,
    awayScore: scoreImpact.awayScore,
  }
  const goalSideName = scoreImpact.teamSide === 'opponent'
    ? normalizeStaffGoalText(match.opponent) || 'Opponent'
    : normalizeStaffGoalText(match.teamName ?? match.team_name) || 'Our team'

  return {
    assistPreview: formatStaffGoalPersonPreview(goalForm.assistName, goalForm.assistShirtNumber, 'No assist recorded'),
    goalSideLabel: scoreImpact.teamSide === 'opponent' ? 'Opponent' : 'Our team',
    goalSideName,
    homeScore: scoreImpact.homeScore,
    awayScore: scoreImpact.awayScore,
    minutePreview: normalizeStaffGoalText(goalForm.minute) || 'Auto from match clock',
    notePreview: normalizeStaffGoalText(goalForm.notes) || 'No note entered',
    scoreAfter: getMatchDayDisplayScore(previewMatch),
    scoreBefore: getMatchDayDisplayScore(match),
    scorerPreview: formatStaffGoalPersonPreview(goalForm.scorerName, goalForm.scorerShirtNumber, 'No scorer selected'),
    teamSide: scoreImpact.teamSide,
  }
}

function buildGoalCorrectionDraft(event = {}) {
  return {
    goal: {
      teamSide: ['club', 'opponent'].includes(normalizeStaffGoalText(event.teamSide).toLowerCase())
        ? normalizeStaffGoalText(event.teamSide).toLowerCase()
        : 'club',
      scorerName: event.scorerName || '',
      scorerShirtNumber: event.scorerShirtNumber || '',
      assistName: event.assistName || '',
      assistShirtNumber: event.assistShirtNumber || '',
      minute: event.minute ?? '',
      notes: event.notes || '',
    },
    reason: event.correctionReason || 'Corrected goal details',
  }
}

function getMatchEventUndoSubject(event = {}, match = {}) {
  const teamName = event.teamSide === 'opponent'
    ? getOpponentMatchName(match)
    : normalizeStaffGoalText(match.teamName ?? match.team_name) || 'Our team'
  const player = formatStaffGoalPersonPreview(
    event.scorerName || event.scorerInitials,
    event.scorerShirtNumber,
    teamName,
  )

  if (event.eventType === 'substitution') {
    const playerOn = formatStaffGoalPersonPreview(
      event.assistName || event.assistInitials,
      event.assistShirtNumber,
      'Player on not recorded',
    )
    return `${player} off, ${playerOn} on`
  }

  if (event.eventType === 'water_break') {
    return getMatchDayDisplayName(match)
  }

  return `${teamName}: ${player}`
}

function getMatchDayEventUndoErrorMessage(error) {
  const message = normalizeStaffGoalText(error?.message)

  if (
    message === 'Choose a reason for undo before confirming.'
    || message === 'Add a short note when Other is selected.'
    || message.startsWith('Keep the undo note to ')
    || message === 'This timeline event cannot be voided.'
  ) {
    return message
  }

  if (message.includes('already voided')) {
    return 'This timeline event is already voided. Refresh Match Day to see the latest history.'
  }

  if (message.includes('Coach or manager access')) {
    return 'Coach or manager access is required to void this event.'
  }

  return 'This event could not be voided. Refresh Match Day and try again.'
}

function formatEventLogTimestamp(value) {
  if (!value) {
    return 'Time not recorded'
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getEventLogActorLabel(entry) {
  return entry.actorDisplayName || entry.actorRole || 'System'
}

function getEventLogTypeLabel(entry) {
  const eventType = String(entry.eventType || 'update')
  const labels = {
    invite_prepared: 'invite prepared',
    invite_queued: 'invite queued',
    linesman_updated: 'linesman',
    player_availability_changed: 'availability',
    player_deselected: 'player deselected',
    player_selected: 'player selected',
    player_squad_decision_changed: 'squad decision changed',
    red_card: 'red card',
    substitution: 'substitution',
    water_break: 'hydration break',
    yellow_card: 'yellow card',
  }

  return labels[eventType] || eventType.replace(/_/g, ' ')
}

const EVENT_LOG_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'squad', label: 'Squad' },
  { key: 'availability', label: 'Availability' },
  { key: 'roles', label: 'Roles' },
  { key: 'invites', label: 'Invites' },
  { key: 'match', label: 'Match' },
]

const EVENT_LOG_TYPE_FILTERS = {
  invite_prepared: 'invites',
  invite_queued: 'invites',
  linesman_updated: 'roles',
  match_day_created: 'match',
  match_day_updated: 'match',
  match_role_assigned: 'roles',
  match_role_removed: 'roles',
  note_updated: 'match',
  player_availability_changed: 'availability',
  player_deselected: 'squad',
  player_selected: 'squad',
  player_squad_decision_changed: 'squad',
  red_card: 'match',
  scorer_updated: 'match',
  substitution: 'match',
  water_break: 'match',
  yellow_card: 'match',
}

function getEventLogFilterKey(entry) {
  const eventType = String(entry?.eventType || '')
  const directFilter = EVENT_LOG_TYPE_FILTERS[eventType]

  if (directFilter) {
    return directFilter
  }

  if (
    eventType.includes('fixture')
    || eventType.includes('match')
    || eventType.includes('note')
    || eventType.includes('score')
    || eventType.includes('scorer')
  ) {
    return 'match'
  }

  return 'other'
}

function getEventLogDetail(entry) {
  const previousStatus = entry.previousValue?.status
  const nextStatus = entry.newValue?.status
  const selectionState = entry.eventType === 'player_selected'
    ? 'Legacy availability recipient selected'
    : entry.eventType === 'player_deselected'
      ? 'Legacy availability recipient removed'
      : ''
  const statusTransitionLabel = entry.eventType === 'player_squad_decision_changed'
    ? 'Squad decision'
    : 'Availability'
  const inviteState = entry.eventType === 'invite_prepared'
    ? 'Availability invite prepared'
    : entry.eventType === 'invite_queued'
      ? 'Availability invite queued'
      : ''
  const details = [
    entry.playerName ? `Player: ${entry.playerName}` : '',
    entry.metadata?.role ? `Role: ${String(entry.metadata.role).replace(/_/g, ' ')}` : '',
    entry.metadata?.playerName ? `Player: ${entry.metadata.playerName}` : '',
    entry.metadata?.minute !== null && entry.metadata?.minute !== undefined ? `Minute: ${entry.metadata.minute}` : '',
    entry.metadata?.action ? `Action: ${String(entry.metadata.action).replace(/_/g, ' ')}` : '',
    previousStatus || nextStatus
      ? `${statusTransitionLabel}: ${previousStatus || 'not recorded'} to ${nextStatus || 'not recorded'}`
      : '',
    selectionState,
    inviteState,
    Number.isFinite(Number(entry.metadata?.notificationQueuedCount))
      ? `Notifications queued: ${Number(entry.metadata.notificationQueuedCount)}`
      : '',
    entry.metadata?.fields?.length ? `Changed: ${entry.metadata.fields.join(', ')}` : '',
  ]

  return details.filter(Boolean).join(', ')
}

function formatLiveMatchClock(match, now = Date.now()) {
  return formatMatchTimerClock(match, now)
}

function getMatchStatusLabel(status) {
  return MATCH_DAY_STATUS_OPTIONS.find((option) => option.value === status)?.label || String(status || 'scheduled').replace(/_/g, ' ')
}

function getExtendedMatchActionLabel(action) {
  return ({
    normal_time_complete: 'Normal time complete',
    start_extra_time: 'Start extra time',
    extra_time_half_time: 'Extra time half time',
    start_extra_time_second_half: 'Start extra time second half',
    complete_extra_time: 'Extra time complete',
    start_penalties: 'Start penalty shootout',
  })[action] || getMatchStatusLabel(action)
}

function getMatchLifecycleLabel(match) {
  return isMatchDayConcluded(match) ? 'Concluded' : getMatchStatusLabel(match.status)
}

function getMatchPeriodLabel(matchOrStatus) {
  const match = typeof matchOrStatus === 'object' ? matchOrStatus : { status: matchOrStatus }
  const status = match.status
  const explicitPhaseLabel = getMatchDayPhaseLabel(match)

  if (isMatchDayConcluded(match)) return 'Concluded'
  if (explicitPhaseLabel && explicitPhaseLabel !== 'Pre-match') return explicitPhaseLabel
  if (isContinuousMatchClock(match) && status !== 'full_time') return 'Continuous'
  if (status === 'live') return 'First half'
  if (status === 'half_time') return 'Half time'
  if (status === 'second_half') return 'Second half'
  if (status === 'extra_time') return 'Extra time'
  if (status === 'penalties') return 'Penalties'
  if (status === 'full_time') return 'Full time'
  return 'Pre-match'
}

function isLiveMatchConsoleState(match) {
  return RUNNING_MATCH_STATUSES.has(match.status) || PAUSED_MATCH_STATUSES.has(match.status) || isMatchTimerPaused(match)
}

function getPrimaryLiveAction(match) {
  if (match.status === 'scheduled' || match.status === 'scorer_request') {
    return { label: 'Start Match', status: 'live' }
  }

  if (PAUSED_MATCH_STATUSES.has(match.status)) {
    return { label: 'Resume Match', status: 'second_half' }
  }

  if (canResumeMatchDay(match)) {
    return { label: 'Resume Match', status: 'resume_match' }
  }

  return null
}

function getHomeAwayLabel(homeAway) {
  if (homeAway === 'neutral') {
    return 'Neutral venue'
  }

  return MATCH_DAY_HOME_AWAY_OPTIONS.find((option) => option.value === homeAway)?.label || 'Home'
}

function getShirtChoiceLabel(shirtChoice) {
  return MATCH_DAY_SHIRT_CHOICE_OPTIONS.find((option) => option.value === shirtChoice)?.label || 'Home Kits'
}

function getAvailabilityPlayerKey(row) {
  return String(row?.playerId || row?.playerName || row?.id || '').trim()
}

function getAvailabilityConflictKeys(requests) {
  const statusesByPlayer = new Map()

  requests.forEach((request) => {
    const playerKey = getAvailabilityPlayerKey(request)
    const status = String(request.status || 'pending').toLowerCase()

    if (!playerKey || status === 'pending' || status === 'expired') {
      return
    }

    const statuses = statusesByPlayer.get(playerKey) || new Set()
    statuses.add(status)
    statusesByPlayer.set(playerKey, statuses)
  })

  return new Set(
    [...statusesByPlayer.entries()]
      .filter(([, statuses]) => statuses.size > 1)
      .map(([playerKey]) => playerKey),
  )
}

function getAvailabilityConflictCount(requests) {
  return getAvailabilityConflictKeys(requests).size
}

function getTransportRiskRows(match) {
  const currentRows = getCurrentAvailabilityRows(match)
  const requests = Array.isArray(match.availabilityRequests) ? match.availabilityRequests : []
  const conflictKeys = getAvailabilityConflictKeys(requests)
  const riskRows = []

  currentRows.forEach((row) => {
    const playerKey = getAvailabilityPlayerKey(row)
    const status = String(row.status || 'pending').toLowerCase()
    const reasons = []

    if (status === 'unavailable') {
      reasons.push({
        key: 'unavailable',
        label: 'Unavailable',
        detail: 'Selected player does not have a clear available response.',
      })
    } else if (status === 'maybe') {
      reasons.push({
        key: 'maybe',
        label: 'Maybe',
        detail: 'Selected player does not have a clear available response.',
      })
    } else if (status !== 'available') {
      reasons.push({
        key: 'no_response',
        label: 'No response yet',
        detail: 'Selected player does not have a clear available response.',
      })
    }

    if (playerKey && conflictKeys.has(playerKey)) {
      reasons.push({
        key: 'conflict',
        label: 'Conflicting response',
        detail: 'More than one availability status exists for this player.',
      })
    }

    if (row.transportNeedsLift === true) {
      reasons.push({
        key: 'needs_lift',
        label: 'Needs lift',
        detail: 'Parent says this player needs transport help. Coaches coordinate manually.',
      })
    }

    if (row.transportCanOfferLift === true) {
      reasons.push({
        key: 'lift_offer',
        label: row.transportSeatsOffered > 0 ? `Lift offered (${row.transportSeatsOffered})` : 'Lift offered',
        detail: 'Parent can offer transport help. Coaches coordinate manually.',
      })
    }

    if (reasons.length > 0) {
      riskRows.push({
        id: row.id || row.playerId || row.playerName,
        playerKey,
        playerName: row.playerName || 'Player',
        status,
        transportNeedsLift: row.transportNeedsLift,
        transportCanOfferLift: row.transportCanOfferLift,
        transportSeatsOffered: row.transportSeatsOffered,
        transportRespondedAt: row.transportRespondedAt,
        reasons,
      })
    }
  })

  return riskRows
}

function getTransportRiskSummary(rows) {
  const summary = {
    conflicts: 0,
    liftOffers: 0,
    maybe: 0,
    needsFollowUp: rows.length,
    needsLift: 0,
    noResponse: 0,
    seatsOffered: 0,
    unavailable: 0,
  }

  rows.forEach((row) => {
    const reasonKeys = new Set(row.reasons.map((reason) => reason.key))

    if (reasonKeys.has('conflict')) {
      summary.conflicts += 1
    }

    if (reasonKeys.has('lift_offer')) {
      summary.liftOffers += 1
      summary.seatsOffered += Number(row.transportSeatsOffered || 0)
    }

    if (reasonKeys.has('maybe')) {
      summary.maybe += 1
    }

    if (reasonKeys.has('needs_lift')) {
      summary.needsLift += 1
    }

    if (reasonKeys.has('no_response')) {
      summary.noResponse += 1
    }

    if (reasonKeys.has('unavailable')) {
      summary.unavailable += 1
    }
  })

  return summary
}

function createTransportCoordinationGroup(label, rows) {
  return {
    label,
    rows,
    count: rows.length,
  }
}

function getTransportCoordinationSummary(rows = []) {
  const coordinationRows = rows.map((row) => {
    const status = String(row.status || 'pending').toLowerCase()
    const transportSeatsOffered = row.transportCanOfferLift === true ? Number(row.transportSeatsOffered || 0) : 0

    return {
      id: row.id || row.playerId || row.playerName,
      playerName: row.playerName || 'Player',
      status,
      transportNeedsLift: row.transportNeedsLift === true,
      transportCanOfferLift: row.transportCanOfferLift === true,
      transportSeatsOffered,
      transportRespondedAt: row.transportRespondedAt || '',
    }
  })
  const needsLift = coordinationRows.filter((row) => row.transportNeedsLift === true)
  const canOfferSeats = coordinationRows.filter((row) => row.transportCanOfferLift === true)
  const noResponse = coordinationRows.filter((row) => !['available', 'maybe', 'unavailable'].includes(row.status))
  const maybe = coordinationRows.filter((row) => row.status === 'maybe')
  const unavailable = coordinationRows.filter((row) => row.status === 'unavailable')
  const chaseKeys = new Set([
    ...needsLift.map((row) => row.id),
    ...noResponse.map((row) => row.id),
    ...maybe.map((row) => row.id),
    ...unavailable.map((row) => row.id),
  ])
  const seatsOffered = canOfferSeats.reduce((total, row) => total + row.transportSeatsOffered, 0)
  const liftNeeds = needsLift.length
  const seatBalance = seatsOffered - liftNeeds

  return {
    groups: [
      createTransportCoordinationGroup('Needs lift', needsLift),
      createTransportCoordinationGroup('Can offer seats', canOfferSeats),
      createTransportCoordinationGroup('No response', noResponse),
      createTransportCoordinationGroup('Maybe', maybe),
      createTransportCoordinationGroup('Unavailable', unavailable),
    ],
    chaseList: coordinationRows.filter((row) => chaseKeys.has(row.id)),
    liftNeeds,
    seatBalance,
    seatsOffered,
  }
}

function getAvailabilityStats(match) {
  const rows = getCurrentAvailabilityRows(match)
  const requests = Array.isArray(match.availabilityRequests) ? match.availabilityRequests : []
  const counts = {
    available: 0,
    expired: 0,
    maybe: 0,
    pending: 0,
    unavailable: 0,
  }

  rows.forEach((row) => {
    const status = String(row.status || 'pending').toLowerCase()
    counts[status] = (counts[status] ?? 0) + 1
  })

  return {
    ...counts,
    total: rows.length,
    conflictCount: getAvailabilityConflictCount(requests),
  }
}

function getAvailabilityDisclosureGroups(match, rows = []) {
  const conflictKeys = getAvailabilityConflictKeys(Array.isArray(match.availabilityRequests) ? match.availabilityRequests : [])
  const groups = [
    { key: 'no_response', label: 'No response', rows: [] },
    { key: 'maybe', label: 'Maybe', rows: [] },
    { key: 'unavailable', label: 'Unavailable', rows: [] },
    { key: 'conflicts', label: 'Conflicts', rows: [] },
    { key: 'available', label: 'Available', rows: [] },
  ]
  const groupsByKey = new Map(groups.map((group) => [group.key, group]))

  rows.forEach((row) => {
    const playerKey = getAvailabilityPlayerKey(row)
    const status = String(row.status || 'pending').toLowerCase()
    const groupKey = playerKey && conflictKeys.has(playerKey)
      ? 'conflicts'
      : status === 'maybe'
        ? 'maybe'
        : status === 'unavailable'
          ? 'unavailable'
          : status === 'available'
            ? 'available'
            : 'no_response'

    groupsByKey.get(groupKey)?.rows.push(row)
  })

  return groups.map((group) => ({
    ...group,
    rows: [...group.rows].sort((left, right) => String(left.playerName || '').localeCompare(
      String(right.playerName || ''),
      undefined,
      { sensitivity: 'base' },
    )),
  }))
}

async function logFixtureAvailabilityRecipientEvents({
  createEventLogEntry,
  match,
  players,
  selectedPlayerIds,
  selectionMode,
  user,
}) {
  const selectedIds = new Set(selectedPlayerIds.map(String))
  const selectedPlayers = players.filter((player) => selectedIds.has(String(player.id)))
  const logEvents = selectedPlayers.map((player) => ({
    eventLabel: `${player.playerName || 'Player'} availability invitation prepared`,
    eventType: 'invite_prepared',
    newValue: {
      availabilityInvitationPrepared: true,
    },
    player,
  }))

  for (const logEvent of logEvents) {
    await createEventLogEntry({
      user,
      match,
      eventType: logEvent.eventType,
      eventLabel: logEvent.eventLabel,
      playerId: logEvent.player.id,
      previousValue: logEvent.previousValue,
      newValue: logEvent.newValue,
      metadata: {
        selectionMode,
        source: 'staff_fixture_availability_recipients',
      },
    })
  }
}

function getAvailabilitySummary(match) {
  const stats = getAvailabilityStats(match)

  if (stats.total === 0) {
    return match.parentVisible ? 'Awaiting availability' : 'Coach only'
  }

  return `${stats.available} available, ${stats.pending} no response, ${stats.maybe} maybe, ${stats.unavailable} unavailable`
}

function getRoleStatus(match, roleKey) {
  const role = volunteerRoleConfigs.find((item) => item.key === roleKey)
  const selectedAssignment = getSelectedRoleAssignment(match, roleKey)

  if (selectedAssignment) {
    return 'Assigned'
  }

  if (!role || match[role.requestKey] !== true) {
    return 'Not requested'
  }

  const yesReplies = getRoleResponseRows(match, role).filter((row) => String(row.response || '').toLowerCase() === 'yes')

  if (yesReplies.length > 0) {
    return `${yesReplies.length} volunteered`
  }

  return 'Requested'
}

function getRoleWarningSummary(match) {
  const requestedRoles = getRequestedVolunteerRoles(match)

  if (requestedRoles.length === 0) {
    return 'No roles requested'
  }

  const unassignedRoles = requestedRoles.filter((role) => !getSelectedRoleAssignment(match, role.key))

  if (unassignedRoles.length === 0) {
    return 'All requested roles assigned'
  }

  return `${unassignedRoles.length} ${unassignedRoles.length === 1 ? 'role needs' : 'roles need'} attention`
}

function getLatestEventLogEntry(match) {
  const eventLog = Array.isArray(match.eventLog) ? match.eventLog : []

  return eventLog[0] || null
}

function getLatestInviteLogEntry(match) {
  const eventLog = Array.isArray(match.eventLog) ? match.eventLog : []

  return eventLog.find((entry) => ['invite_queued', 'invite_prepared'].includes(entry.eventType)) || null
}

function getAvailabilityRequestStateLabel({ latestInvite, requestCount }) {
  if (latestInvite?.eventType === 'invite_queued') {
    return 'Invite queued'
  }

  if (latestInvite?.eventType === 'invite_prepared') {
    return 'Invite prepared'
  }

  if (requestCount > 0) {
    return 'Request linked'
  }

  return 'No availability request queued'
}

function getMatchDaySetupReadiness(match) {
  const missingFields = []

  if (!match.opponent) {
    missingFields.push('opponent')
  }

  if (!match.matchDate) {
    missingFields.push('date')
  }

  if (!match.kickoffTime) {
    missingFields.push('kickoff')
  }

  if (!match.venueName && !match.homeAway) {
    missingFields.push('venue')
  }

  if (missingFields.length > 0) {
    return {
      detail: `Missing ${missingFields.join(', ')}`,
      label: 'Setup',
      status: 'Needs attention',
      tone: 'warning',
    }
  }

  return {
    detail: 'Fixture details present',
    label: 'Setup',
    status: 'Ready',
    tone: 'success',
  }
}

function getMatchDayVisibilityReadiness(match) {
  if (match.parentVisible === true) {
    return {
      detail: parentAudienceLabels[match.parentAudience] || 'Selected parent audience',
      label: 'Parent visibility',
      status: 'Visible to parents',
      tone: 'success',
    }
  }

  return {
    detail: 'Coach view only',
    label: 'Parent visibility',
    status: 'Not visible to parents',
    tone: 'neutral',
  }
}

function getMatchDayAvailabilityReadiness(match) {
  const stats = getAvailabilityStats(match)
  const requests = Array.isArray(match.availabilityRequests) ? match.availabilityRequests : []
  const latestInvite = getLatestInviteLogEntry(match)
  const requestState = getAvailabilityRequestStateLabel({
    latestInvite,
    requestCount: requests.length,
  })
  const responseDetail = stats.total > 0
    ? `${stats.available} available, ${stats.pending} no response, ${stats.maybe} maybe, ${stats.unavailable} unavailable`
    : 'No responses yet'

  if (requests.length === 0 && !latestInvite) {
    return {
      detail: responseDetail,
      label: 'Availability',
      status: requestState,
      tone: 'neutral',
    }
  }

  return {
    detail: responseDetail,
    label: 'Availability',
    status: stats.pending > 0 || latestInvite ? requestState : 'Ready',
    tone: stats.pending > 0 ? 'warning' : 'success',
  }
}

function getMatchDayRoleReadiness(match) {
  const roleStatuses = volunteerRoleConfigs.map((role) => ({
    label: role.label,
    status: getRoleStatus(match, role.key),
  }))
  const requestedRoles = roleStatuses.filter((role) => role.status !== 'Not requested')
  const neededRoles = roleStatuses.filter((role) => role.status === 'Requested')
  const pendingRoles = roleStatuses.filter((role) => role.status.includes('volunteered'))

  if (requestedRoles.length === 0) {
    return {
      detail: roleStatuses.map((role) => `${role.label}: ${role.status}`).join(', '),
      label: 'Roles',
      status: 'Not requested',
      tone: 'neutral',
    }
  }

  if (neededRoles.length > 0) {
    return {
      detail: roleStatuses.map((role) => `${role.label}: ${role.status}`).join(', '),
      label: 'Roles',
      status: 'Needs attention',
      tone: 'warning',
    }
  }

  if (pendingRoles.length > 0) {
    return {
      detail: roleStatuses.map((role) => `${role.label}: ${role.status}`).join(', '),
      label: 'Roles',
      status: 'Pending',
      tone: 'warning',
    }
  }

  return {
    detail: roleStatuses.map((role) => `${role.label}: ${role.status}`).join(', '),
    label: 'Roles',
    status: 'Ready',
    tone: 'success',
  }
}

function getMatchDayLatestSignalReadiness(match) {
  const latestEntry = getLatestEventLogEntry(match)

  if (!latestEntry) {
    return {
      detail: 'No logged activity for this fixture.',
      label: 'Latest change',
      status: 'No event log entries yet',
      tone: 'neutral',
    }
  }

  return {
    detail: `${latestEntry.eventLabel || 'Match Day update'} at ${formatEventLogTimestamp(latestEntry.createdAt)}`,
    label: 'Latest change',
    status: getEventLogTypeLabel(latestEntry),
    tone: 'success',
  }
}

function getMatchDayReadinessSummary(match) {
  const items = [
    getMatchDaySetupReadiness(match),
    getMatchDayVisibilityReadiness(match),
    getMatchDayAvailabilityReadiness(match),
    getMatchDayRoleReadiness(match),
    getMatchDayLatestSignalReadiness(match),
  ]
  const hasNeedsAttention = items.some((item) => item.status === 'Needs attention')
  const hasPending = items.some((item) => item.tone === 'warning')

  return {
    items,
    status: hasNeedsAttention ? 'Needs attention' : hasPending ? 'Pending' : 'Ready',
    tone: hasNeedsAttention || hasPending ? 'warning' : 'success',
  }
}

function getNeedsAttentionItems(activeMatches) {
  const availabilityStats = activeMatches.map(getAvailabilityStats)

  return [
    {
      label: 'Needs scorer',
      value: activeMatches.filter((match) => getRoleStatus(match, 'scorer') === 'Requested').length,
      caption: 'Fixtures waiting for a scorer reply or selection.',
    },
    {
      label: 'Needs referee',
      value: activeMatches.filter((match) => getRoleStatus(match, 'referee') === 'Requested').length,
      caption: 'Referee requests without an assigned volunteer.',
    },
    {
      label: 'Needs linesman',
      value: activeMatches.filter((match) => getRoleStatus(match, 'linesman') === 'Requested').length,
      caption: 'Linesman requests without an assigned volunteer.',
    },
    {
      label: 'Conflicts',
      value: availabilityStats.reduce((total, stats) => total + stats.conflictCount, 0),
      caption: 'Players with conflicting parent availability replies.',
    },
    {
      label: 'Awaiting replies',
      value: availabilityStats.reduce((total, stats) => total + stats.pending, 0),
      caption: 'Availability requests with no parent response yet.',
    },
  ]
}

function isPreviousMatch(match) {
  if (isMatchDayConcluded(match) || ['postponed', 'cancelled'].includes(match.status)) {
    return true
  }

  if (!match.matchDate) {
    return false
  }

  return new Date(`${match.matchDate}T23:59:59`).getTime() < Date.now()
}

function sortMatches(matches) {
  return [...matches].sort((left, right) => {
    const leftValue = `${left.matchDate || '9999-99-99'} ${left.kickoffTime || '99:99'}`
    const rightValue = `${right.matchDate || '9999-99-99'} ${right.kickoffTime || '99:99'}`
    return leftValue.localeCompare(rightValue)
  })
}

const MATCH_DAY_DETAIL_FIELDS = [
  'availabilityHistory',
  'availabilityRequests',
  'eventLog',
  'events',
  'finalReport',
  'invitedPlayers',
  'playerAvailability',
  'roleAssignments',
  'scorerAssignments',
  'scorerInterests',
  'shootoutEvents',
  'squadDecisions',
]

const MATCH_DAY_LIVE_DETAIL_STATUSES = new Set([
  'live',
  'half_time',
  'second_half',
  'extra_time',
  'penalties',
])

function mergeMatchDaySummaries(currentMatches = [], nextSummaries = []) {
  const currentMatchesById = new Map(currentMatches.map((match) => [String(match.id), match]))

  return nextSummaries.map((summary) => {
    const currentMatch = currentMatchesById.get(String(summary.id))

    if (!currentMatch?.isHydrated) {
      return summary
    }

    const preservedDetails = Object.fromEntries(
      MATCH_DAY_DETAIL_FIELDS.map((field) => [field, currentMatch[field]]),
    )

    return {
      ...summary,
      ...preservedDetails,
      isHydrated: true,
    }
  })
}

export function MatchDayPage({ demoStorageScope = '', experienceMode = '', onExit = null } = {}) {
  const { session, user: authenticatedUser } = useAuth()
  const user = useMemo(
    () => experienceMode === 'demo' ? createDemoExperienceUser(authenticatedUser) : authenticatedUser,
    [authenticatedUser, experienceMode],
  )
  const matchDayExperience = useMemo(
    () => createMatchDayExperienceAdapter({ demoScope: demoStorageScope, user, live: LIVE_MATCH_DAY_ADAPTER }),
    [demoStorageScope, user],
  )
  const {
    addStaffMatchDayEvent,
    addStaffMatchDayGoal,
    archiveMatchLocation,
    correctStaffMatchDayGoal,
    createMatchDay,
    createMatchDayEventLogEntry,
    deletePreviousMatchDay,
    getMatchDay,
    getMatchDays,
    getMatchLocations,
    getParentEmailTemplates,
    getPlayers,
    getTeams,
    recordMatchDayShootoutKick,
    reset: resetDemoMatchDay,
    resetPreviousMatchDayResults,
    saveMatchDayFinalReport,
    selectMatchDayVolunteer,
    setMatchDayExtendedState,
    setMatchDayPlayerSquadDecision,
    setMatchDayTimerState,
    startMatchDay,
    updateMatchDay,
    updateStaffMatchDayScore,
    voidMatchDayShootoutKick,
    voidStaffMatchDayEvent,
  } = matchDayExperience
  const isDemoExperience = matchDayExperience.mode === 'demo'
  const allowsCommunication = matchDayExperience.allowsCommunication === true
  const allowsFixtureManagement = matchDayExperience.capabilities?.fixtureManagement === true
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedFixtureId = searchParams.get('fixture') || ''
  const requestedWorkspaceSection = normalizeMatchDayWorkspaceSection(searchParams.get('section'))
  const [matches, setMatches] = useState([])
  const [teams, setTeams] = useState([])
  const [players, setPlayers] = useState([])
  const [locations, setLocations] = useState([])
  const [volunteerRequestMessages, setVolunteerRequestMessages] = useState(
    () => resolveMatchDayVolunteerRequestMessages(),
  )
  const [form, setForm] = useState(EMPTY_MATCH_FORM)
  const [goalForms, setGoalForms] = useState({})
  const [matchEventForms, setMatchEventForms] = useState({})
  const [scoreDrafts, setScoreDrafts] = useState({})
  const [isLoading, setIsLoading] = useState(true)
  const [isFixtureDataLoading, setIsFixtureDataLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [activeMatchId, setActiveMatchId] = useState('')
  const pendingTimerMatchIdsRef = useRef(new Set())
  const [errorMessage, setErrorMessage] = useState('')
  const [expandedMatchId, setExpandedMatchId] = useState(requestedFixtureId)
  const [workspaceSection, setWorkspaceSection] = useState(requestedWorkspaceSection)
  const [isFixtureFormOpen, setIsFixtureFormOpen] = useState(false)
  const [squadSelection, setSquadSelection] = useState(EMPTY_SQUAD_SELECTION)
  const [isPreviousGamesOpen, setIsPreviousGamesOpen] = useState(false)
  const [activeFixtureMode, setActiveFixtureMode] = useState(getStoredActiveFixtureMode)
  const [gameModeMatchId, setGameModeMatchId] = useState('')
  const [volunteerSelectionPrompt, setVolunteerSelectionPrompt] = useState(null)
  const [activeVolunteerSelectionKey, setActiveVolunteerSelectionKey] = useState('')
  const [activeSquadDecisionKey, setActiveSquadDecisionKey] = useState('')
  const [activeAvailabilityInvitationKey, setActiveAvailabilityInvitationKey] = useState('')
  const [availabilityInvitationPrompt, setAvailabilityInvitationPrompt] = useState(null)
  const [volunteerSelectionStatus, setVolunteerSelectionStatus] = useState(null)
  const [matchActionStatus, setMatchActionStatus] = useState(null)
  const [liveEntryModal, setLiveEntryModal] = useState(null)
  const [pendingStatusAction, setPendingStatusAction] = useState(null)
  const [pendingMatchAction, setPendingMatchAction] = useState(null)
  const [startMatchPrompt, setStartMatchPrompt] = useState(null)
  const [goalCorrectionModal, setGoalCorrectionModal] = useState(null)
  const [goalCorrectionError, setGoalCorrectionError] = useState('')
  const [substitutionCorrection, setSubstitutionCorrection] = useState(null)
  const [undoEventModal, setUndoEventModal] = useState(null)
  const [undoEventError, setUndoEventError] = useState('')
  const [liveRefreshStatus, setLiveRefreshStatus] = useState('idle')
  const [selectedLocationId, setSelectedLocationId] = useState('')
  const [isDemoResetPromptOpen, setIsDemoResetPromptOpen] = useState(false)
  const liveRefreshStateRef = useRef({ inFlight: false, scopeKey: '' })
  const fixturePreferenceRequestRef = useRef(0)
  const [isFixtureDefaultLoading, setFixtureDefaultLoading] = useState(false)
  useEffect(() => () => { fixturePreferenceRequestRef.current += 1 }, [user.id, user.clubId, user.activeTeamId])
  const deepLinkHydrationRef = useRef('')
  const selectedWorkspaceRef = useRef(null)
  useEffect(() => {
    if (!expandedMatchId) return
    const frame = requestAnimationFrame(() => {
      selectedWorkspaceRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
      selectedWorkspaceRef.current?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [expandedMatchId])
  const liveClockNow = useServerSyncedClock({
    syncIntervalMs: LIVE_MATCH_REFRESH_INTERVAL_MS,
    tickIntervalMs: LIVE_MATCH_CLOCK_INTERVAL_MS,
  })

  const activeMatches = useMemo(
    () => sortMatchDayPresentation(matches.filter((match) => !isPreviousMatch(match))),
    [matches],
  )
  const displayedActiveMatches = useMemo(
    () => (activeFixtureMode === 'all' ? activeMatches : activeMatches.slice(0, 1)),
    [activeFixtureMode, activeMatches],
  )
  const previousMatches = useMemo(() => sortMatches(matches.filter(isPreviousMatch)).reverse(), [matches])
  const selectedMatch = useMemo(
    () => matches.find((match) => String(match.id) === String(expandedMatchId)) || null,
    [expandedMatchId, matches],
  )
  const requestedMatch = useMemo(
    () => matches.find((match) => String(match.id) === String(requestedFixtureId)) || null,
    [matches, requestedFixtureId],
  )
  const requestedMatchId = requestedMatch?.id || ''
  const requestedMatchIsHydrated = requestedMatch?.isHydrated === true
  const canDeletePreviousGames = allowsFixtureManagement && Number(user.roleRank ?? 0) >= 50
  const liveMatches = useMemo(
    () => activeMatches.filter((match) => !['scheduled', 'scorer_request'].includes(match.status)).length,
    [activeMatches],
  )
  const scorerRequests = useMemo(
    () => activeMatches.filter((match) => match.status === 'scorer_request').length,
    [activeMatches],
  )
  const upcomingMatches = useMemo(
    () => activeMatches.filter((match) => ['scheduled', 'scorer_request'].includes(match.status)).length,
    [activeMatches],
  )
  const goalCount = useMemo(
    () => matches.reduce((total, match) => total + (Array.isArray(match.events) ? match.events.filter((event) => event.eventType === 'goal').length : 0), 0),
    [matches],
  )
  const needsAttentionItems = useMemo(() => getNeedsAttentionItems(activeMatches), [activeMatches])
  const nextMatch = activeMatches[0] || null
  const preparedDemoMatch = isDemoExperience
    ? activeMatches.find((match) => String(match.id) === DEMO_MATCH_DAY_FIXTURE_ID) || activeMatches[0] || null
    : null
  const gameDayDateLabel = useMemo(
    () => new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'long',
      weekday: 'long',
      year: 'numeric',
    }).format(new Date()),
    [],
  )
  const squadPlayers = useMemo(
    () =>
      players
        .filter((player) => String(player.status ?? 'active') !== 'archived')
        .sort((left, right) => String(left.playerName ?? '').localeCompare(String(right.playerName ?? ''))),
    [players],
  )
  const selectedFixtureTeamId = isDemoExperience ? DEMO_MATCH_DAY_TEAM_ID : form.teamId || user.activeTeamId || ''
  const selectedFixtureTeam = teams.find((team) => String(team.id) === String(selectedFixtureTeamId))
  const isTeamScopedFixture = Boolean(user.activeTeamId) || Number(user.roleRank ?? 0) < 50
  const selectedFixtureTeamName = isDemoExperience
    ? selectedFixtureTeam?.name || 'Demo Academy U16'
    : user.activeTeamName || selectedFixtureTeam?.name || ''
  const fixturePlayers = useMemo(
    () =>
      squadPlayers.filter((player) => {
        if (!canPlayerJoinFixture(player, form.fixtureType)) return false
        if (!selectedFixtureTeamId && !selectedFixtureTeamName) {
          return true
        }

        return String(player.teamId || '') === String(selectedFixtureTeamId)
          || String(player.team || '').trim().toLowerCase() === String(selectedFixtureTeamName || '').trim().toLowerCase()
      }),
    [form.fixtureType, selectedFixtureTeamId, selectedFixtureTeamName, squadPlayers],
  )

  useModalPageScrollLock(
    isFixtureFormOpen
      || squadSelection.isOpen
      || Boolean(liveEntryModal)
      || Boolean(pendingStatusAction)
      || Boolean(pendingMatchAction)
      || Boolean(goalCorrectionModal)
      || Boolean(substitutionCorrection)
      || Boolean(undoEventModal),
  )

  useEffect(() => {
    saveActiveFixtureMode(activeFixtureMode)
  }, [activeFixtureMode])

  useEffect(() => {
    if (!allowsFixtureManagement) {
      return undefined
    }

    const openFixtureSetup = async (setupIntent = consumeFixtureSetupIntent()) => {
      const preferenceRequest = ++fixturePreferenceRequestRef.current
      setFixtureDefaultLoading(false)
      const localPreferences = readMatchDayFixturePreferences()
      const preferenceTeamId = String(setupIntent?.teamId || user.activeTeamId || '').trim()
      const selectionDefault = loadMatchDayAutoSelectDefault(user, preferenceTeamId, getOwnMatchSelectionPreference)
      let serverPreferences = null

      if (preferenceTeamId) {
        try {
          serverPreferences = await getOwnTeamFixturePreferences({
            teamId: preferenceTeamId,
            user,
          })
        } catch (preferenceError) {
          console.warn('Shared fixture defaults could not be loaded. Device defaults will be used.', preferenceError)
        }
      }

      const autoSelectAvailablePlayers = await selectionDefault
      if (preferenceRequest !== fixturePreferenceRequestRef.current) return
      rememberMatchDayAutoSelectDefault(user, preferenceTeamId, autoSelectAvailablePlayers)
      const preferences = serverPreferences?.found
        ? {
          ...localPreferences,
          arrivalPreset: serverPreferences.arrivalPreset,
          arrivalTime: serverPreferences.arrivalTime,
          duration: serverPreferences.duration,
        }
        : localPreferences
      const preferredLocation = preferences.location?.name
        ? preferences.location
        : locations[0] || null
      const preferredLocationId = preferredLocation
        ? locations.find((location) => location.name === preferredLocation.name && location.address === preferredLocation.address)?.id || ''
        : ''
      const baseForm = {
        ...EMPTY_MATCH_FORM,
        autoSelectAvailablePlayers,
        ...getMatchDurationFormFields(preferences.duration),
        arrivalPreset: preferences.arrivalPreset,
        arrivalTime: preferences.arrivalTime,
        motmPollExpiryDuration: preferences.motmPollExpiryDuration,
        notificationTeamName: resolveTeamNotificationDisplayName(
          teams.find((team) => String(team.id) === String(setupIntent?.teamId || user.activeTeamId || '')) || {},
          user.activeTeamName || '',
        ),
        venueAddress: preferredLocation?.address || '',
        venueName: preferredLocation?.name || '',
      }
      setSelectedLocationId(preferredLocationId)
      setForm(setupIntent
        ? {
          ...baseForm,
          ...setupIntent,
          arrivalPreset: setupIntent.arrivalTime ? 'custom' : baseForm.arrivalPreset,
          ...(setupIntent.matchDurationMinutes !== undefined
            ? getMatchDurationFormFields(setupIntent.matchDurationMinutes)
            : {}),
          parentAudience: setupIntent.parentVisible
            ? getFixtureCalendarAudience(setupIntent.parentAudience, setupIntent.teamId || user.activeTeamId)
            : 'none',
        }
        : baseForm)

      setIsFixtureFormOpen(true)
    }

    const storedSetupIntent = consumeFixtureSetupIntent()

    if (storedSetupIntent) {
      window.setTimeout(() => void openFixtureSetup(storedSetupIntent), 120)
    }

    const handleFixtureSetupEvent = () => void openFixtureSetup()

    window.addEventListener(FIXTURE_SETUP_EVENT, handleFixtureSetupEvent)

    return () => {
      window.removeEventListener(FIXTURE_SETUP_EVENT, handleFixtureSetupEvent)
    }
  }, [allowsFixtureManagement, locations, teams, user, user.activeTeamId, user.activeTeamName])

  async function loadData() {
    const [nextMatches, nextTeams, nextPlayers, nextLocations, savedVolunteerTemplates] = await Promise.all([
      withRequestTimeout(() => getMatchDays({ user }), 'Match Day could not be loaded.'),
      withRequestTimeout(() => getTeams(user), 'Teams could not be loaded.'),
      withRequestTimeout(() => getPlayers({ user }), 'Players could not be loaded.'),
      withRequestTimeout(() => getMatchLocations({ user }), 'Locations could not be loaded.'),
      getParentEmailTemplates({
        user,
        includeDisabled: true,
        audience: EMAIL_TEMPLATE_AUDIENCES.parent,
      }).catch((error) => {
        console.warn('Match Day volunteer templates could not be loaded. Safe defaults will be used.', error)
        return []
      }),
    ])

    setMatches((currentMatches) => mergeMatchDaySummaries(currentMatches, nextMatches))
    setTeams(nextTeams)
    setPlayers(nextPlayers)
    setLocations(nextLocations)
    setVolunteerRequestMessages(resolveMatchDayVolunteerRequestMessages(savedVolunteerTemplates))
  }

  useEffect(() => {
    let isMounted = true

    async function runLoad() {
      if (!canManageMatchDay(user)) {
        setIsLoading(false)
        return
      }

      setErrorMessage('')

      const [matchesResult, teamsResult, playersResult, locationsResult] = await Promise.allSettled([
        withRequestTimeout(() => getMatchDays({ user }), 'Match Day could not be loaded.'),
        withRequestTimeout(() => getTeams(user), 'Teams could not be loaded.'),
        withRequestTimeout(() => getPlayers({ user }), 'Players could not be loaded.'),
        withRequestTimeout(() => getMatchLocations({ user }), 'Locations could not be loaded.'),
      ])

      if (!isMounted) {
        return
      }

      if (teamsResult.status === 'fulfilled') {
        setTeams(teamsResult.value)
      } else {
        console.error(teamsResult.reason)
      }

      if (playersResult.status === 'fulfilled') {
        setPlayers(playersResult.value)
      } else {
        console.error(playersResult.reason)
      }

      if (locationsResult.status === 'fulfilled') {
        setLocations(locationsResult.value)
      } else {
        console.error(locationsResult.reason)
      }

      setIsFixtureDataLoading(false)

      if (matchesResult.status === 'rejected') {
        console.error(matchesResult.reason)
        setErrorMessage(matchesResult.reason?.message || 'Match Day could not be loaded.')
        setIsLoading(false)
        return
      }

      const nextMatches = matchesResult.value
      setMatches((currentMatches) => mergeMatchDaySummaries(currentMatches, nextMatches))
      setIsLoading(false)

      const priorityMatch = sortMatches(nextMatches.filter((match) => !isPreviousMatch(match)))[0]

      if (!priorityMatch) {
        return
      }

      try {
        const hydratedMatch = await withRequestTimeout(
          () => getMatchDay({ user, matchDayId: priorityMatch.id, includeScorerEligibility: true, accessToken: session?.access_token }),
          'Match Day detail could not be loaded.',
        )

        if (isMounted) {
          setMatches((currentMatches) => currentMatches.map((match) => (
            match.id === hydratedMatch.id ? hydratedMatch : match
          )))
        }
      } catch (error) {
        console.error(error)

        if (isMounted) {
          setLiveRefreshStatus('warning')
        }
      }
    }

    void runLoad()

    return () => {
      isMounted = false
    }
  }, [getMatchDay, getMatchDays, getMatchLocations, getPlayers, getTeams, session?.access_token, user])

  useEffect(() => {
    let isCurrent = true

    setWorkspaceSection(requestedWorkspaceSection)

    if (!requestedFixtureId) {
      setExpandedMatchId('')
      setGameModeMatchId('')
      deepLinkHydrationRef.current = ''
      return undefined
    }

    setExpandedMatchId(requestedFixtureId)

    if (isDemoExperience && requestedFixtureId === DEMO_MATCH_DAY_FIXTURE_ID) {
      setGameModeMatchId(requestedFixtureId)
    }

    if (!requestedMatchId || requestedMatchIsHydrated || deepLinkHydrationRef.current === requestedFixtureId) {
      return undefined
    }

    deepLinkHydrationRef.current = requestedFixtureId

    void withRequestTimeout(
      () => getMatchDay({ user, matchDayId: requestedMatchId, includeScorerEligibility: true, accessToken: session?.access_token }),
      'Match Day detail could not be loaded.',
    ).then((hydratedMatch) => {
      if (!isCurrent) {
        return
      }

      setMatches((currentMatches) => currentMatches.map((match) => (
        match.id === hydratedMatch.id ? hydratedMatch : match
      )))
      deepLinkHydrationRef.current = ''
    }).catch((error) => {
      console.error(error)

      if (isCurrent) {
        deepLinkHydrationRef.current = ''
        setErrorMessage(error.message || 'Match Day detail could not be loaded.')
      }
    })

    return () => {
      isCurrent = false
      if (deepLinkHydrationRef.current === requestedFixtureId) {
        deepLinkHydrationRef.current = ''
      }
    }
  }, [getMatchDay, isDemoExperience, requestedFixtureId, requestedMatchId, requestedMatchIsHydrated, requestedWorkspaceSection, session?.access_token, user])

  useEffect(() => {
    let isCurrent = true
    const scopeKey = `${user.clubId || ''}:${user.activeTeamId || ''}`

    if (isDemoExperience || isLoading || !canManageMatchDay(user)) {
      return undefined
    }

    async function refreshLiveMatches() {
      if (navigator.onLine === false || document.visibilityState === 'hidden') return
      const refreshState = liveRefreshStateRef.current

      if (refreshState.scopeKey !== scopeKey) {
        liveRefreshStateRef.current = { inFlight: false, scopeKey }
      } else if (refreshState.inFlight) {
        return
      }

      liveRefreshStateRef.current.inFlight = true

      try {
        const nextMatches = await withRequestTimeout(
          () => getMatchDays({ user }),
          'Match Day live state could not be refreshed.',
        )

        const liveDetailResults = await Promise.allSettled(
          nextMatches
            .filter((match) => MATCH_DAY_LIVE_DETAIL_STATUSES.has(match.status)
              || String(match.id) === String(expandedMatchId) || String(match.id) === String(gameModeMatchId))
            .map((match) => withRequestTimeout(
              () => getMatchDay({ user, matchDayId: match.id }),
              'Match Day live detail could not be refreshed.',
            )),
        )
        const refreshedDetailsById = new Map(
          liveDetailResults
            .filter((result) => result.status === 'fulfilled')
            .map((result) => [String(result.value.id), result.value]),
        )
        const detailRefreshFailed = liveDetailResults.some((result) => result.status === 'rejected')

        if (isCurrent) {
          setMatches((currentMatches) => mergeMatchDaySummaries(currentMatches, nextMatches).map((match) => (
            refreshedDetailsById.get(String(match.id)) || match
          )))
          setLiveRefreshStatus(detailRefreshFailed ? 'warning' : 'ok')
        }
      } catch (error) {
        console.error(error)

        if (isCurrent) {
          setLiveRefreshStatus('warning')
        }
      } finally {
        if (liveRefreshStateRef.current.scopeKey === scopeKey) {
          liveRefreshStateRef.current.inFlight = false
        }
      }
    }

    const refresh = () => { void refreshLiveMatches() }
    const intervalId = window.setInterval(refresh, LIVE_MATCH_REFRESH_INTERVAL_MS)
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      isCurrent = false
      window.clearInterval(intervalId)
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [expandedMatchId, gameModeMatchId, getMatchDay, getMatchDays, isDemoExperience, isLoading, user])

  if (!canManageMatchDay(user)) {
    return <Navigate to="/" replace />
  }

  const hydrateMatchDay = async (match) => {
    if (match?.isHydrated) {
      return match
    }

    setActiveMatchId(match.id)
    setErrorMessage('')

    try {
      const hydratedMatch = await withRequestTimeout(
        () => getMatchDay({ user, matchDayId: match.id, includeScorerEligibility: true, accessToken: session?.access_token }),
        'Match Day detail could not be loaded.',
      )

      setMatches((currentMatches) => currentMatches.map((candidate) => (
        candidate.id === hydratedMatch.id ? hydratedMatch : candidate
      )))
      return hydratedMatch
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'Match Day detail could not be loaded.')
      return null
    } finally {
      setActiveMatchId('')
    }
  }

  const refreshMatchDayDetailAfterMutation = async ({
    matchId,
    reconcile,
    refreshErrorMessage = 'The change was saved, but the latest Match Day data could not be refreshed. Retry live data before making another change.',
  }) => {
    if (typeof reconcile === 'function') {
      setMatches(reconcile)
    }

    setLiveRefreshStatus('refreshing')

    try {
      const refreshedMatch = await withRequestTimeout(
        () => getMatchDay({
          user,
          matchDayId: matchId,
          includeScorerEligibility: true,
          accessToken: session?.access_token,
        }),
        refreshErrorMessage,
      )

      setMatches((currentMatches) => replaceMatchDayDetailInList(currentMatches, {
        match: refreshedMatch,
        matchId,
      }))
      setLiveRefreshStatus('ok')

      return { refreshedMatch, warning: '' }
    } catch (refreshError) {
      console.error(refreshError)
      const warning = refreshError.message || refreshErrorMessage
      setLiveRefreshStatus('warning')
      setErrorMessage(warning)

      return { refreshedMatch: null, warning }
    }
  }

  const retryMatchDayLiveDetail = async (match) => {
    setActiveMatchId(match.id)
    setErrorMessage('')

    try {
      const { refreshedMatch } = await refreshMatchDayDetailAfterMutation({
        matchId: match.id,
        refreshErrorMessage: 'Live Match Day data could not be refreshed. The last confirmed state remains visible. Retry when the connection is available.',
      })

      if (refreshedMatch) {
        showToast({ title: 'Live data refreshed', message: 'The latest score, timeline, and Match state are showing.' })
      }
    } finally {
      setActiveMatchId('')
    }
  }

  const handleMatchToggle = async (match) => {
    if (expandedMatchId === match.id) {
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('fixture')
      nextParams.delete('section')
      setSearchParams(nextParams)
      return
    }

    const hydratedMatch = await hydrateMatchDay(match)

    if (hydratedMatch) {
      setExpandedMatchId(match.id)
      setWorkspaceSection('overview')
      const nextParams = new URLSearchParams(searchParams)
      nextParams.set('fixture', String(match.id))
      nextParams.set('section', 'overview')
      setSearchParams(nextParams)
    }
  }

  const closeSelectedMatch = () => {
    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete('fixture')
    nextParams.delete('section')
    setGameModeMatchId('')
    setSearchParams(nextParams)
  }

  const handleDemoReset = async () => {
    if (!isDemoExperience) return

    setIsSaving(true)
    setErrorMessage('')

    try {
      const resetMatches = await resetDemoMatchDay()
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('fixture')
      nextParams.delete('section')
      setMatches(resetMatches)
      setGameModeMatchId('')
      setExpandedMatchId('')
      setWorkspaceSection('roles')
      setGoalForms({})
      setMatchEventForms({})
      setScoreDrafts({})
      setPendingMatchAction(null)
      setPendingStatusAction(null)
      setLiveEntryModal(null)
      setIsDemoResetPromptOpen(false)
      setSearchParams(nextParams)
      showToast({ title: 'Demo Game Day reset', message: 'The synthetic fixture, score, timer, Players, and timeline are back at the starting state.' })
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'Demo Game Day could not be reset.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleOpenPreparedDemoMatch = async () => {
    if (!isDemoExperience || !preparedDemoMatch) return

    const hydratedMatch = await hydrateMatchDay(preparedDemoMatch)

    if (!hydratedMatch) return

    const nextParams = new URLSearchParams(searchParams)
    nextParams.set('fixture', String(hydratedMatch.id))
    nextParams.delete('section')
    setExpandedMatchId(hydratedMatch.id)
    setGameModeMatchId(hydratedMatch.id)
    setSearchParams(nextParams)
  }

  const handleExitGameMode = () => {
    setGameModeMatchId('')

    if (!isDemoExperience) return

    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete('fixture')
    nextParams.delete('section')
    setExpandedMatchId('')
    setSearchParams(nextParams)
  }

  const handleWorkspaceSectionChange = (section) => {
    const nextSection = normalizeMatchDayWorkspaceSection(section)
    setWorkspaceSection(nextSection)
    const nextParams = new URLSearchParams(searchParams)

    if (expandedMatchId) {
      nextParams.set('fixture', String(expandedMatchId))
      nextParams.set('section', nextSection)
      setSearchParams(nextParams, { replace: true })
    }
  }

  const updateForm = (updates) => {
    const changesTeam = updates.teamId !== undefined
    if (changesTeam || updates.autoSelectAvailablePlayers !== undefined) {
      fixturePreferenceRequestRef.current += 1
      setFixtureDefaultLoading(false)
    }
    setForm((currentForm) => {
      const nextForm = {
        ...currentForm,
        ...updates,
        ...(changesTeam ? { autoSelectAvailablePlayers: readMatchDayAutoSelectDefault(user, updates.teamId || user.activeTeamId) } : {}),
      }

      if (updates.requestScorer === false && currentForm.status === 'scorer_request') {
        nextForm.status = 'scheduled'
      } else if (updates.requestScorer === true && currentForm.status === 'scheduled') {
        nextForm.status = 'scorer_request'
      }

      return nextForm
    })
    if (changesTeam) {
      const request = fixturePreferenceRequestRef.current
      const teamId = updates.teamId || user.activeTeamId
      setFixtureDefaultLoading(true)
      void loadMatchDayAutoSelectDefault(user, teamId, getOwnMatchSelectionPreference).then((selected) => {
        if (request !== fixturePreferenceRequestRef.current) return
        rememberMatchDayAutoSelectDefault(user, teamId, selected)
        setForm((current) => current.teamId === updates.teamId ? { ...current, autoSelectAvailablePlayers: selected } : current)
        setFixtureDefaultLoading(false)
      })
    }
    setErrorMessage('')
  }

  const closeFixtureSetup = () => {
    fixturePreferenceRequestRef.current += 1
    setFixtureDefaultLoading(false)
    setIsFixtureFormOpen(false)
    setForm(EMPTY_MATCH_FORM)
    setSelectedLocationId('')
    setErrorMessage('')
  }

  const openNewFixtureSetup = () => {
    window.dispatchEvent(new Event(FIXTURE_SETUP_EVENT))
  }

  const updateArrivalFromPreset = (arrivalPreset, kickoffTime = form.kickoffTime) => {
    const nextArrivalTime = arrivalPreset === 'custom' ? form.arrivalTime : calculateArrivalTime(kickoffTime, arrivalPreset)
    updateForm({
      arrivalPreset,
      arrivalTime: nextArrivalTime,
    })
  }

  const updateKickoffTime = (kickoffTime) => {
    updateForm({
      kickoffTime,
      kickoffTimeTbc: false,
      arrivalTime: form.arrivalPreset === 'custom' ? form.arrivalTime : calculateArrivalTime(kickoffTime, form.arrivalPreset),
    })
  }

  const updateKickoffTimeMode = (mode) => {
    const kickoffTimeTbc = mode === 'tbc'
    updateForm({
      arrivalTime: kickoffTimeTbc ? '' : form.arrivalTime,
      kickoffTime: kickoffTimeTbc ? '' : form.kickoffTime,
      kickoffTimeTbc,
    })
  }

  const updateMatchDurationPreset = (matchDurationPreset) => {
    if (matchDurationPreset === MATCH_DAY_CUSTOM_DURATION_VALUE) {
      const customMatchDurationMinutes = form.customMatchDurationMinutes
        || getMatchDurationCustomValue(form.matchDurationMinutes)

      updateForm({
        matchDurationPreset: MATCH_DAY_CUSTOM_DURATION_VALUE,
        matchDurationMinutes: customMatchDurationMinutes,
        customMatchDurationMinutes,
      })
      return
    }

    updateForm({
      matchDurationPreset,
      matchDurationMinutes: Number(matchDurationPreset),
      customMatchDurationMinutes: '',
    })
  }

  const updateCustomMatchDuration = (customMatchDurationMinutes) => {
    updateForm({
      matchDurationPreset: MATCH_DAY_CUSTOM_DURATION_VALUE,
      matchDurationMinutes: customMatchDurationMinutes,
      customMatchDurationMinutes,
    })
  }

  const applyLocation = (locationId) => {
    setSelectedLocationId(locationId)

    if (!locationId) {
      updateForm({
        venueName: '',
        venueAddress: '',
      })
      return
    }

    const location = locations.find((candidate) => String(candidate.id) === String(locationId))

    if (!location) {
      setSelectedLocationId('')
      return
    }

    updateForm({
      venueName: location.name,
      venueAddress: location.address,
    })
  }

  const updateManualLocation = (updates) => {
    setSelectedLocationId('')
    updateForm(updates)
  }

  const handleCreateMatch = async (event) => {
    event.preventDefault()
    blurActiveFixtureControl()

    if (!allowsFixtureManagement) {
      setErrorMessage('Demo Game Day uses the prepared synthetic fixture and does not allow fixture creation.')
      return
    }

    const availablePlayerIds = fixturePlayers.map((player) => player.id)
    const validationMessage = getFixtureSetupValidationMessage({ availablePlayerIds, form })

    if (validationMessage) {
      setErrorMessage(validationMessage)
      return
    }

    setErrorMessage('')
    setSquadSelection({
      isOpen: true,
      mode: 'full',
      selectedPlayerIds: availablePlayerIds,
    })
  }

  const handleConfirmCreateMatch = async ({ calendarTarget = '' } = {}) => {
    const selectedPlayerIds = squadSelection.selectedPlayerIds
    const selectionMode = squadSelection.mode
    const normalizedCalendarTarget = ['coach', 'squad'].includes(calendarTarget) ? calendarTarget : ''
    const calendarOnly = Boolean(normalizedCalendarTarget)
    const eligibleCalendarPlayerIds = fixturePlayers.map((player) => player.id)
    const submittedForm = normalizedCalendarTarget === 'coach'
      ? { ...form, parentAudience: 'none', parentVisible: false }
      : normalizedCalendarTarget === 'squad'
        ? { ...form, parentAudience: 'involved_players', parentVisible: true }
        : {
          ...form,
          parentAudience: form.parentVisible ? getFixtureCalendarAudience(form.parentAudience, selectedFixtureTeamId) : 'none',
        }

    if (!calendarOnly && selectedPlayerIds.length === 0) {
      setErrorMessage('Choose at least one availability invitation recipient before creating the fixture.')
      return
    }

    if (normalizedCalendarTarget === 'squad' && eligibleCalendarPlayerIds.length === 0) {
      setErrorMessage('Add at least one eligible player before sharing this fixture with player calendars.')
      return
    }

    setIsSaving(true)
    setErrorMessage('')

    try {
      const teamId = String(form.teamId || user.activeTeamId || '').trim()
      if (teamId && form.rememberNotificationTeamName) {
        const updatedTeam = await updateTeamNotificationDisplayName({
          notificationDisplayName: form.notificationTeamName || deriveTeamNotificationDisplayName(selectedFixtureTeamName),
          teamId,
          user,
        })
        setTeams((currentTeams) => currentTeams.map((team) => (
          String(team.id) === String(updatedTeam.id) ? updatedTeam : team
        )))
      }
      if (teamId && (form.saveArrivalAsDefault || form.saveDurationAsDefault)) {
        await updateOwnTeamFixturePreferences({
          form: submittedForm,
          teamId,
          user,
        })
      }
      const createdMatch = await createMatchDay({
        user,
        match: {
          ...submittedForm,
          motmPollExpiryHours: motmExpiryDurationToHours(submittedForm.motmPollExpiryDuration),
          scorerRequestMessage: submittedForm.requestScorer ? volunteerRequestMessages.scorer : '',
        },
      })
      rememberMatchDayAutoSelectDefault(user, teamId, submittedForm.autoSelectAvailablePlayers)
      writeMatchDayFixturePreferences(submittedForm)
      const reconcileCreatedMatch = (currentMatches) => reconcileCreatedMatchDayInList(currentMatches, {
        match: createdMatch,
      })

      setMatches(reconcileCreatedMatch)
      if (!calendarOnly) {
        await logFixtureAvailabilityRecipientEvents({
          createEventLogEntry: createMatchDayEventLogEntry,
          match: createdMatch,
          players: fixturePlayers,
          selectedPlayerIds,
          selectionMode,
          user,
        })
      }
      let calendarScopeWarning = ''
      if (normalizedCalendarTarget === 'squad') {
        try {
          await syncCalendarEventParentScope({
            eventId: createdMatch.id,
            eventSource: 'match-day',
            includeTrialPlayers: false,
            playerIds: eligibleCalendarPlayerIds,
            selectionMode: 'manual',
            user,
          })
        } catch (scopeError) {
          console.error(scopeError)
          calendarScopeWarning = scopeError.message || 'Squad calendars could not be updated.'
        }
      }
      const communicationRuntime = {
        env: import.meta.env,
        location: window.location,
      }
      const canSendAvailabilityRequests = !calendarOnly && shouldSendMatchdayAvailabilityRequests({
        parentVisible: submittedForm.parentVisible,
        runtime: communicationRuntime,
      }) && allowsCommunication
      let result = {
        missingContactCount: 0,
        sentCount: 0,
      }
      let availabilityWarning = ''

      if (canSendAvailabilityRequests) {
        const response = await fetch('/.netlify/functions/send-match-day-availability-requests', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session?.access_token || ''}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            matchDayId: createdMatch.id,
            playerIds: selectedPlayerIds,
          }),
        })
        result = await response.json().catch(() => ({}))

        if (!response.ok || result.success === false) {
          availabilityWarning = result.message || 'Fixture availability requests could not be sent.'
        }
      }

      setForm(EMPTY_MATCH_FORM)
      setSelectedLocationId('')
      setIsFixtureFormOpen(false)
      setSquadSelection(EMPTY_SQUAD_SELECTION)
      try {
        await loadData()
        setMatches(reconcileCreatedMatch)
      } catch (loadError) {
        console.error(loadError)
        setMatches(reconcileCreatedMatch)
        setErrorMessage(loadError.message || 'Fixture was saved, but Match Day could not be refreshed. Refresh the page before creating another fixture.')
      }
      showToast({
        title: calendarScopeWarning ? 'Fixture partly added' : 'Fixture created',
        message: calendarScopeWarning
          ? `The fixture was added to Coach calendars, but player calendars could not be updated: ${calendarScopeWarning}`
          : availabilityWarning
          ? `The fixture was saved, but availability requests could not be sent: ${availabilityWarning}`
          : normalizedCalendarTarget === 'coach'
            ? 'The fixture was added to Coach calendars. No squad requests or notifications were sent.'
          : normalizedCalendarTarget === 'squad'
            ? 'The fixture was added to Coach and player calendars. No availability requests or notifications were sent.'
          : canSendAvailabilityRequests
            ? `${result.queuedCount ?? result.sentCount ?? 0} availability request notification${(result.queuedCount ?? result.sentCount ?? 0) === 1 ? '' : 's'} scheduled. ${result.missingContactCount ?? 0} player invitations need contact details or account setup.`
            : 'The fixture was saved. Availability sending is enabled only on production or approved live runtimes.',
        ...(calendarScopeWarning ? { tone: 'error' } : {}),
      })
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'Match Day could not be created.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDeleteSavedLocation = async () => {
    const location = locations.find((candidate) => String(candidate.id) === String(selectedLocationId))

    if (!location || !window.confirm(`Delete ${location.label} from saved locations? Existing fixtures will keep their venue details.`)) {
      return
    }

    setIsSaving(true)
    setErrorMessage('')

    try {
      await archiveMatchLocation({
        location,
        teamId: form.teamId || user.activeTeamId,
        user,
      })
      const nextLocations = await getMatchLocations({ user })
      const preferences = readMatchDayFixturePreferences()
      if (preferences.location?.name === location.name && preferences.location?.address === location.address) {
        window.localStorage.setItem(MATCH_DAY_FIXTURE_PREFERENCES_KEY, JSON.stringify({
          ...preferences,
          location: null,
        }))
      }
      setLocations(nextLocations)
      setSelectedLocationId('')
      updateForm({ venueAddress: '', venueName: '' })
      showToast({ title: 'Saved location deleted', message: 'Existing fixtures keep their venue details. Re-entering this address will save it again.' })
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'The saved location could not be deleted.')
    } finally {
      setIsSaving(false)
    }
  }

  const getTimerActionForStatus = (match, status) => {
    if (status === 'live' && (match.status === 'scheduled' || match.status === 'scorer_request')) {
      return 'start'
    }

    if (status === 'half_time') {
      return 'half_time'
    }

    if (status === 'second_half' && (PAUSED_MATCH_STATUSES.has(match.status) || isMatchTimerPaused(match))) {
      return 'resume'
    }

    if (status === 'full_time') {
      return 'full_time'
    }

    if (status === 'resume_match') {
      return 'resume'
    }

    if (status === 'conclude') {
      return 'conclude'
    }

    return ''
  }

  const reconcileSavedTimerMatch = async (match, savedMatch, loadErrorMessage) => {
    const reconcileSavedMatch = (currentMatches) => reconcileMatchDayUpdateInList(currentMatches, {
      match: savedMatch,
      matchId: match.id,
    })

    await refreshMatchDayDetailAfterMutation({
      matchId: match.id,
      reconcile: reconcileSavedMatch,
      refreshErrorMessage: loadErrorMessage,
    })
  }

  const persistTimerAction = async (match, action, {
    busyKey = 'status',
    loadingMessage = 'Match clock saving...',
    successMessage = 'Match clock saved.',
    toastMessage = 'The match clock has been updated.',
    pushType = '',
    closeGameMode = false,
    saveTimerAction = setMatchDayTimerState,
  } = {}) => {
    if (pendingTimerMatchIdsRef.current.has(match.id)) return
    pendingTimerMatchIdsRef.current.add(match.id)
    setActiveMatchId(match.id)
    setMatchActionStatus({
      key: `${match.id}:${busyKey}`,
      tone: 'loading',
      message: loadingMessage,
    })
    setErrorMessage('')

    try {
      const savedMatch = await saveTimerAction({ user, match, action })
      if (allowsCommunication && pushType) {
        void sendMatchDayPushNotification({
          matchDayId: match.id,
          type: pushType,
        })
      }
      await reconcileSavedTimerMatch(match, savedMatch, 'Match clock was saved, but Match Day could not be refreshed. Refresh the page before making another clock change.')
      setMatchActionStatus({
        key: `${match.id}:${busyKey}`,
        tone: 'success',
        message: successMessage,
      })
      showToast({ title: 'Match updated', message: toastMessage })
      if (closeGameMode) {
        setGameModeMatchId('')
      }
    } catch (error) {
      console.error(error)
      const message = error.message || 'Match clock could not be updated.'
      await refreshMatchDayDetailAfterMutation({ matchId: match.id,
        refreshErrorMessage: 'The match state could not be confirmed. Refresh before trying this action again.' })
      setErrorMessage(message)
      setMatchActionStatus({
        key: `${match.id}:${busyKey}`,
        tone: 'error',
        message,
      })
    } finally {
      pendingTimerMatchIdsRef.current.delete(match.id)
      setActiveMatchId('')
    }
  }

  const saveMatchStatus = async (match, status, cancellationReason = '') => {
    if (EXTENDED_MATCH_ACTIONS.has(status)) {
      const actionLabel = getExtendedMatchActionLabel(status)
      await persistTimerAction(match, status, {
        busyKey: 'extended-state',
        loadingMessage: `${actionLabel} saving...`,
        successMessage: `${actionLabel} saved.`,
        toastMessage: `${actionLabel} is now showing.`,
        pushType: status === 'start_extra_time' ? 'extra_time' : status === 'start_penalties' ? 'penalties' : '',
        saveTimerAction: setMatchDayExtendedState,
      })
      return
    }

    const timerAction = getTimerActionForStatus(match, status)
    if (timerAction) {
      const timerPushType = status === 'second_half' && PAUSED_MATCH_STATUSES.has(match.status)
        ? 'second_half'
        : status === 'half_time' || status === 'full_time'
          ? status
          : ''
      await persistTimerAction(match, timerAction, {
        loadingMessage: `${getMatchStatusLabel(status)} saving...`,
        successMessage: `${getMatchStatusLabel(status)} saved.`,
        toastMessage: `${getMatchStatusLabel(status)} is now showing.`,
        pushType: timerPushType,
        closeGameMode: status === 'full_time' || status === 'conclude',
      })
      return
    }

    setActiveMatchId(match.id)
    setMatchActionStatus({
      key: `${match.id}:status`,
      tone: 'loading',
      message: `${getMatchStatusLabel(status)} saving...`,
    })
    setErrorMessage('')

    try {
      const savedMatch = await updateMatchDay({ user, matchId: match.id, updates: { status, ...(status === 'cancelled' ? { cancellationReason } : {}) } })
      if (allowsCommunication && (status === 'half_time' || status === 'second_half' || status === 'extra_time' || status === 'penalties' || status === 'full_time')) {
        void sendMatchDayPushNotification({
          matchDayId: match.id,
          type: status,
        })
      }
      await reconcileSavedTimerMatch(match, savedMatch, 'Match status was saved, but Match Day could not be refreshed. Refresh the page before making another status change.')
      setMatchActionStatus({
        key: `${match.id}:status`,
        tone: 'success',
        message: `${getMatchStatusLabel(status)} saved.`,
      })
      showToast({ title: 'Match updated', message: `${getMatchStatusLabel(status)} is now showing.` })
      return savedMatch
    } catch (error) {
      console.error(error)
      const message = error.message || 'Match status could not be updated.'
      setErrorMessage(message)
      setMatchActionStatus({
        key: `${match.id}:status`,
        tone: 'error',
        message,
      })
      return null
    } finally {
      setActiveMatchId('')
    }
  }

  const handleStatusChange = async (match, status) => {
    if (status === 'live') {
      setGameModeMatchId(match.id)
      await handleStartMatch(match)
      return
    }

    if (status === 'second_half' || status === 'resume_match') {
      setGameModeMatchId(match.id)
      await saveMatchStatus(match, status)
      return
    }

    if (status === 'conclude') {
      setPendingStatusAction({
        matchId: match.id,
        status,
        title: 'Conclude match',
        message: 'Permanently finish this Match Day session? The match cannot be resumed after conclusion.',
        confirmLabel: 'Conclude match permanently',
        items: [
          `Fixture: ${getMatchDayDisplayName(match)}`,
          `Final score: ${getMatchDayDisplayScore(match)}`,
          `Final elapsed time: ${formatLiveMatchClock(match, liveClockNow)}`,
        ],
      })
      return
    }

    setPendingStatusAction({
      matchId: match.id,
      status,
      title: `Confirm ${getMatchStatusLabel(status).toLowerCase()}`,
      message: `Change this match status to ${getMatchStatusLabel(status).toLowerCase()}? Parents may receive a live update.`,
      confirmLabel: 'Confirm status',
      items: [
        `Fixture: ${getMatchDayDisplayName(match)}`,
        `Current score: ${getMatchDayDisplayScore(match)}`,
        `Current period: ${getMatchPeriodLabel(match)}`,
      ],
      notificationChoice: status === 'cancelled',
    })
  }

  const handleGameModeOpen = async (match) => {
    const hydratedMatch = await hydrateMatchDay(match)

    if (hydratedMatch) {
      setGameModeMatchId(match.id)
    }
  }

  const handleStartMatch = async (match) => {
    const hydratedMatch = await hydrateMatchDay(match)

    if (!hydratedMatch) {
      return
    }

    setGameModeMatchId(match.id)
    setStartMatchPrompt(hydratedMatch)
  }

  const handleConfirmStartMatch = async () => {
    const match = startMatchPrompt
    if (!match) {
      return
    }

    await persistTimerAction(match, 'start', {
      loadingMessage: 'Starting match...',
      successMessage: 'Match started.',
      toastMessage: 'The first period is now running.',
      saveTimerAction: startMatchDay,
    })
    setStartMatchPrompt(null)
  }

  const handleGameModeStatusChange = async (match, status) => {
    if (status === 'half_time') {
      setPendingStatusAction({
        matchId: match.id,
        status,
        title: 'Confirm half time',
        message: 'Mark this fixture as half time and freeze the match clock at the current elapsed time.',
        confirmLabel: 'Confirm half time',
        items: [
          `Fixture: ${getMatchDayDisplayName(match)}`,
          `Current score: ${getMatchDayDisplayScore(match)}`,
          `Timer: ${formatLiveMatchClock(match, liveClockNow)}`,
        ],
      })
      return
    }

    if (status === 'full_time' || status === 'normal_time_complete') {
      const completesNormalTimeOnly = status === 'normal_time_complete'
      setPendingStatusAction({
        matchId: match.id,
        status,
        title: completesNormalTimeOnly ? 'Confirm end of normal time' : 'Confirm full time',
        message: completesNormalTimeOnly
          ? 'Stop regulation play and move to the configured extra-time or penalty phase.'
          : 'Stop the match clock at Full Time. You can resume the same match or conclude it after post-match work.',
        confirmLabel: completesNormalTimeOnly ? 'End normal time' : 'Confirm full time',
        items: [
          `Fixture: ${getMatchDayDisplayName(match)}`,
          `Current score: ${getMatchDayDisplayScore(match)}`,
          `Timer: ${formatLiveMatchClock(match, liveClockNow)}`,
        ],
      })
      return
    }

    await saveMatchStatus(match, status)
  }

  const handleConfirmStatusAction = async (notifyEveryone = true) => {
    if (!pendingStatusAction) {
      return
    }

    const match = matches.find((candidate) => candidate.id === pendingStatusAction.matchId)
    const status = pendingStatusAction.status

    const notificationChoice = pendingStatusAction.notificationChoice === true
    setPendingStatusAction(null)

    if (!match) {
      setErrorMessage('This fixture could not be found. Refresh Match Day before trying again.')
      return
    }

    if (status === 'live' || status === 'second_half' || status === 'resume_match') {
      setGameModeMatchId(match.id)
    }

    let preparation = null
    try {
      if (notificationChoice && notifyEveryone) {
        preparation = await prepareCalendarChangeNotification({
          changeAction: 'cancelled',
          requestToken: crypto.randomUUID(),
          sourceId: match.id,
          sourceType: 'match-day',
        })
      }
      const savedMatch = await saveMatchStatus(match, status, pendingStatusAction.cancellationReason || '')
      if (preparation?.preparationId && savedMatch) {
        const delivery = await commitCalendarChangeNotification(preparation.preparationId)
        showToast({ title: 'People notified', message: `${delivery.recipientCount || 0} involved contact${delivery.recipientCount === 1 ? '' : 's'} received the cancellation update.` })
      }
    } catch (notificationError) {
      setErrorMessage(notificationError.message || 'The fixture change notification could not be completed.')
      showToast({ title: 'Notification not completed', message: notificationError.message || 'The fixture change notification could not be completed.', tone: 'error' })
    }
  }

  const handleGameModeTimerAction = async (match, action) => {
    if (action === 'resume') {
      await persistTimerAction(match, action, {
        busyKey: 'timer',
        loadingMessage: 'Resume saving...',
        successMessage: 'Resume saved.',
        toastMessage: 'The match clock has resumed.',
        pushType: PAUSED_MATCH_STATUSES.has(match.status) ? 'second_half' : '',
      })
      return
    }

    if (!['pause', 'hydration'].includes(action) || isMatchTimerPaused(match)) {
      return
    }

    await persistTimerAction(match, action, {
      busyKey: 'timer',
      loadingMessage: action === 'pause' ? 'Pause saving...' : 'Hydration saving...',
      successMessage: action === 'pause' ? 'Pause saved.' : 'Hydration saved.',
      toastMessage: action === 'pause' ? 'The match clock is paused.' : 'The hydration pause has been added.',
    })
  }

  const handleShootoutKick = async (match, kick) => {
    setActiveMatchId(match.id)
    setMatchActionStatus({
      key: `${match.id}:shootout`,
      tone: 'loading',
      message: 'Shootout kick saving...',
    })
    setErrorMessage('')

    try {
      const savedKick = await recordMatchDayShootoutKick({ user, match, kick })
      if (!isDemoExperience && savedKick?.id) void sendMatchDayPushNotification({ matchDayId: match.id, type: 'shootout_kick', eventId: savedKick.id })
      await refreshMatchDayDetailAfterMutation({
        matchId: match.id,
        refreshErrorMessage: 'The shootout kick was saved, but the latest Match Day data could not be refreshed. Retry live data before recording another kick.',
      })
      setMatchActionStatus({
        key: `${match.id}:shootout`,
        tone: 'success',
        message: 'Shootout kick saved.',
      })
      showToast({ title: 'Shootout updated', message: 'The shootout score has been updated without changing the regulation score.' })
    } catch (error) {
      console.error(error)
      const message = error.message || 'Shootout kick could not be saved.'
      setErrorMessage(message)
      setMatchActionStatus({ key: `${match.id}:shootout`, tone: 'error', message })
    } finally {
      setActiveMatchId('')
    }
  }

  const handleVoidShootoutKick = async (match, kickId) => {
    setActiveMatchId(match.id)
    setErrorMessage('')
    try {
      await voidMatchDayShootoutKick({ user, match, kickId })
      await refreshMatchDayDetailAfterMutation({
        matchId: match.id,
        refreshErrorMessage: 'The shootout correction was saved, but the latest Match Day data could not be refreshed. Retry live data before making another correction.',
      })
      showToast({ title: 'Shootout corrected', message: 'The latest shootout kick was voided and the shootout score was recalculated.' })
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'Shootout kick could not be corrected.')
    } finally {
      setActiveMatchId('')
    }
  }

  const performScoreSave = async (match) => {
    const draft = scoreDrafts[match.id] ?? {
      homeScore: match.homeScore,
      awayScore: match.awayScore,
    }

    setActiveMatchId(match.id)
    setMatchActionStatus({
      key: `${match.id}:score`,
      tone: 'loading',
      message: 'Saving score...',
    })
    setErrorMessage('')

    try {
      const savedMatch = await updateStaffMatchDayScore({
        user,
        match,
        homeScore: draft.homeScore,
        awayScore: draft.awayScore,
      })
      const reconcileSavedMatch = (currentMatches) => reconcileMatchDayUpdateInList(currentMatches, {
        match: savedMatch,
        matchId: match.id,
      })

      await refreshMatchDayDetailAfterMutation({
        matchId: match.id,
        reconcile: reconcileSavedMatch,
        refreshErrorMessage: 'Score was saved, but Match Day could not be refreshed. Retry live data before making another score change.',
      })
      setMatchActionStatus({
        key: `${match.id}:score`,
        tone: 'success',
        message: 'Score saved.',
      })
      showToast({ title: 'Score updated', message: 'The family portal score has been updated.' })
    } catch (error) {
      console.error(error)
      const message = error.message || 'Score could not be updated.'
      setErrorMessage(message)
      setMatchActionStatus({
        key: `${match.id}:score`,
        tone: 'error',
        message,
      })
    } finally {
      setActiveMatchId('')
    }
  }

  const openVolunteerSelectionPrompt = (match, volunteer, role, selected = true) => {
    const roleLabel = volunteerRoleConfigs.find((candidate) => candidate.key === role)

    if (!roleLabel) {
      return
    }

    setVolunteerSelectionPrompt({
      ...getVolunteerConfirmationCopy({ match, roleLabel, selected, volunteer }),
      match,
      role,
      roleLabel: roleLabel.label,
      selected,
      volunteer,
    })
  }

  const handleVolunteerSelection = async () => {
    const prompt = volunteerSelectionPrompt

    if (!prompt) {
      return
    }

    const { match, volunteer, role, roleLabel, selected } = prompt
    const actionKey = getMatchDayVolunteerActionKey({ matchId: match.id, requestId: volunteer.requestId, role })

    setActiveMatchId(match.id)
    setActiveVolunteerSelectionKey(actionKey)
    setVolunteerSelectionStatus({
      key: actionKey,
      tone: 'loading',
      message: selected ? `Saving ${roleLabel.toLowerCase()} selection...` : `Saving ${roleLabel.toLowerCase()} deselection...`,
    })
    setErrorMessage('')

    try {
      const result = await selectMatchDayVolunteer({ user, match, volunteer, role, selected })
      let refreshWarning = ''
      const savedAt = new Date().toISOString()
      const reconcileSavedSelection = (currentMatches) => reconcileMatchDayVolunteerSelectionInList(currentMatches, {
        matchId: match.id,
        now: savedAt,
        result,
        role,
        selected,
        user,
        volunteer,
      })

      setVolunteerSelectionStatus({
        key: actionKey,
        tone: 'success',
        message: selected ? `${roleLabel} selected.` : `${roleLabel} deselected.`,
      })

      const refreshResult = await refreshMatchDayDetailAfterMutation({
        matchId: match.id,
        reconcile: reconcileSavedSelection,
        refreshErrorMessage: 'Volunteer selection was saved, but Match Day could not be refreshed. Retry live data before making another role change.',
      })
      refreshWarning = refreshResult.warning
      if (refreshWarning) {
        setVolunteerSelectionStatus({
          key: actionKey,
          tone: 'warning',
          message: 'Saved. Retry live data before making another role change.',
        })
      }
      showToast({
        title: selected ? `${roleLabel} selected` : `${roleLabel} deselected`,
        message: result?.warning
          || refreshWarning
          || (selected && role === 'scorer'
            ? 'This parent can now update the live score.'
            : 'The Match Day volunteer selection has been updated.'),
        tone: result?.warning || refreshWarning ? 'warning' : 'success',
      })
      setVolunteerSelectionPrompt(null)
    } catch (error) {
      console.error(error)
      const message = error.message || 'Volunteer selection could not be updated.'
      setVolunteerSelectionStatus({
        key: actionKey,
        tone: 'error',
        message,
      })
      showToast({ title: `${roleLabel} not updated`, message, tone: 'error' })
      throw error
    } finally {
      setActiveMatchId('')
      setActiveVolunteerSelectionKey('')
    }
  }

  const handleSquadDecisionChange = async (match, player, decision) => {
    const actionKey = `${match.id}:${player.playerId}:${decision}`
    const decisionLabel = getMatchDaySquadDecisionLabel(decision)
    const currentDecision = getPlayerSquadDecision(match, player)

    setActiveMatchId(match.id)
    setActiveSquadDecisionKey(actionKey)
    setErrorMessage('')
    setMatchActionStatus({
      key: `${match.id}:squad:${player.playerId}`,
      tone: 'loading',
      message: `Saving ${player.playerName || 'player'} as ${decisionLabel}...`,
    })

    try {
      const savedDecision = await setMatchDayPlayerSquadDecision({
        matchDayId: match.id,
        playerId: player.playerId,
        decision,
        expectedDecidedAt: currentDecision.decidedAt || null,
      })
      const reconcileSavedDecision = (currentMatches) => currentMatches.map((candidate) => {
        if (String(candidate.id) !== String(match.id)) {
          return candidate
        }

        const nextDecisions = (candidate.squadDecisions || [])
          .filter((existing) => String(existing.playerId) !== String(savedDecision.playerId))

        return {
          ...candidate,
          squadDecisions: [...nextDecisions, savedDecision],
        }
      })

      await refreshMatchDayDetailAfterMutation({
        matchId: match.id,
        reconcile: reconcileSavedDecision,
        refreshErrorMessage: 'The squad decision was saved, but Match Day could not be refreshed. Retry live data before making another squad change.',
      })
      setMatchActionStatus({
        key: `${match.id}:squad:${player.playerId}`,
        tone: 'success',
        message: `${player.playerName || 'Player'} is ${decisionLabel}.`,
      })
      showToast({
        title: 'Squad decision saved',
        message: `${player.playerName || 'Player'} is ${decisionLabel}. Parent availability was not changed.`,
      })
    } catch (error) {
      console.error(error)
      const message = error.message || 'Squad decision could not be updated.'
      setErrorMessage(message)
      setMatchActionStatus({
        key: `${match.id}:squad:${player.playerId}`,
        tone: 'error',
        message,
      })
      showToast({ title: 'Squad decision not updated', message, tone: 'error' })
    } finally {
      setActiveMatchId('')
      setActiveSquadDecisionKey('')
    }
  }

  const restoreAvailabilityInvitationFocus = (buttonId) => {
    if (!buttonId) {
      return
    }

    window.requestAnimationFrame(() => document.getElementById(buttonId)?.focus())
  }

  const closeAvailabilityInvitationPrompt = () => {
    const buttonId = availabilityInvitationPrompt?.buttonId || ''
    setAvailabilityInvitationPrompt(null)
    restoreAvailabilityInvitationFocus(buttonId)
  }

  const handleAvailabilityInvitationAction = async (match, player, action) => {
    const actionKey = `${match.id}:availability-invite:${player.playerId}`
    const buttonId = `match-day-availability-invite-${match.id}-${player.playerId}`
    const requestToken = globalThis.crypto?.randomUUID?.()
      || `${Date.now()}-${Math.random().toString(16).slice(2)}`
    const actionLabel = action === 'send' ? 'Send availability invite' : 'Resend availability invite'

    setActiveAvailabilityInvitationKey(actionKey)
    setErrorMessage('')
    setMatchActionStatus({
      key: actionKey,
      tone: 'loading',
      message: `Checking eligible recipients for ${player.playerName || 'Player'}...`,
    })

    try {
      const preview = await sendEventPlayerInvitationAction({
        accessToken: session?.access_token,
        action,
        eventId: match.id,
        idempotencyKey: requestToken,
        playerId: player.playerId,
        preview: true,
        sourceType: 'match-day',
        user,
      })

      setAvailabilityInvitationPrompt({
        action,
        actionLabel,
        buttonId,
        match,
        player,
        preview,
        requestToken,
      })
      setMatchActionStatus(null)
    } catch (error) {
      console.error(error)
      const message = error.message || 'The availability invitation could not be prepared.'
      setErrorMessage(message)
      setMatchActionStatus({ key: actionKey, tone: 'error', message })
      showToast({ title: 'Availability invitation not prepared', message, tone: 'error' })
      restoreAvailabilityInvitationFocus(buttonId)
    } finally {
      setActiveAvailabilityInvitationKey('')
    }
  }

  const handleConfirmAvailabilityInvitation = async () => {
    const prompt = availabilityInvitationPrompt

    if (!prompt) {
      return
    }

    const actionKey = `${prompt.match.id}:availability-invite:${prompt.player.playerId}`
    setActiveAvailabilityInvitationKey(actionKey)
    setMatchActionStatus({
      key: actionKey,
      tone: 'loading',
      message: `Queueing ${prompt.player.playerName || 'Player'} availability invitation...`,
    })

    try {
      const result = await sendEventPlayerInvitationAction({
        accessToken: session?.access_token,
        action: prompt.action,
        eventId: prompt.match.id,
        idempotencyKey: prompt.requestToken,
        playerId: prompt.player.playerId,
        sourceType: 'match-day',
        user,
      })
      const refreshedMatch = await getMatchDay({ user, matchDayId: prompt.match.id })

      setMatches((currentMatches) => currentMatches.map((match) => (
        String(match.id) === String(refreshedMatch.id) ? refreshedMatch : match
      )))
      setAvailabilityInvitationPrompt(null)
      setMatchActionStatus({
        key: actionKey,
        tone: result.failedCount > 0 ? 'error' : 'success',
        message: result.duplicate
          ? 'This exact availability invitation action was already completed safely.'
          : result.failedCount > 0
            ? `${result.recipientCount - result.failedCount} invitation queued and ${result.failedCount} failed.`
            : `${prompt.player.playerName || 'Player'} invitation queued for ${result.recipientCount} eligible recipient${result.recipientCount === 1 ? '' : 's'}.`,
      })
      showToast({
        title: result.duplicate ? 'Invitation action already completed' : 'Availability invitation queued',
        message: result.duplicate
          ? 'The same action was not queued twice.'
          : `${result.recipientCount} eligible recipient${result.recipientCount === 1 ? '' : 's'} queued. The current availability response was not changed.`,
        tone: result.failedCount > 0 ? 'warning' : undefined,
      })
      restoreAvailabilityInvitationFocus(prompt.buttonId)
    } catch (error) {
      console.error(error)
      const message = error.message || 'The availability invitation could not be queued.'
      setErrorMessage(message)
      setMatchActionStatus({ key: actionKey, tone: 'error', message })
      showToast({ title: 'Availability invitation not queued', message, tone: 'error' })
      throw error
    } finally {
      setActiveAvailabilityInvitationKey('')
    }
  }

  const updateGoalForm = (matchId, updates) => {
    setErrorMessage('')
    setMatchActionStatus((currentStatus) => (currentStatus?.key === `${matchId}:goal` ? null : currentStatus))
    setGoalForms((currentForms) => ({
      ...currentForms,
      [matchId]: {
        ...EMPTY_GOAL_FORM,
        ...(currentForms[matchId] ?? {}),
        ...updates,
      },
    }))
  }

  const updateMatchEventForm = (matchId, updates) => {
    setErrorMessage('')
    setMatchActionStatus((currentStatus) => (currentStatus?.key === `${matchId}:event` ? null : currentStatus))
    setMatchEventForms((currentForms) => ({
      ...currentForms,
      [matchId]: {
        ...EMPTY_MATCH_EVENT_FORM,
        ...(currentForms[matchId] ?? {}),
        ...updates,
      },
    }))
  }

  const openLiveEntryModal = (match, type, eventType = '') => {
    if (!match || match.status === 'full_time' || isMatchDayConcluded(match)) {
      return
    }

    if (type === 'event' && eventType) {
      updateMatchEventForm(match.id, {
        ...EMPTY_MATCH_EVENT_FORM,
        eventType,
      })
    }

    setGameModeMatchId(match.id)
    setLiveEntryModal({
      matchId: match.id,
      type,
    })
  }

  const closeLiveEntryModal = () => {
    setLiveEntryModal(null)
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

  const handleMatchEventPlayerPick = (matchId, fieldPrefix, playerId) => {
    const player = squadPlayers.find((candidate) => String(candidate.id) === String(playerId))

    if (!player) {
      return
    }

    updateMatchEventForm(matchId, {
      [`${fieldPrefix}Id`]: player.id,
      [`${fieldPrefix}Name`]: player.playerName,
      [`${fieldPrefix}ShirtNumber`]: player.shirtNumber || '',
    })
  }

  const handleAddGoal = async (event, match) => {
    event.preventDefault()
    const formGoal = goalForms[match.id] ?? EMPTY_GOAL_FORM
    const resolvedMinute = resolveMatchDayEventMinute({
      manualMinute: formGoal.minute,
      match,
      now: liveClockNow,
    })

    if (!resolvedMinute.isValid) {
      setErrorMessage(MATCH_DAY_EVENT_MINUTE_VALIDATION_MESSAGE)
      setMatchActionStatus({
        key: `${match.id}:goal`,
        tone: 'error',
        message: MATCH_DAY_EVENT_MINUTE_VALIDATION_MESSAGE,
      })
      return
    }

    const goal = {
      ...formGoal,
      minute: resolvedMinute.minute ?? '',
      scorerName: formGoal.teamSide === 'club'
        ? formatMatchOnlyParticipantName(formGoal.scorerParticipantType, formGoal.scorerName)
        : formGoal.scorerName,
    }

    if (formGoal.teamSide === 'club' && formGoal.scorerParticipantType !== 'player' && !goal.scorerName) {
      const message = `Enter the ${formGoal.scorerParticipantType === 'coach' ? 'Coach' : 'Other participant'} name before saving this goal.`
      setErrorMessage(message)
      setMatchActionStatus({ key: `${match.id}:goal`, tone: 'error', message })
      return
    }

    setActiveMatchId(match.id)
    setMatchActionStatus({
      key: `${match.id}:goal`,
      tone: 'loading',
      message: 'Adding goal...',
    })
    setErrorMessage('')

    try {
      const savedEvent = await addStaffMatchDayGoal({ user, match, goal })
      const reconcileSavedGoal = (currentMatches) => reconcileMatchDayGoalInList(currentMatches, {
        event: savedEvent,
        matchId: match.id,
        user,
      })

      setMatches(reconcileSavedGoal)
      if (allowsCommunication) {
        void sendMatchDayPushNotification({
          matchDayId: match.id,
          type: 'goal',
          eventId: savedEvent.id,
        })
      }
      setGoalForms((currentForms) => ({
        ...currentForms,
        [match.id]: EMPTY_GOAL_FORM,
      }))
      setLiveEntryModal(null)
      await refreshMatchDayDetailAfterMutation({
        matchId: match.id,
        refreshErrorMessage: 'Goal was added, but the latest Match Day data could not be refreshed. The updated score and timeline remain visible. Retry live data before recording another event.',
      })
      setMatchActionStatus({
        key: `${match.id}:goal`,
        tone: 'success',
        message: 'Goal added.',
      })
      showToast({ title: 'Goal added', message: 'The live feed has been updated.' })
    } catch (error) {
      console.error(error)
      const message = getMatchDayEventSaveErrorMessage(error, 'Goal could not be added.')
      setErrorMessage(message)
      setMatchActionStatus({
        key: `${match.id}:goal`,
        tone: 'error',
        message,
      })
    } finally {
      setActiveMatchId('')
    }
  }

  const openGoalCorrectionModal = (match, goalEvent) => {
    setGoalCorrectionError('')
    setGoalCorrectionModal({
      matchId: match.id,
      eventId: goalEvent.id,
      ...buildGoalCorrectionDraft(goalEvent),
    })
  }

  const closeGoalCorrectionModal = () => {
    setGoalCorrectionModal(null)
    setGoalCorrectionError('')
  }

  const updateGoalCorrectionModal = (updates) => {
    setGoalCorrectionModal((currentModal) => {
      if (!currentModal) {
        return currentModal
      }

      return {
        ...currentModal,
        ...updates,
        goal: {
          ...currentModal.goal,
          ...(updates.goal || {}),
        },
      }
    })
    setGoalCorrectionError('')
  }

  const performGoalCorrection = async (event) => {
    event.preventDefault()

    if (!goalCorrectionModal) {
      return
    }

    const match = matches.find((candidate) => candidate.id === goalCorrectionModal.matchId)
    const goalEvent = match?.events?.find((candidate) => candidate.id === goalCorrectionModal.eventId)

    if (!match || !goalEvent) {
      setGoalCorrectionError('This goal could not be found. Refresh Match Day before trying again.')
      return
    }

    const normalizedTeamSide = normalizeStaffGoalText(goalCorrectionModal.goal.teamSide).toLowerCase()
    if (!['club', 'opponent'].includes(normalizedTeamSide)) {
      setGoalCorrectionError('Goal side must be our team or opponent.')
      return
    }

    const trimmedMinute = normalizeStaffGoalText(goalCorrectionModal.goal.minute)
    if (trimmedMinute && (Number(trimmedMinute) < 0 || Number(trimmedMinute) > 130)) {
      setGoalCorrectionError('Minute must be between 0 and 130.')
      return
    }

    const correctionInput = {
      goal: {
        ...goalCorrectionModal.goal,
        teamSide: normalizedTeamSide,
        minute: trimmedMinute,
      },
      reason: normalizeStaffGoalText(goalCorrectionModal.reason) || 'Corrected goal details',
    }

    setActiveMatchId(match.id)
    setMatchActionStatus({
      key: `${match.id}:goal-correction`,
      tone: 'loading',
      message: 'Correcting goal...',
    })
    setErrorMessage('')

    try {
      const result = await correctStaffMatchDayGoal({
        user,
        match,
        event: goalEvent,
        goal: correctionInput.goal,
        reason: correctionInput.reason,
      })
      const reconcileCorrectedGoal = (currentMatches) => reconcileMatchDayGoalCorrectionInList(currentMatches, {
        action: 'corrected',
        result,
        matchId: match.id,
        user,
      })

      await refreshMatchDayDetailAfterMutation({
        matchId: match.id,
        reconcile: reconcileCorrectedGoal,
        refreshErrorMessage: 'Goal was corrected, but the latest Match Day data could not be refreshed. The corrected score and timeline remain visible. Retry live data before making another change.',
      })
      setMatchActionStatus({
        key: `${match.id}:goal-correction`,
        tone: 'success',
        message: 'Goal corrected.',
      })
      closeGoalCorrectionModal()
      showToast({ title: 'Goal corrected', message: 'The score and timeline have been updated.' })
    } catch (error) {
      console.error(error)
      const message = error.message || 'Goal could not be corrected.'
      setGoalCorrectionError(message)
      setErrorMessage(message)
      setMatchActionStatus({
        key: `${match.id}:goal-correction`,
        tone: 'error',
        message,
      })
    } finally {
      setActiveMatchId('')
    }
  }

  const handleCorrectGoal = (match, goalEvent) => {
    if (goalEvent.eventType === 'substitution') {
      if (isDemoExperience || !match.concludedAt) return
      setSubstitutionCorrection({
        matchId: match.id, eventId: goalEvent.id, expectedUpdatedAt: match.updatedAt, changeId: crypto.randomUUID(),
        details: {
          scorerPlayerId: goalEvent.scorerPlayerId || '', scorerName: goalEvent.scorerName || '', scorerShirtNumber: goalEvent.scorerShirtNumber || '',
          assistPlayerId: goalEvent.assistPlayerId || '', assistName: goalEvent.assistName || '', assistShirtNumber: goalEvent.assistShirtNumber || '',
          minute: goalEvent.minute ?? '', stoppageMinute: goalEvent.stoppageMinute ?? '', notes: goalEvent.notes || '', reason: '',
        },
        error: '',
      })
      return
    }
    openGoalCorrectionModal(match, goalEvent)
  }

  const performSubstitutionCorrection = async (formEvent) => {
    formEvent.preventDefault()
    const correction = substitutionCorrection
    const match = matches.find(candidate => candidate.id === correction?.matchId)
    const event = match?.events?.find(candidate => candidate.id === correction?.eventId)
    if (!correction || !match || !event) return
    setActiveMatchId(match.id)
    try {
      const saved = await correctStaffConcludedMatchDaySubstitution({ user, match, event,
        details: correction.details, changeId: correction.changeId, expectedUpdatedAt: correction.expectedUpdatedAt })
      const reconcile = current => current.map(candidate => candidate.id === match.id ? { ...candidate,
        events: (candidate.events || []).map(item => item.id === saved.id ? saved : item) } : candidate)
      await refreshMatchDayDetailAfterMutation({ matchId: match.id, reconcile })
      setSubstitutionCorrection(null)
      showToast({ title: 'Substitution corrected', message: 'The match timeline has been updated.' })
    } catch (error) {
      setSubstitutionCorrection(current => current && { ...current, error: error.message || 'The substitution could not be corrected.' })
    } finally {
      setActiveMatchId('')
    }
  }

  const closeUndoEventModal = () => {
    setUndoEventModal(null)
    setUndoEventError('')
  }

  const updateUndoEventModal = (updates) => {
    setUndoEventModal((currentModal) => currentModal ? { ...currentModal, ...updates } : currentModal)
    setUndoEventError('')
  }

  const performVoidEvent = async (submitEvent) => {
    submitEvent.preventDefault()

    if (!undoEventModal) {
      return
    }

    const match = matches.find((candidate) => candidate.id === undoEventModal.matchId)
    const timelineEvent = match?.events?.find((candidate) => candidate.id === undoEventModal.eventId)

    if (!match || !timelineEvent) {
      setUndoEventError('This timeline event could not be found. Refresh Match Day before trying again.')
      return
    }

    let validatedUndo
    try {
      validatedUndo = validateMatchDayEventUndoInput({
        eventType: timelineEvent.eventType,
        note: undoEventModal.note,
        reasonCode: undoEventModal.reasonCode,
      })
    } catch (error) {
      setUndoEventError(getMatchDayEventUndoErrorMessage(error))
      return
    }

    setActiveMatchId(match.id)
    setMatchActionStatus({
      key: `${match.id}:event-void`,
      tone: 'loading',
      message: 'Voiding event...',
    })
    setErrorMessage('')
    setUndoEventError('')

    try {
      const result = await voidStaffMatchDayEvent({
        user,
        match,
        event: timelineEvent,
        reasonCode: validatedUndo.reasonCode,
        note: validatedUndo.note,
      })
      const reconcileVoidedEvent = (currentMatches) => reconcileMatchDayEventVoidInList(currentMatches, {
        result,
        matchId: match.id,
        user,
      })

      await refreshMatchDayDetailAfterMutation({
        matchId: match.id,
        reconcile: reconcileVoidedEvent,
        refreshErrorMessage: 'The event was voided, but the latest Match Day data could not be refreshed. The corrected score and timeline remain visible. Retry live data before making another timeline change.',
      })
      setMatchActionStatus({
        key: `${match.id}:event-void`,
        tone: 'success',
        message: 'Event voided.',
      })
      closeUndoEventModal()
      showToast({ title: 'Event voided', message: timelineEvent.eventType === 'goal' ? 'The score and timeline have been updated.' : 'The timeline has been updated.' })
    } catch (error) {
      console.error(error)
      const message = getMatchDayEventUndoErrorMessage(error)
      setUndoEventError(message)
      setMatchActionStatus({
        key: `${match.id}:event-void`,
        tone: 'error',
        message,
      })
    } finally {
      setActiveMatchId('')
    }
  }

  const handleUndoEvent = (match, timelineEvent) => {
    if (!isMatchDayEventUndoSupported(timelineEvent)) {
      return
    }

    setUndoEventError('')
    setUndoEventModal({
      matchId: match.id,
      eventId: timelineEvent.id,
      note: '',
      reasonCode: '',
    })
  }

  const handleAddMatchEvent = async (event, match) => {
    event.preventDefault()
    const formEvent = matchEventForms[match.id] ?? EMPTY_MATCH_EVENT_FORM
    const eventTypeOption = MATCH_EVENT_TYPE_OPTIONS.find((option) => option.value === formEvent.eventType) || MATCH_EVENT_TYPE_OPTIONS[0]
    const resolvedMinute = resolveMatchDayEventMinute({
      manualMinute: formEvent.minute,
      match,
      now: liveClockNow,
    })

    if (!resolvedMinute.isValid) {
      setErrorMessage(MATCH_DAY_EVENT_MINUTE_VALIDATION_MESSAGE)
      setMatchActionStatus({
        key: `${match.id}:event`,
        tone: 'error',
        message: MATCH_DAY_EVENT_MINUTE_VALIDATION_MESSAGE,
      })
      return
    }

    const participatingPlayerIds = new Set(getParticipatingMatchPlayers(match, squadPlayers).map((player) => String(player.id)))
    const requiresOwnTeamPlayer = formEvent.teamSide !== 'opponent' && formEvent.eventType !== 'water_break' && formEvent.participantType === 'player'
    const requiresOwnTeamReplacement = formEvent.teamSide !== 'opponent' && formEvent.eventType === 'substitution' && formEvent.playerOnParticipantType === 'player'
    if (requiresOwnTeamPlayer && (!formEvent.playerId || !participatingPlayerIds.has(String(formEvent.playerId)))) {
      const message = 'Choose a selected Match squad Player before recording this event.'
      setErrorMessage(message)
      setMatchActionStatus({ key: `${match.id}:event`, tone: 'error', message })
      return
    }
    if (requiresOwnTeamReplacement && (!formEvent.playerOnId || !participatingPlayerIds.has(String(formEvent.playerOnId)))) {
      const message = 'Choose a selected Match squad Player On before recording this substitution.'
      setErrorMessage(message)
      setMatchActionStatus({ key: `${match.id}:event`, tone: 'error', message })
      return
    }

    if (formEvent.teamSide !== 'opponent' && formEvent.eventType !== 'water_break' && formEvent.participantType !== 'player' && !String(formEvent.playerName || '').trim()) {
      const message = `Enter the ${formEvent.participantType === 'coach' ? 'Coach' : 'Other participant'} name before recording this event.`
      setErrorMessage(message)
      setMatchActionStatus({ key: `${match.id}:event`, tone: 'error', message })
      return
    }
    if (formEvent.teamSide !== 'opponent' && formEvent.eventType === 'substitution' && formEvent.playerOnParticipantType !== 'player' && !String(formEvent.playerOnName || '').trim()) {
      const message = 'Enter the Other participant name coming on before recording this substitution.'
      setErrorMessage(message)
      setMatchActionStatus({ key: `${match.id}:event`, tone: 'error', message })
      return
    }

    const isOwnTeamSubstitution = formEvent.eventType === 'substitution' && formEvent.teamSide !== 'opponent'
    if (
      isOwnTeamSubstitution
      && formEvent.playerId
      && formEvent.playerOnId
      && String(formEvent.playerId) === String(formEvent.playerOnId)
    ) {
      const message = 'Choose a different Player On for this substitution.'
      setErrorMessage(message)
      setMatchActionStatus({
        key: `${match.id}:event`,
        tone: 'error',
        message,
      })
      return
    }

    const matchEvent = {
      ...formEvent,
      minute: resolvedMinute.minute ?? '',
      playerId: formEvent.participantType === 'player' ? formEvent.playerId : '',
      playerName: formEvent.teamSide === 'club'
        ? formatMatchOnlyParticipantName(formEvent.participantType, formEvent.playerName)
        : formEvent.playerName,
      playerOnId: formEvent.playerOnParticipantType === 'player' ? formEvent.playerOnId : '',
      playerOnName: formEvent.teamSide === 'club'
        ? formatMatchOnlyParticipantName(formEvent.playerOnParticipantType, formEvent.playerOnName)
        : formEvent.playerOnName,
    }

    setActiveMatchId(match.id)
    setMatchActionStatus({
      key: `${match.id}:event`,
      tone: 'loading',
      message: `Adding ${eventTypeOption.confirmLabel}...`,
    })
    setErrorMessage('')

    try {
      const savedEvent = await addStaffMatchDayEvent({ user, match, event: matchEvent })
      const reconcileSavedEvent = (currentMatches) => reconcileMatchDayEventInList(currentMatches, {
        event: savedEvent,
        matchId: match.id,
        user,
      })

      setMatchEventForms((currentForms) => ({
        ...currentForms,
        [match.id]: EMPTY_MATCH_EVENT_FORM,
      }))
      setLiveEntryModal(null)
      await refreshMatchDayDetailAfterMutation({
        matchId: match.id,
        reconcile: reconcileSavedEvent,
        refreshErrorMessage: 'The Match event was added, but the latest Match Day data could not be refreshed. The updated timeline remains visible. Retry live data before recording another event.',
      })
      if (['yellow_card', 'red_card', 'substitution'].includes(savedEvent.eventType || savedEvent.event_type)) {
        void sendMatchDayPushNotification({
          eventId: savedEvent.id,
          matchDayId: match.id,
          type: savedEvent.eventType || savedEvent.event_type,
        })
      }
      setMatchActionStatus({
        key: `${match.id}:event`,
        tone: 'success',
        message: `${eventTypeOption.label} added.`,
      })
      showToast({ title: 'Match event added', message: `${eventTypeOption.label} has been added to the timeline.` })
    } catch (error) {
      console.error(error)
      const message = getMatchDayEventSaveErrorMessage(error, 'Match event could not be added.')
      setErrorMessage(message)
      setMatchActionStatus({
        key: `${match.id}:event`,
        tone: 'error',
        message,
      })
    } finally {
      setActiveMatchId('')
    }
  }

  const performResetPrevious = async () => {
    setIsSaving(true)
    setErrorMessage('')

    try {
      await resetPreviousMatchDayResults({ user })
      await loadData()
      showToast({ title: 'Previous games reset', message: 'Old full time results have been hidden from the family portal.' })
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'Previous games could not be reset.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleResetPrevious = () => {
    setPendingMatchAction({
      type: 'resetPrevious',
      title: 'Reset previous games',
      message: 'Hide full time results from the family portal previous games list for the current season reset.',
      confirmLabel: 'Reset previous games',
      itemsTitle: 'Previous games reset',
      items: [
        `Previous games: ${previousMatches.length}`,
        'Parent results list: Full time results will be hidden',
      ],
    })
  }

  const canDeleteFixture = (match) => !isDemoExperience && allowsFixtureManagement && !isPreviousMatch(match)
    && Number(user.roleRank ?? 0) >= 30
    && !['admin', 'super_admin', 'parent_portal', 'adult_player'].includes(user.role)
    && Boolean(user.activeTeamId) && match.teamId === user.activeTeamId
    && (!(isLiveMatchConsoleState(match) || ['running', 'paused', 'half_time', 'hydration'].includes(match.timerStatus))
      || Boolean(match.matchDate && match.matchDate < getTodayMatchDayDateValue()))

  const handleDeleteFixture = (match) => {
    if (!canDeleteFixture(match)) return
    setPendingMatchAction({
      type: 'deleteFixture', matchId: match.id, title: 'Delete match?',
      message: 'Remove this fixture from active views? Match history and audit evidence will be retained. This does not send a notification.',
      confirmLabel: 'Delete match', itemsTitle: 'Fixture to delete',
      items: [`Fixture: ${getMatchDayDisplayName(match)}`, `Date: ${formatMatchDate(match)}`],
    })
  }

  const performDeleteFixture = async (match) => {
    if (!canDeleteFixture(match)) {
      setPendingMatchAction(null)
      setErrorMessage('This fixture can no longer be deleted. Refresh Match Day and check its status.')
      return
    }
    setActiveMatchId(match.id)
    setErrorMessage('')
    try {
      await deleteMatchDayFixture({ user, match })
      setMatches((current) => current.filter((candidate) => candidate.id !== match.id))
      setPendingMatchAction(null)
      closeSelectedMatch()
      showToast({ title: 'Match deleted', message: 'The fixture was removed from active views and its history retained.' })
    } catch (error) {
      setPendingMatchAction(null)
      setErrorMessage(error.message || 'The match could not be deleted.')
    } finally {
      setActiveMatchId('')
    }
  }

  const handleDeletePrevious = (match) => {
    setPendingMatchAction({
      type: 'deletePrevious',
      matchId: match.id,
      title: 'Delete previous game',
      message: 'Remove this fixture from active Match Day and parent views. Match history, reports, availability, notification ledgers, and audit evidence will be retained.',
      confirmLabel: 'Delete previous game',
      itemsTitle: 'Fixture to delete',
      items: [
        `Opponent: ${match.opponent || 'Not set'}`,
        `Date: ${formatMatchDate(match)}`,
        `Team: ${match.teamName || 'Not set'}`,
        `Fixture type: ${getMatchDayFixtureTypeLabel(match.fixtureType)}`,
        `Score: ${getMatchDayDisplayScore(match)}`,
      ],
    })
  }

  const performDeletePrevious = async (match) => {
    setActiveMatchId(match.id)
    setErrorMessage('')

    try {
      await deletePreviousMatchDay({ user, match })
      setMatches((currentMatches) => currentMatches.filter((candidate) => candidate.id !== match.id))
      setPendingMatchAction(null)
      try {
        await loadData()
        showToast({ title: 'Previous game deleted', message: 'The fixture is hidden and its operational history has been retained.' })
      } catch (loadError) {
        console.error(loadError)
        const message = 'The game was deleted, but Match Day could not be refreshed. Refresh the page before making another change.'
        setErrorMessage(message)
        showToast({ title: 'Previous game deleted', message, tone: 'warning' })
      }
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'The previous game could not be deleted.')
    } finally {
      setActiveMatchId('')
    }
  }

  const handleFinalReportSave = async (match, staffNotes) => {
    setActiveMatchId(match.id)
    setErrorMessage('')
    setMatchActionStatus({
      key: `${match.id}:final-report`,
      tone: 'loading',
      message: 'Final match report saving...',
    })

    try {
      const finalReport = await saveMatchDayFinalReport({ user, match, staffNotes })
      setMatches((currentMatches) => reconcileMatchDayUpdateInList(currentMatches, {
        match: {
          ...match,
          finalReport,
        },
        matchId: match.id,
      }))
      setMatchActionStatus({
        key: `${match.id}:final-report`,
        tone: 'success',
        message: 'Final match report saved.',
      })
      showToast({ title: 'Final match report saved', message: 'The match summary is attached to this game.' })
    } catch (error) {
      console.error(error)
      const message = error.message || 'Final match report could not be saved.'
      setErrorMessage(message)
      setMatchActionStatus({
        key: `${match.id}:final-report`,
        tone: 'error',
        message,
      })
    } finally {
      setActiveMatchId('')
    }
  }

  const handleScoreSave = (match) => {
    const draft = scoreDrafts[match.id] ?? {
      homeScore: match.homeScore,
      awayScore: match.awayScore,
    }

    setPendingMatchAction({
      type: 'score',
      matchId: match.id,
      title: 'Confirm score update',
      message: 'Save this score to Match Day and the family portal live score.',
      confirmLabel: 'Save score',
      itemsTitle: 'Score update',
      items: [
        `Fixture: ${getMatchDayDisplayName(match)}`,
        `Current score: ${getMatchDayDisplayScore(match)}`,
        `New score: ${Number(draft.homeScore || 0)} - ${Number(draft.awayScore || 0)}`,
      ],
    })
  }

  const handleConfirmPendingMatchAction = async () => {
    const action = pendingMatchAction

    if (!action) {
      return
    }

    if (action.type === 'resetPrevious') {
      await performResetPrevious()
      setPendingMatchAction(null)
      return
    }

    const match = matches.find((candidate) => candidate.id === action.matchId)

    if (!match) {
      setPendingMatchAction(null)
      setErrorMessage('This fixture could not be found. Refresh Match Day before trying again.')
      return
    }

    if (action.type === 'score') {
      await performScoreSave(match)
      setPendingMatchAction(null)
      return
    }

    if (action.type === 'deleteFixture') {
      await performDeleteFixture(match)
      return
    }

    if (action.type === 'deletePrevious') {
      await performDeletePrevious(match)
    }

  }

  const liveEntryMatch = liveEntryModal
    ? matches.find((candidate) => candidate.id === liveEntryModal.matchId)
    : null
  const goalCorrectionMatch = goalCorrectionModal
    ? matches.find((candidate) => candidate.id === goalCorrectionModal.matchId)
    : null
  const substitutionMatch = substitutionCorrection ? matches.find(candidate => candidate.id === substitutionCorrection.matchId) : null
  const substitutionEvent = substitutionMatch?.events?.find(candidate => candidate.id === substitutionCorrection?.eventId)
  const undoEventMatch = undoEventModal
    ? matches.find((candidate) => candidate.id === undoEventModal.matchId)
    : null
  const undoTimelineEvent = undoEventMatch?.events?.find((candidate) => candidate.id === undoEventModal?.eventId) ?? null
  const isGameModeActive = Boolean(gameModeMatchId)

  const renderFixtureNavigationCard = (match) => {
    const locationSummary = getMatchLocationSummary(match)

    return (
      <FixtureNavigationCard
        key={match.id}
        availabilitySummary={getAvailabilitySummary(match)}
        dateLabel={formatMatchDate(match)}
        fixtureTypeLabel={getMatchDayFixtureTypeLabel(match.fixtureType)}
        homeAwayLabel={getHomeAwayLabel(match.homeAway)}
        isLive={isLiveMatchConsoleState(match)}
        isSelected={String(expandedMatchId) === String(match.id)}
        lifecycleLabel={getMatchLifecycleLabel(match)}
        matchName={getMatchDayDisplayName(match)}
        onOpen={() => void handleMatchToggle(match)}
        roleWarningSummary={getRoleWarningSummary(match)}
        scoreSummary={getMatchDayDisplayScore(match)}
        teamName={match.teamName}
        venueLabel={locationSummary.venueName || ''}
      />
    )
  }

  const renderSelectedMatchWorkspace = (match) => (
    <div ref={selectedWorkspaceRef} tabIndex={-1} aria-label="Selected fixture management" className="min-w-0 scroll-mt-4 space-y-2 outline-none xl:basis-[32rem] xl:flex-grow-[2]" data-testid="game-day-selected-workspace">
      <div className="xl:hidden">
        <button
          type="button"
          onClick={closeSelectedMatch}
          className={`${secondaryButtonClass} w-full`}
        >
          Back to fixtures
        </button>
      </div>
      <MatchDayCard
        activeAvailabilityInvitationKey={activeAvailabilityInvitationKey}
        activeMatchId={activeMatchId}
        activeSquadDecisionKey={activeSquadDecisionKey}
        activeVolunteerSelectionKey={activeVolunteerSelectionKey}
        allowInvitationActions={allowsCommunication && allowsFixtureManagement}
        allowFixtureManagement={allowsFixtureManagement}
        clubIdentity={{
          clubLogoUrl: user?.clubLogoUrl || '',
          clubName: user?.clubName || '',
          themeAccent: user?.themeAccent || '',
        }}
        isGameMode={gameModeMatchId === match.id}
        isExpanded
        liveRefreshStatus={liveRefreshStatus}
        match={match}
        matchActionStatus={matchActionStatus}
        now={liveClockNow}
        onCorrectGoal={handleCorrectGoal}
        onFinalReportSave={handleFinalReportSave}
        onGameModeBack={handleExitGameMode}
        onGameModeTimerAction={handleGameModeTimerAction}
        onGameModeStart={handleGameModeOpen}
        onHydrate={hydrateMatchDay}
        onAvailabilityInvitationAction={handleAvailabilityInvitationAction}
        onEditFixture={(selectedMatch) => navigate(`/calendar?action=edit&source=match-day&eventId=${encodeURIComponent(selectedMatch.id)}`)}
        onManageInvitedPlayers={(selectedMatch) => {
          navigate(`/calendar?action=manage-players&source=match-day&eventId=${encodeURIComponent(selectedMatch.id)}`)
        }}
        onOpenEventModal={(selectedMatch, eventType) => openLiveEntryModal(selectedMatch, 'event', eventType)}
        onOpenGoalModal={(selectedMatch) => openLiveEntryModal(selectedMatch, 'goal')}
        onRetryLiveRefresh={retryMatchDayLiveDetail}
        onScoreDraftChange={(updates) => setScoreDrafts((currentDrafts) => ({
          ...currentDrafts,
          [match.id]: {
            homeScore: match.homeScore,
            awayScore: match.awayScore,
            ...(currentDrafts[match.id] ?? {}),
            ...updates,
          },
        }))}
        onScoreSave={handleScoreSave}
        onShootoutKick={handleShootoutKick}
        shootoutPlayers={getParticipatingMatchPlayers(match, squadPlayers)}
        onSquadDecisionChange={handleSquadDecisionChange}
        onStartMatch={handleStartMatch}
        onStatusChange={handleStatusChange}
        onGameModeStatusChange={handleGameModeStatusChange}
        onUndoEvent={handleUndoEvent}
        onVoidShootoutKick={handleVoidShootoutKick}
        onVolunteerSelection={openVolunteerSelectionPrompt}
        scoreDraft={scoreDrafts[match.id] ?? { homeScore: match.homeScore, awayScore: match.awayScore }}
        volunteerSelectionStatus={volunteerSelectionStatus}
        workspaceSection={workspaceSection}
        onWorkspaceSectionChange={handleWorkspaceSectionChange}
      />
      {canDeleteFixture(match) ? (
        <div className="flex justify-end">
          <button type="button" onClick={() => handleDeleteFixture(match)} disabled={Boolean(activeMatchId) || isSaving} className="inline-flex min-h-10 items-center justify-center rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-black text-red-700 disabled:opacity-60">Delete match</button>
        </div>
      ) : null}
      {isPreviousMatch(match) && canDeletePreviousGames ? (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => handleDeletePrevious(match)}
            disabled={Boolean(activeMatchId) || isSaving}
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-black text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Delete previous game
          </button>
        </div>
      ) : null}
    </div>
  )

  return (
    <div
      className="space-y-5 pb-[calc(7rem+env(safe-area-inset-bottom))] md:pr-16 xl:pr-20"
      data-match-day-experience={matchDayExperience.mode}
    >
      {isDemoExperience ? (
        <section
          className="flex flex-col gap-3 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3 text-[var(--text-primary)] sm:flex-row sm:items-center sm:justify-between"
          aria-label="Demo Game Day"
          data-testid="demo-game-day-context"
        >
          <div className="min-w-0">
            <p className={eyebrowClass}>Demo Game Day</p>
            <p className="mt-1 text-sm font-semibold leading-6 text-[var(--text-muted)]">
              Practise the live workflow with isolated synthetic data. Communication and customer mutations are blocked.
            </p>
          </div>
          {isGameModeActive ? (
            <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
              <button type="button" onClick={() => setIsDemoResetPromptOpen(true)} className={secondaryButtonClass}>
                Reset Demo Game Day
              </button>
              {typeof onExit === 'function' ? (
                <button type="button" onClick={onExit} className={secondaryButtonClass}>Exit Demo</button>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
      {isDemoExperience && !isGameModeActive ? (
        <section
          className="overflow-hidden rounded-lg border border-[var(--border-color)] bg-[var(--panel-bg)] text-[var(--text-primary)] shadow-sm shadow-black/10"
          aria-labelledby="demo-game-day-prepared-title"
          data-testid="demo-game-day-prepared-fixture"
        >
          <div className="px-5 py-5 sm:px-6">
            <p className={eyebrowClass}>Prepared synthetic fixture</p>
            <h1 id="demo-game-day-prepared-title" className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">
              {preparedDemoMatch ? getMatchDayDisplayName(preparedDemoMatch) : 'Demo practice fixture'}
            </h1>
            <p className="mt-2 text-sm font-semibold leading-6 text-[var(--text-muted)]">
              {preparedDemoMatch ? formatMatchDate(preparedDemoMatch) : 'The practice fixture is loading.'}
            </p>
            {preparedDemoMatch ? (
              <p className="mt-2 text-sm font-black text-[var(--text-primary)]">
                Score {getMatchDayDisplayScore(preparedDemoMatch)} | {getMatchLifecycleLabel(preparedDemoMatch)}
              </p>
            ) : null}
            <p className="mt-3 max-w-3xl text-sm font-semibold leading-6 text-[var(--text-muted)]">
              Open the prepared fixture to practise the canonical Game Day controls. Fixture creation, invitations, availability, volunteer requests, cancellation, deletion, and administration are unavailable in Demo.
            </p>
          </div>
          <div className="grid gap-2 border-t border-[var(--border-color)] bg-[var(--panel-alt)] px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:px-6">
            <button
              type="button"
              onClick={() => void handleOpenPreparedDemoMatch()}
              disabled={isLoading || !preparedDemoMatch || Boolean(activeMatchId)}
              className={`${primaryButtonClass} w-full`}
              data-testid="demo-game-day-practise"
            >
              {activeMatchId ? 'Opening...' : 'Practise Game Day'}
            </button>
            <button type="button" onClick={() => setIsDemoResetPromptOpen(true)} className={secondaryButtonClass}>
              Reset Demo Game Day
            </button>
            {typeof onExit === 'function' ? (
              <button type="button" onClick={onExit} className={secondaryButtonClass}>Exit Demo</button>
            ) : null}
          </div>
        </section>
      ) : null}
      {!isDemoExperience && !selectedMatch && !isGameModeActive ? <section className="overflow-hidden rounded-lg border border-[var(--border-color)] bg-[var(--panel-bg)] text-[var(--text-primary)] shadow-sm shadow-black/10" aria-labelledby="game-day-title">
        <div className="grid gap-6 px-5 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,28rem)] lg:items-center">
          <div>
            <p className={eyebrowClass}>{user.clubName || 'Football Player'} | {gameDayDateLabel}</p>
            <h1 id="game-day-title" data-testid="staff-match-day-hero-heading" className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Game Day</h1>
            <p className="mt-3 max-w-3xl text-sm font-semibold leading-6 text-[var(--text-muted)] sm:text-base sm:leading-7">
              Scan fixtures, open one when needed, and keep scorer, score, availability, roles, and notes attached to the same record.
            </p>
          </div>
          <div className="rounded-lg bg-[var(--panel-alt)] p-4 sm:p-5">
            <p className={eyebrowClass}>Next fixture</p>
            <p className="mt-2 text-xl font-black tracking-tight">
                {nextMatch ? getMatchDayDisplayName(nextMatch) : 'No fixture created'}
            </p>
            <p className="mt-2 text-sm font-semibold leading-6 text-[var(--text-muted)]">
                {nextMatch ? formatMatchDate(nextMatch) : 'Create a fixture to request volunteers and prepare the live board.'}
            </p>
            <button
              type="button"
              onClick={openNewFixtureSetup}
              className={`${primaryButtonClass} mt-4 w-full sm:w-auto`}
            >
              Create fixture
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-color)] bg-[var(--panel-alt)] px-5 py-4 sm:gap-3 lg:grid-cols-4 lg:px-6">
          <MatchMetric label="Live" value={liveMatches} isLoading={isLoading} tone="control" />
          <MatchMetric label="Requests" value={scorerRequests} isLoading={isLoading} tone="control" />
          <MatchMetric label="Upcoming" value={upcomingMatches} isLoading={isLoading} tone="control" />
          <MatchMetric label="Goals" value={goalCount} isLoading={isLoading} tone="control" />
        </div>
      </section> : null}

      {errorMessage ? <NoticeBanner title="Match Day action failed" message={errorMessage} /> : null}

      {allowsFixtureManagement && isFixtureFormOpen ? (
        <FixtureSetupModal
          applyLocation={applyLocation}
          form={form}
          handleCreateMatch={handleCreateMatch}
            isFixtureDataLoading={isFixtureDataLoading || isFixtureDefaultLoading}
          isSaving={isSaving}
          isTeamScopedFixture={isTeamScopedFixture}
          locations={locations}
          onDeleteSavedLocation={handleDeleteSavedLocation}
          selectedLocationId={selectedLocationId}
          selectedFixtureTeamId={selectedFixtureTeamId}
          selectedFixtureTeamName={selectedFixtureTeamName}
          teams={teams}
          updateArrivalFromPreset={updateArrivalFromPreset}
          updateCustomMatchDuration={updateCustomMatchDuration}
          updateForm={updateForm}
          updateKickoffTime={updateKickoffTime}
          updateKickoffTimeMode={updateKickoffTimeMode}
          updateMatchDurationPreset={updateMatchDurationPreset}
          updateManualLocation={updateManualLocation}
          user={user}
          validationMessage={errorMessage}
          volunteerRequestMessages={volunteerRequestMessages}
          onClose={closeFixtureSetup}
        />
      ) : null}

      {allowsFixtureManagement && squadSelection.isOpen ? (
        <FixtureSquadSelectionModal
          isSaving={isSaving}
          parentVisible={form.parentVisible}
          players={fixturePlayers}
          selectedPlayerIds={squadSelection.selectedPlayerIds}
          selectionMode={squadSelection.mode}
          teamName={selectedFixtureTeamName || user.activeTeamName || 'this team'}
          validationMessage={errorMessage}
          onCancel={() => setSquadSelection(EMPTY_SQUAD_SELECTION)}
          onConfirm={handleConfirmCreateMatch}
          onCoachCalendars={() => handleConfirmCreateMatch({ calendarTarget: 'coach' })}
          onSquadCalendars={() => handleConfirmCreateMatch({ calendarTarget: 'squad' })}
          onSelectionModeChange={(mode) => {
            setSquadSelection((current) => ({
              ...current,
              mode,
              selectedPlayerIds: mode === 'full' ? fixturePlayers.map((player) => player.id) : current.selectedPlayerIds,
            }))
          }}
          onTogglePlayer={(playerId) => {
            setSquadSelection((current) => {
              const selectedIds = new Set(current.selectedPlayerIds)

              if (selectedIds.has(playerId)) {
                selectedIds.delete(playerId)
              } else {
                selectedIds.add(playerId)
              }

              return {
                ...current,
                mode: 'individual',
                selectedPlayerIds: [...selectedIds],
              }
            })
          }}
          onSelectAll={() => setSquadSelection((current) => ({
            ...current,
            mode: 'full',
            selectedPlayerIds: fixturePlayers.map((player) => player.id),
          }))}
          onSelectSquad={() => setSquadSelection((current) => ({
            ...current,
            mode: 'squad',
            selectedPlayerIds: fixturePlayers
              .filter((player) => String(player.section || '').trim().toLowerCase() === 'squad')
              .map((player) => player.id),
          }))}
          onClearAll={() => setSquadSelection((current) => ({
            ...current,
            mode: 'individual',
            selectedPlayerIds: [],
          }))}
        />
      ) : null}

      <div
        className={`${selectedMatch && !isGameModeActive ? 'xl:flex xl:flex-wrap xl:items-start' : ''} gap-4`}
        data-testid="game-day-workspace"
      >
      {!isDemoExperience ? <section className={`min-w-0 overflow-hidden rounded-lg border border-[var(--border-color)] bg-[var(--panel-bg)] text-[var(--text-primary)] shadow-sm shadow-black/10 ${selectedMatch ? 'hidden xl:block xl:basis-[22rem] xl:flex-grow' : ''} ${isGameModeActive ? 'hidden' : ''}`}>
        <div className={`${isGameModeActive ? 'hidden xl:grid' : 'grid'} gap-4 border-b border-[var(--border-color)] bg-[var(--panel-alt)] px-5 py-5 sm:px-6`}>
          <div className="min-w-0">
            <p className={eyebrowClass}>Fixture list</p>
            <h2 className="mt-1 text-xl font-black tracking-tight text-[var(--text-primary)]">Active fixtures</h2>
            {!selectedMatch ? (
              <p className={`mt-1 max-w-3xl ${bodyTextClass}`}>
                Keep the list compact. Open one fixture to manage score, roles, availability detail, and notes.
              </p>
            ) : null}
          </div>
          <div className="grid min-w-0 w-full gap-2">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--panel-bg)] p-1" role="group" aria-label="Fixture list view">
              {[
                { label: 'Next game', value: 'next' },
                { label: 'List all', value: 'all' },
              ].map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setActiveFixtureMode(option.value)}
                  aria-pressed={activeFixtureMode === option.value}
                  className={`min-h-11 rounded-md px-3 py-2 text-sm font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                    activeFixtureMode === option.value
                      ? 'bg-[var(--button-primary)] text-[var(--button-primary-text)]'
                      : 'bg-transparent text-[var(--text-primary)] hover:bg-[var(--accent-soft)]'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={openNewFixtureSetup}
              className={`${secondaryButtonClass} w-full sm:w-auto`}
            >
              Create fixture
            </button>
          </div>
        </div>
        <div className={`px-5 py-5 sm:px-6 ${selectedMatch ? 'xl:px-4 xl:py-4' : ''}`}>
        {isLoading ? (
          <p className="rounded-lg bg-[var(--panel-alt)] px-4 py-5 text-sm font-bold text-[var(--text-muted)]">
            Loading match day...
          </p>
        ) : activeMatches.length > 0 ? (
          <div className="space-y-3">
            {displayedActiveMatches.map(renderFixtureNavigationCard)}
            {activeFixtureMode === 'next' && activeMatches.length > 1 ? (
              <p className={`rounded-lg bg-[var(--panel-alt)] px-4 py-3 text-sm font-bold text-[var(--text-muted)] ${isGameModeActive ? 'hidden xl:block' : ''}`}>
                Showing the next upcoming fixture only. Use List all to show the rest of the active fixtures.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="rounded-lg bg-[var(--panel-alt)] px-4 py-5" data-testid="game-day-empty-fixtures">
            <p className="text-base font-black text-[var(--text-primary)]">No live or upcoming matches yet.</p>
            <p className="mt-2 text-sm font-semibold leading-6 text-[var(--text-muted)]">
              Create the fixture above before requesting a scorer or publishing parent updates.
            </p>
          </div>
        )}
          <div className="mt-4 border-t border-[var(--border-color)] pt-4">
            <button
              type="button"
              onClick={() => setIsPreviousGamesOpen((isOpen) => !isOpen)}
              className={`${secondaryButtonClass} w-full`}
              aria-expanded={isPreviousGamesOpen}
            >
              {isPreviousGamesOpen ? 'Hide previous games' : `Previous games (${previousMatches.length})`}
            </button>
            {isPreviousGamesOpen ? (
              <div className="mt-3 space-y-3" data-testid="game-day-previous-fixtures">
                {canDeletePreviousGames ? (
                  <button
                    type="button"
                    onClick={handleResetPrevious}
                    disabled={isSaving || previousMatches.length === 0}
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-2 text-xs font-black text-[var(--danger-text)] transition hover:border-[var(--danger-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Reset previous games
                  </button>
                ) : null}
                {previousMatches.length > 0 ? previousMatches.map(renderFixtureNavigationCard) : (
                  <p className="rounded-lg bg-[var(--panel-alt)] px-3 py-4 text-sm font-bold text-[var(--text-muted)]">
                    No previous games are showing.
                  </p>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </section> : null}

      {selectedMatch && (!isDemoExperience || isGameModeActive) ? renderSelectedMatchWorkspace(selectedMatch) : null}
      </div>

      {!isDemoExperience && !selectedMatch && !isGameModeActive ? <section className="overflow-hidden rounded-lg border border-[var(--border-color)] bg-[var(--panel-bg)] text-[var(--text-primary)] shadow-sm shadow-black/10" aria-labelledby="game-day-needs-attention">
        <div className="border-b border-[var(--border-color)] bg-[var(--panel-alt)] px-5 py-4 sm:px-6">
          <h2 id="game-day-needs-attention" className={eyebrowClass}>Needs attention</h2>
        </div>
        <div className="grid gap-2 px-5 py-4 sm:grid-cols-2 lg:grid-cols-5 lg:px-6">
          {needsAttentionItems.map((item) => (
            <article key={item.label} className="rounded-lg bg-[var(--panel-alt)] px-3 py-3">
              <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">{item.label}</p>
              <p className="mt-2 text-2xl font-black text-[var(--text-primary)]">{isLoading ? '...' : item.value}</p>
              <p className="mt-1 text-xs font-semibold leading-5 text-[var(--text-muted)]">{item.caption}</p>
            </article>
          ))}
        </div>
      </section> : null}

      <ConfirmModal
        confirmLabel="Reset Demo Game Day"
        isBusy={isSaving}
        isOpen={isDemoExperience && isDemoResetPromptOpen}
        items={['Synthetic score, timer, Match state, Players, cards, substitutions, and timeline']}
        itemsTitle="Reset scope"
        message="Restore the known synthetic starting fixture. This does not touch customer data or send communication."
        title="Reset Demo Game Day?"
        onCancel={() => setIsDemoResetPromptOpen(false)}
        onConfirm={handleDemoReset}
      />

      <ConfirmModal
        confirmLabel={pendingStatusAction?.notificationChoice ? 'Notify everyone' : pendingStatusAction?.confirmLabel || 'Confirm'}
        isBusy={Boolean(activeMatchId)}
        isOpen={Boolean(pendingStatusAction)}
        items={pendingStatusAction?.items || []}
        itemsTitle="Match state"
        message={pendingStatusAction?.message || ''}
        title={pendingStatusAction?.title || 'Confirm match status'}
        onCancel={() => setPendingStatusAction(null)}
        secondaryActionLabel={pendingStatusAction?.notificationChoice ? 'Do not notify' : ''}
        onSecondaryAction={pendingStatusAction?.notificationChoice ? () => handleConfirmStatusAction(false) : undefined}
        onConfirm={() => handleConfirmStatusAction(true)}
      >
        {pendingStatusAction?.status === 'cancelled' ? (
          <label className="block text-sm font-black text-[#101828]">
            Reason for cancellation (optional)
            <textarea
              className={`${compactInputClass} mt-2 min-h-24`}
              maxLength={500}
              value={pendingStatusAction.cancellationReason || ''}
              onChange={(event) => setPendingStatusAction((current) => ({ ...current, cancellationReason: event.target.value }))}
            />
            <span className="mt-1 block text-xs font-semibold text-[#4b5f55]">Visible to parents who can see this fixture.</span>
          </label>
        ) : null}
      </ConfirmModal>

      <StartMatchConfirmModal
        isBusy={Boolean(activeMatchId)}
        isOpen={Boolean(startMatchPrompt)}
        match={startMatchPrompt}
        onCancel={() => setStartMatchPrompt(null)}
        onConfirm={handleConfirmStartMatch}
        scorerLabel={user?.name || user?.role || 'Authorised Coach'}
      />

      <ConfirmModal
        confirmLabel={pendingMatchAction?.confirmLabel || 'Confirm'}
        isBusy={Boolean(activeMatchId) || isSaving}
        isOpen={Boolean(pendingMatchAction)}
        items={pendingMatchAction?.items || []}
        itemsTitle={pendingMatchAction?.itemsTitle || 'Match action'}
        message={pendingMatchAction?.message || ''}
        reasonLabel={pendingMatchAction?.reasonLabel || 'Reason'}
        reasonPlaceholder={pendingMatchAction?.reasonPlaceholder || ''}
        requireReason={Boolean(pendingMatchAction?.requireReason)}
        title={pendingMatchAction?.title || 'Confirm match action'}
        onCancel={() => setPendingMatchAction(null)}
        onConfirm={handleConfirmPendingMatchAction}
      />

      {undoEventModal && undoEventMatch && undoTimelineEvent ? (
        <UndoEventModal
          errorMessage={undoEventError}
          event={undoTimelineEvent}
          isBusy={activeMatchId === undoEventMatch.id}
          match={undoEventMatch}
          modal={undoEventModal}
          onClose={closeUndoEventModal}
          onSubmit={performVoidEvent}
          onUpdate={updateUndoEventModal}
        />
      ) : null}

      {goalCorrectionModal && goalCorrectionMatch ? (
        <GoalCorrectionModal
          errorMessage={goalCorrectionError}
          isBusy={activeMatchId === goalCorrectionMatch.id}
          match={goalCorrectionMatch}
          modal={goalCorrectionModal}
          players={squadPlayers}
          onClose={closeGoalCorrectionModal}
          onSubmit={performGoalCorrection}
          onUpdate={updateGoalCorrectionModal}
        />
      ) : null}

      {substitutionCorrection && substitutionMatch && substitutionEvent ? <SubstitutionCorrectionModal
        correction={substitutionCorrection} event={substitutionEvent} isBusy={activeMatchId === substitutionMatch.id}
        players={squadPlayers.filter(player => player.teamId === substitutionMatch.teamId || substitutionMatch.squadDecisions?.some(decision => decision.playerId === player.id && decision.status === 'selected'))}
        onClose={() => setSubstitutionCorrection(null)} onSubmit={performSubstitutionCorrection}
        onUpdate={details => setSubstitutionCorrection(current => ({ ...current, details: { ...current.details, ...details }, error: '' }))} /> : null}

      {liveEntryMatch ? (
        <LiveMatchEntryModal
          errorMessage={matchActionStatus?.key?.startsWith(`${liveEntryMatch.id}:`) && matchActionStatus.tone === 'error' ? matchActionStatus.message : ''}
          goalForm={goalForms[liveEntryMatch.id] ?? EMPTY_GOAL_FORM}
          isBusy={activeMatchId === liveEntryMatch.id}
          match={liveEntryMatch}
          matchEventForm={matchEventForms[liveEntryMatch.id] ?? EMPTY_MATCH_EVENT_FORM}
          mode={liveEntryModal.type}
          players={getParticipatingMatchPlayers(liveEntryMatch, squadPlayers)}
          onAddGoal={handleAddGoal}
          onAddMatchEvent={handleAddMatchEvent}
          onClose={closeLiveEntryModal}
          onGoalFormChange={updateGoalForm}
          onMatchEventFormChange={updateMatchEventForm}
          onMatchEventPlayerPick={handleMatchEventPlayerPick}
          onPlayerPick={handlePlayerPick}
        />
      ) : null}

      <ConfirmModal
        confirmLabel={volunteerSelectionPrompt?.confirmLabel || 'Confirm selection'}
        isBusy={Boolean(activeVolunteerSelectionKey)}
        isOpen={Boolean(volunteerSelectionPrompt)}
        message={volunteerSelectionPrompt?.message || ''}
        title={volunteerSelectionPrompt?.title || 'Confirm volunteer selection'}
        onCancel={() => setVolunteerSelectionPrompt(null)}
        onConfirm={handleVolunteerSelection}
      />

      <ConfirmModal
        confirmLabel={availabilityInvitationPrompt?.actionLabel || 'Confirm invitation'}
        isBusy={Boolean(activeAvailabilityInvitationKey)}
        isOpen={Boolean(availabilityInvitationPrompt)}
        items={[
          `Player: ${availabilityInvitationPrompt?.player?.playerName || 'Player'}`,
          `Fixture: ${availabilityInvitationPrompt?.match ? getMatchDayDisplayName(availabilityInvitationPrompt.match) : 'Match Day'}`,
          `Action: ${availabilityInvitationPrompt?.actionLabel || 'Availability invitation'}`,
          `Current availability: ${getAvailabilityStatusLabel(availabilityInvitationPrompt?.player?.status)}`,
          `Current request state: ${availabilityInvitationPrompt?.preview?.requestState || 'Unknown'}`,
          `Last sent: ${availabilityInvitationPrompt?.preview?.lastSentAt ? formatResponseDateTime(availabilityInvitationPrompt.preview.lastSentAt) : 'Not sent yet'}`,
          ...(availabilityInvitationPrompt?.preview?.recipients || []).map((recipient) => `${recipient.type || 'Recipient'}: ${recipient.address}`),
        ]}
        itemsTitle="Invitation confirmation"
        message="This queues one availability invitation to the server-resolved eligible contacts shown below. A current request keeps its reusable response link, and any existing availability response remains unchanged."
        title={`${availabilityInvitationPrompt?.actionLabel || 'Availability invitation'}?`}
        onCancel={closeAvailabilityInvitationPrompt}
        onConfirm={handleConfirmAvailabilityInvitation}
      />
    </div>
  )
}

function FinalMatchReportPanel({ clubIdentity, isBusy, match, onClose, onSave, status }) {
  const report = match.finalReport
  const [staffNotes, setStaffNotes] = useState(report?.staffNotes || '')
  const reportMatch = {
    ...match,
    clubLogoUrl: clubIdentity?.clubLogoUrl || match.clubLogoUrl || '',
    clubName: clubIdentity?.clubName || match.clubName || '',
    themeAccent: clubIdentity?.themeAccent || match.themeAccent || '',
  }
  const summary = buildFinalMatchReportSummary(reportMatch)
  const hasChanges = staffNotes.trim() !== (report?.staffNotes || '')

  return (
    <section className="border-t border-[var(--border-color)] bg-[var(--panel-alt)] px-4 py-5 sm:px-5" aria-label="Final Match Report">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h5 className="text-lg font-black text-[var(--text-primary)]">Final Match Report</h5>
            <span className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--panel-bg)] px-3 py-1 text-xs font-black text-[var(--text-muted)]">Coach notes included</span>
          </div>
          <p className="mt-1 text-sm font-semibold text-[var(--text-muted)]">{getMatchDayDisplayName(match)}</p>
        </div>
        <button type="button" onClick={onClose} className={secondaryButtonClass}>Close report</button>
      </div>

      <dl className="mt-5 grid gap-4 border-y border-[var(--border-color)] py-4 sm:grid-cols-2 lg:grid-cols-4">
        <DetailItem label="Team" value={match.teamName || 'Our team'} />
        <DetailItem label="Opponent" value={match.opponent || 'Opponent'} />
        <DetailItem label="Home or away" value={getHomeAwayLabel(match.homeAway)} />
        <DetailItem label="Kits" value={<ClubKitDisplay clubId={match.clubId} shirtChoice={match.shirtChoice} />} />
        <VenueDirectionsLinks match={match} />
        <DetailItem label="Clock" value={isContinuousMatchClock(match) ? 'Continuous clock' : `Fixed, ${match.matchDurationMinutes} minutes`} />
        <DetailItem label="Final score" value={getMatchDayDisplayScore(match)} />
        <DetailItem label="Match status" value={getMatchLifecycleLabel(match)} />
        <DetailItem label="Date and time" value={formatMatchDate(match)} />
        <DetailItem label="Recorded events" value={`${summary.activeEvents.length} active, ${summary.voidedEvents.length} voided`} />
      </dl>

      <div className="mt-5">
        <CompletedMatchEventReport includeEventNotes match={reportMatch} />

        <CompletedMatchReportExportActions audience="staff" match={reportMatch} />
      </div>

      <section className="mt-5 border-t border-[var(--border-color)] pt-4">
        <label className="block">
          <span className={smallLabelClass}>Coach notes</span>
          <textarea
            value={staffNotes}
            onChange={(event) => setStaffNotes(event.target.value)}
            maxLength={MATCH_DAY_FINAL_REPORT_NOTES_MAX_LENGTH}
            rows="5"
            placeholder="Add the match summary"
            className={`${inputClass} min-h-32 resize-y`}
          />
        </label>
        {!report?.staffNotes && !staffNotes ? (
          <p className="mt-2 text-sm font-semibold text-[var(--text-muted)]">No match summary has been saved yet.</p>
        ) : null}
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-semibold text-[var(--text-muted)]">{staffNotes.length} / {MATCH_DAY_FINAL_REPORT_NOTES_MAX_LENGTH}</p>
          <button
            type="button"
            onClick={() => onSave(match, staffNotes)}
            disabled={isBusy || !hasChanges}
            className={`${primaryButtonClass} w-full sm:w-auto`}
          >
            {isBusy ? 'Saving...' : 'Save report'}
          </button>
        </div>
        {status ? (
          <p role={status.tone === 'error' ? 'alert' : 'status'} className={`mt-3 text-sm font-bold ${status.tone === 'error' ? 'text-[var(--danger-text)]' : status.tone === 'loading' ? 'text-[#92400e]' : 'text-[#047857]'}`}>
            {status.message}
          </p>
        ) : null}
        {report ? (
          <dl className="mt-4 grid gap-3 border-t border-[var(--border-color)] pt-4 sm:grid-cols-2">
            <DetailItem label="Created" value={`${formatResponseDateTime(report.createdAt)}${report.createdByName ? ` by ${report.createdByName}` : ''}`} />
            <DetailItem label="Updated" value={`${formatResponseDateTime(report.updatedAt)}${report.updatedByName ? ` by ${report.updatedByName}` : ''}`} />
          </dl>
        ) : null}
      </section>
    </section>
  )
}

function FullTimeLifecyclePanel({ isBusy, match, onConclude, onResume }) {
  return (
    <section className="border-t border-[#fedf89] bg-[#fffaeb] px-4 py-4 sm:px-5" aria-label="Full Time actions">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className={eyebrowClass}>Full Time</p>
          <h5 className="mt-1 text-lg font-black text-[#101828]">The clock is stopped, but Match Day is still open</h5>
          <p className="mt-1 max-w-3xl text-sm font-semibold leading-6 text-[#4b5f55]">
            Complete any post-match work now. Resume continues this match from {formatLiveMatchClock(match)}, while Conclude Match permanently finishes the Match Day session.
          </p>
        </div>
        <div className="grid w-full gap-2 sm:grid-cols-2 lg:w-auto">
          <button type="button" onClick={onResume} disabled={isBusy} className={primaryButtonClass}>
            {isBusy ? 'Saving...' : 'Resume Match'}
          </button>
          <button
            type="button"
            onClick={onConclude}
            disabled={isBusy}
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-black text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Conclude Match
          </button>
        </div>
      </div>
    </section>
  )
}

function MatchDayCard({
  activeAvailabilityInvitationKey,
  activeMatchId,
  activeSquadDecisionKey,
  activeVolunteerSelectionKey,
  allowInvitationActions,
  allowFixtureManagement,
  clubIdentity,
  isGameMode,
  isExpanded,
  liveRefreshStatus,
  match,
  matchActionStatus,
  now,
  onCorrectGoal,
  onFinalReportSave,
  onGameModeBack,
  onGameModeTimerAction,
  onGameModeStart,
  onGameModeStatusChange,
  onHydrate,
  onAvailabilityInvitationAction,
  onManageInvitedPlayers,
  onEditFixture,
  onOpenEventModal,
  onOpenGoalModal,
  onRetryLiveRefresh,
  onShootoutKick,
  onVoidShootoutKick,
  shootoutPlayers = [],
  onScoreDraftChange,
  onScoreSave,
  onStartMatch,
  onSquadDecisionChange,
  onVolunteerSelection,
  onStatusChange,
  onUndoEvent,
  scoreDraft,
  volunteerSelectionStatus,
  workspaceSection,
  onWorkspaceSectionChange,
}) {
  const [isFinalReportOpen, setIsFinalReportOpen] = useState(false)
  const [availabilityDisclosureState, setAvailabilityDisclosureState] = useState({ groups: {}, matchId: '' })
  const [confirmedRoleChoice, setConfirmedRoleChoice] = useState('')
  const [confirmedParentChoices, setConfirmedParentChoices] = useState({})
  const isBusy = activeMatchId === match.id
  const requestedVolunteerRoles = getRequestedVolunteerRoles(match)
  const confirmedRoleOptions = requestedVolunteerRoles.map((role) => {
    const selectedAssignment = getSelectedRoleAssignment(match, role.key)
    const candidates = getRoleResponseRows(match, role).filter((row) => (
      normalizeVolunteerText(row.response) === 'no_response'
      && Boolean(row.parentLinkId)
      && !isSelectedRoleVolunteer(selectedAssignment, row)
    ))
    return { ...role, candidates, selectedAssignment }
  }).filter((role) => role.candidates.length > 0)
  const confirmedRole = confirmedRoleOptions.find((role) => role.key === confirmedRoleChoice) || null
  const confirmedChoiceKey = confirmedRole ? `${match.id}:${confirmedRole.key}` : ''
  const confirmedParent = confirmedRole?.candidates.find((row) => row.id === confirmedParentChoices[confirmedChoiceKey]) || null
  const currentAvailabilityRows = getCurrentAvailabilityRows(match)
  const liveClockLabel = formatLiveMatchClock(match, now)
  const availabilityStats = getAvailabilityStats(match)
  const availabilityGroups = getAvailabilityDisclosureGroups(match, currentAvailabilityRows)
  const squadDecisionStats = getSquadDecisionStats(match, currentAvailabilityRows)
  const squadConflictCount = currentAvailabilityRows.filter((row) => getSquadAvailabilityConflict(match, row)).length
  const expandedAvailabilityGroups = availabilityDisclosureState.matchId === match.id
    ? availabilityDisclosureState.groups
    : {}
  const transportRiskRows = getTransportRiskRows(match)
  const transportRiskSummary = getTransportRiskSummary(transportRiskRows)
  const transportCoordination = getTransportCoordinationSummary(currentAvailabilityRows)
  const events = Array.isArray(match.events) ? match.events : []
  const eventLog = Array.isArray(match.eventLog) ? match.eventLog : []
  const displayParts = getMatchDayDisplayParts(match)
  const scoreSummary = getMatchDayDisplayScore(match)
  const locationSummary = getMatchLocationSummary(match)
  const primaryLiveAction = getPrimaryLiveAction(match)
  const canOpenGameMode = !isMatchDayConcluded(match) && match.status !== 'full_time'
  const controlStatus = matchActionStatus?.key?.startsWith(`${match.id}:`)
    && matchActionStatus.key !== `${match.id}:final-report`
    ? matchActionStatus
    : null
  const isLiveConsole = isLiveMatchConsoleState(match)
  const matchPeriodLabel = getMatchPeriodLabel(match)
  const isFinalReportAvailable = match.status === 'full_time'
  const isAtFullTime = isMatchDayAtFullTime(match)
  const isConcluded = isMatchDayConcluded(match)
  const liveSyncLabel = liveRefreshStatus === 'warning'
    ? 'Live sync needs attention'
    : liveRefreshStatus === 'refreshing'
      ? 'Live sync refreshing'
      : 'Live sync on'
  const manageStatusActions = (() => {
    if (match.status === 'live' && match.currentMatchPhase === 'first_half') {
      return [{ action: 'half_time', label: 'Half time' }]
    }
    if (match.status === 'half_time' || match.currentMatchPhase === 'half_time') {
      return [{ action: 'second_half', label: 'Resume' }]
    }
    if (match.currentMatchPhase === 'second_half') {
      const action = getNormalTimeCompletionAction(match)
      return [{ action, label: action === 'full_time' ? 'Full time' : 'End normal time' }]
    }
    return getMatchDayExtendedTimerActions(match)
  })()
  const openManageFromGameMode = () => {
    onGameModeBack()
  }
  const handleFinalReportToggle = async () => {
    if (isFinalReportOpen) {
      setIsFinalReportOpen(false)
      return
    }

    const hydratedMatch = await onHydrate(match)

    if (hydratedMatch) {
      setIsFinalReportOpen(true)
    }
  }

  const toggleAvailabilityGroup = (groupKey) => {
    setAvailabilityDisclosureState((current) => {
      const groups = current.matchId === match.id ? current.groups : {}

      return {
        groups: {
          ...groups,
          [groupKey]: !groups[groupKey],
        },
        matchId: match.id,
      }
    })
  }

  return (
    <article className={`overflow-hidden rounded-lg border shadow-sm shadow-[#047857]/10 ${isLiveConsole ? 'border-[#047857] bg-[#f8fffb]' : 'border-[#d7e5dc] bg-white'}`}>
      <div data-testid="game-day-match-controls" className={`grid gap-3 px-3 py-3 sm:gap-4 sm:px-5 sm:py-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center ${isLiveConsole ? 'bg-[#ecfdf5]' : ''}`}>
        <div className="min-w-0">
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex w-fit rounded-lg border border-[#bbf7d0] bg-[#ecfdf5] px-3 py-1 text-xs font-black text-[#047857]">
              {getMatchLifecycleLabel(match)}
            </span>
            {isLiveConsole ? (
              <span className="inline-flex w-fit rounded-lg border border-[#fedf89] bg-[#fffaeb] px-3 py-1 text-xs font-black text-[#92400e]">
                {matchPeriodLabel}
              </span>
            ) : null}
            <span className="inline-flex w-fit rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-1 text-xs font-black text-[#4b5f55]">
              {getHomeAwayLabel(match.homeAway)}
            </span>
            <span className="inline-flex w-fit rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-1 text-xs font-black text-[#4b5f55]">
              {getShirtChoiceLabel(match.shirtChoice)}
            </span>
            <span className="inline-flex w-fit rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-1 text-xs font-black text-[#4b5f55]">
              {getMatchDayFixtureTypeLabel(match.fixtureType)}
            </span>
            {match.teamName ? (
              <span className="inline-flex w-fit rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-1 text-xs font-black text-[#4b5f55]">
                {match.teamName}
              </span>
            ) : null}
          </div>
          <h4 className="mt-2 text-lg font-black leading-tight text-[#101828]">{getMatchDayDisplayName(match)}</h4>
          <p className="mt-1 text-sm font-semibold text-[#4b5f55]">
            {formatMatchDate(match)}
            {locationSummary.venueName ? ` at ${locationSummary.venueName}` : ''}
          </p>
          {isLiveConsole || liveRefreshStatus === 'warning' || liveRefreshStatus === 'refreshing' ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <p className={`w-fit rounded-lg border px-3 py-2 text-xs font-black ${
                liveRefreshStatus === 'warning'
                  ? 'border-[#fedf89] bg-[#fffaeb] text-[#92400e]'
                  : liveRefreshStatus === 'refreshing'
                    ? 'border-[#bfdbfe] bg-[#eff6ff] text-[#1d4ed8]'
                    : 'border-[#bbf7d0] bg-white text-[#047857]'
              }`}
              >
                {liveSyncLabel}
              </p>
              {liveRefreshStatus === 'warning' ? (
                <button
                  type="button"
                  onClick={() => void onRetryLiveRefresh(match)}
                  disabled={isBusy}
                  className="inline-flex min-h-9 items-center justify-center rounded-lg border border-[#fedf89] bg-white px-3 py-2 text-xs font-black text-[#92400e] transition hover:bg-[#fffaeb] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Retry live data
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-[auto_auto] sm:items-center">
          <div className="grid min-w-[12rem] gap-2 rounded-lg border border-[#047857] bg-white px-4 py-4 text-center shadow-sm shadow-[#047857]/10">
            <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[#4b5f55]">Score</p>
            <p className="text-4xl font-black leading-none text-[#101828] sm:text-5xl">{scoreSummary}</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-2">
                <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#4b5f55]">{getMatchTimerDisplayLabel(match)}</p>
                <p className="mt-1 text-lg font-black text-[#101828]">
                  {liveClockLabel}
                </p>
              </div>
              <div className="rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-2">
                <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#4b5f55]">Period</p>
                <p className="mt-1 text-lg font-black text-[#101828]">{matchPeriodLabel}</p>
              </div>
            </div>
          </div>
          <div className="grid gap-2">
            {!isGameMode && canOpenGameMode ? (
              <button
                type="button"
                onClick={() => onGameModeStart(match)}
                disabled={isBusy}
                className={`${secondaryButtonClass} w-full sm:w-auto`}
              >
                Open Game Mode
              </button>
            ) : null}
            {isFinalReportAvailable ? (
              <button
                type="button"
                onClick={() => void handleFinalReportToggle()}
                className={`${primaryLiveAction ? secondaryButtonClass : primaryButtonClass} w-full sm:w-auto`}
                aria-expanded={isFinalReportOpen}
              >
                Final Match Report
              </button>
            ) : null}
            {!isGameMode && primaryLiveAction ? (
              <button
                type="button"
                onClick={() => (
                  primaryLiveAction.status === 'live'
                    ? onStartMatch(match)
                    : primaryLiveAction.status === 'second_half'
                      ? onStatusChange(match, 'second_half')
                    : onStatusChange(match, primaryLiveAction.status)
                )}
                disabled={isBusy}
                className={`${primaryButtonClass} w-full sm:w-auto`}
              >
                {isBusy ? 'Saving...' : primaryLiveAction.label}
              </button>
            ) : null}
            {allowFixtureManagement && !isGameMode && ['scheduled', 'scorer_request'].includes(match.status) ? (
              <button type="button" onClick={() => onEditFixture(match)} disabled={isBusy} className={`${primaryButtonClass} w-full sm:w-auto`}>
                Edit event
              </button>
            ) : null}
            {allowFixtureManagement && !isGameMode && ['scheduled', 'scorer_request'].includes(match.status) ? (
              <button
                type="button"
                onClick={() => onManageInvitedPlayers(match)}
                disabled={isBusy}
                className={`${secondaryButtonClass} w-full sm:w-auto`}
              >
                Manage invited players
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {controlStatus ? (
        <div
          role={controlStatus.tone === 'error' ? 'alert' : 'status'}
          className={`border-t px-4 py-3 text-sm font-black sm:px-5 ${
            controlStatus.tone === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : controlStatus.tone === 'loading'
                ? 'border-[#fedf89] bg-[#fffaeb] text-[#92400e]'
                : 'border-[#bbf7d0] bg-[#ecfdf5] text-[#047857]'
          }`}
        >
          {controlStatus.message}
        </div>
      ) : null}

      {isAtFullTime ? (
        <FullTimeLifecyclePanel
          isBusy={isBusy}
          match={match}
          onConclude={() => onStatusChange(match, 'conclude')}
          onResume={() => onGameModeStart(match)}
        />
      ) : null}

      {isFinalReportAvailable && isFinalReportOpen ? (
        <FinalMatchReportPanel
          clubIdentity={clubIdentity}
          isBusy={isBusy}
          match={match}
          onClose={() => setIsFinalReportOpen(false)}
          onSave={onFinalReportSave}
          status={matchActionStatus?.key === `${match.id}:final-report` ? matchActionStatus : null}
        />
      ) : null}

      {!isGameMode ? (
        <div className="hidden gap-2 border-t border-[#d7e5dc] bg-[#f7faf8] px-4 py-3 sm:px-5 lg:grid lg:grid-cols-5">
          <CompactFact label="Availability" value={getAvailabilitySummary(match)} />
          <CompactFact label="Scorer" value={getRoleStatus(match, 'scorer')} />
          <CompactFact label="Referee" value={getRoleStatus(match, 'referee')} />
          <CompactFact label="Linesman" value={getRoleStatus(match, 'linesman')} />
          <CompactFact label="Status" value={getMatchLifecycleLabel(match)} />
        </div>
      ) : null}

      {isGameMode ? (
        <MatchDayGameModePanel
          allowFixtureManagement={allowFixtureManagement}
          isBusy={isBusy}
          events={events}
          match={match}
          now={now}
          onBack={onGameModeBack}
          onTimerAction={onGameModeTimerAction}
          onOpenEventModal={onOpenEventModal}
          onOpenGoalModal={onOpenGoalModal}
          onShootoutKick={onShootoutKick}
          onVoidShootoutKick={onVoidShootoutKick}
          shootoutPlayers={shootoutPlayers}
          onStartMatch={onStartMatch}
          onManage={openManageFromGameMode}
          onStatusChange={onGameModeStatusChange}
          onCorrectGoal={onCorrectGoal}
          onUndoEvent={onUndoEvent}
        />
      ) : null}

      {isExpanded && !isGameMode ? (
        <>
        <MatchDayWorkspaceTabs activeSection={workspaceSection} onChange={onWorkspaceSectionChange} />
        <div
          id={`game-day-workspace-${workspaceSection}`}
          role="tabpanel"
          className="flex flex-col gap-4 bg-white px-4 py-4 sm:px-5"
        >
          {workspaceSection === 'minutes' ? (
            <MatchMinutesPanel key={match.id} match={match} now={now} canEdit={allowFixtureManagement} />
          ) : null}
          {workspaceSection === 'overview' ? <div>
            <MatchDayReadinessPanel match={match} />
          </div> : null}

          {workspaceSection === 'overview' ? (
            <section className={panelClass}>
              <h5 className="text-sm font-black text-[#101828]">Overview</h5>
              <dl className="mt-3 grid grid-cols-2 gap-3">
                <DetailItem label="Team" value={match.teamName || 'Our team'} />
                <DetailItem label="Opponent" value={match.opponent || 'Opponent'} />
                <DetailItem label="Fixture type" value={getMatchDayFixtureTypeLabel(match.fixtureType)} />
                <DetailItem label="Conclusion rule" value={MATCH_DAY_CONCLUSION_RULE_OPTIONS.find((option) => option.value === match.conclusionRule)?.label || 'Finish after normal time'} />
                {matchUsesExtraTime(match) ? <DetailItem label="Extra time" value={`${match.extraTimePeriodCount} x ${match.extraTimeHalfMinutes} minutes`} /> : null}
                <DetailItem label="Match phase" value={getMatchDayPhaseLabel(match) || getMatchPeriodLabel(match)} />
                <DetailItem label="Date and time" value={formatMatchDate(match)} />
                <DetailItem label="Venue" value={locationSummary.displayLabel || getHomeAwayLabel(match.homeAway)} />
                {match.pitchType ? <DetailItem label="Pitch type" value={getPitchTypeLabel(match.pitchType)} /> : null}
                <DetailItem label="Kits" value={<ClubKitDisplay clubId={match.clubId} shirtChoice={match.shirtChoice} />} />
        <VenueDirectionsLinks match={match} />
                <DetailItem label="Arrival" value={match.arrivalTime || 'Not set'} />
                <DetailItem label="Status" value={getMatchLifecycleLabel(match)} />
              </dl>
            </section>
          ) : null}

          {workspaceSection === 'timeline' ? (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <section className={panelClass}>
              <h5 className="text-sm font-black text-[#101828]">Notes</h5>
              {match.notes ? (
                <p className="mt-3 whitespace-pre-wrap text-sm font-semibold leading-6 text-[#4b5f55]">{match.notes}</p>
              ) : (
                <p className="mt-3 text-sm font-semibold leading-6 text-[#4b5f55]">No Coach notes saved for this fixture.</p>
              )}
              {match.scorerRequestMessage ? (
                <p className="mt-3 rounded-lg border border-[#d7e5dc] bg-white px-3 py-2 text-sm font-semibold leading-6 text-[#4b5f55]">
                  {match.scorerRequestMessage}
                </p>
              ) : null}
            </section>

            <MatchDayEventLogPanel entries={eventLog} />
            </div>
          ) : null}

          {workspaceSection === 'squad' ? <section data-testid="game-day-availability-section" className={panelClass}>
            <h5 className="text-sm font-black text-[#101828]">Availability and final squad</h5>
            <p className="mt-1 text-xs font-semibold leading-5 text-[#4b5f55]">
              Availability answers whether a player can play. The squad decision is a separate Coach action and never changes the parent response.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <AvailabilityCount label="Needs follow-up" value={transportRiskSummary.needsFollowUp} />
              <AvailabilityCount label="Available" value={availabilityStats.available} />
              <AvailabilityCount label="No response" value={availabilityStats.pending} />
              <AvailabilityCount label="Maybe" value={availabilityStats.maybe} />
              <AvailabilityCount label="Unavailable" value={availabilityStats.unavailable} />
              <AvailabilityCount label="Conflicts" value={availabilityStats.conflictCount} />
            </div>
            <div className="mt-2 grid grid-cols-5 divide-x divide-[#d7e5dc] rounded-lg border border-[#d7e5dc] bg-white" aria-label="Squad decision counts">
              <CompactSquadCount label="Selected" value={squadDecisionStats.selected} />
              <CompactSquadCount label="Waiting" value={squadDecisionStats.waiting} />
              <CompactSquadCount label="Not selected" value={squadDecisionStats.notSelected} />
              <CompactSquadCount label="Undecided" value={squadDecisionStats.undecided} />
              <CompactSquadCount label="Conflicts" value={squadConflictCount} />
            </div>
            {currentAvailabilityRows.length > 0 ? (
              <div
                className="mt-3 grid gap-2"
                role="region"
                aria-label="Player availability and squad decisions"
              >
                {availabilityGroups.map((group) => {
                  const isGroupExpanded = Boolean(expandedAvailabilityGroups[group.key])
                  const groupPanelId = `match-day-availability-${match.id}-${group.key}`

                  return (
                    <section key={group.key} data-testid={`game-day-availability-${group.key}`} className="overflow-hidden rounded-lg border border-[#d7e5dc] bg-white">
                      <button
                        type="button"
                        className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left transition hover:bg-[#f7faf8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#047857] disabled:cursor-default"
                        aria-expanded={isGroupExpanded}
                        aria-controls={groupPanelId}
                        disabled={group.rows.length === 0}
                        onClick={() => toggleAvailabilityGroup(group.key)}
                      >
                        <span className="min-w-0">
                          <span className="block text-sm font-black text-[#101828]">{group.label}</span>
                          <span className="mt-0.5 block text-xs font-semibold text-[#4b5f55]">{group.rows.length} {group.rows.length === 1 ? 'Player' : 'Players'}</span>
                        </span>
                        <span className="shrink-0 text-xs font-black text-[#047857]">{group.rows.length === 0 ? 'None' : isGroupExpanded ? 'Collapse' : 'Expand'}</span>
                      </button>
                      {isGroupExpanded ? (
                        <div id={groupPanelId} className="grid gap-2 border-t border-[#d7e5dc] bg-[#f7faf8] p-2 lg:grid-cols-2">
                          {group.rows.map((row) => {
                  const historyRows = getAvailabilityHistoryForPlayer(match, row)
                  const squadDecision = getPlayerSquadDecision(match, row)
                  const automaticSelectionFailure = getAutomaticSelectionFailure(match, row)
                  const availabilityInvitationAction = getPlayerAvailabilityInvitationAction(row)
                  const availabilityInvitationKey = `${match.id}:availability-invite:${row.playerId}`
                  const availabilityInvitationStatus = matchActionStatus?.key === availabilityInvitationKey
                    ? matchActionStatus
                    : null
                  const availabilityLastSentAt = getPlayerAvailabilityLastSentAt(row)
                  const availabilityLastQueuedAt = getPlayerAvailabilityLastQueuedAt(match, row)
                  const squadAvailabilityConflict = getSquadAvailabilityConflict(match, row)

                  return (
                    <div key={row.id || row.playerId || row.playerName} className="rounded-lg border border-[#d7e5dc] bg-white p-3 shadow-sm shadow-[#047857]/10">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-sm font-black text-[#101828]">{row.playerName || 'Player'}</p>
                          <p className="mt-1 text-xs font-semibold text-[#4b5f55]">
                            {row.selectedAt ? 'Parent availability response recorded' : 'Awaiting parent response'}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <span className="inline-flex w-fit rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-1 text-xs font-black text-[#101828]">
                            Availability: {getAvailabilityStatusLabel(row.status)}
                          </span>
                          <span className="inline-flex w-fit rounded-lg border border-[#bbf7d0] bg-[#ecfdf5] px-3 py-1 text-xs font-black text-[#047857]">
                            Squad: {getMatchDaySquadDecisionLabel(squadDecision.status)}
                          </span>
                        </div>
                      </div>
                      <p className="mt-2 text-xs font-semibold text-[#4b5f55]">
                        {formatResponseDateTime(row.selectedAt)}
                      </p>
                      {automaticSelectionFailure && squadDecision.status !== 'selected' ? (
                        <p className="mt-3 rounded-lg border border-[#fedf89] bg-[#fffaeb] px-3 py-3 text-sm font-black leading-6 text-[#92400e]" role="status">
                          Player marked Available but could not be added to the match selection.
                        </p>
                      ) : null}
                      {squadAvailabilityConflict ? (
                        <p className="mt-3 rounded-lg border border-[#fedf89] bg-[#fffaeb] px-3 py-3 text-sm font-black leading-6 text-[#92400e]" role="status">
                          {squadAvailabilityConflict}
                        </p>
                      ) : null}
                      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label={`Squad decision for ${row.playerName || 'player'}`}>
                        {MATCH_DAY_SQUAD_DECISION_OPTIONS.map((option) => {
                          const blockReason = getSquadDecisionChangeBlockReason({
                            availabilityStatus: row.status,
                            decision: option.value,
                            matchStatus: match.status,
                          })
                          const actionKey = `${match.id}:${row.playerId}:${option.value}`
                          const isCurrent = squadDecision.status === option.value
                          const isDecisionBusy = activeSquadDecisionKey === actionKey

                          return (
                            <button
                              key={option.value}
                              type="button"
                              onClick={() => onSquadDecisionChange(match, row, option.value)}
                              disabled={Boolean(blockReason) || isCurrent || Boolean(activeSquadDecisionKey)}
                              title={blockReason || (isCurrent ? `${option.label} is the current squad decision.` : `Set squad decision to ${option.label}.`)}
                              aria-label={`Set ${row.playerName || 'player'} squad decision to ${option.label}`}
                              className={`inline-flex min-h-10 items-center justify-center rounded-lg border px-3 py-2 text-xs font-black transition disabled:cursor-not-allowed disabled:opacity-60 ${
                                isCurrent
                                  ? 'border-[#047857] bg-[#047857] text-white'
                                  : 'border-[#d7e5dc] bg-white text-[#101828] hover:border-[#047857] hover:bg-[#ecfdf5]'
                              }`}
                            >
                              {isDecisionBusy ? 'Saving...' : option.label}
                            </button>
                          )
                        })}
                      </div>
                      {squadDecision.decidedAt ? (
                        <p className="mt-2 text-xs font-semibold text-[#4b5f55]">
                          Squad decision updated {formatResponseDateTime(squadDecision.decidedAt)}{squadDecision.decidedByName ? ` by ${squadDecision.decidedByName}` : ''}.
                        </p>
                      ) : (
                        <p className="mt-2 text-xs font-semibold text-[#4b5f55]">No Coach squad decision has been saved yet.</p>
                      )}
                      {allowInvitationActions && availabilityInvitationAction ? (
                        <div className="mt-3 border-t border-[#d7e5dc] pt-3">
                          <button
                            id={`match-day-availability-invite-${match.id}-${row.playerId}`}
                            type="button"
                            onClick={() => onAvailabilityInvitationAction(match, row, availabilityInvitationAction)}
                            disabled={Boolean(activeAvailabilityInvitationKey)}
                            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-[#047857] bg-white px-4 py-2 text-sm font-black text-[#047857] transition hover:bg-[#ecfdf5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#047857] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                          >
                            {activeAvailabilityInvitationKey === availabilityInvitationKey
                              ? 'Preparing...'
                              : availabilityInvitationAction === 'send'
                                ? 'Send availability invite'
                                : 'Resend availability invite'}
                          </button>
                          <p className="mt-2 text-xs font-semibold text-[#4b5f55]">
                            {availabilityLastSentAt
                              ? `Last sent ${formatResponseDateTime(availabilityLastSentAt)}.`
                              : availabilityLastQueuedAt
                                ? `Last queued ${formatResponseDateTime(availabilityLastQueuedAt)}. Delivery is awaiting provider readback.`
                                : 'No availability invitation has been sent yet.'}
                          </p>
                          {availabilityInvitationStatus ? (
                            <p
                              className={`mt-2 rounded-lg border px-3 py-2 text-sm font-black ${
                                availabilityInvitationStatus.tone === 'error'
                                  ? 'border-red-200 bg-red-50 text-red-700'
                                  : availabilityInvitationStatus.tone === 'loading'
                                    ? 'border-[#fedf89] bg-[#fffaeb] text-[#92400e]'
                                    : 'border-[#bbf7d0] bg-[#ecfdf5] text-[#047857]'
                              }`}
                              role={availabilityInvitationStatus.tone === 'error' ? 'alert' : 'status'}
                            >
                              {availabilityInvitationStatus.message}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                      {hasTransportResponse(row) ? (
                        <div className="mt-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-3">
                          <p className="text-xs font-black uppercase tracking-[0.14em] text-[#4b5f55]">Transport response</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <span className="inline-flex w-fit rounded-lg border border-[#d7e5dc] bg-white px-3 py-1 text-xs font-black text-[#101828]">
                              {row.transportNeedsLift ? 'Needs lift' : 'No lift needed'}
                            </span>
                            <span className="inline-flex w-fit rounded-lg border border-[#d7e5dc] bg-white px-3 py-1 text-xs font-black text-[#101828]">
                              {row.transportCanOfferLift ? 'Can offer lift' : 'No lift offered'}
                            </span>
                            {row.transportCanOfferLift ? (
                              <span className="inline-flex w-fit rounded-lg border border-[#d7e5dc] bg-white px-3 py-1 text-xs font-black text-[#101828]">
                                {Number(row.transportSeatsOffered || 0)} seats
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-2 text-xs font-semibold text-[#4b5f55]">
                            Coaches coordinate transport manually. {formatResponseDateTime(row.transportRespondedAt)}
                          </p>
                        </div>
                      ) : null}
                      {historyRows.length > 0 ? (
                        <div className="mt-3 space-y-1 border-t border-[#d7e5dc] pt-3">
                          {historyRows.map((history) => (
                            <p key={history.id} className="text-xs font-semibold text-[#4b5f55]">
                              {getAvailabilityStatusLabel(history.previousStatus)} to {getAvailabilityStatusLabel(history.status)} by Parent at {formatResponseDateTime(history.createdAt)}
                            </p>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  )
                          })}
                        </div>
                      ) : null}
                    </section>
                  )
                })}
              </div>
            ) : (
              <div className="mt-3 rounded-lg border border-[#d7e5dc] bg-white px-4 py-5">
                <p className="text-sm font-black text-[#101828]">No availability requests are linked to this fixture yet.</p>
                <p className="mt-2 text-sm font-semibold leading-6 text-[#4b5f55]">
                  Choose availability invitation recipients when creating the fixture to collect player and volunteer responses.
                </p>
              </div>
            )}
            <section aria-label="Lift coordination snapshot" className="mt-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h6 className="text-sm font-black text-[#101828]">Lift coordination snapshot</h6>
                  <p className="mt-1 text-xs font-semibold text-[#4b5f55]">Parent evidence remains unchanged. Open Transport for the Coach chase list and coordination detail.</p>
                </div>
                <span className="rounded-lg border border-[#d7e5dc] bg-white px-2.5 py-1 text-xs font-black text-[#4b5f55]">Coach only</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <AvailabilityCount label="Needs lift" value={transportCoordination.liftNeeds} />
                <AvailabilityCount label="Can offer seats" value={transportCoordination.seatsOffered} />
                <AvailabilityCount label="Balance" value={transportCoordination.seatBalance} />
              </div>
            </section>
          </section> : null}

          {workspaceSection === 'roles' ? <section data-testid="game-day-roles-section" aria-label="Scorer and Match roles" className={panelClass}>
            <h5 className="text-sm font-black text-[#101828]">Scorer and Match roles</h5>
            {allowFixtureManagement && !match.id.startsWith('demo-') ? <GuestScorerManager key={match.id} match={match} /> : null}
            {requestedVolunteerRoles.length > 0 ? (
              <div className="mt-3 grid gap-2">
                {requestedVolunteerRoles.map((role) => {
                  const allRoleRows = getRoleResponseRows(match, role)
                  const selectedAssignment = getSelectedRoleAssignment(match, role.key)
                  const roleRows = allRoleRows.filter((row) => ['yes', 'no'].includes(normalizeVolunteerText(row.response)) || isSelectedRoleVolunteer(selectedAssignment, row))

                  return (
                    <div key={role.key} data-testid={`game-day-role-${role.key}`} className="rounded-lg border border-[#d7e5dc] bg-white p-3 shadow-sm shadow-[#047857]/10 sm:p-2">
                      <div className="flex flex-wrap items-start justify-between gap-1">
                        <p className="text-sm font-black text-[#101828]">{role.label}</p>
                        {selectedAssignment ? (
                          <p className="break-all text-xs font-black text-[#047857]">
                            Selected: {selectedAssignment.parentEmail || selectedAssignment.playerName || 'Parent'}
                          </p>
                        ) : null}
                      </div>
                      {roleRows.length > 0 ? (
                        <div className={`mt-2 grid gap-2 ${roleRows.length > 1 ? 'sm:grid-cols-2' : ''}`}>
                          {roleRows.map((row) => {
                            const selectionReason = getVolunteerSelectionReason(row)
                            const isSelected = isSelectedRoleVolunteer(selectedAssignment, row)
                            const canSelect = !selectionReason
                            const rowStatus = getVolunteerRowStatus({ isSelected, response: row.response, selectedAssignment })
                            const actionKey = getMatchDayVolunteerActionKey({ matchId: match.id, requestId: row.requestId, role: role.key })
                            const isVolunteerActionBusy = activeVolunteerSelectionKey === actionKey
                            const rowActionStatus = volunteerSelectionStatus?.key === actionKey ? volunteerSelectionStatus : null

                            return (
                              <div key={row.id} className="rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-2">
                                <p className="text-xs font-black text-[#101828]">{row.parentLabel}</p>
                                <p className="mt-1 text-xs font-semibold leading-5 text-[#4b5f55]">
                                  Response: {getVolunteerResponseLabel(row.response)} | {row.playerName}
                                </p>
                                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                  <span className={`inline-flex w-fit rounded-lg border px-3 py-1 text-xs font-black ${
                                    isSelected
                                      ? 'border-[#bbf7d0] bg-[#ecfdf5] text-[#047857]'
                                      : normalizeVolunteerText(row.response) === 'yes'
                                        ? 'border-[#d7e5dc] bg-white text-[#101828]'
                                        : 'border-[#fed7aa] bg-[#fff7ed] text-[#92400e]'
                                  }`}
                                  >
                                    {rowStatus}
                                  </span>
                                  {canSelect || isSelected ? (
                                    <button
                                      type="button"
                                      onClick={() => onVolunteerSelection(match, row, role.key, !isSelected)}
                                      disabled={isBusy}
                                      className={secondaryButtonClass}
                                    >
                                      {isVolunteerActionBusy ? 'Saving...' : isSelected ? 'Deselect' : selectedAssignment ? 'Replace selected volunteer' : 'Select'}
                                    </button>
                                  ) : (
                                    <span className="max-w-56 text-xs font-semibold leading-5 text-[#92400e]">
                                      {selectionReason}
                                    </span>
                                  )}
                                  {rowActionStatus ? (
                                    <span
                                      role={rowActionStatus.tone === 'error' ? 'alert' : 'status'}
                                      className={`max-w-64 text-xs font-bold leading-5 ${
                                        rowActionStatus.tone === 'error'
                                          ? 'text-red-700'
                                          : rowActionStatus.tone === 'warning'
                                            ? 'text-[#92400e]'
                                            : 'text-[#047857]'
                                      }`}
                                    >
                                      {rowActionStatus.message}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      ) : (
                        <p className="mt-2 text-sm font-semibold leading-6 text-[#4b5f55]">No replies for this role yet.</p>
                      )}
                    </div>
                  )
                })}
                {confirmedRoleOptions.length > 0 ? (
                  <details>
                    <summary className="cursor-pointer text-xs font-black leading-5 text-[#047857]">Assign confirmed parent</summary>
                    <p className="mt-2 text-xs font-semibold leading-5 text-[#4b5f55]">Choose a parent who has confirmed directly with you but has not replied to the role request.</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <label className="block text-xs font-black text-[#101828]">
                        Role
                        <select
                          value={confirmedRole?.key || ''}
                          onChange={(event) => setConfirmedRoleChoice(event.target.value)}
                          disabled={isBusy}
                          className={`${inputClass} mt-1 w-full min-w-0`}
                        >
                          <option value="">Choose role</option>
                          {confirmedRoleOptions.map((role) => <option key={role.key} value={role.key}>{role.label}</option>)}
                        </select>
                      </label>
                      <label className="block text-xs font-black text-[#101828]">
                        Parent
                        <select
                          value={confirmedParent?.id || ''}
                          onChange={(event) => setConfirmedParentChoices((choices) => ({ ...choices, [confirmedChoiceKey]: event.target.value }))}
                          disabled={isBusy || !confirmedRole}
                          className={`${inputClass} mt-1 w-full min-w-0`}
                        >
                          <option value="">Choose parent</option>
                          {(confirmedRole?.candidates || []).map((row) => <option key={row.id} value={row.id}>{row.parentLabel} | {row.playerName}</option>)}
                        </select>
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={() => onVolunteerSelection(match, { ...confirmedParent, confirmedByCoach: true }, confirmedRole.key, true)}
                      disabled={isBusy || !confirmedParent}
                      className={`${secondaryButtonClass} mt-2`}
                    >
                      {confirmedRole?.selectedAssignment ? 'Replace with confirmed parent' : 'Assign selected parent'}
                    </button>
                  </details>
                ) : null}
              </div>
            ) : (
              <div className="mt-3 rounded-lg border border-[#d7e5dc] bg-white px-4 py-5">
                <p className="text-sm font-black text-[#101828]">No volunteer roles requested.</p>
                <p className="mt-2 text-sm font-semibold leading-6 text-[#4b5f55]">
                  Enable scorer, linesman, or referee requests when creating the fixture to collect volunteer replies.
                </p>
              </div>
            )}
          </section> : null}

          {workspaceSection === 'transport' ? (
            <section data-testid="game-day-transport-section" aria-label="Transport coordination" className="grid gap-4">
              <TransportRiskPanel rows={transportRiskRows} summary={transportRiskSummary} />
              <TransportCoordinationPanel summary={transportCoordination} />
            </section>
          ) : null}

          {workspaceSection === 'overview' ? <section className={panelClass}>
            <h5 className="text-sm font-black text-[#101828]">Score</h5>
          {match.status === 'scheduled' || match.status === 'scorer_request' ? (
            <button
              type="button"
              onClick={() => onStatusChange(match, 'live')}
              disabled={isBusy}
              className="mt-3 inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-[#047857] px-4 py-2 text-sm font-black text-white transition hover:bg-[#065f46] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              Start match
            </button>
          ) : null}
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="block">
              <span className={smallLabelClass}>Home ({displayParts.firstSide === 'home' ? displayParts.firstTeam : 'home team'})</span>
              <input
                type="number"
                min="0"
                value={scoreDraft.homeScore}
                onChange={(event) => onScoreDraftChange({ homeScore: event.target.value })}
                className={compactInputClass}
              />
            </label>
            <label className="block">
              <span className={smallLabelClass}>Away ({displayParts.secondSide === 'away' ? displayParts.secondTeam : 'away team'})</span>
              <input
                type="number"
                min="0"
                value={scoreDraft.awayScore}
                onChange={(event) => onScoreDraftChange({ awayScore: event.target.value })}
                className={compactInputClass}
              />
            </label>
            <button
              type="button"
              onClick={() => onScoreSave(match)}
              disabled={isBusy || match.currentMatchPhase === 'penalties'}
              className="col-span-2 mt-auto inline-flex min-h-10 items-center justify-center rounded-lg bg-[#047857] px-4 py-2 text-sm font-black text-white transition hover:bg-[#065f46] disabled:cursor-not-allowed disabled:opacity-60 sm:col-span-1"
            >
              Save score
            </button>
          </div>

          {!isAtFullTime && !isConcluded ? <div className="mt-3 flex flex-wrap gap-2">
            {manageStatusActions.map((action) => (
              <button
                key={action.action}
                type="button"
                onClick={() => onStatusChange(match, action.action)}
                disabled={isBusy || action.disabled}
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[#d7e5dc] bg-white px-3 py-2 text-sm font-black text-[#101828] transition hover:border-[#0f9f6e] hover:bg-[#ecfdf5] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isBusy ? 'Saving...' : action.label}
              </button>
            ))}
            </div> : null}
          </section> : null}

          {workspaceSection === 'timeline' ? <div>
            <MatchTimelinePanel
              events={events}
              match={match}
              allowSubstitutionCorrection={allowFixtureManagement}
              onCorrectGoal={onCorrectGoal}
              onUndoEvent={onUndoEvent}
            />
          </div> : null}
        </div>
        </>
      ) : null}
    </article>
  )
}

function MatchDayGameModePanel({
  allowFixtureManagement,
  isBusy,
  events,
  match,
  onBack,
  onCorrectGoal,
  onTimerAction,
  onManage,
  onOpenEventModal,
  onOpenGoalModal,
  onShootoutKick,
  onVoidShootoutKick,
  shootoutPlayers = [],
  onStartMatch,
  onStatusChange,
  onUndoEvent,
  now,
}) {
  const scoreSummary = getMatchDayDisplayScore(match)
  const liveClockLabel = formatLiveMatchClock(match, now)
  const isPaused = isMatchTimerPaused(match)
  const isFullTime = match.status === 'full_time'
  const isReady = ['scheduled', 'scorer_request'].includes(match.status)
  const liveControlsDisabled = isBusy || isFullTime || isReady
  const canMoveToHalfTime = match.status === 'live'
  const matchPeriodLabel = getMatchPeriodLabel(match)
  const phase = String(match.currentMatchPhase || '')
  const isShootout = phase === 'penalties'
  const isPhaseBreak = ['normal_time_complete', 'extra_time_half_time', 'extra_time_complete'].includes(phase)
  const normalEventsDisabled = liveControlsDisabled || isShootout || isPhaseBreak
  const extendedActions = getMatchDayExtendedTimerActions(match)
  const normalTimeCompletionAction = getNormalTimeCompletionAction(match)
  const showNormalTimeEnd = phase === 'second_half' || (!phase && match.status === 'second_half')

  return (
    <div className="game-mode-cockpit grid gap-3 border-t border-[#d7e5dc] bg-[#f7faf8] px-3 py-3 sm:gap-4 sm:px-5 sm:py-4">
      <section aria-label="Game Mode cockpit" className="rounded-lg border border-[#d7e5dc] bg-white p-3 shadow-sm shadow-[#047857]/10 sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className={eyebrowClass}>Game Mode</p>
            <h5 className="mt-2 text-xl font-black text-[#101828] sm:text-2xl">Live controller</h5>
          </div>
          <div className={`grid gap-2 ${allowFixtureManagement ? 'sm:grid-cols-[auto_auto]' : ''}`}>
            {allowFixtureManagement ? (
              <button type="button" onClick={onManage} className={secondaryButtonClass}>Manage fixture</button>
            ) : null}
            <button type="button" onClick={onBack} className={secondaryButtonClass}>Exit Game Mode</button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-2">
            <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#4b5f55]">Score</p>
            <p className="mt-1 text-lg font-black text-[#101828] sm:text-xl">{scoreSummary}</p>
          </div>
          <div className="rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-2">
            <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#4b5f55]">{getMatchTimerDisplayLabel(match)}</p>
            <p className="mt-1 text-lg font-black text-[#101828] sm:text-xl">{liveClockLabel}</p>
          </div>
          <div className="rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-2">
            <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#4b5f55]">Period</p>
            <p className="mt-1 text-lg font-black text-[#101828] sm:text-xl">{matchPeriodLabel}</p>
          </div>
        </div>

        {isPaused ? (
          <div className="mt-4 rounded-lg border border-[#fedf89] bg-[#fffaeb] px-4 py-3 text-sm font-black text-[#92400e]">
            Match clock paused. Use Resume to continue from the frozen time.
          </div>
        ) : null}

        <div className="mt-4">
          <MatchDayWakeLockControl active={!isFullTime} />
        </div>
        {matchUsesExtraTime(match) ? (
          <p className="mt-2 text-xs font-semibold text-[#4b5f55]">
            The authoritative clock continues cumulatively through {match.extraTimePeriodCount} extra-time {match.extraTimePeriodCount === 1 ? 'period' : 'periods'} of {match.extraTimeHalfMinutes} minutes.
          </p>
        ) : null}

        {isReady ? (
          <div className="mt-4 rounded-lg border border-[#bbf7d0] bg-[#ecfdf5] px-4 py-4">
            <p className="text-sm font-black text-[#047857]">Ready</p>
            <p className="mt-1 text-sm font-semibold leading-6 text-[#4b5f55]">
              Game Mode is open, but the match clock has not started. Start the match when the referee begins play.
            </p>
            <button type="button" onClick={() => onStartMatch(match)} disabled={isBusy} className={`${primaryButtonClass} mt-3 w-full sm:w-auto`}>
              {isBusy ? 'Starting...' : 'Start match'}
            </button>
          </div>
        ) : null}

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" data-testid="game-day-live-actions">
          {MATCH_DAY_LIVE_EVENT_ACTIONS.map((action) => {
            const actionClass = action.tone === 'primary'
              ? primaryButtonClass
              : action.tone === 'warning'
                ? 'inline-flex min-h-11 items-center justify-center rounded-lg border border-[#ca8a04] bg-[#fefce8] px-4 py-3 text-sm font-black text-[#854d0e] transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ca8a04] disabled:cursor-not-allowed disabled:opacity-60'
                : action.tone === 'danger'
                  ? 'inline-flex min-h-11 items-center justify-center rounded-lg border border-[#dc2626] bg-[#fef2f2] px-4 py-3 text-sm font-black text-[#991b1b] transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc2626] disabled:cursor-not-allowed disabled:opacity-60'
                  : secondaryButtonClass

            return (
              <button
                key={action.key}
                type="button"
                data-match-day-action={action.key}
                onClick={() => action.eventType === 'goal' ? onOpenGoalModal(match) : onOpenEventModal(match, action.eventType)}
                disabled={normalEventsDisabled}
                className={actionClass}
              >
                <span className="sm:hidden">{action.shortLabel}</span>
                <span className="hidden sm:inline">{action.label}</span>
              </button>
            )
          })}
          {isPaused ? (
            <button type="button" data-match-day-timer-action="resume" onClick={() => onTimerAction(match, 'resume')} disabled={liveControlsDisabled} className={primaryButtonClass}>Resume</button>
          ) : (
            <>
              <button type="button" data-match-day-timer-action="pause" onClick={() => onTimerAction(match, 'pause')} disabled={normalEventsDisabled} className={secondaryButtonClass}>Pause</button>
              <button type="button" data-match-day-timer-action="hydration" onClick={() => onTimerAction(match, 'hydration')} disabled={normalEventsDisabled} className={secondaryButtonClass}>Hydration</button>
            </>
          )}
          <button type="button" onClick={() => onStatusChange(match, 'half_time')} disabled={liveControlsDisabled || !canMoveToHalfTime} className={secondaryButtonClass}>HT</button>
          {showNormalTimeEnd ? (
            <button type="button" onClick={() => onStatusChange(match, normalTimeCompletionAction)} disabled={liveControlsDisabled} className={secondaryButtonClass}>
              {normalTimeCompletionAction === 'full_time' ? <span>FT</span> : <span>End normal time</span>}
            </button>
          ) : null}
          {extendedActions.map((action) => (
            <button
              key={action.action}
              type="button"
              onClick={() => onStatusChange(match, action.action)}
              disabled={liveControlsDisabled || action.disabled}
              className={secondaryButtonClass}
            >
              {action.label}
            </button>
          ))}
        </div>

        {isShootout ? (
          <ShootoutControls isBusy={isBusy} match={match} onRecordKick={onShootoutKick} onVoidKick={onVoidShootoutKick} players={shootoutPlayers} />
        ) : null}
      </section>
      <MatchTimelinePanel
        events={events}
        match={match}
        allowSubstitutionCorrection={allowFixtureManagement}
        onCorrectGoal={onCorrectGoal}
        onUndoEvent={onUndoEvent}
      />
    </div>
  )
}

function ShootoutControls({ isBusy, match, onRecordKick, onVoidKick, players = [] }) {
  const [playerName, setPlayerName] = useState('')
  const [opponentName, setOpponentName] = useState('')
  const shootoutEvents = Array.isArray(match.shootoutEvents) ? match.shootoutEvents : []
  const homeShootoutScore = Number(match.homeShootoutScore || 0)
  const awayShootoutScore = Number(match.awayShootoutScore || 0)
  const latestActiveKick = shootoutEvents.filter((kick) => kick.eventStatus !== 'voided').at(-1)

  const recordKick = async (teamSide, outcome) => {
    await onRecordKick(match, { teamSide, outcome, playerName: teamSide === 'club' ? playerName : opponentName })
    if (teamSide === 'club') setPlayerName('')
    else setOpponentName('')
  }

  return (
    <section className="mt-4 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-3" aria-label="Penalty shootout controls">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className={smallLabelClass}>Penalty shootout</p>
          <p className="text-2xl font-black text-[#101828]">{homeShootoutScore} to {awayShootoutScore}</p>
          <p className="mt-1 text-xs font-semibold text-[#4b5f55]">Shootout kicks are separate from regulation goals and player statistics.</p>
        </div>
        <p className="text-xs font-black text-[#4b5f55]">{shootoutEvents.length} kicks recorded</p>
      </div>
      <label className="mt-3 block">
        <span className={smallLabelClass}>Our team's penalty taker</span>
        <select disabled={isBusy} value={players.some(player => player.playerName === playerName) ? playerName : ''} onChange={event => setPlayerName(event.target.value)} className={compactInputClass}>
          <option value="">Choose player</option>
          {players.map(player => <option key={player.id} value={player.playerName}>{player.playerName}{player.shirtNumber ? ` #${player.shirtNumber}` : ''}</option>)}
        </select>
        <input value={playerName} onChange={(event) => setPlayerName(event.target.value)} className={compactInputClass} />
      </label>
      <label className="mt-3 block"><span className={smallLabelClass}>Opponent penalty taker (optional)</span><input value={opponentName} onChange={event => setOpponentName(event.target.value)} className={compactInputClass} /></label>
      <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <button type="button" onClick={() => recordKick('club', 'scored')} disabled={isBusy} className={primaryButtonClass}>Our team scored</button>
        <button type="button" onClick={() => recordKick('club', 'missed')} disabled={isBusy} className={secondaryButtonClass}>Our team missed</button>
        <button type="button" onClick={() => recordKick('opponent', 'scored')} disabled={isBusy} className={primaryButtonClass}>Opponent scored</button>
        <button type="button" onClick={() => recordKick('opponent', 'missed')} disabled={isBusy} className={secondaryButtonClass}>Opponent missed</button>
      </div>
      {latestActiveKick ? (
        <button type="button" onClick={() => onVoidKick(match, latestActiveKick.id)} disabled={isBusy} className={`${secondaryButtonClass} mt-3`}>
          Undo latest kick
        </button>
      ) : null}
      {!canFinishPenaltyShootout(match) && shootoutEvents.length > 0 ? (
        <p className="mt-3 text-xs font-bold text-[#92400e]">Complete the required kicks or sudden-death pair before finishing the shootout.</p>
      ) : null}
    </section>
  )
}

function UndoEventModal({
  errorMessage,
  event,
  isBusy,
  match,
  modal,
  onClose,
  onSubmit,
  onUpdate,
}) {
  const { viewportStyle, isKeyboardOpen } = useFixtureModalViewportStyle()
  const reasonOptions = getMatchDayUndoReasonOptions(event)
  const isOtherReason = modal.reasonCode === 'other'
  const hasValidReason = reasonOptions.some((option) => option.value === modal.reasonCode)
  const canConfirm = hasValidReason && (!isOtherReason || normalizeStaffGoalText(modal.note))
  const minuteLabel = event.minute === null || event.minute === undefined ? 'Not recorded' : `${event.minute}'`

  return (
    <div
      className="fixed inset-x-0 top-[var(--fixture-modal-viewport-top)] z-[80] box-border flex h-[var(--fixture-modal-viewport-height)] items-stretch justify-center overflow-hidden bg-[#101828]/55 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:inset-0 sm:h-auto sm:items-center sm:px-4 sm:py-6"
      style={viewportStyle}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="undo-event-title"
        className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-lg border border-[#d7e5dc] bg-white shadow-xl sm:max-h-[92vh]"
      >
        <div className="shrink-0 border-b border-[#d7e5dc] bg-[#f7faf8] px-4 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className={eyebrowClass}>Match Timeline</p>
              <h3 id="undo-event-title" className="mt-2 text-2xl font-black tracking-tight text-[#101828]">Undo event</h3>
              <p className="mt-1 text-sm font-semibold leading-6 text-[#4b5f55]">{getMatchDayDisplayName(match)}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              title="Close"
              aria-label="Close"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#d7e5dc] bg-white text-lg font-black text-[#101828] transition hover:border-[#0f9f6e] hover:bg-[#ecfdf5] disabled:cursor-not-allowed disabled:opacity-60"
            >
              X
            </button>
          </div>
        </div>

        <form className="flex min-h-0 flex-1 flex-col overflow-hidden" onSubmit={onSubmit}>
          <div className={`${isKeyboardOpen ? 'scroll-pb-8' : 'scroll-pb-32'} min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6`}>
            <dl className="grid gap-2 sm:grid-cols-2">
              <DetailItem label="Event type" value={getMatchEventTypeLabel(event, match)} />
              <DetailItem label="Player or team" value={getMatchEventUndoSubject(event, match)} />
              <DetailItem label="Minute" value={minuteLabel} />
              <DetailItem
                label="Score impact"
                value={event.eventType === 'goal' ? 'Recalculate from non-voided goals' : 'No score change'}
              />
            </dl>

            <label className="mt-4 block">
              <span className={smallLabelClass}>Reason for undo</span>
              <select
                value={modal.reasonCode}
                onChange={(changeEvent) => onUpdate({ reasonCode: changeEvent.target.value })}
                className={compactInputClass}
                required
              >
                <option value="">Choose a reason</option>
                {reasonOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>

            <label className="mt-4 block">
              <span className={smallLabelClass}>{isOtherReason ? 'Short note required' : 'Short note optional'}</span>
              <textarea
                value={modal.note}
                onChange={(changeEvent) => onUpdate({ note: changeEvent.target.value })}
                maxLength={MATCH_DAY_UNDO_NOTE_MAX_LENGTH}
                required={isOtherReason}
                rows={4}
                className={`${compactInputClass} min-h-24`}
              />
            </label>

            {errorMessage ? (
              <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
                {errorMessage}
              </div>
            ) : null}
          </div>

          <div className="shrink-0 border-t border-[#d7e5dc] bg-[#f7faf8] px-4 py-3 sm:px-6">
            <div className="grid gap-2 sm:grid-cols-[auto_auto] sm:justify-end">
              <button type="button" onClick={onClose} disabled={isBusy} className={secondaryButtonClass}>Cancel</button>
              <button
                type="submit"
                disabled={isBusy || !canConfirm}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#fecaca] bg-[#fef2f2] px-5 py-3 text-sm font-black text-[#991b1b] transition hover:border-[#991b1b] hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isBusy ? 'Voiding...' : 'Void event'}
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  )
}

function SubstitutionCorrectionModal({ correction, event, isBusy, players, onClose, onSubmit, onUpdate }) {
  const { viewportStyle } = useFixtureModalViewportStyle()
  const details = correction.details
  const isClub = event.teamSide === 'club'
  const pickPlayer = (prefix, id) => {
    const player = players.find(candidate => String(candidate.id) === String(id))
    onUpdate({ [`${prefix}PlayerId`]: player?.id || '', [`${prefix}Name`]: player?.playerName || '', [`${prefix}ShirtNumber`]: player?.shirtNumber || '' })
  }
  return <div className="fixed inset-x-0 top-[var(--fixture-modal-viewport-top)] z-50 box-border flex h-[var(--fixture-modal-viewport-height)] items-stretch justify-center overflow-hidden bg-[#101828]/55 p-3 sm:inset-0 sm:h-auto sm:items-center sm:p-6" style={viewportStyle}>
    <section role="dialog" aria-modal="true" aria-labelledby="substitution-correction-title" className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-lg border border-[#d7e5dc] bg-white shadow-xl sm:max-h-[92vh]">
      <div className="flex items-center justify-between gap-3 border-b border-[#d7e5dc] p-4">
        <h2 id="substitution-correction-title" className="text-lg font-black text-[#101828]">Edit substitution</h2>
        <button type="button" disabled={isBusy} className={secondaryButtonClass} onClick={onClose}>Close</button>
      </div>
      <form onSubmit={onSubmit} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {['scorer', 'assist'].map((prefix, index) => <div key={prefix} className="space-y-2">
          {isClub ? <label className="block"><span className={smallLabelClass}>{index === 0 ? 'Player off' : 'Player on'}</span>
            <select aria-label={index === 0 ? 'Player off' : 'Player on'} className={compactInputClass} disabled={isBusy} value={details[`${prefix}PlayerId`]} onChange={change => pickPlayer(prefix, change.target.value)}>
              <option value="">Choose player</option>
              {players.map(player => <option key={player.id} value={player.id}>{player.playerName}{player.shirtNumber ? ` #${player.shirtNumber}` : ''}</option>)}
            </select>
          </label> : null}
          <label className="block"><span className={smallLabelClass}>{index === 0 ? 'Player off name' : 'Player on name'}</span>
            <input className={compactInputClass} disabled={isBusy} required={isClub} maxLength={120} value={details[`${prefix}Name`]} onChange={change => onUpdate({ [`${prefix}Name`]: change.target.value, [`${prefix}PlayerId`]: '' })} />
          </label>
          <label className="block"><span className={smallLabelClass}>{index === 0 ? 'Player off shirt' : 'Player on shirt'}</span>
            <input className={compactInputClass} disabled={isBusy} maxLength={8} value={details[`${prefix}ShirtNumber`]} onChange={change => onUpdate({ [`${prefix}ShirtNumber`]: change.target.value, [`${prefix}PlayerId`]: '' })} />
          </label>
        </div>)}
        <div className="grid grid-cols-2 gap-3">
          <label><span className={smallLabelClass}>Minute</span><input className={compactInputClass} required min={0} max={999} type="number" disabled={isBusy} value={details.minute} onChange={change => onUpdate({ minute: change.target.value })} /></label>
          <label><span className={smallLabelClass}>Added minutes</span><input className={compactInputClass} min={0} max={30} type="number" disabled={isBusy} value={details.stoppageMinute} onChange={change => onUpdate({ stoppageMinute: change.target.value })} /></label>
        </div>
        <label className="block"><span className={smallLabelClass}>Notes</span><textarea className={compactInputClass} disabled={isBusy} maxLength={500} value={details.notes} onChange={change => onUpdate({ notes: change.target.value })} /></label>
        <label className="block"><span className={smallLabelClass}>Correction reason</span><textarea className={compactInputClass} disabled={isBusy} required maxLength={500} value={details.reason} onChange={change => onUpdate({ reason: change.target.value })} /></label>
        {correction.error ? <p role="alert" className="text-sm font-semibold text-red-700">{correction.error}</p> : null}
        <button type="submit" disabled={isBusy} className={primaryButtonClass}>{isBusy ? 'Saving...' : 'Save substitution correction'}</button>
      </form>
    </section>
  </div>
}

function GoalCorrectionModal({
  errorMessage,
  isBusy,
  match,
  modal,
  onClose,
  onSubmit,
  onUpdate,
  players,
}) {
  const { viewportStyle, isKeyboardOpen } = useFixtureModalViewportStyle()
  const goal = modal.goal || EMPTY_GOAL_FORM
  const isOpponentGoal = goal.teamSide === 'opponent'
  const updateGoal = (updates) => onUpdate({ goal: updates })
  const pickPlayer = (fieldPrefix, playerId) => {
    const player = players.find((candidate) => String(candidate.id) === String(playerId))

    if (!player) {
      return
    }

    updateGoal({
      [`${fieldPrefix}Name`]: player.playerName,
      [`${fieldPrefix}ShirtNumber`]: player.shirtNumber || '',
    })
  }

  return (
    <div
      className="fixed inset-x-0 top-[var(--fixture-modal-viewport-top)] z-50 box-border flex h-[var(--fixture-modal-viewport-height)] items-stretch justify-center overflow-hidden bg-[#101828]/55 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:inset-0 sm:h-auto sm:items-center sm:px-4 sm:py-6"
      style={viewportStyle}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="goal-correction-title"
        className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#d7e5dc] bg-white shadow-xl sm:max-h-[92vh]"
      >
        <div className="shrink-0 border-b border-[#d7e5dc] bg-[#f7faf8] px-4 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className={eyebrowClass}>Match Timeline</p>
              <h3 id="goal-correction-title" className="mt-2 text-2xl font-black tracking-tight text-[#101828]">Edit goal</h3>
              <p className="mt-1 text-sm font-semibold leading-6 text-[#4b5f55]">
                {getMatchDayDisplayName(match)}
              </p>
            </div>
            <button type="button" onClick={onClose} disabled={isBusy} className={secondaryButtonClass}>
              Close
            </button>
          </div>
        </div>

        <form className="flex min-h-0 flex-1 flex-col overflow-hidden" onSubmit={onSubmit}>
          <div className={`${isKeyboardOpen ? 'scroll-pb-8' : 'scroll-pb-32'} min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6`}>
            <div className="grid gap-3 md:grid-cols-3">
              <label className="block md:col-span-3">
                <span className={smallLabelClass}>Goal side</span>
                <select value={goal.teamSide} onChange={(event) => updateGoal(getGoalSideFormReset(event.target.value))} className={compactInputClass}>
                  <option value="club">Our team</option>
                  <option value="opponent">Opponent</option>
                </select>
              </label>
              {!isOpponentGoal ? (
                <label className="block">
                  <span className={smallLabelClass}>Scorer player</span>
                  <select value="" onChange={(event) => pickPlayer('scorer', event.target.value)} className={compactInputClass}>
                    <option value="">Choose player</option>
                    {players.map((player) => (
                      <option key={player.id} value={player.id}>
                        {player.playerName}{player.shirtNumber ? ` #${player.shirtNumber}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label className="block">
                <span className={smallLabelClass}>{isOpponentGoal ? 'Opponent scorer name optional' : 'Scorer name'}</span>
                <input value={goal.scorerName} onChange={(event) => updateGoal({ scorerName: event.target.value })} className={compactInputClass} />
              </label>
              <label className="block">
                <span className={smallLabelClass}>{isOpponentGoal ? 'Opponent scorer shirt optional' : 'Scorer shirt'}</span>
                <input value={goal.scorerShirtNumber} onChange={(event) => updateGoal({ scorerShirtNumber: event.target.value })} className={compactInputClass} />
              </label>
              {!isOpponentGoal ? (
                <>
                  <label className="block">
                    <span className={smallLabelClass}>Assist player</span>
                    <select value="" onChange={(event) => pickPlayer('assist', event.target.value)} className={compactInputClass}>
                      <option value="">Choose player</option>
                      {players.map((player) => (
                        <option key={player.id} value={player.id}>
                          {player.playerName}{player.shirtNumber ? ` #${player.shirtNumber}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className={smallLabelClass}>Assist name</span>
                    <input value={goal.assistName} onChange={(event) => updateGoal({ assistName: event.target.value })} className={compactInputClass} />
                  </label>
                  <label className="block">
                    <span className={smallLabelClass}>Assist shirt</span>
                    <input value={goal.assistShirtNumber} onChange={(event) => updateGoal({ assistShirtNumber: event.target.value })} className={compactInputClass} />
                  </label>
                </>
              ) : null}
              <label className="block">
                <span className={smallLabelClass}>Minute</span>
                <input type="number" min="0" max="130" value={goal.minute} onChange={(event) => updateGoal({ minute: event.target.value })} placeholder="Auto from clock" className={compactInputClass} />
              </label>
              <label className="block md:col-span-2">
                <span className={smallLabelClass}>Note</span>
                <textarea value={goal.notes} onChange={(event) => updateGoal({ notes: event.target.value })} className={`${compactInputClass} min-h-24`} />
              </label>
              <label className="block md:col-span-3">
                <span className={smallLabelClass}>Correction reason</span>
                <textarea value={modal.reason} onChange={(event) => onUpdate({ reason: event.target.value })} className={`${compactInputClass} min-h-24`} />
              </label>
            </div>
            {errorMessage ? (
              <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
                {errorMessage}
              </div>
            ) : null}
          </div>
          <div className="shrink-0 border-t border-[#d7e5dc] bg-[#f7faf8] px-4 py-3 sm:px-6">
            <div className="grid gap-2 sm:grid-cols-[auto_auto] sm:justify-end">
              <button type="button" onClick={onClose} disabled={isBusy} className={secondaryButtonClass}>Cancel</button>
              <button type="submit" disabled={isBusy} className={primaryButtonClass}>{isBusy ? 'Saving...' : 'Save correction'}</button>
            </div>
          </div>
        </form>
      </section>
    </div>
  )
}

function LiveMatchEntryModal({
  errorMessage,
  goalForm,
  isBusy,
  match,
  matchEventForm,
  mode,
  onAddGoal,
  onAddMatchEvent,
  onClose,
  onGoalFormChange,
  onMatchEventFormChange,
  onMatchEventPlayerPick,
  onPlayerPick,
  players,
}) {
  const { viewportStyle, isKeyboardOpen } = useFixtureModalViewportStyle()
  const goalPreview = buildStaffGoalPreview(match, goalForm)
  const isGoalMode = mode === 'goal'
  const isOpponentGoal = goalForm.teamSide === 'opponent'
  const isOpponentMatchEvent = matchEventForm.teamSide === 'opponent'
  const isSubstitutionEvent = matchEventForm.eventType === 'substitution'
  const requiresSelectedClubPlayer = !isOpponentMatchEvent && matchEventForm.eventType !== 'water_break' && matchEventForm.participantType === 'player'
  const requiresSelectedClubReplacement = !isOpponentMatchEvent && isSubstitutionEvent && matchEventForm.playerOnParticipantType === 'player'
  const hasRequiredSelectedClubPlayers = !requiresSelectedClubPlayer
    || (Boolean(matchEventForm.playerId) && (!requiresSelectedClubReplacement || Boolean(matchEventForm.playerOnId)))
  const matchEventPlayerLabels = getMatchEventPlayerLabels(matchEventForm.eventType, isOpponentMatchEvent)
  const title = isGoalMode ? 'Add goal' : 'Add match event'

  return (
    <div
      className="fixed inset-x-0 top-[var(--fixture-modal-viewport-top)] z-50 box-border flex h-[var(--fixture-modal-viewport-height)] items-stretch justify-center overflow-hidden bg-[#101828]/55 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:inset-0 sm:h-auto sm:items-center sm:px-4 sm:py-6"
      style={viewportStyle}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="live-entry-title"
        className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#d7e5dc] bg-white shadow-xl sm:max-h-[92vh]"
      >
        <div className="shrink-0 border-b border-[#d7e5dc] bg-[#f7faf8] px-4 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className={eyebrowClass}>Game Mode</p>
              <h3 id="live-entry-title" className="mt-2 text-2xl font-black tracking-tight text-[#101828]">{title}</h3>
              <p className="mt-1 text-sm font-semibold leading-6 text-[#4b5f55]">
                {getMatchDayDisplayName(match)}
              </p>
            </div>
            <button type="button" onClick={onClose} disabled={isBusy} className={secondaryButtonClass}>
              Close
            </button>
          </div>
        </div>

        {isGoalMode ? (
          <form className="flex min-h-0 flex-1 flex-col overflow-hidden" onSubmit={(event) => onAddGoal(event, match)}>
            <div className={`${isKeyboardOpen ? 'scroll-pb-8' : 'scroll-pb-32'} min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6`}>
              <div className="grid gap-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-3 sm:grid-cols-2">
                <div>
                  <p className={smallLabelClass}>Score preview</p>
                  <p className="text-2xl font-black text-[#101828]">{goalPreview.scoreBefore} to {goalPreview.scoreAfter}</p>
                  <p className="mt-1 text-xs font-semibold leading-5 text-[#4b5f55]">
                    {goalPreview.goalSideLabel} goal for {goalPreview.goalSideName}.
                  </p>
                </div>
                <dl className="grid gap-2">
                  <DetailItem label="Minute" value={goalPreview.minutePreview} />
                  <DetailItem label="Scorer" value={goalPreview.scorerPreview} />
                </dl>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-3">
                <label className="block md:col-span-3">
                  <span className={smallLabelClass}>Goal side</span>
                  <select value={goalForm.teamSide} onChange={(event) => onGoalFormChange(match.id, getGoalSideFormReset(event.target.value))} className={compactInputClass}>
                    <option value="club">Our team</option>
                    <option value="opponent">Opponent</option>
                  </select>
                </label>
                {!isOpponentGoal ? (
                  <label className="block">
                    <span className={smallLabelClass}>Scorer type</span>
                    <select value={goalForm.scorerParticipantType || 'player'} onChange={(event) => onGoalFormChange(match.id, { scorerParticipantType: event.target.value, scorerName: '', scorerShirtNumber: '' })} className={compactInputClass}>
                      <option value="player">Player</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                ) : null}
                {!isOpponentGoal && goalForm.scorerParticipantType === 'player' ? (
                  <label className="block">
                    <span className={smallLabelClass}>Scorer player</span>
                    <select value="" onChange={(event) => onPlayerPick(match.id, 'scorer', event.target.value)} className={compactInputClass}>
                      <option value="">Choose player</option>
                      {players.map((player) => (
                        <option key={player.id} value={player.id}>
                          {player.playerName}{player.shirtNumber ? ` #${player.shirtNumber}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <label className="block">
                  <span className={smallLabelClass}>{isOpponentGoal ? 'Opponent scorer name optional' : goalForm.scorerParticipantType === 'coach' ? 'Coach name' : goalForm.scorerParticipantType === 'other' ? 'Other participant name' : 'Scorer name'}</span>
                  <input value={goalForm.scorerName} onChange={(event) => onGoalFormChange(match.id, { scorerName: event.target.value })} className={compactInputClass} />
                </label>
                {(isOpponentGoal || goalForm.scorerParticipantType === 'player') ? <label className="block">
                  <span className={smallLabelClass}>{isOpponentGoal ? 'Opponent scorer shirt optional' : 'Scorer shirt'}</span>
                  <input value={goalForm.scorerShirtNumber} onChange={(event) => onGoalFormChange(match.id, { scorerShirtNumber: event.target.value })} className={compactInputClass} />
                </label> : null}
                {!isOpponentGoal ? (
                  <>
                    <label className="block">
                      <span className={smallLabelClass}>Assist player</span>
                      <select value="" onChange={(event) => onPlayerPick(match.id, 'assist', event.target.value)} className={compactInputClass}>
                        <option value="">Choose player</option>
                        {players.map((player) => (
                          <option key={player.id} value={player.id}>
                            {player.playerName}{player.shirtNumber ? ` #${player.shirtNumber}` : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className={smallLabelClass}>Assist name</span>
                      <input value={goalForm.assistName} onChange={(event) => onGoalFormChange(match.id, { assistName: event.target.value })} className={compactInputClass} />
                    </label>
                    <label className="block">
                      <span className={smallLabelClass}>Assist shirt</span>
                      <input value={goalForm.assistShirtNumber} onChange={(event) => onGoalFormChange(match.id, { assistShirtNumber: event.target.value })} className={compactInputClass} />
                    </label>
                  </>
                ) : null}
                <label className="block">
                  <span className={smallLabelClass}>Minute</span>
                  <input type="number" min="0" max="130" value={goalForm.minute} onChange={(event) => onGoalFormChange(match.id, { minute: event.target.value })} placeholder="Auto from clock" className={compactInputClass} />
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
                <label className="block md:col-span-2">
                  <span className={smallLabelClass}>Note</span>
                  <textarea value={goalForm.notes} onChange={(event) => onGoalFormChange(match.id, { notes: event.target.value })} className={`${compactInputClass} min-h-24`} />
                </label>
              </div>
              {errorMessage ? (
                <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
                  {errorMessage}
                </div>
              ) : null}
            </div>
            <div className="shrink-0 border-t border-[#d7e5dc] bg-[#f7faf8] px-4 py-3 sm:px-6">
              <div className="grid gap-2 sm:grid-cols-[auto_auto] sm:justify-end">
                <button type="button" onClick={onClose} disabled={isBusy} className={secondaryButtonClass}>Cancel</button>
                <button type="submit" disabled={isBusy} className={primaryButtonClass}>{isBusy ? 'Saving...' : 'Save goal'}</button>
              </div>
            </div>
          </form>
        ) : (
          <form className="flex min-h-0 flex-1 flex-col overflow-hidden" onSubmit={(event) => onAddMatchEvent(event, match)}>
            <div className={`${isKeyboardOpen ? 'scroll-pb-8' : 'scroll-pb-32'} min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6`}>
              {isOpponentMatchEvent ? (
                <p className="rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-2 text-xs font-bold leading-5 text-[#4b5f55]">
                  Opponent player details can stay blank. The timeline will use {getOpponentMatchName(match)} when a name is not available.
                </p>
              ) : null}
              <div className="mt-4 grid gap-3 md:grid-cols-3">
                <label className="block">
                  <span className={smallLabelClass}>Event type</span>
                  <select value={matchEventForm.eventType} onChange={(event) => onMatchEventFormChange(match.id, { eventType: event.target.value, participantType: 'player', playerId: '', playerName: '', playerShirtNumber: '', playerOnParticipantType: 'player', playerOnId: '', playerOnName: '', playerOnShirtNumber: '' })} className={compactInputClass}>
                    {MATCH_EVENT_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className={smallLabelClass}>Team</span>
                  <select value={matchEventForm.teamSide} onChange={(event) => onMatchEventFormChange(match.id, getMatchEventTeamSideFormReset(event.target.value))} className={compactInputClass}>
                    <option value="club">Our team</option>
                    <option value="opponent">Opponent</option>
                  </select>
                </label>
                {!isOpponentMatchEvent && matchEventForm.eventType !== 'water_break' ? <label className="block">
                  <span className={smallLabelClass}>{isSubstitutionEvent ? 'Participant off type' : 'Participant type'}</span>
                  <select value={matchEventForm.participantType || 'player'} onChange={(event) => onMatchEventFormChange(match.id, { participantType: event.target.value, playerId: '', playerName: '', playerShirtNumber: '' })} className={compactInputClass}>
                    <option value="player">Player</option>
                    {isSubstitutionEvent ? null : <option value="coach">Coach</option>}
                    <option value="other">Other</option>
                  </select>
                </label> : null}
                {matchEventPlayerLabels.playerSelect && matchEventForm.participantType === 'player' ? (
                  <label className="block">
                    <span className={smallLabelClass}>{matchEventPlayerLabels.playerSelect}</span>
                    <select required={requiresSelectedClubPlayer} value={matchEventForm.playerId} onChange={(event) => onMatchEventPlayerPick(match.id, 'player', event.target.value)} className={compactInputClass}>
                      <option value="">Choose player</option>
                      {players.map((player) => (
                        <option key={player.id} value={player.id} disabled={isSubstitutionEvent && String(player.id) === String(matchEventForm.playerOnId)}>
                          {player.playerName}{player.shirtNumber ? ` #${player.shirtNumber}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {!requiresSelectedClubPlayer && matchEventPlayerLabels.playerName ? <label className="block">
                  <span className={smallLabelClass}>{matchEventForm.participantType === 'coach' ? 'Coach name' : matchEventForm.participantType === 'other' ? 'Other participant name' : matchEventPlayerLabels.playerName}</span>
                  <input value={matchEventForm.playerName} onChange={(event) => onMatchEventFormChange(match.id, { playerId: '', playerName: event.target.value })} className={compactInputClass} />
                </label> : null}
                {!requiresSelectedClubPlayer && matchEventForm.participantType === 'player' && matchEventPlayerLabels.playerShirt ? <label className="block">
                  <span className={smallLabelClass}>{matchEventPlayerLabels.playerShirt}</span>
                  <input value={matchEventForm.playerShirtNumber} onChange={(event) => onMatchEventFormChange(match.id, { playerShirtNumber: event.target.value })} className={compactInputClass} />
                </label> : null}
                {!isOpponentMatchEvent && isSubstitutionEvent ? <label className="block">
                  <span className={smallLabelClass}>Participant on type</span>
                  <select value={matchEventForm.playerOnParticipantType || 'player'} onChange={(event) => onMatchEventFormChange(match.id, { playerOnParticipantType: event.target.value, playerOnId: '', playerOnName: '', playerOnShirtNumber: '' })} className={compactInputClass}>
                    <option value="player">Player</option>
                    <option value="other">Other</option>
                  </select>
                </label> : null}
                {matchEventPlayerLabels.playerOnSelect && matchEventForm.playerOnParticipantType === 'player' ? (
                  <label className="block">
                    <span className={smallLabelClass}>{matchEventPlayerLabels.playerOnSelect}</span>
                    <select required={requiresSelectedClubPlayer} value={matchEventForm.playerOnId} onChange={(event) => onMatchEventPlayerPick(match.id, 'playerOn', event.target.value)} className={compactInputClass}>
                      <option value="">Choose player</option>
                      {players.map((player) => (
                        <option key={player.id} value={player.id} disabled={String(player.id) === String(matchEventForm.playerId)}>
                          {player.playerName}{player.shirtNumber ? ` #${player.shirtNumber}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {!requiresSelectedClubReplacement && matchEventPlayerLabels.playerOnName ? (
                  <label className="block">
                    <span className={smallLabelClass}>{matchEventForm.playerOnParticipantType === 'other' ? 'Other participant on name' : matchEventPlayerLabels.playerOnName}</span>
                    <input value={matchEventForm.playerOnName} onChange={(event) => onMatchEventFormChange(match.id, { playerOnId: '', playerOnName: event.target.value })} className={compactInputClass} />
                  </label>
                ) : null}
                {!requiresSelectedClubReplacement && matchEventForm.playerOnParticipantType === 'player' && matchEventPlayerLabels.playerOnShirt ? (
                  <label className="block">
                    <span className={smallLabelClass}>{matchEventPlayerLabels.playerOnShirt}</span>
                    <input value={matchEventForm.playerOnShirtNumber} onChange={(event) => onMatchEventFormChange(match.id, { playerOnShirtNumber: event.target.value })} className={compactInputClass} />
                  </label>
                ) : null}
                <label className="block">
                  <span className={smallLabelClass}>Minute</span>
                  <input type="number" min="0" max="130" value={matchEventForm.minute} onChange={(event) => onMatchEventFormChange(match.id, { minute: event.target.value })} placeholder="Auto from clock" className={compactInputClass} />
                </label>
                <label className="block md:col-span-3">
                  <span className={smallLabelClass}>{matchEventPlayerLabels.notes}</span>
                  <textarea value={matchEventForm.notes} onChange={(event) => onMatchEventFormChange(match.id, { notes: event.target.value })} className={`${compactInputClass} min-h-24`} />
                </label>
              </div>
              {requiresSelectedClubPlayer && players.length === 0 ? (
                <div role="alert" className="mt-4 rounded-lg border border-[#fedf89] bg-[#fffaeb] px-4 py-3 text-sm font-bold text-[#92400e]">
                  Select the participating Match squad before recording an own-team card or substitution.
                </div>
              ) : null}
              {errorMessage ? (
                <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
                  {errorMessage}
                </div>
              ) : null}
            </div>
            <div className="shrink-0 border-t border-[#d7e5dc] bg-[#f7faf8] px-4 py-3 sm:px-6">
              <div className="grid gap-2 sm:grid-cols-[auto_auto] sm:justify-end">
                <button type="button" onClick={onClose} disabled={isBusy} className={secondaryButtonClass}>Cancel</button>
                <button type="submit" disabled={isBusy || !hasRequiredSelectedClubPlayers} className={primaryButtonClass}>{isBusy ? 'Saving...' : 'Save event'}</button>
              </div>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}

function getMatchEventSortMinute(event) {
  const minute = Number(event.minute)
  return Number.isFinite(minute) ? minute : -1
}

function getMatchEventSortTime(event) {
  const time = new Date(event.correctedAt || event.voidedAt || event.createdAt || 0).getTime()
  return Number.isFinite(time) ? time : 0
}

function getOrderedMatchTimelineEvents(events) {
  return (Array.isArray(events) ? events : [])
    .slice()
    .sort((left, right) => {
      const timeDifference = getMatchEventSortTime(right) - getMatchEventSortTime(left)

      if (timeDifference !== 0) {
        return timeDifference
      }

      const minuteDifference = getMatchEventSortMinute(right) - getMatchEventSortMinute(left)

      if (minuteDifference !== 0) {
        return minuteDifference
      }

      return String(right.id || '').localeCompare(String(left.id || ''))
    })
}

function MatchTimelinePanel({ events, isReadOnly = false, match, allowSubstitutionCorrection = false, onCorrectGoal, onUndoEvent }) {
  const [isExpanded, setIsExpanded] = useState(false)
  const timelineEvents = getOrderedMatchTimelineEvents(events)
  const hasTimelineOverflow = timelineEvents.length > 3
  const visibleTimelineEvents = isExpanded ? timelineEvents : timelineEvents.slice(0, 3)

  return (
    <section className={panelClass}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h5 className="text-sm font-black text-[#101828]">Match Timeline</h5>
          <p className="mt-1 text-xs font-semibold text-[#4b5f55]">
            {timelineEvents.length} recorded match {timelineEvents.length === 1 ? 'event' : 'events'}
          </p>
        </div>
        {isReadOnly ? (
          <span className="inline-flex w-fit rounded-lg border border-[#d7e5dc] bg-white px-3 py-1 text-xs font-black text-[#101828]">
            Read-only
          </span>
        ) : (
          <span className="inline-flex w-fit rounded-lg border border-[#d7e5dc] bg-white px-3 py-1 text-xs font-black text-[#101828]">
            Coach view
          </span>
        )}
      </div>

      {timelineEvents.length === 0 ? (
        <div className="mt-3 rounded-lg border border-[#d7e5dc] bg-white px-4 py-5">
          <p className="text-sm font-black text-[#101828]">No match events yet.</p>
          <p className="mt-2 text-sm font-semibold leading-6 text-[#4b5f55]">
            Goals, cards and match actions will appear here once recorded.
          </p>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {visibleTimelineEvents.map((event, eventIndex) => {
            const detailItems = getMatchEventDetailItems(event)
            const badge = getMatchEventBadge(event)
            const canCorrectGoal = event.eventType === 'goal' && event.eventStatus !== 'voided'
            const canCorrectSubstitution = allowSubstitutionCorrection && event.eventType === 'substitution'
              && event.eventStatus !== 'voided' && match.concludedAt
            const canCorrectEvent = !isReadOnly && (canCorrectGoal || canCorrectSubstitution)
            const canUndoEvent = !isReadOnly && isMatchDayEventUndoSupported(event)
            const isLatestEvent = eventIndex === 0

            return (
              <div key={event.id} className="rounded-lg border border-[#d7e5dc] bg-white px-4 py-3 shadow-sm shadow-[#047857]/10">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex min-w-0 items-center gap-2 text-sm font-black text-[#101828]">
                      {badge ? (
                        <span
                          className={`inline-flex h-5 min-w-4 shrink-0 items-center justify-center rounded-sm border px-1 text-[10px] font-black leading-none ${badge.className}`}
                          title={badge.label}
                          aria-label={badge.label}
                        >
                          {badge.text}
                        </span>
                      ) : null}
                      <span className="min-w-0 truncate">{getMatchEventTypeLabel(event, match)}</span>
                    </p>
                    <p className="mt-1 text-xs font-semibold text-[#4b5f55]">Score after event: {getMatchEventScoreLabel(event)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    {isLatestEvent ? (
                      <span className="inline-flex w-fit rounded-lg border border-[#bbf7d0] bg-[#ecfdf5] px-3 py-1 text-xs font-black text-[#047857]">
                        Latest event
                      </span>
                    ) : null}
                    <span className={`inline-flex w-fit rounded-lg border px-3 py-1 text-xs font-black ${getMatchEventToneClass(event)}`}>
                      {event.eventStatus === 'voided'
                        ? 'Voided'
                        : event.eventType === 'goal' && event.teamSide === 'opponent'
                          ? getOpponentMatchName(match)
                          : event.eventType === 'goal'
                            ? 'Our team'
                            : getMatchEventTypeLabel(event, match)}
                    </span>
                    {canCorrectEvent ? (
                      <button
                        type="button"
                        onClick={() => onCorrectGoal(match, event)}
                        className="inline-flex min-h-8 items-center justify-center rounded-lg border border-[#d7e5dc] bg-white px-3 py-1 text-xs font-black text-[#101828] transition hover:border-[#0f9f6e] hover:bg-[#ecfdf5]"
                      >
                        {isLatestEvent ? 'Correct' : 'Edit'}
                      </button>
                    ) : null}
                    {canUndoEvent ? (
                      <button
                        type="button"
                        onClick={() => onUndoEvent(match, event)}
                        className="inline-flex min-h-8 items-center justify-center rounded-lg border border-[#fecaca] bg-white px-3 py-1 text-xs font-black text-[#991b1b] transition hover:bg-[#fef2f2]"
                      >
                        Undo event
                      </button>
                    ) : null}
                  </div>
                </div>
                {detailItems.length > 0 ? (
                  <dl className="mt-3 grid gap-2 sm:grid-cols-2">
                    {detailItems.map((item) => (
                      <div key={`${event.id}-${item.label}`} className="rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-2">
                        <dt className="text-[11px] font-black uppercase tracking-[0.12em] text-[#047857]">{item.label}</dt>
                        <dd className="mt-1 text-xs font-semibold leading-5 text-[#4b5f55]">{item.value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </div>
            )
          })}
          {hasTimelineOverflow ? (
            <button
              type="button"
              onClick={() => setIsExpanded((currentValue) => !currentValue)}
              className={`${secondaryButtonClass} w-full`}
            >
              {isExpanded ? 'Show less' : `Show all ${timelineEvents.length} events`}
            </button>
          ) : null}
        </div>
      )}
    </section>
  )
}

function MatchDayReadinessPanel({ match }) {
  const readiness = getMatchDayReadinessSummary(match)

  return (
    <section className={panelClass}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h5 className="text-sm font-black text-[#101828]">Match readiness</h5>
        <span className={`inline-flex w-fit rounded-lg border px-3 py-1 text-xs font-black ${
          readiness.tone === 'success'
            ? 'border-[#bbf7d0] bg-[#ecfdf5] text-[#047857]'
            : 'border-[#fed7aa] bg-[#fff7ed] text-[#92400e]'
        }`}
        >
          {readiness.status}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-5">
        {readiness.items.map((item) => (
          <ReadinessItem key={item.label} item={item} />
        ))}
      </div>
    </section>
  )
}

function TransportRiskPanel({ rows, summary }) {
  return (
    <section className={panelClass}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h5 className="text-sm font-black text-[#101828]">Transport risk</h5>
          <p className="mt-1 text-xs font-semibold leading-5 text-[#4b5f55]">
            Derived from availability responses and structured transport replies. Coaches coordinate manually.
          </p>
        </div>
        <span className={`inline-flex w-fit rounded-lg border px-3 py-1 text-xs font-black ${
          summary.needsFollowUp > 0
            ? 'border-[#fed7aa] bg-[#fff7ed] text-[#92400e]'
            : 'border-[#bbf7d0] bg-[#ecfdf5] text-[#047857]'
        }`}
        >
          {summary.needsFollowUp > 0 ? 'Needs Coach follow-up' : 'No risk detected'}
        </span>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-7">
        <AvailabilityCount label="Follow-up" value={summary.needsFollowUp} />
        <AvailabilityCount label="No response" value={summary.noResponse} />
        <AvailabilityCount label="Maybe" value={summary.maybe} />
        <AvailabilityCount label="Unavailable" value={summary.unavailable} />
        <AvailabilityCount label="Conflicts" value={summary.conflicts} />
        <AvailabilityCount label="Needs lift" value={summary.needsLift} />
        <AvailabilityCount label="Lift offers" value={summary.liftOffers} />
      </div>
      <p className="mt-2 text-xs font-semibold text-[#4b5f55]">
        Seats offered: {summary.seatsOffered}
      </p>

      {rows.length > 0 ? (
        <div className="mt-3 grid gap-2 lg:grid-cols-2">
          {rows.map((row) => (
            <article key={row.id || row.playerKey || row.playerName} className="rounded-lg border border-[#fed7aa] bg-[#fff7ed] p-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-black text-[#101828]">{row.playerName}</p>
                  <p className="mt-1 text-xs font-semibold leading-5 text-[#4b5f55]">
                    Coach transport follow-up signal.
                  </p>
                </div>
                <span className="inline-flex w-fit rounded-lg border border-[#fed7aa] bg-white px-3 py-1 text-xs font-black text-[#92400e]">
                  {getAvailabilityStatusLabel(row.status)}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {row.reasons.map((reason) => (
                  <span key={reason.key} title={reason.detail} className="inline-flex w-fit rounded-lg border border-[#fed7aa] bg-white px-3 py-1 text-xs font-black text-[#92400e]">
                    {reason.label}
                  </span>
                ))}
              </div>
              {hasTransportResponse(row) ? (
                <p className="mt-3 text-xs font-semibold leading-5 text-[#4b5f55]">
                  Transport response recorded {formatResponseDateTime(row.transportRespondedAt)}.
                </p>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-3 rounded-lg border border-[#d7e5dc] bg-white px-4 py-5">
          <p className="text-sm font-black text-[#101828]">No transport risk detected from availability responses.</p>
          <p className="mt-2 text-sm font-semibold leading-6 text-[#4b5f55]">
            Coaches should still use normal safeguarding checks before match day.
          </p>
        </div>
      )}
    </section>
  )
}

function getTransportCapacityLabel(seatBalance) {
  if (seatBalance < 0) {
    return 'Potential shortfall'
  }

  if (seatBalance > 0) {
    return 'Potential surplus'
  }

  return 'Capacity balanced'
}

function TransportCoordinationPanel({ summary }) {
  const capacityLabel = getTransportCapacityLabel(summary.seatBalance)

  return (
    <section className={panelClass}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h5 className="text-sm font-black text-[#101828]">Transport coordination</h5>
            <span className="inline-flex w-fit rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-1 text-xs font-black text-[#4b5f55]">
              Coach-only
            </span>
          </div>
          <p className="mt-1 text-xs font-semibold leading-5 text-[#4b5f55]">
            Manual coordination only. No matching has been created.
          </p>
        </div>
        <span className={`inline-flex w-fit rounded-lg border px-3 py-1 text-xs font-black ${
          summary.seatBalance < 0
            ? 'border-[#fed7aa] bg-[#fff7ed] text-[#92400e]'
            : 'border-[#bbf7d0] bg-[#ecfdf5] text-[#047857]'
        }`}
        >
          {capacityLabel}
        </span>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <AvailabilityCount label="Lift needs" value={summary.liftNeeds} />
        <AvailabilityCount label="Seats offered" value={summary.seatsOffered} />
        <AvailabilityCount label="Balance" value={summary.seatBalance} />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        {summary.groups.map((group) => (
          <TransportCoordinationGroup key={group.label} group={group} />
        ))}
      </div>

      <div className="mt-3 rounded-lg border border-[#d7e5dc] bg-white p-3">
        <p className="text-xs font-black uppercase tracking-[0.14em] text-[#4b5f55]">Coach chase list</p>
        {summary.chaseList.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {summary.chaseList.map((row) => (
              <span key={row.id || row.playerName} className="inline-flex w-fit rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-1 text-xs font-black text-[#101828]">
                {row.playerName}
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm font-semibold leading-6 text-[#4b5f55]">
            No transport or availability chase items from current responses.
          </p>
        )}
      </div>
    </section>
  )
}

function TransportCoordinationGroup({ group }) {
  return (
    <article className="rounded-lg border border-[#d7e5dc] bg-white p-3 shadow-sm shadow-[#047857]/10">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-black text-[#101828]">{group.label}</p>
        <span className="inline-flex w-fit rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-1 text-xs font-black text-[#4b5f55]">
          {group.count}
        </span>
      </div>
      {group.rows.length > 0 ? (
        <div className="mt-2 space-y-2">
          {group.rows.map((row) => (
            <div key={row.id || row.playerName} className="rounded-lg border border-[#e8f1ec] bg-[#f7faf8] px-3 py-2">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs font-black text-[#101828]">{row.playerName}</p>
                <span className="text-xs font-black text-[#4b5f55]">{getAvailabilityStatusLabel(row.status)}</span>
              </div>
              {row.transportCanOfferLift ? (
                <p className="mt-1 text-xs font-semibold text-[#4b5f55]">
                  Seats offered: {row.transportSeatsOffered}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-sm font-semibold leading-6 text-[#4b5f55]">No players in this group.</p>
      )}
    </article>
  )
}

function ReadinessItem({ item }) {
  const toneClass = item.tone === 'success'
    ? 'border-[#bbf7d0] bg-white text-[#047857]'
    : item.tone === 'warning'
      ? 'border-[#fed7aa] bg-white text-[#92400e]'
      : 'border-[#d7e5dc] bg-white text-[#4b5f55]'

  return (
    <article className="rounded-lg border border-[#d7e5dc] bg-white px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-black uppercase tracking-[0.12em] text-[#047857]">{item.label}</p>
        <span className={`inline-flex w-fit rounded-lg border px-2 py-1 text-[11px] font-black ${toneClass}`}>
          {item.status}
        </span>
      </div>
      <p className="mt-2 text-xs font-semibold leading-5 text-[#4b5f55]">{item.detail}</p>
    </article>
  )
}

function MatchDayEventLogPanel({ entries }) {
  const [selectedFilterKey, setSelectedFilterKey] = useState('all')
  const eventEntries = Array.isArray(entries) ? entries : []
  const filters = EVENT_LOG_FILTERS.map((filter) => ({
    ...filter,
    count: filter.key === 'all'
      ? eventEntries.length
      : eventEntries.filter((entry) => getEventLogFilterKey(entry) === filter.key).length,
  }))
  const activeFilter = filters.find((filter) => filter.key === selectedFilterKey) || filters[0]
  const filteredEntries = activeFilter.key === 'all'
    ? eventEntries
    : eventEntries.filter((entry) => getEventLogFilterKey(entry) === activeFilter.key)
  const recentEntries = filteredEntries.slice(0, 8)
  const emptyFilterLabel = activeFilter.label.toLowerCase()

  return (
    <section className={panelClass}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h5 className="text-sm font-black text-[#101828]">Event Log</h5>
          <p className="mt-1 text-xs font-semibold text-[#4b5f55]">
            {activeFilter.key === 'all'
              ? `${eventEntries.length} recent entries`
              : `${recentEntries.length} of ${eventEntries.length} recent entries`}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2" aria-label="Event log filters">
        {filters.map((filter) => {
          const isActive = filter.key === activeFilter.key

          return (
            <button
              key={filter.key}
              type="button"
              aria-pressed={isActive}
              onClick={() => setSelectedFilterKey(filter.key)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-black transition ${
                isActive
                  ? 'border-[#047857] bg-[#ecfdf5] text-[#047857]'
                  : 'border-[#d7e5dc] bg-white text-[#101828] hover:border-[#9ac7b4] hover:bg-[#f7faf8]'
              }`}
            >
              <span>{filter.label}</span>
              <span className="rounded-md bg-[#f7faf8] px-1.5 py-0.5 text-[11px] text-[#4b5f55]">{filter.count}</span>
            </button>
          )
        })}
      </div>

      {eventEntries.length === 0 ? (
        <div className="mt-3 rounded-lg border border-[#d7e5dc] bg-white px-4 py-5">
          <p className="text-sm font-black text-[#101828]">No event log entries yet.</p>
          <p className="mt-2 text-sm font-semibold leading-6 text-[#4b5f55]">New Match Day changes will appear here.</p>
        </div>
      ) : recentEntries.length > 0 ? (
        <div className="mt-3 space-y-2">
          {recentEntries.map((entry) => {
            const detail = getEventLogDetail(entry)

            return (
              <div key={entry.id} className="rounded-lg border border-[#d7e5dc] bg-white px-4 py-3 shadow-sm shadow-[#047857]/10">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-black text-[#101828]">{entry.eventLabel || 'Match Day update'}</p>
                    <p className="mt-1 text-xs font-semibold text-[#4b5f55]">
                      {getEventLogActorLabel(entry)} at {formatEventLogTimestamp(entry.createdAt)}
                    </p>
                  </div>
                  <span className="inline-flex w-fit rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-1 text-xs font-black text-[#101828]">
                    {getEventLogTypeLabel(entry)}
                  </span>
                </div>
                {detail ? (
                  <p className="mt-2 text-xs font-semibold leading-5 text-[#4b5f55]">{detail}</p>
                ) : null}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="mt-3 rounded-lg border border-[#d7e5dc] bg-white px-4 py-5">
          <p className="text-sm font-black text-[#101828]">No {emptyFilterLabel} entries yet.</p>
          <p className="mt-2 text-sm font-semibold leading-6 text-[#4b5f55]">Use All to see the full Match Day event log.</p>
        </div>
      )}
    </section>
  )
}

function CompactFact({ label, value }) {
  return (
    <div className="rounded-lg border border-[#d7e5dc] bg-white px-3 py-2">
      <p className="text-[11px] font-black uppercase tracking-[0.12em] text-[#047857]">{label}</p>
      <p className="mt-1 text-sm font-black leading-5 text-[#101828]">{value}</p>
    </div>
  )
}

function DetailItem({ label, value }) {
  return (
    <div>
      <dt className={smallLabelClass}>{label}</dt>
      <dd className="font-black leading-6 text-[#101828]">{value}</dd>
    </div>
  )
}

function AvailabilityCount({ label, value }) {
  return (
    <div className="rounded-lg border border-[#d7e5dc] bg-white px-3 py-2 text-center">
      <p className="text-xl font-black text-[#101828]">{value}</p>
      <p className="mt-1 text-[11px] font-black uppercase tracking-[0.12em] text-[#4b5f55]">{label}</p>
    </div>
  )
}

function CompactSquadCount({ label, value }) {
  return (
    <div className="min-w-0 px-1 py-2 text-center sm:px-2">
      <p className="text-lg font-black leading-none text-[#101828]">{value}</p>
      <p className="mt-1 break-words text-[9px] font-black uppercase leading-3 tracking-[0.05em] text-[#4b5f55] sm:text-[10px]">{label}</p>
    </div>
  )
}

function MatchMetric({ isLoading, label, tone = 'light', value }) {
  if (tone === 'control') {
    return (
      <div className="rounded-lg bg-[var(--panel-bg)] px-3 py-3 shadow-sm shadow-black/5">
        <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-muted)]">{label}</p>
        <p className="mt-1 text-2xl font-black text-[var(--text-primary)]">{isLoading ? '...' : value}</p>
      </div>
    )
  }

  const isDark = tone === 'dark'

  return (
    <div className={`rounded-lg border px-3 py-3 shadow-sm ${isDark ? 'border-white/10 bg-white/10' : 'border-[#d7e5dc] bg-white'}`}>
      <p className={`text-[11px] font-black uppercase tracking-[0.14em] ${isDark ? 'text-[#86efac]' : 'text-[#047857]'}`}>{label}</p>
      <p className={`mt-2 text-2xl font-black ${isDark ? 'text-white' : 'text-[#101828]'}`}>{isLoading ? '...' : value}</p>
    </div>
  )
}

function FixtureSetupModal({
  applyLocation,
  form,
  handleCreateMatch,
  isFixtureDataLoading,
  isSaving,
  isTeamScopedFixture,
  locations,
  onDeleteSavedLocation,
  onClose,
  selectedLocationId,
  selectedFixtureTeamId,
  selectedFixtureTeamName,
  teams,
  updateArrivalFromPreset,
  updateCustomMatchDuration,
  updateForm,
  updateKickoffTime,
  updateKickoffTimeMode,
  updateManualLocation,
  updateMatchDurationPreset,
  user,
  validationMessage,
  volunteerRequestMessages,
}) {
  const todayMatchDayDate = getTodayMatchDayDateValue()
  const { viewportStyle, isKeyboardOpen } = useFixtureModalViewportStyle()
  const {
    isFixtureControlFocused,
    handleFocusCapture,
    handleBlurCapture,
  } = useFixtureKeyboardFocusState()
  const shouldPrioritizeFixtureFields = isFixtureControlFocused || isKeyboardOpen
  const calendarAudience = getFixtureCalendarAudience(form.parentAudience, selectedFixtureTeamId)

  return (
    <div
      className="fixed inset-x-0 top-[var(--fixture-modal-viewport-top)] z-50 box-border flex h-[var(--fixture-modal-viewport-height)] items-stretch justify-center overflow-hidden bg-[#101828]/55 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:inset-0 sm:h-auto sm:items-center sm:px-4 sm:py-6"
      style={viewportStyle}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="fixture-setup-title"
        className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-[#d7e5dc] bg-white shadow-xl sm:max-h-[92vh]"
      >
        <div className="hidden shrink-0 flex-col gap-4 border-b border-[#d7e5dc] bg-[#f7faf8] px-4 py-4 sm:flex sm:flex-row sm:items-start sm:justify-between sm:px-6 sm:py-5">
          <div>
            <p className={eyebrowClass}>Fixture setup</p>
            <h3 id="fixture-setup-title" className="mt-2 text-2xl font-black tracking-tight text-[#101828]">Create fixture</h3>
            <p className={`mt-2 max-w-3xl ${bodyTextClass}`}>
              Set the opponent, arrival, and venue. The squad selector opens after this step.
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={isSaving} className={secondaryButtonClass}>
            Close
          </button>
        </div>
        <div className={`${shouldPrioritizeFixtureFields ? 'hidden' : 'flex'} shrink-0 items-center justify-between gap-3 border-b border-[#d7e5dc] bg-[#f7faf8] px-4 py-3 sm:hidden`}>
          <p className="text-sm font-black text-[#101828]">Fixture setup</p>
          <button type="button" onClick={onClose} disabled={isSaving} className="text-sm font-black text-[#047857] disabled:opacity-60">
            Close
          </button>
        </div>

        <form className="flex min-h-0 flex-1 flex-col overflow-hidden" onSubmit={handleCreateMatch} noValidate>
          <div
            className={`${shouldPrioritizeFixtureFields ? 'scroll-pb-8 scroll-pt-4' : 'scroll-pb-40 scroll-pt-28'} min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-4 px-4 py-4 sm:scroll-pb-40 sm:scroll-pt-28 sm:px-6 sm:py-5`}
            onFocusCapture={handleFocusCapture}
            onBlurCapture={handleBlurCapture}
          >
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className={labelClass}>Opponent</span>
                <input value={form.opponent} onChange={(event) => updateForm({ opponent: event.target.value })} className={inputClass} required />
              </label>

              <label className="block">
                <span className={labelClass}>Fixture type</span>
                <select value={form.fixtureType} onChange={(event) => updateForm({ fixtureType: event.target.value })} className={inputClass} required>
                  <option value="">Choose fixture type</option>
                  {MATCH_DAY_FIXTURE_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className={labelClass}>How this match can finish</span>
                <select value={form.conclusionRule} onChange={(event) => updateForm({ conclusionRule: event.target.value })} className={inputClass}>
                  {MATCH_DAY_CONCLUSION_RULE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>

              {matchUsesExtraTime(form) ? (
                <>
                  <label className="block">
                    <span className={labelClass}>Extra-time periods</span>
                    <select value={form.extraTimePeriodCount} onChange={(event) => updateForm({ extraTimePeriodCount: Number(event.target.value) })} className={inputClass}>
                      {MATCH_DAY_EXTRA_TIME_PERIOD_COUNT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className={labelClass}>Extra-time period length</span>
                    <input
                      type="number"
                      min="5"
                      max="30"
                      step="1"
                      value={form.extraTimeHalfMinutes}
                      onChange={(event) => updateForm({ extraTimeHalfMinutes: event.target.value })}
                      className={inputClass}
                    />
                    <span className="mt-2 block text-xs font-semibold leading-5 text-[#4b5f55]">Length of each extra-time period.</span>
                  </label>
                </>
              ) : null}

              {isTeamScopedFixture ? (
                <div className="block">
                  <span className={labelClass}>Team</span>
                  <div className={`${inputClass} flex items-center`}>{selectedFixtureTeamName || user.activeTeamName || user.team || 'Current team'}</div>
                </div>
              ) : (
                <label className="block">
                  <span className={labelClass}>Team</span>
                  <select
                    value={form.teamId}
                    onChange={(event) => {
                      const teamId = event.target.value
                      const team = teams.find((candidate) => String(candidate.id) === teamId)
                      updateForm({
                        notificationTeamName: teamId ? resolveTeamNotificationDisplayName(team || {}, team?.name || '') : '',
                        parentAudience: form.parentVisible ? getFixtureCalendarAudience(form.parentAudience, teamId) : 'none',
                        teamId,
                      })
                    }}
                    className={inputClass}
                  >
                    <option value="">Club-wide fixture</option>
                    {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                  </select>
                </label>
              )}

              {selectedFixtureTeamId ? (
                <label className="block">
                  <span className={labelClass}>Your Team notification name</span>
                  <input
                    type="text"
                    maxLength={40}
                    value={form.notificationTeamName}
                    onChange={(event) => updateForm({ notificationTeamName: event.target.value })}
                    placeholder="Example: U14 JPL"
                    className={inputClass}
                  />
                  <span className="mt-2 block text-xs font-semibold leading-5 text-[#4b5f55]">
                    This is Your Team, not the opponent. It is used in notifications only. The official Team name does not change.
                  </span>
                  <span className="mt-3 flex items-center gap-3 text-xs font-black text-[#344054]">
                    <input
                      type="checkbox"
                      checked={form.rememberNotificationTeamName === true}
                      onChange={(event) => updateForm({ rememberNotificationTeamName: event.target.checked })}
                      className="h-4 w-4 accent-[#047857]"
                    />
                    Remember this name for Your Team
                  </span>
                </label>
              ) : null}

              <label className="block">
                <span className={labelClass}>Date</span>
                <input type="date" min={todayMatchDayDate} value={form.matchDate} onChange={(event) => updateForm({ matchDate: event.target.value })} required className={inputClass} />
              </label>

              <label className="block">
                <span className={labelClass}>Kickoff time</span>
                <select
                  value={form.kickoffTimeTbc ? 'tbc' : 'confirmed'}
                  onChange={(event) => updateKickoffTimeMode(event.target.value)}
                  className={inputClass}
                  aria-describedby="matchday-kickoff-time-help"
                >
                  <option value="confirmed">Confirmed time</option>
                  <option value="tbc">Time TBC</option>
                </select>
                <span id="matchday-kickoff-time-help" className="mt-2 block text-xs font-semibold leading-5 text-[#4b5f55]">
                  Time TBC stores the match date without a kickoff or arrival time.
                </span>
              </label>

              <label className="block">
                <span className={labelClass}>Confirmed kickoff</span>
                <input type="time" value={form.kickoffTime} onChange={(event) => updateKickoffTime(event.target.value)} required={!form.kickoffTimeTbc} disabled={form.kickoffTimeTbc} className={inputClass} />
              </label>

              <label className="block">
                <span className={labelClass}>Arrival</span>
                <select value={form.arrivalPreset} onChange={(event) => updateArrivalFromPreset(event.target.value)} disabled={form.kickoffTimeTbc} className={inputClass}>
                  {MATCH_DAY_ARRIVAL_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>

              {form.arrivalPreset === 'custom' ? (
                <label className="block">
                  <span className={labelClass}>Custom arrival time</span>
                  <input type="time" value={form.arrivalTime} onChange={(event) => updateForm({ arrivalTime: event.target.value })} disabled={form.kickoffTimeTbc} className={inputClass} />
                </label>
              ) : (
                <div className="block">
                  <span className={labelClass}>Arrival time</span>
                  <div className={`${inputClass} flex items-center`}>{form.kickoffTimeTbc ? 'Available when kickoff is confirmed' : form.arrivalTime || 'Set kickoff to calculate arrival'}</div>
                </div>
              )}

              <label className="flex min-h-11 items-start gap-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-3">
                <input
                  type="checkbox"
                  checked={form.saveArrivalAsDefault === true}
                  onChange={(event) => updateForm({ saveArrivalAsDefault: event.target.checked })}
                  disabled={form.kickoffTimeTbc}
                  className="mt-0.5 h-4 w-4 accent-[#047857]"
                />
                <span className="text-sm font-black text-[#101828]">Save this arrival as my default</span>
              </label>

              <label className="block">
                <span className={labelClass}>Home or away</span>
                <select value={form.homeAway} onChange={(event) => updateForm({ homeAway: event.target.value })} className={inputClass}>
                  {MATCH_DAY_HOME_AWAY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>

              <label className="block">
                <span className={labelClass}>Kits</span>
                <select value={form.shirtChoice} onChange={(event) => updateForm({ shirtChoice: event.target.value })} className={inputClass}>
                  {MATCH_DAY_SHIRT_CHOICE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>

              <div className="block">
                <label className="block">
                  <span className={labelClass}>Clock type</span>
                  <select value={form.clockMode} onChange={(event) => updateForm({ clockMode: event.target.value })} className={inputClass}>
                    {MATCH_CLOCK_MODE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </label>
                {isContinuousMatchClock(form) ? (
                  <p className="mt-2 text-xs font-semibold leading-5 text-[#4b5f55]">
                    Starts at 0:00 and counts up until you pause it or choose Full Time. There is no automatic match endpoint.
                  </p>
                ) : (
                  <div className="mt-2">
                    <label className="block">
                      <span className={labelClass}>Match duration</span>
                      <select value={form.matchDurationPreset} onChange={(event) => updateMatchDurationPreset(event.target.value)} className={inputClass}>
                        {MATCH_DAY_DURATION_PRESETS.map((duration) => <option key={duration} value={duration}>{duration} minutes</option>)}
                        <option value={MATCH_DAY_CUSTOM_DURATION_VALUE}>Custom duration</option>
                      </select>
                    </label>
                    {form.matchDurationPreset === MATCH_DAY_CUSTOM_DURATION_VALUE ? (
                      <label className="mt-2 block">
                        <span className={labelClass}>Custom minutes</span>
                        <input
                          type="number"
                          min="2"
                          max="140"
                          step="2"
                          inputMode="numeric"
                          value={form.customMatchDurationMinutes}
                          onChange={(event) => updateCustomMatchDuration(event.target.value)}
                          className={inputClass}
                          aria-describedby="match-duration-custom-help"
                        />
                        <span id="match-duration-custom-help" className="mt-1 block text-xs font-semibold text-[#4b5f55]">
                          Use an even number from 2 to 140.
                        </span>
                      </label>
                    ) : null}
                  </div>
                )}
                {!isContinuousMatchClock(form) ? (
                  <label className="mt-3 flex min-h-11 items-start gap-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-3">
                    <input
                      type="checkbox"
                      checked={form.saveDurationAsDefault === true}
                      onChange={(event) => updateForm({ saveDurationAsDefault: event.target.checked })}
                      className="mt-0.5 h-4 w-4 accent-[#047857]"
                    />
                    <span className="text-sm font-black text-[#101828]">Save this duration as my default</span>
                  </label>
                ) : null}
              </div>

              <div className="block">
                <span className={labelClass}>Reuse location</span>
                <select value={selectedLocationId} onChange={(event) => applyLocation(event.target.value)} className={inputClass}>
                  <option value="">{locations.length > 0 ? 'Choose saved location' : 'No saved locations yet'}</option>
                  {locations.map((location) => <option key={location.id} value={location.id}>{location.label}</option>)}
                </select>
                {selectedLocationId ? (
                  <button
                    type="button"
                    onClick={onDeleteSavedLocation}
                    disabled={isSaving}
                    className="mt-2 inline-flex min-h-10 items-center justify-center rounded-lg border border-red-300 bg-white px-3 py-2 text-sm font-black text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Delete saved address
                  </button>
                ) : null}
              </div>

              <label className="block">
                <span className={labelClass}>Venue</span>
                <input value={form.venueName} onChange={(event) => updateManualLocation({ venueName: event.target.value })} className={inputClass} />
              </label>

              <label className="block">
                <span className={labelClass}>Address</span>
                <input value={form.venueAddress} onChange={(event) => updateManualLocation({ venueAddress: event.target.value })} className={inputClass} />
              </label>

              <label className="block">
                <span className={labelClass}>Pitch type</span>
                <select value={form.pitchType} onChange={(event) => updateForm({ pitchType: event.target.value })} className={inputClass}>
                  <option value="">Choose pitch type</option>
                  {PITCH_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-4">
              <label className="flex min-h-12 items-start gap-3 rounded-lg border border-[#d7e5dc] bg-white px-4 py-3">
                <input
                  id="matchday-auto-select-available"
                  type="checkbox"
                  checked={form.autoSelectAvailablePlayers === true}
                  onChange={(event) => updateForm({ autoSelectAvailablePlayers: event.target.checked })}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-[#047857]"
                />
                <span>
                  <span className="block text-sm font-black text-[#101828]">Automatically select players who respond Available</span>
                  <span className="mt-1 block text-xs font-semibold leading-5 text-[#4b5f55]">
                    When enabled, invited players who respond Available will be added to the match selection automatically.
                  </span>
                  <span className="mt-1 block text-xs font-semibold leading-5 text-[#4b5f55]">Your last saved choice is remembered for new matches for this team across your devices.</span>
                </span>
              </label>
            </div>

            <div className="rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-4">
              <p className="text-sm font-black text-[#101828]">Parent volunteer requests</p>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                <div className="rounded-lg border border-[#d7e5dc] bg-white px-3 py-3">
                  <label className="flex min-h-6 items-center gap-3 text-sm font-black text-[#101828]">
                    <input
                      id="matchday-request-scorer"
                      type="checkbox"
                      checked={form.requestScorer === true}
                      onChange={(event) => updateForm({ requestScorer: event.target.checked })}
                      className="h-5 w-5 accent-[#047857]"
                    />
                    Request scorer
                  </label>
                  {form.requestScorer === true ? (
                    <p className="mt-2 text-xs font-semibold leading-5 text-[#4b5f55]" data-volunteer-request-message="scorer">
                      {volunteerRequestMessages.scorer}
                    </p>
                  ) : null}
                </div>

                <div className="rounded-lg border border-[#d7e5dc] bg-white px-3 py-3">
                  <label className="flex min-h-6 items-center gap-3 text-sm font-black text-[#101828]">
                    <input
                      id="matchday-request-linesman"
                      type="checkbox"
                      checked={form.requestLinesman === true}
                      onChange={(event) => updateForm({ requestLinesman: event.target.checked })}
                      className="h-5 w-5 accent-[#047857]"
                    />
                    Request linesman
                  </label>
                  {form.requestLinesman === true ? (
                    <p className="mt-2 text-xs font-semibold leading-5 text-[#4b5f55]" data-volunteer-request-message="linesman">
                      {volunteerRequestMessages.linesman}
                    </p>
                  ) : null}
                </div>

                <div className="rounded-lg border border-[#d7e5dc] bg-white px-3 py-3">
                  <label className="flex min-h-6 items-center gap-3 text-sm font-black text-[#101828]">
                    <input
                      id="matchday-request-referee"
                      type="checkbox"
                      checked={form.requestReferee === true}
                      onChange={(event) => updateForm({ requestReferee: event.target.checked })}
                      className="h-5 w-5 accent-[#047857]"
                    />
                    Request referee
                  </label>
                  {form.requestReferee === true ? (
                    <p className="mt-2 text-xs font-semibold leading-5 text-[#4b5f55]" data-volunteer-request-message="referee">
                      {volunteerRequestMessages.referee}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>

            <label className="block">
              <span className={labelClass}>Match notes</span>
              <textarea value={form.notes} onChange={(event) => updateForm({ notes: event.target.value })} className={`${inputClass} min-h-24`} />
            </label>

            <div className="rounded-lg border border-[#d7e5dc] bg-[#f7faf8] p-4">
              <div className="grid gap-4 md:grid-cols-2">
                <label className="block">
                  <span className={labelClass} id="fixture-sharing-label">Share with Players/Parents</span>
                  <select
                    aria-labelledby="fixture-sharing-label"
                    value={form.parentVisible ? 'yes' : 'no'}
                    onChange={(event) => updateForm({
                      parentVisible: event.target.value === 'yes',
                      parentAudience: event.target.value === 'yes' ? calendarAudience : 'none',
                    })}
                    className={inputClass}
                  >
                    <option value="no">No</option>
                    <option value="yes">Yes</option>
                  </select>
                </label>

                {form.parentVisible ? (
                  <label className="block">
                    <span className={labelClass} id="fixture-calendar-label">Calendar</span>
                    <select
                      aria-labelledby="fixture-calendar-label"
                      value={calendarAudience}
                      onChange={(event) => updateForm({
                        parentAudience: getFixtureCalendarAudience(event.target.value, selectedFixtureTeamId),
                      })}
                      className={inputClass}
                    >
                      {FIXTURE_CALENDAR_AUDIENCE_OPTIONS.map(({ value, label }) => (
                        <option key={value} value={value} disabled={value === 'all_team_parents' && !selectedFixtureTeamId}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
              {form.parentVisible ? (
                <p className="mt-3 rounded-lg border border-[#fedf89] bg-white px-3 py-3 text-xs font-bold leading-5 text-[#92400e]">
                  {calendarAudience === 'all_team_parents'
                    ? 'Everyone means players and parents on the selected team.'
                    : 'The next step lets you choose which players to invite.'}
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <label className="flex min-h-11 items-center gap-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-4 py-3">
                <input
                  type="checkbox"
                  checked={form.enableMotmPoll}
                  onChange={(event) => updateForm({
                    enableMotmPoll: event.target.checked,
                    motmNotifyResultsOnClose: event.target.checked ? form.motmNotifyResultsOnClose : false,
                  })}
                  className="h-4 w-4 accent-[#047857]"
                />
                <span className="text-sm font-black text-[#101828]">Create Player of the Match vote at full time</span>
              </label>

              <label className="block">
                <span className={labelClass}>Vote expiry (DD:HH:MM)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder={DEFAULT_EXPIRY_DURATION}
                  value={form.motmPollExpiryDuration}
                  onChange={(event) => updateForm({ motmPollExpiryDuration: event.target.value })}
                  disabled={!form.enableMotmPoll}
                  className={inputClass}
                />
                <span className="mt-1 block text-xs font-semibold text-[#4b5f55]">Days, hours, minutes. Example: 02:06:30.</span>
                {form.enableMotmPoll ? (
                  <span className="mt-3 flex items-center gap-3 text-xs font-black text-[#344054]">
                    <input
                      type="checkbox"
                      checked={form.saveMotmExpiryAsDefault === true}
                      onChange={(event) => updateForm({ saveMotmExpiryAsDefault: event.target.checked })}
                      className="h-4 w-4 accent-[#047857]"
                    />
                    Save this vote expiry as my default
                  </span>
                ) : null}
              </label>

              {form.enableMotmPoll ? (
                <label className="flex min-h-11 items-center gap-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-4 py-3 md:col-span-2">
                  <input
                    type="checkbox"
                    checked={form.motmNotifyResultsOnClose}
                    onChange={(event) => updateForm({ motmNotifyResultsOnClose: event.target.checked })}
                    className="h-4 w-4 accent-[#047857]"
                  />
                  <span>
                    <span className="block text-sm font-black text-[#101828]">Send vote results</span>
                    <span className="mt-1 block text-xs font-semibold leading-5 text-[#475467]">Notify eligible parents once the vote closes, expires, or everyone has replied.</span>
                  </span>
                </label>
              ) : null}
            </div>
          </div>

          {validationMessage ? (
            <p className={modalValidationClass} role="alert">
              {validationMessage}
            </p>
          ) : null}

          <div className={`${shouldPrioritizeFixtureFields ? 'hidden sm:flex' : 'flex'} shrink-0 flex-col-reverse gap-3 border-t border-[#d7e5dc] bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:flex-row sm:justify-end sm:px-6`}>
            <button type="button" onClick={onClose} disabled={isSaving} className={secondaryButtonClass}>Cancel</button>
            <button type="submit" onPointerDown={blurActiveFixtureControl} disabled={isSaving || isFixtureDataLoading} className={primaryButtonClass}>
              {isSaving ? 'Creating...' : isFixtureDataLoading ? 'Loading squad...' : 'Continue to squad'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

function FixtureSquadSelectionModal({
  isSaving,
  onCancel,
  onClearAll,
  onCoachCalendars,
  onConfirm,
  onSelectAll,
  onSelectSquad,
  onSelectionModeChange,
  onSquadCalendars,
  onTogglePlayer,
  parentVisible,
  players,
  selectedPlayerIds,
  selectionMode,
  teamName,
  validationMessage,
}) {
  const selectedIds = new Set(selectedPlayerIds)
  const selectedCount = selectedIds.size
  const eligiblePlayerCount = players.length
  const { viewportStyle } = useFixtureModalViewportStyle()

  return (
    <div
      className="fixed inset-x-0 top-[var(--fixture-modal-viewport-top)] z-50 box-border flex h-[var(--fixture-modal-viewport-height)] items-stretch justify-center overflow-hidden bg-[#101828]/55 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:inset-0 sm:h-auto sm:items-center sm:px-4 sm:py-6"
      style={viewportStyle}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="fixture-squad-title"
        className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#d7e5dc] bg-white shadow-xl sm:max-h-[90vh]"
      >
        <div className="hidden shrink-0 border-b border-[#d7e5dc] bg-[#ecfdf5] px-4 py-4 sm:block sm:px-6 sm:py-5">
          <p className={eyebrowClass}>Availability invitations</p>
          <h3 id="fixture-squad-title" className="mt-2 text-2xl font-black tracking-tight text-[#101828]">
            Choose who should receive an availability invitation.
          </h3>
          <p className="mt-2 text-sm font-semibold leading-6 text-[#4b5f55]">
            Requests go to parent contacts for parent-managed players and directly to player contacts for adult player records. Mobile push can use these same request records later.
          </p>
        </div>
        <div className="shrink-0 border-b border-[#d7e5dc] bg-[#ecfdf5] px-4 py-3 sm:hidden">
          <p className="text-xs font-black uppercase tracking-[0.14em] text-[#047857]">Availability invitations</p>
          <p className="mt-1 text-sm font-black text-[#101828]">{selectedCount} of {players.length} recipients</p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-pb-32 scroll-pt-4 px-4 py-3 sm:scroll-pb-40 sm:scroll-pt-24 sm:px-6 sm:py-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:hidden">
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={onSelectAll} className={secondaryButtonClass}>Choose all active players</button>
              <button type="button" onClick={onSelectSquad} className={secondaryButtonClass}>Squad only</button>
              <button type="button" onClick={onClearAll} className={secondaryButtonClass}>Clear</button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onSelectionModeChange('full')}
              className={`rounded-lg border px-3 py-3 text-left shadow-sm transition sm:px-4 sm:py-4 ${
                selectionMode === 'full'
                  ? 'border-[#047857] bg-[#ecfdf5]'
                  : 'border-[#d7e5dc] bg-white hover:border-[#0f9f6e]'
              }`}
            >
              <span className="block text-sm font-black text-[#101828]">All active players</span>
              <span className="mt-1 hidden text-sm font-semibold leading-6 text-[#4b5f55] sm:block">Ask every active squad player in {teamName}.</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectionModeChange('individual')}
              className={`rounded-lg border px-3 py-3 text-left shadow-sm transition sm:px-4 sm:py-4 ${
                selectionMode === 'individual'
                  ? 'border-[#047857] bg-[#ecfdf5]'
                  : 'border-[#d7e5dc] bg-white hover:border-[#0f9f6e]'
              }`}
            >
              <span className="block text-sm font-black text-[#101828]">Individual players</span>
              <span className="mt-1 hidden text-sm font-semibold leading-6 text-[#4b5f55] sm:block">Choose only the players who should receive an availability invitation.</span>
            </button>
          </div>

          <div className="mt-4 hidden flex-wrap items-center justify-between gap-3 sm:flex">
            <p className="text-sm font-black text-[#101828]">{selectedCount} of {players.length} recipients</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={onSelectAll} className={secondaryButtonClass}>Choose all active players</button>
              <button type="button" onClick={onSelectSquad} className={secondaryButtonClass}>Squad only</button>
              <button type="button" onClick={onClearAll} className={secondaryButtonClass}>Clear</button>
            </div>
          </div>

          <div className="mt-4 grid gap-2 md:grid-cols-2">
            {players.map((player) => (
              <label
                key={player.id}
                className="flex min-h-16 items-start gap-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-4 py-3 shadow-sm shadow-[#047857]/10"
              >
                <input
                  type="checkbox"
                  checked={selectedIds.has(player.id)}
                  onChange={() => onTogglePlayer(player.id)}
                  className="mt-1 h-4 w-4 accent-[#047857]"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-black text-[#101828]">{player.playerName}</span>
                  <span className="mt-1 block text-xs font-semibold text-[#4b5f55]">
                    {player.section || 'Squad'} | {player.contactType === 'self' ? 'Player contact' : 'Parent contact'}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </div>

        {validationMessage ? (
          <p className={modalValidationClass} role="alert">
            {validationMessage}
          </p>
        ) : null}

        <div className="shrink-0 flex flex-col-reverse gap-3 border-t border-[#d7e5dc] bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:flex-row sm:justify-end sm:px-6">
          <button type="button" onClick={onCancel} disabled={isSaving} className={secondaryButtonClass}>
            Cancel
          </button>
          <button type="button" onPointerDown={blurActiveFixtureControl} onClick={onCoachCalendars} disabled={isSaving} className={secondaryButtonClass}>
            {isSaving ? 'Creating...' : 'Add to Coach calendars'}
          </button>
          <button type="button" onPointerDown={blurActiveFixtureControl} onClick={onSquadCalendars} disabled={isSaving || eligiblePlayerCount === 0} className={secondaryButtonClass}>
            {isSaving ? 'Creating...' : 'Add to player calendars'}
          </button>
          <button type="button" onPointerDown={blurActiveFixtureControl} onClick={onConfirm} disabled={isSaving || selectedCount === 0} className={primaryButtonClass}>
            {isSaving ? 'Creating...' : parentVisible ? 'Create fixture and request availability' : 'Create fixture'}
          </button>
        </div>
      </section>
    </div>
  )
}
