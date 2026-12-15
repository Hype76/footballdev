import { getGoalScorerSide } from '../../../src/lib/matchday-goal-credit.js'
import { buildFinalMatchReportSummary, isFinalMatchReportAvailable } from '../../../src/lib/matchday-final-report.js'
import { getMatchDayDisplayName, getMatchDayDisplayParts, getMatchDayDisplayScore } from '../../../src/lib/matchday-display.js'
import { getMatchDayPhaseLabel } from '../../../src/lib/matchday-extended-ops.js'
import { getMatchDayFinishAction, getMatchDayLifecycleState, getParentScorerTimerActions } from '../../../src/lib/matchday-lifecycle.js'
import {
  getMatchDayAvailabilityLabel,
  getMatchDaySquadDecisionLabel,
  normalizeMatchDaySquadDecision,
  summarizeMatchDaySquadDecisions,
} from '../../../src/lib/matchday-squad-selection.js'
import { getMatchTimerMinute } from '../../../src/lib/matchday-timer.js'
import { captureMatchEventTime, formatMatchAddedTimeClock } from '../../../src/lib/matchday-event-time.js'
import { getMatchDayUndoReasonOptions, isMatchDayEventUndoSupported, validateMatchDayEventUndoInput } from '../../../src/lib/matchday-event-undo.js'
import { getDateInTimeZone } from './parentCalendarCore.js'

const CLOSED_STATUSES = new Set(['cancelled', 'postponed'])
const LIVE_STATUSES = new Set(['live', 'half_time', 'second_half', 'extra_time', 'penalties'])
const STAFF_EVENT_TYPES = new Set(['yellow_card', 'red_card', 'substitution'])

export const COACH_MATCH_DAY_PAGE_SIZE = 80

function normalize(value) {
  return String(value ?? '').trim()
}

function sameText(left, right) {
  return normalize(left).toLowerCase() === normalize(right).toLowerCase()
}

export function hasCoachMatchDayCommandResult(match, commandId) {
  const expected = normalize(commandId)
  return Boolean(expected && (match?.events || []).some((event) => normalize(event.requestId) === expected))
}

export function isCoachMatchDayTimerActionApplied(match, action) {
  const value = normalize(action)
  const phase = normalize(match?.currentMatchPhase)
  const status = normalize(match?.status)
  const timerStatus = normalize(match?.timerStatus)
  if (value === 'start') return timerStatus === 'running' && !['scheduled', 'scorer_request'].includes(status)
  if (value === 'pause') return timerStatus === 'paused'
  if (value === 'half_time') return timerStatus === 'half_time' || status === 'half_time' || phase === 'half_time'
  if (value === 'hydration') return timerStatus === 'hydration'
  if (value === 'resume') return timerStatus === 'running' && !['scheduled', 'scorer_request'].includes(status)
  if (value === 'full_time') return status === 'full_time' || timerStatus === 'full_time' || phase === 'full_time'
  if (value === 'conclude') return Boolean(normalize(match?.concludedAt))
  if (value === 'normal_time_complete') return phase === 'normal_time_complete'
  if (value === 'start_extra_time') return phase === 'extra_time_first_half'
  if (value === 'extra_time_half_time') return phase === 'extra_time_half_time'
  if (value === 'start_extra_time_second_half') return phase === 'extra_time_second_half'
  if (value === 'complete_extra_time') return phase === 'extra_time_complete'
  if (value === 'start_penalties') return phase === 'penalties' || status === 'penalties'
  return false
}

export function isCoachMatchDayGoalCorrectionApplied(match, eventId, goal = {}, reason = '') {
  const event = (match?.events || []).find((item) => normalize(item.id) === normalize(eventId))
  if (!event || event.eventStatus === 'voided') return false
  return sameText(event.teamSide, goal.teamSide)
    && (!Object.prototype.hasOwnProperty.call(goal, 'scorerPlayerId') || normalize(event.scorerPlayerId) === normalize(goal.scorerPlayerId))
    && (!Object.prototype.hasOwnProperty.call(goal, 'assistPlayerId') || normalize(event.assistPlayerId) === normalize(goal.assistPlayerId))
    && sameText(event.scorerName, goal.scorerName)
    && sameText(event.scorerShirtNumber, goal.scorerShirtNumber)
    && sameText(event.assistName, goal.assistName)
    && Number(event.minute ?? -1) === Number(goal.minute ?? -1)
    && Boolean(event.isOwnGoal) === Boolean(goal.isOwnGoal)
    && Boolean(event.isPenaltyGoal) === Boolean(goal.isPenaltyGoal && !goal.isOwnGoal)
    && Number(event.stoppageMinute || 0) === Number(goal.stoppageMinute || 0)
    && sameText(event.correctionReason, reason)
}

export function isCoachMatchDayEventVoided(match, eventId) {
  return (match?.events || []).some((event) => normalize(event.id) === normalize(eventId) && event.eventStatus === 'voided')
}

export function isCoachMatchDayShootoutKickApplied(match, priorKickIds = [], kick = {}) {
  const prior = new Set((priorKickIds || []).map(normalize))
  return (match?.shootoutEvents || []).some((event) => (
    !prior.has(normalize(event.id))
    && event.eventStatus !== 'voided'
    && sameText(event.teamSide, kick.teamSide)
    && sameText(event.outcome, kick.outcome)
    && sameText(event.playerName, kick.playerName)
  ))
}

export function isCoachMatchDayShootoutKickVoided(match, kickId) {
  return (match?.shootoutEvents || []).some((event) => normalize(event.id) === normalize(kickId) && event.eventStatus === 'voided')
}

export function isCoachMatchDayFinalReportApplied(match, staffNotes) {
  return Boolean(match?.finalReport) && normalize(match.finalReport.staffNotes) === normalize(staffNotes)
}

export function isCoachMatchDaySquadDecisionApplied(match, playerId, decision) {
  return (match?.squadDecisions || []).some((item) => normalize(item.playerId) === normalize(playerId) && normalizeMatchDaySquadDecision(item.status) === normalizeMatchDaySquadDecision(decision))
}

export function isCoachMatchDayVolunteerSelectionApplied(match, request, role, selected = true) {
  const assignment = (match?.roleAssignments || []).find((item) => normalize(item.role) === normalize(role))
  if (selected === false) return !assignment || normalize(assignment.parentLinkId) !== normalize(request?.parentLinkId)
  return Boolean(assignment && normalize(assignment.parentLinkId) === normalize(request?.parentLinkId))
}

export function getCoachOtherEligibleParents(parents = [], volunteers = [], assignment = null) {
  const excluded = new Set(volunteers.map((item) => normalize(item.parentLinkId)).filter(Boolean))
  if (assignment?.parentLinkId) excluded.add(normalize(assignment.parentLinkId))
  return parents.filter((parent) => normalize(parent.parentLinkId) && !excluded.has(normalize(parent.parentLinkId)))
}

export function getCoachVolunteerPersonLabel(request = {}, fallback = 'Parent or guardian') {
  return normalize(request.recipientName ?? request.recipient_name)
    || normalize(request.recipientEmail ?? request.recipient_email)
    || fallback
}

export function getCoachVolunteerSelectionLabel(request = {}) {
  const parent = getCoachVolunteerPersonLabel(request)
  const child = normalize(request.playerName ?? request.player_name).split(/\s+/)[0]
  return child ? `${parent} (${child})` : parent
}

export function getCoachVolunteerAssignmentLabel(assignment = {}, requests = []) {
  if (!assignment?.id) return 'Not assigned'
  const parentLinkId = normalize(assignment.parentLinkId ?? assignment.parent_link_id)
  const request = parentLinkId && (Array.isArray(requests) ? requests : []).find((item) => (
    normalize(item?.parentLinkId ?? item?.parent_link_id) === parentLinkId
  ))
  return getCoachVolunteerPersonLabel(
    request || {
      recipientName: assignment.parentName ?? assignment.parent_name,
      recipientEmail: assignment.parentEmail ?? assignment.parent_email,
    },
    assignment?.id ? 'Assigned Parent or guardian' : 'Not assigned',
  )
}

export const COACH_MATCH_DAY_BACKEND_DELTAS = Object.freeze([
  Object.freeze({ category: 'A', capability: 'Fixture, squad, availability, clock, event, shootout, result, and final-report authority', decision: 'Reuse current Match Day tables, RLS, and RPCs without a mobile-only business model.' }),
  Object.freeze({ category: 'B', capability: 'Mobile scorer and volunteer coordination', decision: 'Reuse the production-authoritative selection function through the approved test API adapter.' }),
  Object.freeze({ category: 'C', capability: 'Fixture-linked lineup, captain, goalkeeper, and Formation Board', decision: 'The current Match Day model has no canonical linkage. Do not invent one. Selected squad and substitutions remain authoritative in mobile.' }),
  Object.freeze({ category: 'D', capability: 'Fixture creation and editing, fixture archive, previous-game deletion, Formation Board editing/publication, and report export', decision: 'Web-only governance and desktop composition paths remain authoritative.' }),
  Object.freeze({ category: 'E', capability: 'Automatic Parent email, push, SMS, scorer request, availability resend, and MOTM delivery in test mobile', decision: 'Unnecessary for test-only parity. No external communication or schedule is created.' }),
])

export function filterCoachMatchDays(matches, filter = 'current', now = new Date()) {
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Europe/London' })
  return (Array.isArray(matches) ? matches : [])
    .filter((match) => match && typeof match === 'object')
    .filter((match) => !(match.deletedAt ?? match.deleted_at) && !(match.previousHiddenAt ?? match.previous_hidden_at))
    .filter((match) => {
      const concludedAt = match.concludedAt ?? match.concluded_at
      const matchDate = match.matchDate ?? match.match_date ?? ''
      const status = normalize(match.status) || 'scheduled'
      if (filter === 'all') return true
      if (filter === 'previous') return status === 'full_time' || Boolean(concludedAt) || (matchDate && matchDate < today)
      if (filter === 'upcoming') return !CLOSED_STATUSES.has(status) && status !== 'full_time' && !concludedAt && matchDate >= today && !LIVE_STATUSES.has(status)
      return LIVE_STATUSES.has(status) || (matchDate === today && !CLOSED_STATUSES.has(status) && status !== 'full_time')
    })
    .sort((left, right) => {
      const priority = Number(left.presentationPriority ?? left.presentation_priority ?? 99) - Number(right.presentationPriority ?? right.presentation_priority ?? 99)
      if (filter === 'current' && priority) return priority
      const direction = filter === 'previous' ? -1 : 1
      const leftDate = normalize(left.matchDate || left.match_date)
      const rightDate = normalize(right.matchDate || right.match_date)
      if (!leftDate || !rightDate) return Number(!leftDate) - Number(!rightDate)
      const time = (match) => match.kickoffTimeTbc || match.kickoff_time_tbc ? '23:59:59' : normalize(match.kickoffTime || match.kickoff_time) || '23:59:59'
      return direction * (`${leftDate}T${time(left)}`.localeCompare(`${rightDate}T${time(right)}`))
        || normalize(left.id).localeCompare(normalize(right.id))
    })
}

export function getCoachMatchDayDefaultFilter(matches, now = new Date()) {
  return filterCoachMatchDays(matches, 'current', now).length > 0 ? 'current' : 'upcoming'
}

export function getCoachMatchDayPresentation(match, now = Date.now()) {
  const parts = getMatchDayDisplayParts(match)
  return Object.freeze({
    clock: formatMatchAddedTimeClock(match, now),
    displayName: getMatchDayDisplayName(match),
    displayScore: getMatchDayDisplayScore(match),
    lifecycle: getMatchDayLifecycleState(match),
    matchMinute: getMatchTimerMinute(match, now),
    phaseLabel: getMatchDayPhaseLabel(match) || 'Pre-match',
    parts,
  })
}

export function captureCoachMatchDayAction(match, action, now = Date.now()) {
  const capturedAt = Number.isFinite(now) ? now : Date.now()
  const presentation = getCoachMatchDayPresentation(match, capturedAt)
  const time = captureMatchEventTime(match, capturedAt)
  return Object.freeze({
    action: normalize(action),
    capturedAt: new Date(capturedAt).toISOString(),
    capturedClock: presentation.clock,
    capturedMinute: time.minute,
    capturedStoppageMinute: time.stoppageMinute,
  })
}

export function getCoachMatchDayActions({ context, match, reconciling = false, stale = false, offlineReady = false, volunteerStale = stale } = {}) {
  const roleRank = Number(context?.roleRank || 0)
  const hasTeamAuthority = !['parent_portal', 'adult_player', 'super_admin'].includes(context?.role) && roleRank >= 20
    && (context?.role !== 'admin' || (Boolean(context.clubId && context.teamId)
      && match?.teamId === context.teamId && match?.clubId === context.clubId))
  const blockedReason = !match || typeof match !== 'object'
    ? 'Select a fixture before using Match Day actions.'
    : reconciling
    ? 'Reconciling the last Match Day action with the server.'
    : stale
    ? 'Reconnect and refresh before changing Match Day.'
    : context?.paymentAccess?.canMutate !== true
      ? 'Match Day changes are blocked while payment is required.'
      : !hasTeamAuthority
        ? 'Coach or manager access is required.'
        : CLOSED_STATUSES.has(match?.status) || Boolean(match?.concludedAt)
          ? 'This fixture is closed.'
          : ''
  const lifecycleTimerActions = blockedReason ? [] : getParentScorerTimerActions(match)
  const isFixtureDate = match?.hasPresentationState === true ? match.isToday === true : match?.matchDate === getDateInTimeZone()
  const startBlockedByFixtureDate = !isFixtureDate && lifecycleTimerActions.some((item) => item.action === 'start')
  const timerActions = startBlockedByFixtureDate
    ? lifecycleTimerActions.filter((item) => item.action !== 'start')
    : lifecycleTimerActions
  const hasStarted = !['scheduled', 'scorer_request'].includes(match?.status) || normalize(match?.timerStatus) !== 'not_started'
  const captureActions = stale && offlineReady && !reconciling ? getCoachMatchDayActions({ context, match }) : null
  return Object.freeze({
    blockedReason: captureActions ? captureActions.blockedReason : blockedReason,
    canMutate: !blockedReason,
    canRecordEvents: captureActions ? captureActions.canRecordEvents : !blockedReason && hasStarted && !['not_started', 'full_time'].includes(match?.timerStatus) && !['full_time', 'penalties'].includes(match?.status),
    canCorrectScore: captureActions ? captureActions.canCorrectScore : !blockedReason && hasStarted && (match?.status === 'full_time' || !['not_started', 'full_time'].includes(match?.timerStatus)),
    canSaveFinalReport: !reconciling && !stale && hasTeamAuthority && context?.paymentAccess?.canMutate === true && isFinalMatchReportAvailable(match),
    canSetSquad: !reconciling && !stale && hasTeamAuthority && context?.paymentAccess?.canMutate === true && ['scheduled', 'scorer_request'].includes(match?.status),
    canSelectVolunteers: !reconciling && !volunteerStale && hasTeamAuthority && context?.paymentAccess?.canMutate === true && ['scheduled', 'scorer_request'].includes(match?.status),
    startBlockedReason: startBlockedByFixtureDate ? 'This match can only be started on its fixture date.' : '',
    timerActions: captureActions ? captureActions.timerActions.filter(item => ['start', 'pause', 'hydration', 'half_time', 'resume', 'full_time', 'conclude'].includes(item.action)) : timerActions,
  })
}

export function getCoachMatchDayFinishControl({ context, match, fixtureStale, pendingCount, savedActionsNeedReview, reconciling, syncing } = {}) {
  const actions = getCoachMatchDayActions({ context, match })
  if (!actions.canMutate) return null
  const shootout = match.currentMatchPhase === 'penalties'
  const finish = getMatchDayFinishAction(match, actions.timerActions)
  if (!finish) return null
  if (pendingCount > 0) {
    const label = savedActionsNeedReview ? 'Review saved actions' : syncing ? 'Syncing saved actions' : 'View saved actions'
    return { label, recovery: 'saved-actions' }
  }
  if (fixtureStale || reconciling) return { label: 'Refresh to finish', recovery: 'refresh' }
  if (shootout && finish.disabled) return { label: 'End match', action: 'end_shootout_without_result' }
  if (finish.disabled) return null
  return { label: shootout ? 'End match' : finish.label, action: finish.action }
}

export function buildCoachMatchDaySquad(players = [], match = {}) {
  const decisions = new Map((match.squadDecisions || []).map((decision) => [decision.playerId, decision]))
  const availability = new Map((match.playerAvailability || []).map((item) => [item.playerId, item]))
  const notificationContacts = new Map((match.squadNotificationContacts || []).map((item) => [item.playerId, item]))
  const rows = (Array.isArray(players) ? players : []).map((player) => {
    const decision = decisions.get(player.id)
    const response = availability.get(player.id)
    const decisionValue = normalizeMatchDaySquadDecision(decision?.status)
    const contact = notificationContacts.get(player.id)
    return Object.freeze({
      ...player,
      availability: response?.status || 'pending',
      availabilityLabel: getMatchDayAvailabilityLabel(response?.status),
      decision: decisionValue,
      decisionLabel: getMatchDaySquadDecisionLabel(decisionValue),
      decidedAt: decision?.decidedAt || '',
      decisionRevision: decision?.decisionRevision || '',
      notifiedAt: decision?.notifiedAt || '',
      notificationConfirmed: decision?.notificationConfirmed === true,
      canNotify: contact?.canNotify === true,
      notificationContactState: contact ? contact.canNotify ? 'ready' : contact.hasContact ? 'disabled' : 'no_contact' : 'unknown',
      appRecipientCount: Number(contact?.appRecipientCount || 0),
      emailRecipientCount: Number(contact?.emailRecipientCount || 0),
    })
  })
  return Object.freeze({ rows: Object.freeze(rows), summary: Object.freeze(summarizeMatchDaySquadDecisions(rows.map((row) => row.decision))) })
}

export function isCoachMatchDaySquadNotificationApplied(match, playerId, revision) {
  return (match?.squadDecisions || []).some((decision) => decision.playerId === playerId
    && decision.decisionRevision === revision && Boolean(decision.notifiedAt || decision.notificationConfirmed))
}

export function reconcileCoachSquadNotificationResults(choices, results = [], match, error = '') {
  return choices.map((player) => {
    const result = results.find((item) => item.playerId === player.id && item.revision === player.decisionRevision)
    const sent = result?.sent === true || isCoachMatchDaySquadNotificationApplied(match || {}, player.id, player.decisionRevision)
    return { playerId: player.id, revision: player.decisionRevision, sent, message: sent ? '' : result?.message || error || 'Notification could not be confirmed. Try again.' }
  })
}

function normalizePlayerChoice(player = {}) {
  return Object.freeze({
    id: normalize(player.id),
    playerName: normalize(player.playerName ?? player.player_name),
    shirtNumber: normalize(player.shirtNumber ?? player.shirt_number),
  })
}

export function getCoachMatchDaySelectedPlayers(players = [], match = {}) {
  if (Array.isArray(match.eventParticipants)) return match.eventParticipants.filter(player => player.teamId === match.teamId)
  const selectedPlayerIds = new Set(
    (match?.squadDecisions || [])
      .filter((decision) => normalizeMatchDaySquadDecision(decision?.status) === 'selected')
      .map((decision) => normalize(decision?.playerId))
      .filter(Boolean),
  )
  const matchTeamId = normalize(match?.teamId)
  return Object.freeze(
    (Array.isArray(players) ? players : [])
      .filter((player) => selectedPlayerIds.has(normalize(player?.id)))
      .filter((player) => !matchTeamId || normalize(player?.teamId) === matchTeamId)
      .filter((player) => normalize(player?.status || 'active').toLowerCase() !== 'archived')
      .map(normalizePlayerChoice)
      .filter((player) => player.id && player.playerName)
      .sort((left, right) => left.playerName.localeCompare(right.playerName)),
  )
}

export function getCoachMatchDayOpponentPlayers(match = {}) {
  const choices = new Map()
  const add = (name, shirtNumber) => {
    const playerName = normalize(name)
    const normalizedShirt = normalize(shirtNumber)
    if (!playerName && !normalizedShirt) return
    const key = `${playerName.toLowerCase()}|${normalizedShirt.toLowerCase()}`
    if (!choices.has(key)) choices.set(key, normalizePlayerChoice({ id: `opponent:${key}`, playerName, shirtNumber: normalizedShirt }))
  }
  for (const event of match?.events || []) {
    if (normalize(event?.teamSide ?? event?.team_side) !== 'opponent') continue
    add(event?.scorerName ?? event?.scorer_name ?? event?.playerName ?? event?.player_name, event?.scorerShirtNumber ?? event?.scorer_shirt_number ?? event?.playerShirtNumber ?? event?.player_shirt_number)
    add(event?.assistName ?? event?.assist_name ?? event?.playerOnName ?? event?.player_on_name, event?.assistShirtNumber ?? event?.assist_shirt_number ?? event?.playerOnShirtNumber ?? event?.player_on_shirt_number)
  }
  return Object.freeze([...choices.values()].sort((left, right) => left.playerName.localeCompare(right.playerName)))
}

export function filterCoachMatchDayPlayerChoices(players = [], query = '') {
  const normalizedQuery = normalize(query).toLowerCase()
  const rows = Array.isArray(players) ? players : []
  return Object.freeze(rows
    .filter((player) => !normalizedQuery
      || normalize(player?.playerName).toLowerCase().includes(normalizedQuery)
      || normalize(player?.shirtNumber).toLowerCase().includes(normalizedQuery)))
}

export function pickCoachMatchDayLinkedPlayer(form = {}, fieldPrefix = 'player', player = {}) {
  return {
    ...form,
    [`${fieldPrefix}PlayerId`]: player?.id || '',
    [`${fieldPrefix}Name`]: normalize(player?.playerName ?? player?.player_name),
    [`${fieldPrefix}ShirtNumber`]: normalize(player?.shirtNumber ?? player?.shirt_number),
  }
}

export function updateCoachMatchDayLinkedPlayer(form = {}, fieldPrefix = 'player', field = 'name', value = '', players = []) {
  const valueKey = field === 'shirt' ? `${fieldPrefix}ShirtNumber` : `${fieldPrefix}Name`
  const normalizedValue = normalize(value).toLowerCase()
  const matches = normalizedValue
    ? (Array.isArray(players) ? players : []).filter((player) => (
        field === 'shirt'
          ? normalize(player?.shirtNumber).toLowerCase() === normalizedValue
          : normalize(player?.playerName).toLowerCase() === normalizedValue
      ))
    : []
  const next = { ...form, [valueKey]: value, [`${fieldPrefix}PlayerId`]: '' }
  return matches.length === 1 ? pickCoachMatchDayLinkedPlayer(next, fieldPrefix, matches[0]) : next
}

export function createCoachMatchDayEventForm(type = 'goal', match = {}, now = Date.now()) {
  const eventType = normalize(type) || 'goal'
  const capture = captureCoachMatchDayAction(match, eventType, now)
  return Object.freeze({
    assistName: '',
    assistShirtNumber: '',
    eventType,
    isPenaltyGoal: false,
    isOwnGoal: false,
    stoppageMinute: String(capture.capturedStoppageMinute ?? ''),
    capturedAt: capture.capturedAt,
    capturedClock: capture.capturedClock,
    minute: String(capture.capturedMinute ?? ''),
    notes: '',
    participantType: 'player',
    playerName: '',
    playerOnName: '',
    playerOnParticipantType: 'player',
    playerOnShirtNumber: '',
    playerShirtNumber: '',
    scorerName: '',
    scorerParticipantType: 'player',
    scorerShirtNumber: '',
    teamSide: 'club',
  })
}

export function formatCoachMatchDayParticipantName(participantType, value) {
  const name = normalize(value)
  if (participantType === 'coach') return name ? `Coach: ${name}` : ''
  if (participantType === 'other') return name ? `Other: ${name}` : ''
  return name
}

export function validateCoachMatchDayEventParticipants(payload, selectedPlayers = []) {
  if (payload.eventType === 'goal') {
    if (getGoalScorerSide(payload) !== 'club') return payload
    const hasPlayer = (id) => Boolean(id) && selectedPlayers.some(player => player.id === id)
    const hasOtherName = (name) => /^Other: \S/.test(normalize(name))
    const namedScorer = payload.scorerParticipantType === 'other' && hasOtherName(payload.scorerName)
    if (!hasPlayer(payload.scorerPlayerId) && !namedScorer) {
      throw new Error('Choose an eligible scorer, or choose Other and enter a name.')
    }
    if (!payload.isOwnGoal && (payload.assistPlayerId || normalize(payload.assistName) || normalize(payload.assistShirtNumber))
      && (!hasPlayer(payload.assistPlayerId) || payload.assistPlayerId === payload.scorerPlayerId)
      && !hasOtherName(payload.assistName)) {
      throw new Error('Choose a different eligible assist player or clear the assist.')
    }
    return payload
  }
  if (payload.teamSide !== 'club' || !['yellow_card', 'red_card', 'substitution'].includes(payload.eventType)) return payload
  for (const prefix of payload.eventType === 'substitution' ? ['player', 'playerOn'] : ['player']) {
    const type = prefix === 'player' ? payload.participantType : payload.playerOnParticipantType
    if (type === 'other' || type === 'coach' && payload.eventType !== 'substitution') continue
    const name = normalize(payload[`${prefix}Name`]).toLowerCase()
    const shirt = normalize(payload[`${prefix}ShirtNumber`])
    const identity = normalize(payload[`${prefix}PlayerId`])
    const matches = selectedPlayers.filter(player => (!identity || player.id === identity) && normalize(player.playerName).toLowerCase() === name && (!shirt || normalize(player.shirtNumber) === shirt))
    if (matches.length !== 1) throw new Error(`Choose a selected squad player${prefix === 'playerOn' ? ' coming on' : ''}, or choose Other for a match-only participant.`)
  }
  if (payload.eventType === 'substitution' && (payload.playerPlayerId && payload.playerOnPlayerId ? payload.playerPlayerId === payload.playerOnPlayerId : normalize(payload.playerName).toLowerCase() === normalize(payload.playerOnName).toLowerCase() && normalize(payload.playerShirtNumber) === normalize(payload.playerOnShirtNumber))) throw new Error('Choose a different player coming on.')
  return payload
}

export function validateCoachMatchDayEventForm(form = {}) {
  const eventType = normalize(form.eventType)
  if (eventType !== 'goal' && !STAFF_EVENT_TYPES.has(eventType)) throw new Error('Choose a supported Match Day event type.')
  const minute = normalize(form.minute)
  if (minute) {
    const number = Number(minute)
    if (!Number.isInteger(number) || number < 0 || number > 999) throw new Error('Choose a valid match minute before saving this event.')
  }
  const stoppageMinute = Number(form.stoppageMinute || 0)
  if (!Number.isInteger(stoppageMinute) || stoppageMinute < 0 || stoppageMinute > 30) throw new Error('Enter added time from 0 to 30 minutes.')
  const teamSide = form.teamSide === 'opponent' ? 'opponent' : 'club'
  const scorerSide = getGoalScorerSide(form)
  const scorerParticipantType = ['coach', 'other'].includes(form.scorerParticipantType) ? form.scorerParticipantType : 'player'
  const participantType = ['coach', 'other'].includes(form.participantType) ? form.participantType : 'player'
  const playerOnParticipantType = form.playerOnParticipantType === 'other' ? 'other' : 'player'
  if (eventType === 'goal' && scorerSide === 'club' && scorerParticipantType !== 'player' && !normalize(form.scorerName)) {
    throw new Error(`Enter the ${scorerParticipantType === 'coach' ? 'Coach' : 'Other participant'} name.`)
  }
  if (eventType !== 'goal' && eventType !== 'water_break' && teamSide === 'club' && participantType !== 'player' && !normalize(form.playerName)) {
    throw new Error(`Enter the ${participantType === 'coach' ? 'Coach' : 'Other participant'} name.`)
  }
  if (eventType === 'substitution' && teamSide === 'club' && (!normalize(form.playerName) || !normalize(form.playerOnName))) {
    throw new Error('Choose the Player going off and the Player coming on.')
  }
  return {
    ...form,
    eventType,
    minute: minute ? Number(minute) : null,
    stoppageMinute: stoppageMinute || null,
    isOwnGoal: form.isOwnGoal === true,
    isPenaltyGoal: form.isOwnGoal ? false : form.isPenaltyGoal === true,
    assistName: form.isOwnGoal ? '' : form.assistName,
    assistShirtNumber: form.isOwnGoal ? '' : form.assistShirtNumber,
    participantType,
    playerName: teamSide === 'club' ? formatCoachMatchDayParticipantName(participantType, form.playerName) : normalize(form.playerName),
    playerOnName: teamSide === 'club' ? formatCoachMatchDayParticipantName(playerOnParticipantType, form.playerOnName) : normalize(form.playerOnName),
    playerOnParticipantType,
    scorerName: scorerSide === 'club' ? formatCoachMatchDayParticipantName(scorerParticipantType, form.scorerName) : normalize(form.scorerName),
    scorerParticipantType,
    participantRosterVersion: 1,
    scorerPlayerId: scorerSide === 'club' && scorerParticipantType === 'player' ? form.scorerPlayerId || '' : '',
    assistPlayerId: teamSide === 'club' && !form.isOwnGoal ? form.assistPlayerId || '' : '',
    playerPlayerId: teamSide === 'club' && participantType === 'player' ? form.playerPlayerId || '' : '',
    playerOnPlayerId: teamSide === 'club' && playerOnParticipantType === 'player' ? form.playerOnPlayerId || '' : '',
    teamSide,
  }
}

export function getCoachMatchDayUndoModel(event, { note = '', reasonCode = '' } = {}) {
  return Object.freeze({
    canUndo: isMatchDayEventUndoSupported(event),
    options: Object.freeze(getMatchDayUndoReasonOptions(event)),
    validate: () => validateMatchDayEventUndoInput({ eventType: event?.eventType, note, reasonCode }),
  })
}

export function buildCoachFinalMatchReport(match) {
  return buildFinalMatchReportSummary(match)
}
