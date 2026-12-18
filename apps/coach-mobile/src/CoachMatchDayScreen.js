import { PostedText } from '../../mobile-core/src/PinnedEventNotes'
import { CoachPublication } from './CoachPublication'
import { MobileSwitch as Switch } from '../../mobile-core/src/MobileSwitch.js'
import { LiveMatchFollowAction } from '../../mobile-core/src/LiveMatchFollowAction'
import { MatchTeamsLine } from '../../mobile-core/src/MatchTeamsLine'
import { getScopedTeamBranding } from '../../../src/lib/team-branding-display.js'
import { CoachSavedFormationBoards } from './CoachSavedFormationBoards'
import { getMatchDayLifecycleState } from '../../../src/lib/matchday-lifecycle.js'
import { formatUkDate } from '../../../src/lib/date-format.js'
import { invalidateMobileResource, peekMobileResource, readMobileResource } from '../../mobile-core/src/mobileResourceCache'
import { canDeleteCoachFixture, canEditCoachFixture } from '../../mobile-core/src/coachFixtureEditCore'
import { ClubKitDisplay } from '../../mobile-core/src/ClubKitDisplay'
import { getDateInTimeZone } from '../../mobile-core/src/parentCalendarCore.js'
import { getGoalScorerSide, setGoalOwnGoal } from '../../../src/lib/matchday-goal-credit.js'
import { createMatchDayGoalCorrectionDraft, getMatchDaySubstitutionPlayers } from '../../mobile-core/src/matchDayParticipantRoster.js'
import { getMatchClockDescription } from '../../../src/lib/matchday-event-time.js'
import { BrandLoader } from '../../mobile-core/src/BrandLoader'
import { useMobileActivity, useMobileOffline } from '../../mobile-core/src/MobileActivityContext'
import { MobileFailureNotice } from '../../mobile-core/src/MobileFailureNotice'
import { MobileLoadingStatus } from '../../mobile-core/src/MobileHeaderActivity'
import { getCoachFormationAuthorityScope } from './coachFormationEntryCore'
import { CoachMatchMinutesPanel } from './CoachMatchMinutesPanel'
import { readCoachReportMinutes } from '../../mobile-core/src/coachMatchMinutesData'
import { exportCoachMatchReportPdf, supportsCoachMatchReportPdf } from './coachMatchReportPdf'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { activateKeepAwakeAsync, deactivateKeepAwake, isAvailableAsync } from 'expo-keep-awake'
import { AccessibilityInfo, AppState, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { buildCompletedMatchEventPresentation, buildCompletedShootoutKickPresentation, compareCompletedMatchEventsChronologically } from '../../../src/lib/matchday-final-report.js'
import {
  buildCoachFinalMatchReport,
  captureCoachMatchDayAction,
  COACH_MATCH_DAY_PAGE_SIZE,
  createCoachMatchDayEventForm,
  filterCoachMatchDayPlayerChoices,
  filterCoachMatchDays,
  getCoachMatchDayDefaultFilter,
  getCoachMatchDayFinishControl,
  getCoachMatchDayOpponentPlayers,
  getCoachMatchDayActions,
  getCoachVolunteerAssignmentLabel,
  getCoachVolunteerSelectionLabel,
  getCoachOtherEligibleParents,
  getCoachMatchDayPresentation,
  getCoachMatchDaySelectedPlayers,
  getCoachMatchDayUndoModel,
  isCoachMatchDayEventVoided,
  isCoachMatchDayFinalReportApplied,
  isCoachMatchDayGoalCorrectionApplied,
  isCoachMatchDayShootoutKickApplied,
  isCoachMatchDayShootoutKickVoided,
  isCoachMatchDaySquadDecisionApplied,
  reconcileCoachSquadNotificationResults,
  isCoachMatchDayTimerActionApplied,
  isCoachMatchDayVolunteerSelectionApplied,
  pickCoachMatchDayLinkedPlayer,
  updateCoachMatchDayLinkedPlayer,
  validateCoachMatchDayEventForm,
  validateCoachMatchDayEventParticipants,
} from '../../mobile-core/src/coachMatchDayCore'
import {
  correctCoachMatchDayGoal,
  createCoachMatchDayCommandId,
  deleteCoachMatchDayFixture,
  endCoachMatchDayWithoutShootoutResult,
  publicationBeta,
  getCoachMatchDayDetail,
  getCoachMatchDayRevision,
  getCoachMatchDayList,
  normalizeCoachMatchDay,
  recordCoachMatchDayShootoutKick,
  resetCoachMatchDayStart,
  runCoachMatchDayTimerAction,
  saveCoachMatchDayFinalReport,
  saveCoachConcludedMatchEvent,
  selectCoachMatchDayVolunteer,
  setCoachMatchDaySquadDecisions,
  notifyCoachMatchDaySquadDecisions,
  voidCoachMatchDayEvent,
  voidCoachMatchDayShootoutKick,
} from '../../mobile-core/src/coachMatchDayData'
import { getCoachPlayerList } from '../../mobile-core/src/coachPlayersData'
import { getMobileRuntimeConfig } from '../../mobile-core/src/config'
import { withMobileAsyncTimeout } from '../../mobile-core/src/http'
import { useConfirmedConnectionIssue, useConfirmedConnectionMessage } from '../../mobile-core/src/useConfirmedConnectionIssue'
import { getMatchDayFilterIconKey, getMatchDayPanelIconKey, getMobileIconName } from '../../mobile-core/src/mobileIconSystem'
import { readCoachMatchDayOutbox, readCoachOfflineResources, saveCoachOfflineResources } from './offline'
import { CoachFormationBoard } from './CoachFormationBoard'
import { CoachFormationWorkspace } from './CoachFormationWorkspace'
import { CoachFixtureForm } from './CoachFixtureForm'
import { CoachGuestScorer } from './CoachGuestScorer'
import { CoachSquadPanel } from './CoachSquadPanel'
import { createCoachSquadTemplateStore } from '../../mobile-core/src/coachSquadTemplateData'
import { useCoachMatchDayOutbox } from './useCoachMatchDayOutbox'
import { selectCoachMatchDayDisplayMatch } from './coachMatchDayDisplayCore'
import { canCorrectMatchDayCommand, canReviewCoachMatchDayActions, isRedundantCoachStart, MATCH_DAY_OFFLINE_MAX_AGE, OFFLINE_MATCH_TIMER_ACTIONS } from '../../mobile-core/src/matchDayOutboxCore'
import { getCoachFriendlyError } from './coachFriendlyErrors'
import { getCoachMatchDayOfflineNotice } from './coachOfflineErrors'

const config = getMobileRuntimeConfig('coach')
const matchdayStadium = require('../../mobile-core/assets/matchday-stadium.png')
const MATCH_DAY_PANEL_OPTIONS = [
  { label: 'Overview', value: 'overview' },
  { label: 'Squad', value: 'squad' },
  { label: 'Formation', value: 'formation' },
  { label: 'Volunteers', value: 'volunteers' },
  { label: 'Live', value: 'live' },
  { label: 'Timeline', value: 'timeline' },
  { label: 'Match minutes', value: 'minutes' },
  { label: 'Shootout', value: 'shootout' },
  { label: 'Report', value: 'report' },
]
const MATCH_DAY_EVENT_TITLES = Object.freeze({ goal: 'Add goal', red_card: 'Red card', substitution: 'Substitution', yellow_card: 'Yellow card' })

function normalize(value) { return String(value ?? '').trim() }
const errorMessage = getCoachFriendlyError
function label(value, fallback = '') { return normalize(value).replace(/_/g, ' ') || fallback }
function normalizeCachedMatches(value) {
  return (Array.isArray(value) ? value : [])
    .filter((item) => item && typeof item === 'object')
    .map(normalizeCoachMatchDay)
}

function createStyles(palette) {
  return StyleSheet.create({
    action: { alignItems: 'center', backgroundColor: palette.accent, borderColor: palette.accentText, borderWidth: 1, borderRadius: 13, flexDirection: 'row', gap: 7, justifyContent: 'center', minHeight: 48, paddingHorizontal: 14, paddingVertical: 10 },
    actionDanger: { backgroundColor: palette.danger },
    actionDangerText: { color: palette.dangerForeground },
    actionDisabled: { opacity: 0.45 },
    actionText: { color: palette.accentForeground, fontSize: 14, fontWeight: '900', textAlign: 'center' },
    body: { color: palette.textSecondary, fontSize: 14, lineHeight: 20 },
    card: { borderBottomColor: palette.border, borderBottomWidth: 1, gap: 9, paddingVertical: 12 },
    cardTitle: { color: palette.textPrimary, fontSize: 17, fontWeight: '900' },
    detailRow: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    detailText: { flex: 1, color: palette.textSecondary, fontSize: 14, lineHeight: 20 },
    panelNavigation: { flexDirection: 'row', borderBottomColor: palette.border, borderBottomWidth: 1 },
    panelTab: { flex: 1, minWidth: 44, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 2, paddingVertical: 8, borderBottomWidth: 2, borderBottomColor: 'transparent' },
    panelTabText: { color: palette.textSecondary, fontSize: 10, fontWeight: '700', maxWidth: '100%', textAlign: 'center' },
    fixtureHero: { borderBottomColor: palette.border, borderBottomWidth: 1, gap: 9, paddingVertical: 12 },
    fixtureHeroLive: { borderBottomColor: palette.accentText, borderBottomWidth: 2 },
    fixtureBanner: { backgroundColor: '#092637', minHeight: 94, overflow: 'hidden' },
    fixtureStadium: { ...StyleSheet.absoluteFillObject, height: '100%', width: '100%' },
    fixtureBannerContent: { paddingHorizontal: 10, paddingVertical: 8 },
    fixtureTitle: { color: '#ffffff', fontSize: 14, fontWeight: '900', lineHeight: 19, textShadowColor: '#07151f', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
    gameMode: { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: 17, borderWidth: 1, gap: 12, padding: 15 },
    gameModeEyebrow: { color: palette.accentText, fontSize: 11, fontWeight: '900', letterSpacing: 1.3, textTransform: 'uppercase' },
    gameStat: { backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 12, borderWidth: 1, flex: 1, gap: 4, minWidth: 88, padding: 11 },
    gameStatHeading: { alignItems: 'center', flexDirection: 'row', gap: 6 },
    gameStatLabel: { color: palette.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 0.7, textTransform: 'uppercase' },
    gameStatValue: { color: palette.textPrimary, fontSize: 18, fontVariant: ['tabular-nums'], fontWeight: '900' },
    gameStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    liveSync: { alignSelf: 'flex-start', color: palette.accentText, fontSize: 12, fontWeight: '900', paddingVertical: 4 },
    compactAction: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 7, minHeight: 44, paddingHorizontal: 4, paddingVertical: 8 },
    compactActionText: { color: palette.accentText, fontSize: 14, fontWeight: '900' },
    quickAction: { flexBasis: '47%', flexGrow: 1 },
    quickActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    sectionHeader: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
    timelineItem: { borderTopColor: palette.border, borderTopWidth: 1, gap: 3, paddingTop: 10 },
    timelineMinute: { color: palette.accentText, fontSize: 13, fontWeight: '900' },
    chip: { alignItems: 'center', borderBottomColor: 'transparent', borderBottomWidth: 2, flexDirection: 'row', gap: 5, justifyContent: 'center', minHeight: 44, paddingHorizontal: 8 },
    chipActive: { borderBottomColor: palette.accentText },
    chipText: { color: palette.textSecondary, fontSize: 12, fontWeight: '900' },
    chipTextActive: { color: palette.accentText },
    fixtureChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    fixtureChoice: { alignItems: 'center', backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 10, borderWidth: 1, justifyContent: 'center', minHeight: 44, paddingHorizontal: 12, paddingVertical: 8 },
    fixtureChoiceActive: { backgroundColor: palette.accent, borderColor: palette.accent },
    fixtureChoicePressed: { opacity: 0.74 },
    fixtureChoiceText: { color: palette.textPrimary, fontSize: 12, fontWeight: '900' },
    fixtureChoiceTextActive: { color: palette.accentForeground },
    clock: { color: palette.accentText, fontSize: 42, fontVariant: ['tabular-nums'], fontWeight: '900', textAlign: 'center' },
    dangerText: { color: palette.danger, fontSize: 13, fontWeight: '800', lineHeight: 19 },
    emptyState: { alignItems: 'center', gap: 6, minHeight: 118, paddingVertical: 22 },
    field: { gap: 5 },
    fieldLabel: { color: palette.textPrimary, fontSize: 13, fontWeight: '900' },
    input: { backgroundColor: palette.background, borderColor: palette.border, borderRadius: 12, borderWidth: 1, color: palette.textPrimary, fontSize: 15, minHeight: 48, paddingHorizontal: 12, paddingVertical: 10 },
    inputText: { color: palette.textPrimary, fontSize: 15 },
    inputMultiline: { minHeight: 96, textAlignVertical: 'top' },
    linkedInput: { flex: 1, minWidth: 0 },
    linkedInputRow: { alignItems: 'stretch', flexDirection: 'row', gap: 8 },
    playerChoiceEmpty: { color: palette.textMuted, fontSize: 12, fontWeight: '700', lineHeight: 18, paddingHorizontal: 11, paddingVertical: 10 },
    playerChoiceList: { backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
    playerChoiceMeta: { color: palette.textMuted, fontSize: 12, fontWeight: '800' },
    playerChoiceName: { color: palette.textPrimary, flex: 1, fontSize: 14, fontWeight: '900' },
    playerChoiceRow: { alignItems: 'center', borderBottomColor: palette.border, borderBottomWidth: 1, flexDirection: 'row', gap: 10, minHeight: 48, paddingHorizontal: 11, paddingVertical: 9 },
    playerChoiceToggle: { alignItems: 'center', backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 12, borderWidth: 1, justifyContent: 'center', minHeight: 48, minWidth: 76, paddingHorizontal: 10 },
    playerChoiceToggleText: { color: palette.accentText, fontSize: 12, fontWeight: '900' },
    meta: { color: palette.textMuted, fontSize: 12, fontWeight: '700', lineHeight: 18 },
    modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0, 0, 0, 0.72)' },
    actionModalCard: { backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, gap: 12, maxHeight: '92%', padding: 18 },
    actionModalContent: { gap: 12, paddingBottom: 12 },
    actionModalHeader: { alignItems: 'flex-start', flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
    actionModalScreen: { flex: 1, justifyContent: 'flex-end' },
    capturedPill: { alignSelf: 'flex-start', backgroundColor: palette.selected, borderColor: palette.accentText, borderRadius: 999, borderWidth: 1, color: palette.selectedForeground, fontSize: 12, fontWeight: '900', overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 6 },
    modalCard: { backgroundColor: palette.surfaceRaised, borderColor: palette.warning, borderRadius: 18, borderWidth: 1, gap: 10, marginHorizontal: 20, padding: 18 },
    modalScreen: { flex: 1, justifyContent: 'center' },
    pickerActions: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end' },
    pickerButton: { alignItems: 'center', borderColor: palette.border, borderRadius: 10, borderWidth: 1, minHeight: 42, justifyContent: 'center', minWidth: 88, paddingHorizontal: 12 },
    pickerButtonText: { color: palette.accentText, fontSize: 14, fontWeight: '900' },
    pickerPanel: { backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 12, borderWidth: 1, gap: 8, overflow: 'hidden', padding: 8 },
    row: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
    score: { color: palette.textPrimary, fontSize: 38, fontWeight: '900', textAlign: 'center' },
    secondary: { alignItems: 'center', backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 13, borderWidth: 1, flexDirection: 'row', gap: 7, justifyContent: 'center', minHeight: 46, paddingHorizontal: 13, paddingVertical: 9 },
    secondaryDanger: { backgroundColor: palette.surfaceRaised, borderColor: palette.danger },
    secondaryDangerText: { color: palette.danger },
    secondaryWarning: { backgroundColor: palette.surfaceRaised, borderColor: palette.warning },
    secondaryWarningText: { color: palette.warning },
    secondaryText: { color: palette.textPrimary, fontSize: 13, fontWeight: '900', textAlign: 'center' },
    volunteerSelection: { minHeight: 44, paddingVertical: 6, paddingHorizontal: 10 },
    volunteerRole: { gap: 6, paddingVertical: 10 },
    stack: { gap: 12 },
    tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
    title: { color: palette.textPrimary, fontSize: 29, fontWeight: '900' },
    warning: { backgroundColor: palette.surfaceRaised, borderColor: palette.warning, borderRadius: 14, borderWidth: 1, gap: 6, padding: 12 },
  })
}

function Button({ compact = false, danger = false, disabled = false, iconKey = '', label, onPress, secondary = false, styles, warning = false, volunteer = false }) {
  const contentStyle = [compact ? styles.compactActionText : secondary ? styles.secondaryText : styles.actionText, danger && (secondary ? styles.secondaryDangerText : styles.actionDangerText), warning && secondary && styles.secondaryWarningText]
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [compact ? styles.compactAction : secondary ? styles.secondary : styles.action, volunteer && styles.volunteerSelection, danger && (secondary ? styles.secondaryDanger : styles.actionDanger), warning && secondary && styles.secondaryWarning, disabled && styles.actionDisabled, pressed && { opacity: 0.74 }]}>{iconKey ? <MaterialIcons name={getMobileIconName(iconKey)} size={21} style={contentStyle} /> : null}<Text style={contentStyle}>{label}</Text></Pressable>
}

function Chips({ iconResolver = null, onChange, options, styles, value }) {
  return <View style={styles.tabs}>{options.map((option) => { const selected = value === option.value; const iconStyle = [styles.chipText, selected && styles.chipTextActive]; const iconKey = option.iconKey || iconResolver?.(option.value); return <Pressable accessibilityRole="button" accessibilityLabel={option.label} accessibilityState={{ selected }} aria-selected={selected} key={option.value} onPress={() => onChange(option.value)} style={[styles.chip, selected && styles.chipActive]}>{iconKey ? <MaterialIcons name={getMobileIconName(iconKey)} size={20} style={iconStyle} /> : null}<Text style={iconStyle}>{option.label}</Text></Pressable> })}</View>
}

function Field({ keyboardType = 'default', label, multiline = false, onChangeText, styles, value, maxLength, editable }) {
  return <View style={styles.field}><Text style={styles.fieldLabel}>{label}</Text><TextInput accessibilityLabel={label} keyboardType={keyboardType} multiline={multiline} maxLength={maxLength} editable={editable} onChangeText={onChangeText} style={[styles.input, multiline && styles.inputMultiline]} value={String(value ?? '')} /></View>
}

function LinkedPlayerField({ emptyMessage, field, form, label: fieldLabel, onChange, playerChoices, prefix, styles }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const valueKey = field === 'shirt' ? `${prefix}ShirtNumber` : `${prefix}Name`
  const value = String(form?.[valueKey] ?? '')
  const choices = filterCoachMatchDayPlayerChoices(playerChoices, query)
  const choose = (player) => {
    onChange(pickCoachMatchDayLinkedPlayer(form, prefix, player))
    setOpen(false)
  }
  return <View style={styles.field}>
    <Text style={styles.fieldLabel}>{fieldLabel}</Text>
    <View style={styles.linkedInputRow}>
      <TextInput
        accessibilityLabel={fieldLabel}
        onChangeText={(nextValue) => { onChange(updateCoachMatchDayLinkedPlayer(form, prefix, field, nextValue, playerChoices)); setQuery(nextValue); setOpen(true) }}
        onFocus={() => setOpen(true)}
        style={[styles.input, styles.linkedInput]}
        value={value}
      />
      <Pressable accessibilityLabel={`Show ${fieldLabel} choices`} accessibilityRole="button" onPress={() => { setQuery(''); setOpen((current) => !current) }} style={styles.playerChoiceToggle}><Text style={styles.playerChoiceToggleText}>{open ? 'Hide' : 'Choose'}</Text></Pressable>
    </View>
    {open ? <ScrollView accessibilityLabel={`${fieldLabel} players`} keyboardShouldPersistTaps="handled" nestedScrollEnabled style={[styles.playerChoiceList, { maxHeight: 260 }]}>
      {choices.length === 0 ? <Text style={styles.playerChoiceEmpty}>{emptyMessage}</Text> : choices.map((player, index) => <Pressable accessibilityRole="button" key={`${player.id}:${player.playerName}:${player.shirtNumber}`} onPress={() => choose(player)} style={[styles.playerChoiceRow, index === choices.length - 1 && { borderBottomWidth: 0 }]}><Text style={styles.playerChoiceName}>{player.playerName || 'Name not set'}</Text><Text style={styles.playerChoiceMeta}>{player.isTrial ? 'Trial player · ' : ''}{player.shirtNumber ? `Shirt ${player.shirtNumber}` : 'Shirt not set'}</Text></Pressable>)}
    </ScrollView> : null}
  </View>
}

function LinkedPlayerFields({ emptyMessage, form, nameLabel, onChange, playerChoices, prefix, shirtLabel, styles }) {
  return <>
    <LinkedPlayerField emptyMessage={emptyMessage} field="name" form={form} label={nameLabel} onChange={onChange} playerChoices={playerChoices} prefix={prefix} styles={styles} />
    <LinkedPlayerField emptyMessage={emptyMessage} field="shirt" form={form} label={shirtLabel} onChange={onChange} playerChoices={playerChoices} prefix={prefix} styles={styles} />
  </>
}

function MatchDayActionSheet({ busy, capturedClock, children, onClose, styles, title }) {
  return <Modal animationType="slide" onRequestClose={() => { if (!busy) onClose() }} transparent visible>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.actionModalScreen}>
      <Pressable accessibilityLabel={`Close ${title}`} disabled={busy} onPress={onClose} style={styles.modalBackdrop} />
      <View accessibilityViewIsModal style={styles.actionModalCard}>
        <View style={styles.actionModalHeader}>
          <View style={{ flex: 1, gap: 7 }}><Text style={styles.gameModeEyebrow}>Game mode</Text><Text accessibilityRole="header" style={styles.title}>{title}</Text>{capturedClock ? <Text style={styles.capturedPill}>Time captured at {capturedClock}</Text> : null}</View>
          <Button disabled={busy} label="Close" onPress={onClose} secondary styles={styles} />
        </View>
        <ScrollView contentContainerStyle={styles.actionModalContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ flexShrink: 1 }}>{children}</ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>
}

const MatchListRow = memo(function MatchListRow({ clubLogoUrl, match, onOpen, styles }) {
  const status = normalize(match.status)
  const view = getMatchDayLifecycleState(match) === 'not_started' ? null : getCoachMatchDayPresentation(match)
  return <Pressable accessibilityRole="button" onPress={() => onOpen(match)} style={styles.card}>
    <MatchTeamsLine match={match} clubLogoUrl={clubLogoUrl} compact singleLine textStyle={styles.cardTitle} />
    <Text style={styles.meta}>{formatUkDate(match.matchDate, 'Date TBC')} | {match.kickoffTimeTbc ? 'Kick-off TBC' : match.kickoffTime?.slice(0, 5) || 'Time TBC'}{status && status !== 'scheduled' ? ' | ' + label(match.status) : ''}</Text>
    {view ? <Text style={styles.body}>{view.displayScore} | {view.phaseLabel}</Text> : null}
  </Pressable>
})

function MatchList({ clubLogoUrl, filter, loadingOlder, matches, onLoadOlder, onOpen, setFilter, styles }) {
  const visible = filterCoachMatchDays(matches, filter)
  return <View style={styles.stack}>
    <Chips onChange={setFilter} options={[{ iconKey: getMatchDayFilterIconKey('current'), label: 'Today and live', value: 'current' }, { iconKey: getMatchDayFilterIconKey('upcoming'), label: 'Upcoming', value: 'upcoming' }, { iconKey: getMatchDayFilterIconKey('previous'), label: 'Previous', value: 'previous' }, { iconKey: getMatchDayFilterIconKey('all'), label: 'All', value: 'all' }]} styles={styles} value={filter} />
    {visible.length === 0 ? <View style={styles.emptyState}><MaterialIcons name="sports-soccer" size={40} style={styles.secondaryText} /><Text style={styles.cardTitle}>No fixtures match this view.</Text><Text style={styles.meta}>Select a filter above to view fixtures.</Text></View> : null}
    {visible.map(match => <MatchListRow key={match.id} clubLogoUrl={clubLogoUrl} match={match} onOpen={onOpen} styles={styles} />)}
    {onLoadOlder && ['previous', 'all'].includes(filter) ? <Button compact disabled={loadingOlder} label={loadingOlder ? 'Loading older matches...' : 'Load older matches'} onPress={onLoadOlder} secondary styles={styles} /> : null}
  </View>
}

function isLiveMatch(match) {
  return ['extra_time', 'half_time', 'live', 'penalties', 'second_half'].includes(normalize(match?.status))
}

function formatFixtureDate(value) {
  const normalized = normalize(value)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return normalized || 'Date TBC'
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Europe/London',
    weekday: 'short',
    year: 'numeric',
  }).format(new Date(`${normalized}T12:00:00Z`))
}

function FixtureNavigation({ deleteDisabled, onDelete, panel, onChange, styles }) {
  const [moreOpen, setMoreOpen] = useState(false)
  const secondarySelected = MATCH_DAY_PANEL_OPTIONS.slice(5).some(option => option.value === panel)
  return <View>
    <View style={styles.panelNavigation}>
      {MATCH_DAY_PANEL_OPTIONS.slice(0, 5).map(option => <Pressable accessibilityRole="button" accessibilityLabel={option.label} accessibilityState={{ selected: panel === option.value }} aria-selected={panel === option.value} key={option.value} onPress={() => { setMoreOpen(false); onChange(option.value) }} style={[styles.panelTab, panel === option.value && styles.chipActive]}>
        <MaterialIcons name={getMobileIconName(getMatchDayPanelIconKey(option.value))} size={23} color={StyleSheet.flatten(panel === option.value ? styles.chipTextActive : styles.secondaryText).color} />
        <Text adjustsFontSizeToFit minimumFontScale={0.85} numberOfLines={1} style={[styles.panelTabText, panel === option.value && styles.chipTextActive]}>{option.label}</Text>
      </Pressable>)}
      <Pressable accessibilityRole="button" accessibilityLabel="More match options" accessibilityState={{ expanded: moreOpen, selected: secondarySelected }} aria-selected={secondarySelected} onPress={() => setMoreOpen(value => !value)} style={[styles.panelTab, (secondarySelected || moreOpen) && styles.chipActive]}>
        <MaterialIcons name="more-horiz" size={23} color={StyleSheet.flatten(secondarySelected || moreOpen ? styles.chipTextActive : styles.secondaryText).color} /><Text adjustsFontSizeToFit minimumFontScale={0.85} numberOfLines={1} style={[styles.panelTabText, secondarySelected && styles.chipTextActive]}>More</Text>
      </Pressable>
    </View>
    {moreOpen ? <View style={styles.tabs}>
      {MATCH_DAY_PANEL_OPTIONS.slice(5).map(option => <Button compact iconKey={getMatchDayPanelIconKey(option.value)} key={option.value} label={option.label} onPress={() => { onChange(option.value); setMoreOpen(false) }} styles={styles} />)}
      <Button compact label="Saved actions" onPress={() => { onChange('saved-actions'); setMoreOpen(false) }} styles={styles} />
      {onDelete ? <Pressable accessibilityRole="button" accessibilityLabel="Delete match" accessibilityHint="Opens a confirmation" accessibilityState={{ disabled: deleteDisabled }}
        disabled={deleteDisabled} onPress={() => { setMoreOpen(false); onDelete() }} style={[styles.compactAction, { width: 44, justifyContent: 'center' }, deleteDisabled && { opacity: 0.5 }]}>
        <MaterialIcons name="delete-outline" size={23} color={StyleSheet.flatten(styles.dangerText).color} />
      </Pressable> : null}
    </View> : null}
  </View>
}

function FixtureDetailRow({ icon, children, styles }) {
  return <View style={styles.detailRow}><MaterialIcons name={icon} size={23} color={StyleSheet.flatten(styles.secondaryText).color} /><Text selectable style={styles.detailText}>{children}</Text></View>
}

function FixtureHero({ clubLogoUrl, match, now, styles }) {
  const [currentNow, setCurrentNow] = useState(() => Date.now())
  useEffect(() => {
    if (Number.isFinite(now) || !isLiveMatch(match)) return undefined
    const clockId = setInterval(() => setCurrentNow(Date.now()), 1000)
    return () => clearInterval(clockId)
  }, [match, now])
  const view = getCoachMatchDayPresentation(match, Number.isFinite(now) ? now : currentNow)
  const live = isLiveMatch(match)
  return <View style={[styles.fixtureHero, live && styles.fixtureHeroLive]}>
    <View style={styles.fixtureBanner}>
      <Image accessible={false} pointerEvents="none" resizeMode="cover" source={matchdayStadium}
        style={styles.fixtureStadium} testID="coach-matchday-stadium-art" />
      <View style={styles.fixtureBannerContent}>
        <MatchTeamsLine match={match} clubLogoUrl={clubLogoUrl} hero textStyle={styles.fixtureTitle} />
      </View>
    </View>
    {live || (normalize(match.status) && normalize(match.status) !== 'scheduled') ? <Text style={styles.liveSync}>{live ? 'Live sync on' : label(match.status)}</Text> : null}
    <FixtureDetailRow icon="calendar-month" styles={styles}>{formatFixtureDate(match.matchDate)} | {match.kickoffTimeTbc ? 'Kick-off TBC' : match.kickoffTime?.slice(0, 5) || 'Time TBC'}</FixtureDetailRow>
    <FixtureDetailRow icon="place" styles={styles}>{match.venueAddress || match.venueName || 'Venue TBC'}</FixtureDetailRow>
    {getMatchDayLifecycleState(match) !== 'not_started' ? <View style={styles.card}>
      <View style={styles.gameStatHeading}><MaterialIcons name={getMobileIconName('match.score')} size={20} style={styles.secondaryText} /><Text style={styles.gameStatLabel}>Score</Text></View>
      <Text accessibilityLiveRegion="polite" style={styles.score}>{view.displayScore}</Text>
      <View style={styles.gameStats}>
        <View style={styles.gameStat}><View style={styles.gameStatHeading}><MaterialIcons name={getMobileIconName('match.timer')} size={18} style={styles.secondaryText} /><Text style={styles.gameStatLabel}>Match timer</Text></View><Text accessibilityLiveRegion="polite" style={styles.gameStatValue}>{view.clock}</Text></View>
        <View style={styles.gameStat}><View style={styles.gameStatHeading}><MaterialIcons name={getMobileIconName('match.period')} size={18} style={styles.secondaryText} /><Text style={styles.gameStatLabel}>Period</Text></View><Text style={styles.gameStatValue}>{view.phaseLabel}</Text></View>
      </View>
    </View> : null}
  </View>
}

function VolunteerPanel({ actions, busy, match, onSelect, onDirectSelect, onRefresh, saving, status, styles }) {
  const [openRole, setOpenRole] = useState('')
  const assignmentByRole = new Map((match.roleAssignments || []).map((item) => [item.role, item]))
  return <View style={styles.stack}>
    <Text style={styles.cardTitle}>Volunteer roles</Text>
    <Text style={styles.body}>{config.isProduction ? 'Choose someone who offered to help, or select another eligible parent. Selecting another parent assigns them immediately without asking them to accept. Email and app alerts follow their notification settings.' : 'This test app does not send scorer requests, availability reminders, email, or push notifications.'}</Text>
    {status ? <Text accessibilityLiveRegion="polite" style={styles.body}>{status}</Text> : null}
    {match.volunteerEligibilityError ? <Text style={styles.dangerText}>{match.volunteerEligibilityError}</Text> : null}
    {onRefresh ? <Button disabled={busy} label="Refresh volunteer options" onPress={onRefresh} secondary styles={styles} /> : null}
    {['scorer', 'linesman', 'referee'].map((role) => {
      const assignment = assignmentByRole.get(role)
      const requests = match.availabilityRequests || []
      const assignmentRequest = requests.find((request) => request.parentLinkId === assignment?.parentLinkId)
      const removalTarget = assignment ? { ...(assignmentRequest || {}), parentLinkId: assignment.parentLinkId, requestId: assignmentRequest?.requestId || '' } : null
      const volunteers = requests.filter((request) => role !== 'scorer' || request.scorerEligible).filter((request) => request[`volunteer${role.charAt(0).toUpperCase() + role.slice(1)}Response`] === 'yes')
      const otherParents = getCoachOtherEligibleParents(match.eligibleParents, volunteers, assignment)
      return <View key={role} style={[styles.card, styles.volunteerRole]}>
        <Text style={styles.cardTitle}>{role.charAt(0).toUpperCase() + role.slice(1)}</Text>
        <Text accessibilityLiveRegion="polite" style={styles.body}>{saving?.role === role
          ? saving.selected ? 'Assigning...' : 'Removing assignment...'
          : getCoachVolunteerAssignmentLabel(assignment, requests)}</Text>
        {removalTarget ? <Button disabled={busy || !actions.canSelectVolunteers} label="Remove assignment" onPress={() => onSelect(removalTarget, role, false)} secondary styles={styles} /> : null}
        {volunteers.map((request) => <Button disabled={busy || !actions.canSelectVolunteers} key={`${role}-${request.id}`} iconKey="settings.account" volunteer label={`${assignment ? 'Change to' : 'Select'} ${getCoachVolunteerSelectionLabel(request)}`} onPress={() => onSelect(request, role, true)} secondary styles={styles} />)}
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: openRole === role, disabled: busy || !actions.canSelectVolunteers }} disabled={busy || !actions.canSelectVolunteers} onPress={() => setOpenRole(openRole === role ? '' : role)} style={[styles.row, { minHeight: 44 }]}>
          <Text style={styles.fieldLabel}>Choose another parent</Text><MaterialIcons name={openRole === role ? 'expand-less' : 'expand-more'} size={24} color={styles.body.color} />
        </Pressable>
        {openRole === role ? otherParents.length ? otherParents.map((parent) => <Button volunteer iconKey="settings.account" disabled={busy || !actions.canSelectVolunteers} key={parent.parentLinkId} label={`Select ${getCoachVolunteerSelectionLabel(parent)}`} onPress={() => onDirectSelect({ ...parent, directParentLinkId: parent.parentLinkId }, role)} secondary styles={styles} />) : <Text style={styles.body}>No other eligible parents available.</Text> : null}
      </View>
    })}
  </View>
}

function LiveTimeline({ match, styles }) {
  const visibleEvents = (match.events || []).slice(-50).reverse()
  return <View style={styles.card}>
    <View style={styles.sectionHeader}><Text style={styles.cardTitle}>Match Timeline</Text><Text style={styles.liveSync}>Coach view</Text></View>
    {visibleEvents.length === 0 ? <Text style={styles.body}>No match events yet. Goals, cards and match actions will appear here once recorded.</Text> : null}
    {visibleEvents.map((event) => {
      const presentation = buildCompletedMatchEventPresentation(event, match, { includeNotes: false })
      return <View key={event.id} style={styles.timelineItem}>
        <Text style={styles.timelineMinute}>{presentation.minuteLabel}</Text>
        <Text style={styles.cardTitle}>{presentation.title}</Text>
        <Text style={styles.body}>{presentation.detail || event.notes || label(event.teamSide)}</Text>
        <Text style={styles.meta}>{event.homeScore} - {event.awayScore} | {label(event.eventStatus)}</Text>
      </View>
    })}
  </View>
}

function SavedEventCorrection({ command, selectedPlayers, onCorrect, styles }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState(() => {
    const value = { ...command.payload }
    for (const prefix of ['player', 'playerOn', 'scorer']) {
      const key = prefix === 'player' ? 'participantType' : `${prefix}ParticipantType`
      const named = /^(Coach|Other): (.+)$/.exec(value[`${prefix}Name`] || '')
      value[key] = named ? named[1].toLowerCase() : 'player'
      if (named) value[`${prefix}Name`] = named[2]
    }
    return value
  })
  const goal = form.eventType === 'goal'
  const correctionLabel = goal ? 'Correct saved goal' : 'Correct saved event'
  if (!open) return <Button label={correctionLabel} onPress={() => setOpen(true)} secondary styles={styles} />
  const substitution = form.eventType === 'substitution'
  const linkedScorer = goal && getGoalScorerSide(form) === 'club'
  const scorerType = form.scorerParticipantType === 'coach' ? 'other' : form.scorerParticipantType
  const changeForm = (next) => { if (!busy) setForm(next) }
  const save = async () => {
    if (busy) return
    setBusy(true); setError('')
    try { await onCorrect(command.id, validateCoachMatchDayEventParticipants(
      validateCoachMatchDayEventForm(goal ? { ...form, scorerParticipantType: scorerType } : form), selectedPlayers,
    )) }
    catch (failure) { setError(errorMessage(failure, 'The correction could not be saved.')) }
    finally { setBusy(false) }
  }
  return <View style={styles.stack}>
    <Text accessibilityRole="header" style={styles.cardTitle}>{correctionLabel}</Text>
    <Text style={styles.body}>{goal ? 'Correct the scorer or assist. The goal time and later actions stay saved.' : 'Choose an eligible team player, or Other for a match-only participant. The original time and later actions will be kept.'}</Text>
    {goal ? <>
      {linkedScorer ? <>
        <Text style={styles.fieldLabel}>Scorer type</Text>
        <Chips value={scorerType} options={[{ label: 'Player', value: 'player' }, { label: 'Other', value: 'other' }]}
          onChange={(value) => changeForm({ ...form, scorerParticipantType: value, scorerPlayerId: '', scorerShirtNumber: '' })} styles={styles} />
      </> : null}
      {linkedScorer && scorerType === 'player'
        ? <LinkedPlayerFields emptyMessage="Choose Other if the scorer is outside the match squad." form={form} onChange={changeForm} playerChoices={selectedPlayers} prefix="scorer" nameLabel="Scorer" shirtLabel="Scorer shirt number" styles={styles} />
        : <Field label={linkedScorer ? 'Other scorer name' : 'Scorer (Optional)'} value={form.scorerName}
          onChangeText={(value) => changeForm({ ...form, scorerName: value, scorerPlayerId: '' })} styles={styles} />}
      {!form.isOwnGoal ? <>
        {linkedScorer
          ? <LinkedPlayerFields emptyMessage="The assist can be left blank." form={form} onChange={changeForm} playerChoices={selectedPlayers} prefix="assist" nameLabel="Assist (Optional)" shirtLabel="Assist shirt number (Optional)" styles={styles} />
          : <Field label="Assist (Optional)" value={form.assistName} onChangeText={(value) => changeForm({ ...form, assistName: value, assistPlayerId: '' })} styles={styles} />}
        {form.assistName || form.assistShirtNumber || form.assistPlayerId
          ? <Button compact label="Clear assist" secondary onPress={() => changeForm({ ...form, assistName: '', assistShirtNumber: '', assistPlayerId: '' })} styles={styles} />
          : null}
      </> : null}
    </> : (substitution ? ['player', 'playerOn'] : ['player']).map(prefix => {
      const key = prefix === 'player' ? 'participantType' : 'playerOnParticipantType'
      const title = prefix === 'playerOn' ? 'Player on' : substitution ? 'Player off' : 'Participant'
      return <View key={prefix} style={styles.stack}>
        <Text style={styles.fieldLabel}>{title} type</Text>
        <Chips value={form[key]} styles={styles} options={[{label:'Player',value:'player'}, ...(!substitution ? [{label:'Coach',value:'coach'}] : []), {label:'Other',value:'other'}]} onChange={value => { if (!busy) setForm({...form,[key]:value,[`${prefix}ShirtNumber`]:'',[`${prefix}PlayerId`]:''}) }} />
        {form[key] === 'player' ? <LinkedPlayerFields form={form} onChange={value => { if (!busy) setForm(value) }} playerChoices={selectedPlayers} prefix={prefix} nameLabel={title} shirtLabel={`${title} shirt number`} emptyMessage="No eligible team players. Choose Other for a match-only participant." styles={styles} />
          : <Field label={`${title} name`} value={form[`${prefix}Name`]} onChangeText={value => { if (!busy) setForm({...form,[`${prefix}Name`]:value}) }} styles={styles} />}
      </View>
    })}
    {error ? <Text accessibilityLiveRegion="assertive" style={styles.dangerText}>{error}</Text> : null}
    <Button disabled={busy} label={busy ? 'Saving correction...' : 'Save correction and sync'} onPress={() => void save()} styles={styles} />
    <Button disabled={busy} label="Cancel correction" onPress={() => setOpen(false)} secondary styles={styles} />
  </View>
}

function LivePanel({ actions, busy, canReviewConclude, eventForm, finishControl, match, onEventForm, onExit, onFinish, onPrepare, onResetStart, onResolveEnd, onReviewConclude, onScore, onShootout, onTimer, players, scoreDraft, setScoreDraft, starting, styles }) {
  const [now, setNow] = useState(() => Date.now())
  const [actionSheet, setActionSheet] = useState(null)
  const [actionError, setActionError] = useState('')
  const [keepAwake, setKeepAwake] = useState(false)
  const [keepAwakeAvailable, setKeepAwakeAvailable] = useState(true)
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id) }, [])
  useEffect(() => {
    let mounted = true
    void isAvailableAsync().then((available) => mounted && setKeepAwakeAvailable(available)).catch(() => mounted && setKeepAwakeAvailable(false))
    return () => {
      mounted = false
      void deactivateKeepAwake('football-player-coach-game-day').catch(() => {})
    }
  }, [])
  const view = getCoachMatchDayPresentation(match, now)
  const selectedPlayers = useMemo(() => getCoachMatchDaySelectedPlayers(players, match), [match, players])
  const opponentPlayers = useMemo(() => getCoachMatchDayOpponentPlayers(match), [match])
  const scorerSide = eventForm.eventType === 'goal' ? getGoalScorerSide(eventForm) : eventForm.teamSide
  const playerChoices = scorerSide === 'opponent' ? opponentPlayers : ['substitution', 'yellow_card', 'red_card'].includes(eventForm.eventType) ? getMatchDaySubstitutionPlayers(match, selectedPlayers) : selectedPlayers
  const playerChoiceEmptyMessage = scorerSide === 'opponent'
    ? 'No opponent players have been saved yet. You can type the details.'
    : 'No eligible team players are available. Select a Match participant or choose Other.'
  const participantOptions = ['goal', 'substitution'].includes(eventForm.eventType)
    ? [{ label: 'Player', value: 'player' }, { label: 'Other', value: 'other' }]
    : [{ label: 'Player', value: 'player' }, { label: 'Coach', value: 'coach' }, { label: 'Other', value: 'other' }]
  const prepareEvent = (eventType) => {
    const pressedAt = Date.now()
    const form = createCoachMatchDayEventForm(eventType, match, pressedAt)
    onEventForm(form)
    setActionError('')
    setActionSheet({ capturedClock: form.capturedClock, kind: 'event', title: MATCH_DAY_EVENT_TITLES[eventType] || 'Match event' })
  }
  const prepareScoreCorrection = () => {
    const capture = captureCoachMatchDayAction(match, 'score_correction', Date.now())
    setActionSheet({ capturedClock: capture.capturedClock, kind: 'score', title: 'Correct score' })
    setActionError('')
  }
  const timerAction = (action) => actions.timerActions.find((item) => item.action === action)
  const halfTimeAction = timerAction('half_time') || timerAction('extra_time_half_time')
  const nextPhaseActions = actions.timerActions.filter((item) => ['start_extra_time', 'start_extra_time_second_half', 'start_penalties'].includes(item.action))
  const runTimer = (action, fallbackLabel) => {
    const item = timerAction(action)
    if (!item) return
    if (['hydration', 'pause', 'resume'].includes(action)) {
      void onTimer(action).catch(() => {})
      return
    }
    onPrepare({ kind: action === 'start' ? 'start-match' : 'timer', label: item.label || fallbackLabel, run: () => onTimer(action) })
  }
  const finishMatch = () => {
    if (!finishControl) return
    if (finishControl.recovery) {
      onResolveEnd(finishControl.recovery)
      return
    }
    if (finishControl.action === 'end_shootout_without_result') {
      onPrepare({ kind: 'end-shootout', label: 'End this match at full time without a shootout winner? Recorded shootout kicks will be voided.', run: () => onFinish(finishControl.action) })
      return
    }
    onPrepare({ kind: 'timer', label: finishControl.label, run: () => onFinish(finishControl.action) })
  }
  const saveEvent = async () => {
    try {
      const saved = await onScore('event')
      if (!saved) throw new Error('The Match Day event was not confirmed by the server.')
      setActionSheet(null)
      setActionError('')
      return true
    } catch (saveError) {
      setActionError(errorMessage(saveError, 'This Match Day event could not be saved. Check the details and try again.'))
      return false
    }
  }
  const saveScore = async () => {
    try {
      const saved = await onScore('score')
      if (!saved) throw new Error('The score correction was not confirmed by the server.')
      setActionSheet(null)
      setActionError('')
      return true
    } catch (saveError) {
      setActionError(errorMessage(saveError, 'This score correction could not be saved. Check the details and try again.'))
      return false
    }
  }
  const toggleKeepAwake = async (enabled) => {
    try {
      if (enabled) await activateKeepAwakeAsync('football-player-coach-game-day')
      else await deactivateKeepAwake('football-player-coach-game-day')
      setKeepAwake(enabled)
    } catch {
      setKeepAwake(false)
      setKeepAwakeAvailable(false)
    }
  }
  return <View style={styles.stack}>
    {actions.blockedReason ? <View style={styles.warning}><Text style={styles.body}>{actions.blockedReason}</Text></View> : null}
    {actions.startBlockedReason ? <View style={styles.warning}><Text style={styles.cardTitle}>Not available to start today</Text><Text style={styles.body}>This fixture is scheduled for {formatFixtureDate(match.matchDate)}. It can only be started on that date. If the match has moved, edit the fixture date first.</Text></View> : null}
    <View style={styles.gameMode}>
      <Text style={styles.gameModeEyebrow}>Game mode</Text>
      <Text style={styles.cardTitle}>Live controller</Text>
      {onResetStart ? <Button compact secondary disabled={busy} label="Reset match start" onPress={onResetStart} styles={styles} /> : null}
      <Button iconKey="panel.overview" label="Exit Game Mode" onPress={onExit} secondary styles={styles} />
      {canReviewConclude && match.status === 'full_time' && !match.concludedAt ? <Button label="Review and conclude" onPress={onReviewConclude} styles={styles} /> : null}
      {getMatchDayLifecycleState(match) !== 'not_started' ? <View style={styles.gameStats}>
        <View style={styles.gameStat}><View style={styles.gameStatHeading}><MaterialIcons name={getMobileIconName('match.score')} size={18} style={styles.secondaryText} /><Text style={styles.gameStatLabel}>Score</Text></View><Text style={styles.gameStatValue}>{view.displayScore}</Text></View>
        <View style={styles.gameStat}><View style={styles.gameStatHeading}><MaterialIcons name={getMobileIconName('match.timer')} size={18} style={styles.secondaryText} /><Text style={styles.gameStatLabel}>Match timer</Text></View><Text style={styles.gameStatValue}>{view.clock}</Text></View>
        <View style={styles.gameStat}><View style={styles.gameStatHeading}><MaterialIcons name={getMobileIconName('match.period')} size={18} style={styles.secondaryText} /><Text style={styles.gameStatLabel}>Period</Text></View><Text style={styles.gameStatValue}>{view.phaseLabel}</Text></View>
      </View> : null}
      <View style={styles.card}>
        <View style={styles.row}><View style={{ flex: 1 }}><Text style={styles.cardTitle}>Keep screen awake</Text><Text style={styles.meta}>{keepAwakeAvailable ? 'Optional for this Game Day session. No match data is changed.' : 'Unavailable on this device.'}</Text></View><Switch accessibilityLabel="Keep screen awake" disabled={!keepAwakeAvailable} onValueChange={toggleKeepAwake} value={keepAwake} /></View>
      </View>
      <Text style={styles.meta}>{getMatchClockDescription(match)}</Text>
      <View style={styles.quickActions}>
        {match.currentMatchPhase === 'penalties' ? <View style={styles.quickAction}><Button disabled={busy} iconKey="match.goal" label="Penalty shootout" onPress={onShootout} styles={styles} /></View> : null}
        <View style={styles.quickAction}><Button disabled={busy || !actions.canRecordEvents} iconKey="match.goal" label="Goal" onPress={() => prepareEvent('goal')} styles={styles} /></View>
        <View style={styles.quickAction}><Button disabled={busy || !actions.canRecordEvents} iconKey="match.yellow-card" label="Yellow" onPress={() => prepareEvent('yellow_card')} secondary styles={styles} warning /></View>
        <View style={styles.quickAction}><Button danger disabled={busy || !actions.canRecordEvents} iconKey="match.red-card" label="Red" onPress={() => prepareEvent('red_card')} secondary styles={styles} /></View>
        <View style={styles.quickAction}><Button disabled={busy || !actions.canRecordEvents} iconKey="match.substitution" label="Sub" onPress={() => prepareEvent('substitution')} secondary styles={styles} /></View>
        <View style={styles.quickAction}><Button disabled={busy || !timerAction('pause')} iconKey="match.pause" label="Pause" onPress={() => runTimer('pause', 'Pause')} secondary styles={styles} /></View>
        <View style={styles.quickAction}><Button disabled={busy || !timerAction('hydration')} iconKey="match.hydration" label="Hydration" onPress={() => runTimer('hydration', 'Hydration')} secondary styles={styles} /></View>
        <View style={styles.quickAction}><Button disabled={busy || !halfTimeAction || halfTimeAction.disabled} iconKey="match.half-time" label="HT" onPress={() => runTimer(halfTimeAction.action, halfTimeAction.label)} secondary styles={styles} /></View>
        <View style={styles.quickAction}><Button danger disabled={busy || !finishControl} iconKey="match.full-time" label={finishControl?.label || 'FT'} onPress={finishMatch} styles={styles} /></View>
        {timerAction('start') ? <View style={styles.quickAction}><Button disabled={busy} label={starting ? 'Starting...' : 'Start match'} onPress={() => runTimer('start', 'Start match')} styles={styles} /></View> : null}
        {timerAction('resume') ? <View style={styles.quickAction}><Button disabled={busy} label="Resume" onPress={() => runTimer('resume', 'Resume')} secondary styles={styles} /></View> : null}
      </View>
      {nextPhaseActions.map((item) => <Button key={item.action} disabled={busy || item.disabled} label={item.label} onPress={() => runTimer(item.action, item.label)} secondary styles={styles} />)}
      <Button disabled={busy || !actions.canCorrectScore} iconKey="match.correct-score" label="Correct score" onPress={prepareScoreCorrection} secondary styles={styles} />
    </View>
    {actionSheet?.kind === 'event' ? <MatchDayActionSheet busy={busy} capturedClock={actionSheet.capturedClock} onClose={() => setActionSheet(null)} styles={styles} title={actionSheet.title}>
      <Text style={styles.body}>The match time was captured when you pressed the action. Add the details without rushing.</Text>
      <Text style={styles.fieldLabel}>{eventForm.eventType === 'goal' ? 'Goal awarded to' : 'Team'}</Text>
      <Chips onChange={(value) => { setActionError(''); onEventForm({ ...eventForm, assistName: '', assistPlayerId: '', assistShirtNumber: '', participantType: 'player', playerName: '', playerOnName: '', playerOnParticipantType: 'player', playerOnShirtNumber: '', playerShirtNumber: '', scorerName: '', scorerParticipantType: 'player', scorerPlayerId: '', scorerShirtNumber: '', teamSide: value }) }} options={[{ label: 'Our Team', value: 'club' }, { label: 'Opponent', value: 'opponent' }]} styles={styles} value={eventForm.teamSide} />
      <Field keyboardType="number-pad" label="Match minute" onChangeText={(value) => onEventForm({ ...eventForm, minute: value })} styles={styles} value={eventForm.minute} />
      <Field keyboardType="number-pad" label="Added minutes" onChangeText={(value) => onEventForm({ ...eventForm, stoppageMinute: value })} styles={styles} value={eventForm.stoppageMinute} />
      {eventForm.teamSide === 'club' && eventForm.eventType !== 'goal' ? <Text style={styles.meta}>Choose Player for an eligible team participant. Choose Coach or Other for a match-only name that will not change a player record.</Text> : null}
      {eventForm.eventType === 'goal' ? <>
        <View style={styles.row}><Text style={styles.fieldLabel}>Own goal</Text><Switch accessibilityLabel="Own goal" disabled={busy} onValueChange={(value) => onEventForm(setGoalOwnGoal({ ...eventForm, assistPlayerId: '' }, value))} value={eventForm.isOwnGoal === true} /></View>
        {eventForm.isOwnGoal ? <Text style={styles.meta}>{scorerSide === 'club' ? 'Our player scored an own goal. The opponent receives the goal.' : 'An opponent scored an own goal. Our team receives the goal.'}</Text> : null}
        {scorerSide === 'club' ? <><Text style={styles.fieldLabel}>Scorer type</Text><Chips onChange={(value) => onEventForm({ ...eventForm, scorerName: '', scorerParticipantType: value, scorerPlayerId: '', scorerShirtNumber: '' })} options={participantOptions} styles={styles} value={eventForm.scorerParticipantType} /></> : null}
        {scorerSide === 'opponent' || eventForm.scorerParticipantType === 'player'
          ? <LinkedPlayerFields emptyMessage={playerChoiceEmptyMessage} form={eventForm} key={`goal-scorer:${scorerSide}`} nameLabel={scorerSide === 'opponent' ? 'Scorer (Optional)' : 'Scorer'} onChange={onEventForm} playerChoices={playerChoices} prefix="scorer" shirtLabel={scorerSide === 'opponent' ? 'Scorer shirt number (Optional)' : 'Scorer shirt number'} styles={styles} />
          : <Field label={eventForm.scorerParticipantType === 'coach' ? 'Coach name' : 'Other participant name'} onChangeText={(value) => onEventForm({ ...eventForm, scorerName: value, scorerShirtNumber: '' })} styles={styles} value={eventForm.scorerName} />}
        {!eventForm.isOwnGoal ? <LinkedPlayerFields emptyMessage={playerChoiceEmptyMessage} form={eventForm} key={`goal-assist:${scorerSide}`} nameLabel={scorerSide === 'opponent' ? 'Assist (Optional)' : 'Assist'} onChange={onEventForm} playerChoices={playerChoices} prefix="assist" shirtLabel={scorerSide === 'opponent' ? 'Assist shirt number (Optional)' : 'Assist shirt number'} styles={styles} /> : null}
        <View style={styles.row}><Text style={styles.fieldLabel}>Penalty</Text><Switch disabled={busy || eventForm.isOwnGoal} accessibilityLabel="Penalty" onValueChange={(value) => onEventForm({ ...eventForm, isPenaltyGoal: value })} value={eventForm.isPenaltyGoal} /></View>
      </> : <>
        {eventForm.teamSide === 'club' ? <><Text style={styles.fieldLabel}>{eventForm.eventType === 'substitution' ? 'Participant off type' : 'Participant type'}</Text><Chips onChange={(value) => onEventForm({ ...eventForm, participantType: value, playerName: '', playerShirtNumber: '' })} options={participantOptions} styles={styles} value={eventForm.participantType} /></> : null}
        {eventForm.teamSide === 'opponent' || eventForm.participantType === 'player'
          ? <LinkedPlayerFields emptyMessage={playerChoiceEmptyMessage} form={eventForm} key={`event-player:${eventForm.eventType}:${eventForm.teamSide}`} nameLabel={eventForm.teamSide === 'opponent' ? `${eventForm.eventType === 'substitution' ? 'Player off' : 'Player'} (Optional)` : eventForm.eventType === 'substitution' ? 'Player off' : 'Player'} onChange={onEventForm} playerChoices={playerChoices} prefix="player" shirtLabel={eventForm.teamSide === 'opponent' ? `${eventForm.eventType === 'substitution' ? 'Player off shirt number' : 'Player shirt number'} (Optional)` : eventForm.eventType === 'substitution' ? 'Player off shirt number' : 'Player shirt number'} styles={styles} />
          : <Field label={eventForm.participantType === 'coach' ? 'Coach name' : 'Other participant name'} onChangeText={(value) => onEventForm({ ...eventForm, playerName: value, playerShirtNumber: '' })} styles={styles} value={eventForm.playerName} />}
        {eventForm.eventType === 'substitution' && eventForm.teamSide === 'club' ? <><Text style={styles.fieldLabel}>Participant on type</Text><Chips onChange={(value) => onEventForm({ ...eventForm, playerOnName: '', playerOnParticipantType: value, playerOnShirtNumber: '' })} options={[{ label: 'Player', value: 'player' }, { label: 'Other', value: 'other' }]} styles={styles} value={eventForm.playerOnParticipantType} /></> : null}
        {eventForm.eventType === 'substitution' ? (eventForm.teamSide === 'opponent' || eventForm.playerOnParticipantType === 'player'
          ? <LinkedPlayerFields emptyMessage={playerChoiceEmptyMessage} form={eventForm} key={`event-player-on:${eventForm.teamSide}`} nameLabel={eventForm.teamSide === 'opponent' ? 'Player on (Optional)' : 'Player on'} onChange={onEventForm} playerChoices={playerChoices} prefix="playerOn" shirtLabel={eventForm.teamSide === 'opponent' ? 'Player on shirt number (Optional)' : 'Player on shirt number'} styles={styles} />
          : <Field label="Other participant on name" onChangeText={(value) => onEventForm({ ...eventForm, playerOnName: value, playerOnShirtNumber: '' })} styles={styles} value={eventForm.playerOnName} />) : null}
      </>}
      <Field label="Notes" multiline onChangeText={(value) => onEventForm({ ...eventForm, notes: value })} styles={styles} value={eventForm.notes} />
      {actionError ? <View accessibilityLiveRegion="assertive" style={styles.warning}><Text style={styles.dangerText}>{actionError}</Text></View> : null}
      <Button disabled={busy || !actions.canRecordEvents} label={busy ? 'Saving...' : `Record ${eventForm.eventType.replaceAll('_', ' ')}`} onPress={saveEvent} styles={styles} />
    </MatchDayActionSheet> : null}
    {actionSheet?.kind === 'score' ? <MatchDayActionSheet busy={busy} capturedClock={actionSheet.capturedClock} onClose={() => setActionSheet(null)} styles={styles} title="Correct score">
      <Text style={styles.body}>Use this only when the displayed score is wrong. The correction remains in the Match Day audit history.</Text>
      <View style={styles.row}><View style={{ flex: 1 }}><Field label="Home" onChangeText={(value) => setScoreDraft({ ...scoreDraft, home: value })} styles={styles} value={scoreDraft.home} /></View><View style={{ flex: 1 }}><Field label="Away" onChangeText={(value) => setScoreDraft({ ...scoreDraft, away: value })} styles={styles} value={scoreDraft.away} /></View></View>
      {actionError ? <View accessibilityLiveRegion="assertive" style={styles.warning}><Text style={styles.dangerText}>{actionError}</Text></View> : null}
      <Button disabled={busy || !actions.canCorrectScore} label={busy ? 'Saving...' : 'Save score correction'} onPress={saveScore} styles={styles} />
    </MatchDayActionSheet> : null}
    <LiveTimeline match={match} styles={styles} />
  </View>
}

const CONCLUDED_EVENT_TYPES = [
  { label: 'Goal', value: 'goal' },
  { label: 'Yellow card', value: 'yellow_card' },
  { label: 'Red card', value: 'red_card' },
  { label: 'Substitution', value: 'substitution' },
  { label: 'Water break', value: 'water_break' },
  { label: 'Note', value: 'note' },
]

function ConcludedTimeline({ busy, canEdit, match, onSave, players, styles }) {
  const [draft, setDraft] = useState(null)
  const [error, setError] = useState('')
  const selectable = players.filter(player => player.teamId === match.teamId && player.id && player.playerName)
  const eventTypes = new Set(CONCLUDED_EVENT_TYPES.map(option => option.value))
  const events = [...(match.events || [])].sort(compareCompletedMatchEventsChronologically)
  const details = draft?.details
  const update = (value) => setDraft(current => ({ ...current, details: value }))
  const change = (patch) => update({ ...details, ...patch })
  const start = (operation, event) => {
    setError('')
    setDraft({
      changeId: createCoachMatchDayCommandId(),
      expectedUpdatedAt: match.updatedAt,
      operation,
      eventId: event?.id || '',
      details: operation === 'score'
        ? { homeScore: String(match.homeScore), awayScore: String(match.awayScore), reason: '' }
        : {
          eventType: event?.eventType || 'goal', teamSide: event?.teamSide || 'club',
          minute: String(event?.minute ?? ''), stoppageMinute: String(event?.stoppageMinute ?? ''),
          scorerName: event?.scorerName || '', scorerPlayerId: event?.scorerPlayerId || '', scorerShirtNumber: event?.scorerShirtNumber || '',
          assistName: event?.assistName || '', assistPlayerId: event?.assistPlayerId || '', assistShirtNumber: event?.assistShirtNumber || '',
          isOwnGoal: event?.isOwnGoal === true, isPenaltyGoal: event?.isPenaltyGoal === true, notes: event?.notes || '', reason: '',
        },
    })
  }
  const save = async () => {
    if (!details.reason.trim()) { setError('Enter a reason for the correction.'); return }
    if (draft.operation === 'save' && (!/^\d{1,3}$/.test(details.minute.trim()) || (details.stoppageMinute !== '' && !/^\d{1,2}$/.test(details.stoppageMinute.trim())))) {
      setError('Enter a match minute and valid added minutes.')
      return
    }
    if (draft.operation === 'score' && ![details.homeScore, details.awayScore].every(value => /^\d{1,2}$/.test(value.trim()))) {
      setError('Enter a whole home and away score from 0 to 99.')
      return
    }
    setError('')
    try {
      await onSave({ ...draft, details: { ...details, reason: details.reason.trim() } })
      setDraft(null)
    } catch (saveError) {
      setError(errorMessage(saveError, 'The match correction could not be saved.'))
    }
  }
  const eventFields = draft?.operation === 'save'
  const goal = details?.eventType === 'goal'
  const substitution = details?.eventType === 'substitution'
  const scorerOnClub = goal ? getGoalScorerSide(details) === 'club' : details?.teamSide === 'club'
  const scoredByPlayer = goal || substitution || ['yellow_card', 'red_card'].includes(details?.eventType)
  const chooseSide = (teamSide) => change({ teamSide, scorerPlayerId: '', scorerName: '', scorerShirtNumber: '', assistPlayerId: '', assistName: '', assistShirtNumber: '' })
  return <View style={styles.stack}>
    <Text accessibilityRole="header" style={styles.cardTitle}>Match timeline</Text>
    {canEdit ? <View style={styles.filterRow}>
      <Button compact disabled={busy} label="Add timeline event" onPress={() => start('save')} styles={styles} />
      <Button compact disabled={busy} label="Correct final score" onPress={() => start('score')} secondary styles={styles} />
    </View> : null}
    {draft && canEdit ? <View style={styles.stack}>
      <Text accessibilityRole="header" style={styles.cardTitle}>{draft.operation === 'score' ? 'Correct final score' : draft.operation === 'void' ? 'Remove timeline event' : draft.eventId ? 'Edit timeline event' : 'Add timeline event'}</Text>
      {eventFields ? <>
        <Chips onChange={(eventType) => change({ eventType, isOwnGoal: false, isPenaltyGoal: false, assistName: '', assistPlayerId: '', assistShirtNumber: '' })} options={CONCLUDED_EVENT_TYPES} styles={styles} value={details.eventType} />
        {scoredByPlayer ? <Chips onChange={chooseSide} options={[{ label: 'Our team', value: 'club' }, { label: 'Opponent', value: 'opponent' }]} styles={styles} value={details.teamSide} /> : null}
        <Field keyboardType="number-pad" label="Match minute" onChangeText={(minute) => change({ minute })} styles={styles} value={details.minute} />
        <Field keyboardType="number-pad" label="Added minutes (optional)" onChangeText={(stoppageMinute) => change({ stoppageMinute })} styles={styles} value={details.stoppageMinute} />
        {goal ? <><View style={styles.row}><Text style={styles.fieldLabel}>Own goal</Text><Switch accessibilityLabel="Own goal" disabled={busy} onValueChange={(value) => update({ ...setGoalOwnGoal(details, value), scorerPlayerId: '', scorerName: '', scorerShirtNumber: '', assistPlayerId: '' })} value={details.isOwnGoal} /></View>
          <View style={styles.row}><Text style={styles.fieldLabel}>Penalty</Text><Switch accessibilityLabel="Penalty" disabled={busy || details.isOwnGoal} onValueChange={(isPenaltyGoal) => change({ isPenaltyGoal })} value={details.isPenaltyGoal} /></View></> : null}
        {scoredByPlayer ? <LinkedPlayerFields form={details} nameLabel={goal ? 'Scorer' : substitution ? 'Player off' : 'Player or coach'} onChange={update} playerChoices={scorerOnClub ? selectable : []} prefix="scorer" shirtLabel="Shirt number" styles={styles} /> : null}
        {(goal && !details.isOwnGoal) || substitution ? <LinkedPlayerFields form={details} nameLabel={substitution ? 'Player on' : 'Assist (optional)'} onChange={update} playerChoices={details.teamSide === 'club' ? selectable : []} prefix="assist" shirtLabel="Shirt number" styles={styles} /> : null}
        <Field label="Notes (optional)" multiline onChangeText={(notes) => change({ notes })} styles={styles} value={details.notes} />
      </> : null}
      {draft.operation === 'score' ? <>
        <Field keyboardType="number-pad" label="Home score" onChangeText={(homeScore) => change({ homeScore })} styles={styles} value={details.homeScore} />
        <Field keyboardType="number-pad" label="Away score" onChangeText={(awayScore) => change({ awayScore })} styles={styles} value={details.awayScore} />
      </> : null}
      <Field label="Reason for the correction" multiline onChangeText={(reason) => change({ reason })} styles={styles} value={details.reason} />
      {error ? <Text accessibilityLiveRegion="assertive" style={styles.dangerText}>{error}</Text> : null}
      <View style={styles.filterRow}><Button disabled={busy} label={draft.operation === 'void' ? 'Remove event' : 'Save correction'} onPress={save} styles={styles} /><Button disabled={busy} label="Cancel" onPress={() => setDraft(null)} secondary styles={styles} /></View>
    </View> : null}
    {events.length === 0 ? <Text style={styles.body}>No Match Day events have been recorded.</Text> : null}
    {events.map(event => {
      const presentation = buildCompletedMatchEventPresentation(event, match, { includeNotes: true })
      const removed = event.eventStatus === 'voided' || Boolean(event.voidedAt)
      return <View key={event.id} style={{ borderBottomColor: styles.card.borderBottomColor, borderBottomWidth: 1, paddingVertical: 10, gap: 6 }}>
        <Text style={styles.cardTitle}>{presentation.title} {presentation.minuteLabel}</Text>
        <Text style={styles.body}>{removed ? 'Removed from result' : presentation.detail || event.notes || `${event.homeScore} - ${event.awayScore}`}</Text>
        {canEdit && !removed && eventTypes.has(event.eventType) ? <View style={styles.filterRow}>
          <Button compact disabled={busy} label="Edit event" onPress={() => start('save', event)} secondary styles={styles} />
          <Button compact disabled={busy} label="Remove event" onPress={() => start('void', event)} secondary styles={styles} />
        </View> : null}
      </View>
    })}
  </View>
}

function TimelinePanel({ busy, match, onCorrectGoal, onPrepare, onUndo, players = [], styles }) {
  const [undoEvent, setUndoEvent] = useState(null)
  const [correctEvent, setCorrectEvent] = useState(null)
  const [goalDraft, setGoalDraft] = useState(null)
  const [correctionReason, setCorrectionReason] = useState('')
  const [reasonCode, setReasonCode] = useState('')
  const [note, setNote] = useState('')
  const selectedPlayers = getCoachMatchDaySelectedPlayers(players, match)
  const visibleEvents = (match.events || []).slice(-200)
  const renderGoalCorrection = () => (correctEvent && goalDraft ? <View style={styles.stack}><Text style={styles.cardTitle}>Correct goal details</Text><Chips onChange={(value) => setGoalDraft({ ...goalDraft, teamSide: value, scorerPlayerId: '', assistPlayerId: '' })} options={[{ label: 'Our Team', value: 'club' }, { label: 'Opponent', value: 'opponent' }]} styles={styles} value={goalDraft.teamSide} /><Field label="Minute" onChangeText={(value) => setGoalDraft({ ...goalDraft, minute: value })} styles={styles} value={goalDraft.minute} /><Field keyboardType="number-pad" label="Added minutes" onChangeText={(value) => setGoalDraft({ ...goalDraft, stoppageMinute: value })} styles={styles} value={goalDraft.stoppageMinute} /><View style={styles.row}><Text style={styles.fieldLabel}>Own goal</Text><Switch accessibilityLabel="Corrected goal is an own goal" disabled={busy} onValueChange={(value) => setGoalDraft({ ...setGoalOwnGoal(goalDraft, value), assistPlayerId: '' })} value={goalDraft.isOwnGoal} /></View><View style={styles.row}><Text style={styles.fieldLabel}>Penalty</Text><Switch accessibilityLabel="Corrected goal is a penalty" disabled={busy || goalDraft.isOwnGoal} onValueChange={(value) => setGoalDraft({ ...goalDraft, isPenaltyGoal: value })} value={goalDraft.isPenaltyGoal} /></View><Text style={styles.body}>Select a player to link statistics. Unlinked names receive no player statistics.</Text><LinkedPlayerFields form={goalDraft} onChange={setGoalDraft} playerChoices={getGoalScorerSide(goalDraft) === 'club' ? selectedPlayers : []} prefix="scorer" nameLabel="Scorer" shirtLabel="Scorer shirt number" styles={styles} /><Button label="Clear scorer link" secondary styles={styles} onPress={() => setGoalDraft({ ...goalDraft, scorerPlayerId: '' })} />{!goalDraft.isOwnGoal ? <><LinkedPlayerFields form={goalDraft} onChange={setGoalDraft} playerChoices={goalDraft.teamSide === 'club' ? selectedPlayers : []} prefix="assist" nameLabel="Assist" shirtLabel="Assist shirt number" styles={styles} /><Button label="Clear assist link" secondary styles={styles} onPress={() => setGoalDraft({ ...goalDraft, assistPlayerId: '' })} /></> : null}<Field label="Correction reason" onChangeText={setCorrectionReason} styles={styles} value={correctionReason} /><Button disabled={busy || !correctionReason} label="Review goal correction" onPress={() => onPrepare({ kind: 'correct-goal', label: 'Correct goal and retain audit history', run: async () => { const validated = validateCoachMatchDayEventForm({ ...goalDraft, eventType: 'goal' }); await onCorrectGoal(correctEvent, validated, correctionReason); setCorrectEvent(null); setGoalDraft(null) } })} styles={styles} /><Button label="Cancel" onPress={() => { setCorrectEvent(null); setGoalDraft(null) }} secondary styles={styles} /></View> : null)
  return <View style={styles.stack}>
    {(match.events || []).length === 0 ? <Text style={styles.body}>No Match Day events have been recorded.</Text> : null}
    {(match.events || []).length > visibleEvents.length ? <Text accessibilityLiveRegion="polite" style={styles.meta}>Showing the latest {visibleEvents.length} timeline events.</Text> : null}
    {visibleEvents.map((event) => { const undo = getCoachMatchDayUndoModel(event); const presentation = buildCompletedMatchEventPresentation(event, match, { includeNotes: false }); const isCorrecting = correctEvent?.id === event.id; const isUndoing = undoEvent?.id === event.id; return <View key={event.id} style={styles.card}><Text style={styles.cardTitle}>{presentation.title} {presentation.minuteLabel}</Text><Text style={styles.body}>{presentation.detail || event.notes || event.teamSide}</Text><Text style={styles.meta}>{event.homeScore} - {event.awayScore} | {event.eventStatus}</Text>{event.eventType === 'goal' && event.eventStatus !== 'voided' ? <Button disabled={busy} label={isCorrecting ? 'Close goal correction' : 'Correct goal details'} onPress={() => { if (isCorrecting) { setCorrectEvent(null); setGoalDraft(null); return } setCorrectEvent(event); setCorrectionReason(''); setGoalDraft({ ...createMatchDayGoalCorrectionDraft(event, selectedPlayers), isOwnGoal: event.isOwnGoal === true, isPenaltyGoal: event.isPenaltyGoal === true, stoppageMinute: String(event.stoppageMinute ?? ''), minute: String(event.minute ?? ''), notes: event.notes, teamSide: event.teamSide }) }} secondary styles={styles} /> : null}{isCorrecting ? renderGoalCorrection() : null}{undo.canUndo ? <Button disabled={busy} label={isUndoing ? 'Close undo' : 'Undo event'} onPress={() => { setUndoEvent(isUndoing ? null : event); setReasonCode(''); setNote('') }} secondary styles={styles} /> : null}{isUndoing ? <View style={styles.stack}><Text style={styles.cardTitle}>Confirm timeline correction</Text><Chips onChange={setReasonCode} options={undo.options} styles={styles} value={reasonCode} /><Field label="Correction note" multiline onChangeText={setNote} styles={styles} value={note} /><Button disabled={busy || !reasonCode} danger label="Review undo" onPress={() => onPrepare({ kind: 'undo', label: 'Void timeline event', run: async () => { await onUndo(undoEvent, { note, reasonCode }); setUndoEvent(null) } })} styles={styles} /><Button label="Cancel" onPress={() => setUndoEvent(null)} secondary styles={styles} /></View> : null}</View> })}
  </View>
}

function ShootoutPanel({ busy, match, onEndWithoutResult, onKick, onPrepare, onVoid, players, styles }) {
  const [kick, setKick] = useState({ notes: '', outcome: 'scored', playerName: '', teamSide: 'club' })
  if (getMatchDayLifecycleState(match) === 'not_started') return <Text style={styles.body}>The match has not started.</Text>
  return <View style={styles.stack}>
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Penalty shootout</Text>
      <Text style={styles.score}>{match.homeShootoutScore} - {match.awayShootoutScore}</Text>
      <Chips onChange={(value) => setKick({ ...kick, teamSide: value, playerName: '', playerPlayerId: '' })} options={[{ label: 'Our Team', value: 'club' }, { label: 'Opponent', value: 'opponent' }]} styles={styles} value={kick.teamSide} />
      <Chips onChange={(value) => setKick({ ...kick, outcome: value })} options={[{ label: 'Scored', value: 'scored' }, { label: 'Missed', value: 'missed' }]} styles={styles} value={kick.outcome} />
      {kick.teamSide === 'club' ? <LinkedPlayerField field="name" form={kick} label="Penalty taker" onChange={setKick} playerChoices={getCoachMatchDaySelectedPlayers(players, match)} prefix="player" emptyMessage="No players are available in this match roster." styles={styles} />
        : <Field label="Opponent penalty taker (optional)" onChangeText={(value) => setKick({ ...kick, playerName: value })} styles={styles} value={kick.playerName} />}
      <Field label="Notes" onChangeText={(value) => setKick({ ...kick, notes: value })} styles={styles} value={kick.notes} />
      <Button disabled={busy || match.currentMatchPhase !== 'penalties'} label="Review penalty" onPress={() => onPrepare({ kind: 'kick', label: 'Record penalty', run: () => onKick(kick) })} styles={styles} />
    </View>
    {(match.shootoutEvents || []).map((item) => <View key={item.id} style={styles.card}>
      <Text style={styles.cardTitle}>{item.kickNumber}. {item.teamSide} {item.outcome}</Text>
      <Text style={styles.body}>{item.playerName || 'Player not recorded'}</Text>
      {item.eventStatus !== 'voided' ? <Button disabled={busy} label="Void penalty" onPress={() => onPrepare({ kind: 'void-kick', label: 'Void penalty kick', run: () => onVoid(item.id) })} secondary styles={styles} /> : null}
    </View>)}
    {match.currentMatchPhase === 'penalties' ? <View style={styles.card}>
      <Text style={styles.body}>Started this shootout by mistake? End the match without a shootout winner. Recorded kicks will remain in the audit history as voided.</Text>
      <Button danger disabled={busy} label="End match without shootout result" onPress={() => onPrepare({ kind: 'end-shootout', label: 'End this match at full time without a shootout winner? Recorded shootout kicks will be voided.', run: onEndWithoutResult })} secondary styles={styles} />
    </View> : null}
  </View>
}

function ReportPanel({ headingRef, busy, canConclude, canSave, concludeBlockedReason, context, match, onConclude, onSave, styles, user, offline }) {
  const report = buildCoachFinalMatchReport(match)
  const activeEvents = report.activeEvents.slice().reverse()
  const [notes, setNotes] = useState(match.finalReport?.staffNotes || '')
  const [exporting, setExporting] = useState(false)
  const [exportNotice, setExportNotice] = useState('')
  const mounted = useRef(false)
  const exportInFlight = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const exportPdf = async (mode) => {
    if (busy || exportInFlight.current) return
    exportInFlight.current = true
    setExporting(true)
    setExportNotice('')
    try {
      const generation = user.getCoachAuthorityGeneration?.()
      const isCurrent = () => mounted.current && generation === user.getCoachAuthorityGeneration?.()
      const matchMinutes = offline ? { status: 'offline', rows: [] } : await readCoachReportMinutes(user, match)
      if (!isCurrent()) return
      const result = await exportCoachMatchReportPdf({ ...match, matchMinutes }, { context, mode, storageOrigin: config.supabaseUrl, isCurrent })
      if (mounted.current && result === 'saved') setExportNotice('Match report PDF saved.')
    } catch (error) {
      if (mounted.current) setExportNotice(errorMessage(error, 'The match report PDF could not be exported.'))
    } finally {
      exportInFlight.current = false
      if (mounted.current) setExporting(false)
    }
  }
  if (getMatchDayLifecycleState(match) === 'not_started') return <Text style={styles.body}>The match report will be available after kick-off.</Text>
  return <View testID="coach-match-report" style={styles.stack}>
    <View style={styles.card}>
      <Text ref={headingRef} accessibilityRole="header" style={styles.cardTitle}>Final result</Text>
      <Text selectable style={styles.score}>{report.result.displayScore}</Text>
      {report.result.shootoutWinner ? <Text style={styles.body}>{report.result.shootoutWinner} won on penalties</Text> : null}
      {match.status === 'full_time' && !match.concludedAt ? <><Text style={styles.body}>Review the score and match events below, then conclude the match.</Text>{concludeBlockedReason ? <Text style={styles.body}>{concludeBlockedReason}</Text> : null}<Button disabled={busy || !canConclude} label="Conclude match" onPress={onConclude} styles={styles} /></> : null}
      {match.concludedAt ? <Text accessibilityLiveRegion="polite" style={styles.fieldLabel}>Match concluded</Text> : null}
    </View>
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Match summary</Text>
      <Text style={styles.body}>Goals {report.activeGoals.length} | Cards {report.activeCards.length} | Substitutions {report.activeSubstitutions.length}</Text>
      <Text style={styles.meta}>Active events {report.activeEvents.length} | Corrected or voided events {report.voidedEvents.length}</Text>
      {activeEvents.length === 0 ? <Text style={styles.body}>No match events were recorded.</Text> : null}
      {activeEvents.map((event) => {
        const presentation = buildCompletedMatchEventPresentation(event, match)
        return <View key={event.id} style={styles.field}><View style={styles.row}><Text style={styles.fieldLabel}>{presentation.minuteLabel} | {presentation.title}</Text><Text style={styles.meta}>{presentation.scoreLabel}</Text></View><Text style={styles.body}>{presentation.team.name}{presentation.detail ? ` | ${presentation.detail}` : ''}</Text>{presentation.notes ? <Text style={styles.meta}>{presentation.notes}</Text> : null}</View>
      })}
      {report.result.shootoutEvents.length ? <Text style={styles.cardTitle}>Penalty shootout kicks</Text> : null}
      {report.result.shootoutEvents.map(kick => {
        const row = buildCompletedShootoutKickPresentation(kick, match)
        return <View key={kick.id} style={styles.field}><Text style={styles.fieldLabel}>{row.title}</Text><Text style={styles.body}>{row.detail}</Text></View>
      })}
    </View>
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Final Match Report</Text>
      {match.status !== 'full_time' ? <Text style={styles.body}>Finish the match before saving the final report.</Text> : null}
      {!canSave && match.status === 'full_time' ? <Text style={styles.body}>Reconnect and confirm Coach access before saving this report.</Text> : null}
      <Field label="Coach notes" multiline onChangeText={setNotes} styles={styles} value={notes} />
      <Button disabled={busy || !canSave} label="Save final report" onPress={() => onSave(notes)} styles={styles} />
      {match.status === 'full_time' && supportsCoachMatchReportPdf() ? <>
        <View style={styles.row}>
          {Platform.OS === 'android' ? <Button compact disabled={busy || exporting} label="Save PDF" onPress={() => void exportPdf('save')} secondary styles={styles} /> : null}
          <Button compact disabled={busy || exporting} label={Platform.OS === 'ios' ? 'Save or share PDF' : 'Share PDF'} onPress={() => void exportPdf('share')} secondary styles={styles} />
        </View>
        {exportNotice ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{exportNotice}</Text> : null}
      </> : null}
    </View>
  </View>
}

export function CoachMatchDayScreen(props) {
  const scope = JSON.stringify([getCoachFormationAuthorityScope(props.user, props.context), props.user?.activeCoachContextId, props.user?.accountStatus, props.user?.planStatus, props.context?.paymentAccess])
  return <CoachMatchDayScoped key={scope} {...props} />
}

function isMatchDayAccessDenied(error) {
  return error?.code === '42501' || error?.status === 403 || error?.statusCode === 403 || /permission denied|row.level security|not authori[sz]ed/i.test(String(error?.message || ''))
}

function CoachMatchDayScoped({ context, matchDayTarget, onCaptureScrollPosition, onMatchDayTargetHandled, onNavigate, onQuickActionHandled, onRequestScrollTo, onRequestScrollTop, onTabActionReady, onTabData, palette, quickAction, renderMatchDayViewport, user }) {
  const templateStore = useMemo(() => createCoachSquadTemplateStore(user), [user])
  const styles = useMemo(() => createStyles(palette), [palette])
  const [busy, setBusy] = useState(false)
  const [starting, setStarting] = useState(false)
  const [savingVolunteer, setSavingVolunteer] = useState(null)
  const [error, setError] = useState('')
  const [eventForm, setEventForm] = useState(createCoachMatchDayEventForm())
  const [filter, setFilter] = useState(matchDayTarget?.previousReports ? 'previous' : matchDayTarget?.fromMatchDayTab ? 'upcoming' : matchDayTarget?.fixtureId ? 'all' : 'current')
  const [filterChosen, setFilterChosen] = useState(Boolean(matchDayTarget?.previousReports || matchDayTarget?.fixtureId || matchDayTarget?.fromMatchDayTab))
  const [fixtureFormOpen, setFixtureFormOpen] = useState(false)
  const [fixtureFormMatch, setFixtureFormMatch] = useState(null)
  const [fixtureEditFeedback, setFixtureEditFeedback] = useState(null)
  const [fixtureFormDate, setFixtureFormDate] = useState('')
  const [fixtureReturnTarget, setFixtureReturnTarget] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tabDataStatus, setTabDataStatus] = useState('')
  useEffect(() => { if (tabDataStatus) onTabData?.(tabDataStatus) }, [onTabData, tabDataStatus])
  const [refreshing, setRefreshing] = useState(false)
  const [serverMatch, setMatch] = useState(null)
  const [matches, setMatches] = useState([])
  const [olderMatchOffset, setOlderMatchOffset] = useState(null)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const matchListGeneration = useRef(0)
  const visibleFilter = filterChosen ? filter : getCoachMatchDayDefaultFilter(matches)
  const [notice, setNotice] = useState('')
  const [panel, setPanel] = useState('overview')
  const [squadOpenedFor, setSquadOpenedFor] = useState('')
  const [formationBoardId, setFormationBoardId] = useState('')
  const [pendingSquadCount, setPendingSquadCount] = useState(0)
  const [pending, setPending] = useState(null)
  const [players, setPlayers] = useState([])
  const hasScopedFormationRoster = useRef(false)
  const [scoreDraft, setScoreDraft] = useState({ away: '0', home: '0' })
  const [stale, setStale] = useState(false)
  const [fixtureStale, setFixtureStale] = useState(true)
  const [accessDenied, setAccessDenied] = useState(false)
  const [reconciling, setReconciling] = useState(false)
  const canStartFixture = Boolean(context.teamId && Number(context.roleRank || 0) >= 20 && context.paymentAccess?.canMutate === true)
  const createFixtureDisabled = !canStartFixture || user.isOfflineProfile || accessDenied || busy || reconciling
  const outbox = useCoachMatchDayOutbox({ user, context, matchId: serverMatch?.id })
  const activity = useMobileActivity(busy || reconciling || loading || outbox.syncing)
  useMobileOffline(stale)
  const pendingCount = accessDenied ? 0 : outbox.journal?.pending?.length || 0
  const pendingAction = outbox.journal?.pending?.[0]
  const match = accessDenied ? null : selectCoachMatchDayDisplayMatch(serverMatch, outbox.projected, pendingCount, pendingAction, outbox.journal?.pending)
  const kickoffNeedsReview = pendingCount > 0 && match === serverMatch && pendingAction?.kind === 'timer' && pendingAction.payload?.action === 'start'
  const showFixtureList = !fixtureFormOpen && !match
  const listOffsetBeforeOpening = useRef(0)
  const [listReturn, setListReturn] = useState(null)
  useEffect(() => {
    if (canStartFixture && !createFixtureDisabled && !match && !fixtureFormOpen) onTabActionReady?.()
  }, [canStartFixture, createFixtureDisabled, fixtureFormOpen, match, onTabActionReady])
  const refreshOutbox = outbox.refresh
  const offlineReady = Boolean(!accessDenied && outbox.journal?.baseMatch && Date.now() - Date.parse(outbox.journal.verifiedAt) < MATCH_DAY_OFFLINE_MAX_AGE)
  useEffect(() => {
    if (!serverMatch || stale) return undefined
    let active = true
    let retryId = null
    const prepare = (attemptsLeft) => {
      void refreshOutbox(serverMatch).then(() => {
        if (active) setNotice(current => /Reference: (PROFILE|ACCESS|SPACE|RECOVERY|DEVICE)\.$/.test(current) ? '' : current)
      }).catch((failure) => {
        if (!active) return
        const reason = String(failure?.message || '').toLowerCase()
        if (attemptsLeft > 0 && /offline_profile_scope_mismatch|offline_context_scope_mismatch/.test(reason)) {
          retryId = setTimeout(() => prepare(attemptsLeft - 1), 1000)
        } else setNotice(getCoachMatchDayOfflineNotice(failure))
      })
    }
    prepare(3)
    return () => { active = false; if (retryId) clearTimeout(retryId) }
  }, [serverMatch, stale, refreshOutbox])
  const confirmedStale = useConfirmedConnectionIssue(stale)
  const visibleError = useConfirmedConnectionMessage(error)
  const appState = useRef(AppState.currentState)
  const backgroundedAt = useRef(0)
  const busyRef = useRef(false)
  const confirmedActionRef = useRef(null)
  const reconciliationPendingRef = useRef(false)
  const contextRef = useRef(context)
  const loadInFlight = useRef(false)
  const firstListLoad = useRef(true)
  const hasMatchListSnapshot = useRef(false)
  const accessDeniedRef = useRef(false)
  const playersStaleRef = useRef(false)
  const playersRef = useRef(players)
  playersRef.current = players
  const matchRef = useRef(null)
  const finishRef = useRef(null)
  const selectedMatchId = useRef('')
  const openRequest = useRef(0)
  const openingDetail = useRef(null)
  const targetRequestId = useRef('')
  const loadedTargetRequestId = useRef(matchDayTarget?.requestId)
  const mounted = useRef(true)
  const lastTabRequestId = useRef(matchDayTarget?.requestId)
  const targetRef = useRef(null)
  targetRef.current = matchDayTarget
  const userRef = useRef(user)
  const formationReturnPanelRef = useRef('overview')
  const closeFormationWorkspace = useCallback(() => setPanel(formationReturnPanelRef.current || 'overview'), [])

  const requestedFixtureId = String(matchDayTarget?.fixtureId || '').trim()
  const selectedMatchIsLive = isLiveMatch(match)
  if (requestedFixtureId && targetRequestId.current !== matchDayTarget?.requestId) {
    targetRequestId.current = matchDayTarget.requestId
    selectedMatchId.current = requestedFixtureId
  }

  contextRef.current = context
  userRef.current = user

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    busyRef.current = busy || reconciling
  }, [busy, reconciling])

  useEffect(() => {
    matchRef.current = match
    selectedMatchId.current = requestedFixtureId || match?.id || ''
  }, [match, requestedFixtureId])

  const cache = useCallback(async (nextMatches, nextMatch, nextPlayers) => saveCoachOfflineResources(userRef.current.id, contextRef.current, {
    ...(nextMatch === undefined ? {} : { matchDayDetail: nextMatch }),
    matchDayList: nextMatches,
    matchDayPlayers: nextPlayers,
  }, { skipUnchangedMatchDay: true }), [])
  const clearDenied = useCallback(() => {
    const deniedUser = userRef.current
    const deniedContext = contextRef.current
    invalidateMobileResource(deniedUser, 'coach:match-list')
    void saveCoachOfflineResources(deniedUser.id, deniedContext, {
      matchDayList: null, matchDayDetail: null, matchDayPlayers: null,
    }).catch(() => {})
    accessDeniedRef.current = true
    setAccessDenied(true)
    hasMatchListSnapshot.current = false; playersStaleRef.current = true
    setFixtureStale(true)
    setOlderMatchOffset(null)
    matchRef.current = null; selectedMatchId.current = ''; playersRef.current = []
    setSquadOpenedFor(''); setPendingSquadCount(0)
    hasScopedFormationRoster.current = false
    setMatches([]); setPlayers([]); setMatch(null); setFixtureFormOpen(false); setFixtureFormMatch(null); setPending(null); setPanel('overview'); setBusy(false); setStale(true)
  }, [])
  const load = useCallback(async ({ reuseFreshList = false } = {}) => {
    if (loadInFlight.current || (busyRef.current && !reconciliationPendingRef.current) || appState.current !== 'active') return
    loadInFlight.current = true
    matchListGeneration.current += 1
    setRefreshing(true)
    setError(''); setNotice(''); setLoading(!hasMatchListSnapshot.current)
    const currentUser = userRef.current
    const currentContext = contextRef.current
    const isCurrentScope = () => mounted.current && currentUser.id === userRef.current.id && currentUser.activeTeamId === userRef.current.activeTeamId && currentContext.id === contextRef.current.id
    const selectionBeforeLoad = selectedMatchId.current
    const authority = currentUser.getCoachAuthorityGeneration?.()
    let acceptingOverview = true
    const showSelectedOverview = (fixtureId, detail) => {
      if (!acceptingOverview || !isCurrentScope() || selectedMatchId.current !== fixtureId
        || authority !== currentUser.getCoachAuthorityGeneration?.() || accessDeniedRef.current
        || matchRef.current?.id === fixtureId || detail?.id !== fixtureId) return
      setFixtureStale(true)
      setStale(true)
      matchRef.current = detail
      setMatch(detail)
      setLoading(false)
    }
    const getSelectedDetail = fixtureId => withMobileAsyncTimeout(() => getCoachMatchDayDetail(currentUser, fixtureId, {
      onOverviewReady: detail => showSelectedOverview(fixtureId, detail),
    })).then(value => ({ value }), error => ({ error }))
    const targetedDetail = selectionBeforeLoad && !currentUser.isOfflineProfile ? getSelectedDetail(selectionBeforeLoad) : null
    const recentList = reuseFreshList && !selectionBeforeLoad && !accessDeniedRef.current && !currentUser.isOfflineProfile
      ? peekMobileResource(currentUser, 'coach:match-list') : undefined
    const reuseList = Array.isArray(recentList) && !filterCoachMatchDays(recentList, 'current').length
    const remoteMatches = currentUser.isOfflineProfile ? null : Promise.allSettled([
      reuseList ? Promise.resolve(recentList)
        : readMobileResource(currentUser, 'coach:match-list', () => withMobileAsyncTimeout(() => getCoachMatchDayList(currentUser)), { force: true }),
    ]).then(([result]) => result)
    const remotePlayers = currentUser.isOfflineProfile ? null : Promise.allSettled([
      readMobileResource(currentUser, 'coach:players', () => withMobileAsyncTimeout(() => getCoachPlayerList(currentUser))),
    ]).then(([result]) => result)
    let savedRequest
    const readSavedMatchDay = () => {
      savedRequest ||= accessDeniedRef.current
        ? Promise.resolve(null)
        : readCoachOfflineResources(currentUser.id, currentContext, selectionBeforeLoad
          ? ['matchDayList', 'matchDayDetail', 'matchDayPlayers'] : ['matchDayList', 'matchDayPlayers']).catch(() => null)
      return savedRequest
    }
    const warmList = !selectionBeforeLoad && !currentUser.isOfflineProfile && !accessDeniedRef.current && !hasMatchListSnapshot.current
      ? reuseList ? recentList : peekMobileResource(currentUser, 'coach:match-list')
      : undefined
    if (warmList !== undefined) {
      hasMatchListSnapshot.current = true
      setMatches(warmList)
      setStale(true)
      setLoading(false)
      setTabDataStatus('saved')
    }
    if (selectionBeforeLoad && !accessDeniedRef.current) {
      const showSaved = detail => {
        if (detail?.id === selectionBeforeLoad) showSelectedOverview(selectionBeforeLoad, normalizeCoachMatchDay(detail))
      }
      void readSavedMatchDay().then(cached => showSaved(cached?.resources?.matchDayDetail)).catch(() => {})
      void readCoachMatchDayOutbox(currentUser.id, currentContext, selectionBeforeLoad, { committedSnapshot: true })
        .then(journal => showSaved(journal?.baseMatch)).catch(() => {})
    }
    if (warmList === undefined && !hasScopedFormationRoster.current) {
      void readSavedMatchDay().then(cached => {
        const roster = cached?.resources?.matchDayPlayers
        if (!isCurrentScope() || accessDeniedRef.current || hasScopedFormationRoster.current || !Array.isArray(roster)) return
        hasScopedFormationRoster.current = true
        playersRef.current = roster
        setPlayers(roster)
      })
    }
    const initialOffline = hasMatchListSnapshot.current ? Promise.resolve(null) : readSavedMatchDay()
    const saved = remoteMatches ? await Promise.race([initialOffline, remoteMatches.then(result => result.status === 'fulfilled' || isMatchDayAccessDenied(result.reason) ? null : initialOffline)]) : await initialOffline
    if (!isCurrentScope()) { loadInFlight.current = false; setRefreshing(false); return }
    const hasCachedMatches = Array.isArray(saved?.resources?.matchDayList)
    const cachedMatch = saved?.resources?.matchDayDetail && typeof saved.resources.matchDayDetail === 'object'
      ? normalizeCoachMatchDay(saved.resources.matchDayDetail)
      : null
    if (hasCachedMatches) {
      hasMatchListSnapshot.current = true
      setMatches(normalizeCachedMatches(saved.resources.matchDayList))
      setTabDataStatus('saved')
      if (!matchRef.current) setStale(true)
      setLoading(false)
    }
    if (currentUser.isOfflineProfile) {
      setFixtureStale(true)
      setStale(true); setLoading(false); setRefreshing(false); loadInFlight.current = false
      if (!hasMatchListSnapshot.current) {
        setTabDataStatus('error')
        setError('Connect and download fixtures on Home before recording on this phone.')
      } else setTabDataStatus('cached')
      return
    }
    try {
      const matchesResult = await remoteMatches
      if (!isCurrentScope()) return
      if (matchesResult.status === 'rejected') throw matchesResult.reason
      const nextMatches = matchesResult.value
      setOlderMatchOffset(nextMatches.length === COACH_MATCH_DAY_PAGE_SIZE ? nextMatches.length : null)
      hasMatchListSnapshot.current = true
      // The list is independently authorised, but edits must wait for the roster.
      playersStaleRef.current = true
      setStale(true)
      setMatches(nextMatches); setLoading(false); setTabDataStatus(reuseList ? 'cached' : 'success')
      const activeSelectionId = selectedMatchId.current
      const selectedBeforeDetail = matchRef.current
      let nextMatch = null
      if (activeSelectionId) {
        try {
          const result = await (activeSelectionId === selectionBeforeLoad && targetedDetail ? targetedDetail : getSelectedDetail(activeSelectionId))
          if (result.error) throw result.error
          nextMatch = result.value
          if (!isCurrentScope()) return
        } catch (detailError) {
          if (!isCurrentScope() || selectedMatchId.current !== activeSelectionId) return
          if (isMatchDayAccessDenied(detailError)) { clearDenied(); setError(errorMessage(detailError, 'Fixture access was denied.')); return }
          setStale(true)
          setFixtureStale(true)
          setError(errorMessage(detailError, 'Fixture details could not be refreshed.'))
          const fallbackDetail = cachedMatch || (await readSavedMatchDay())?.resources?.matchDayDetail
          if (!isCurrentScope() || selectedMatchId.current !== activeSelectionId) return
          const exactCachedMatch = fallbackDetail?.id === activeSelectionId ? normalizeCoachMatchDay(fallbackDetail) : null
          if (exactCachedMatch && (matchRef.current?.id !== activeSelectionId
            || !matchRef.current.updatedAt || Date.parse(exactCachedMatch.updatedAt) > Date.parse(matchRef.current.updatedAt))) {
            matchRef.current = exactCachedMatch
            setMatch(exactCachedMatch)
          } else if (matchRef.current?.id !== activeSelectionId) {
            matchRef.current = null
            setMatch(null)
          }
          return
        }
      }
      if (nextMatch && selectedMatchId.current === nextMatch.id) {
        // A background list load can finish after a confirmed action. Keep
        // the receipt if this detail request started before that change.
        if (matchRef.current !== selectedBeforeDetail && matchRef.current?.id === nextMatch.id
          && Date.parse(nextMatch.updatedAt) <= Date.parse(matchRef.current.updatedAt)) nextMatch = matchRef.current
        matchRef.current = nextMatch
        setMatch(nextMatch)
        setFixtureStale(false)
        setScoreDraft({ away: String(nextMatch.awayScore), home: String(nextMatch.homeScore) })
        if (reconciliationPendingRef.current) {
          reconciliationPendingRef.current = false
          busyRef.current = false
          setReconciling(false)
        }
      }
      // A fixture's volunteer choices depend on that fixture's verified detail,
      // independently of the player roster used for the squad and controller.
      const playersResult = await remotePlayers
      if (!isCurrentScope()) return
      if (playersResult.status === 'rejected' && isMatchDayAccessDenied(playersResult.reason)) throw playersResult.reason
      const fallback = playersResult.status === 'rejected' ? saved || await readSavedMatchDay() : saved
      if (!isCurrentScope()) return
      const nextPlayers = playersResult.status === 'fulfilled'
        ? playersResult.value
        : Array.isArray(fallback?.resources?.matchDayPlayers) ? fallback.resources.matchDayPlayers : playersRef.current
      playersStaleRef.current = playersResult.status === 'rejected'
      if (playersResult.status === 'fulfilled' || Array.isArray(fallback?.resources?.matchDayPlayers)) hasScopedFormationRoster.current = true
      setPlayers(nextPlayers)
      if (!reconciliationPendingRef.current) setReconciling(false)
      setStale(playersStaleRef.current)
      if (!playersStaleRef.current && (!accessDeniedRef.current || nextMatch)) { accessDeniedRef.current = false; setAccessDenied(false) }
      if (!playersStaleRef.current) void cache(nextMatches, matchRef.current || undefined, nextPlayers).catch(() => {
        if (isCurrentScope()) setNotice('Match Day is up to date. Offline storage could not be refreshed.')
      })
    } catch (loadError) {
      if (isCurrentScope()) {
        if (isMatchDayAccessDenied(loadError)) clearDenied()
        // Let the saved fixture be offered before closing a failed list request.
        else if (selectionBeforeLoad && selectedMatchId.current === selectionBeforeLoad) await readSavedMatchDay()
      }
      if (isCurrentScope()) { setStale(true); setFixtureStale(true) }
      if (isCurrentScope() && (isMatchDayAccessDenied(loadError) || !hasMatchListSnapshot.current)) {
        setTabDataStatus('error')
        setError(errorMessage(loadError, 'Match Day could not be loaded.'))
      }
    } finally {
      acceptingOverview = false
      loadInFlight.current = false
      if (isCurrentScope()) setRefreshing(false)
      if (isCurrentScope()) setLoading(false)
    }
  }, [cache, clearDenied])
  const refreshLiveFixture = useCallback(async ({ checkRevision = false, quiet = false } = {}) => {
    const current = matchRef.current
    const currentUser = userRef.current
    const currentContext = contextRef.current
    if (!current?.id || selectedMatchId.current !== current.id || loadInFlight.current
      || busyRef.current || openingDetail.current || currentUser.isOfflineProfile || appState.current !== 'active') return
    const target = targetRef.current
    if (target?.intent === 'edit-fixture' && target.fixtureId === current.id) return
    if (playersStaleRef.current && !checkRevision && !quiet) { void load(); return }

    const authority = currentUser.getCoachAuthorityGeneration?.()
    const request = openRequest.current
    const isCurrent = () => mounted.current && contextRef.current.id === currentContext.id
      && userRef.current.id === currentUser.id && request === openRequest.current
      && selectedMatchId.current === current.id && matchRef.current === current
      && currentUser.getCoachAuthorityGeneration?.() === authority
      && !busyRef.current && appState.current === 'active'

    loadInFlight.current = true
    try {
      if (checkRevision) {
        const revision = await withMobileAsyncTimeout(() => getCoachMatchDayRevision(currentUser, current.id), { timeoutMs: 6000 })
        if (!isCurrent() || revision === current.updatedAt) return
      }
      const detail = await withMobileAsyncTimeout(() => getCoachMatchDayDetail(currentUser, current.id))
      if (!isCurrent()) return
      if (Date.parse(detail.updatedAt) < Date.parse(current.updatedAt)) return
      matchRef.current = detail
      setMatch(detail)
      setFixtureStale(false)
      setStale(playersStaleRef.current)
      if (!quiet) setError('')
      setScoreDraft({ away: String(detail.awayScore), home: String(detail.homeScore) })
      setMatches(list => list.map(item => item.id === detail.id ? {
        ...item, status: detail.status, homeScore: detail.homeScore, awayScore: detail.awayScore,
        currentMatchPhase: detail.currentMatchPhase, timerStatus: detail.timerStatus,
        timerElapsedSeconds: detail.timerElapsedSeconds, concludedAt: detail.concludedAt,
      } : item))
      void saveCoachOfflineResources(currentUser.id, currentContext, { matchDayDetail: detail }, { skipUnchangedMatchDay: true }).catch(() => {})
    } catch (failure) {
      if (!isCurrent()) return
      if (isMatchDayAccessDenied(failure)) clearDenied()
      else if (quiet) return
      setFixtureStale(true)
      setStale(true)
      setError(errorMessage(failure, 'Fixture details could not be refreshed.'))
    } finally {
      loadInFlight.current = false
    }
  }, [clearDenied, load])
  useEffect(() => {
    const reuseFreshList = firstListLoad.current
    firstListLoad.current = false
    void load({ reuseFreshList })
  }, [load, user.isOfflineProfile])
  useEffect(() => {
    if (!requestedFixtureId || loadedTargetRequestId.current === matchDayTarget.requestId || loading || refreshing || busy) return
    loadedTargetRequestId.current = matchDayTarget.requestId
    if (match?.id !== requestedFixtureId) void load()
  }, [busy, load, loading, match?.id, matchDayTarget, refreshing, requestedFixtureId])
  useEffect(() => {
    if (matchDayTarget?.intent !== 'create-fixture' || loading) return
    if (loadInFlight.current) return
    if (!context.teamId || Number(context.roleRank || 0) < 20 || context.paymentAccess?.canMutate !== true || stale || user.isOfflineProfile) {
      setError('Reconnect with an authorised Team account before creating a fixture.')
    } else {
      setFixtureFormMatch(null)
      setFixtureFormDate(matchDayTarget.matchDate || '')
      setFixtureReturnTarget(null)
      setFixtureFormOpen(true)
      setError('')
      setNotice('')
      onRequestScrollTop?.()
    }
    onMatchDayTargetHandled?.(matchDayTarget.requestId)
  }, [context, loading, matchDayTarget, onMatchDayTargetHandled, onRequestScrollTop, stale, user.isOfflineProfile])
  useEffect(() => {
    if (!requestedFixtureId || loading || match?.id !== requestedFixtureId) return
    if (matchDayTarget?.intent === 'edit-fixture') {
      // Wait for the fresh result to render as well as for the request to finish.
      if (refreshing || loadInFlight.current) return
      if (serverMatch?.id !== requestedFixtureId) return
      if (canEditCoachFixture({ context, fixture: serverMatch, stale: stale || user.isOfflineProfile || reconciling })) {
        setFixtureEditFeedback(null)
        setFixtureFormMatch(serverMatch)
        setFixtureFormOpen(true)
        setFixtureReturnTarget(matchDayTarget.returnCalendarTarget || null)
        setError('')
        setNotice('')
        onRequestScrollTop?.()
      } else {
        setFixtureEditFeedback({
          fixtureId: requestedFixtureId,
          message: stale ? 'Reconnect and refresh before editing this fixture.' : 'This fixture cannot be edited in the current Team context or match state.',
        })
      }
    }
    if (matchDayTarget?.intent === 'match-minutes') setPanel('minutes')
    else setPanel(isLiveMatch(match) ? 'live' : 'overview')
    onMatchDayTargetHandled?.(matchDayTarget.requestId)
  }, [context, loading, match, matchDayTarget, onMatchDayTargetHandled, onRequestScrollTop, reconciling, refreshing, requestedFixtureId, serverMatch, stale, user.isOfflineProfile])
  useEffect(() => {
    if (quickAction?.intent !== 'create-match') return
    if (createFixtureDisabled) {
      setError('Reconnect with an authorised Team account before creating a fixture.')
      onQuickActionHandled?.()
      return
    }
    setFixtureFormMatch(null)
    setFixtureFormDate('')
    setFixtureFormOpen(true)
    setError('')
    setNotice('')
    onRequestScrollTop?.()
    onQuickActionHandled?.()
  }, [createFixtureDisabled, onQuickActionHandled, onRequestScrollTop, quickAction])
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const previousState = appState.current
      if (nextState === 'background' && previousState !== 'background') backgroundedAt.current = Date.now()
      appState.current = nextState
      const returnedFromBackground = ['background', 'inactive'].includes(previousState) && nextState === 'active'
      if (returnedFromBackground && !busyRef.current) {
        if (matchRef.current?.id && selectedMatchId.current === matchRef.current.id) {
          void refreshLiveFixture({ checkRevision: true, quiet: true })
        } else if (Date.now() - backgroundedAt.current >= 2500) void load()
      }
    })
    return () => subscription.remove()
  }, [load, refreshLiveFixture])
  useEffect(() => {
    const volunteersNeedRefresh = panel === 'volunteers' && fixtureStale && !user.isOfflineProfile && !accessDenied
      && openingDetail.current?.matchId !== match?.id
    const isFixtureToday = match?.hasPresentationState ? match.isToday === true : match?.matchDate === getDateInTimeZone()
    const waitingForKickoff = !fixtureFormOpen && ['live', 'overview'].includes(panel) && match?.id && isFixtureToday
      && ['scheduled', 'scorer_request'].includes(match.status)
    if ((!selectedMatchIsLive && !volunteersNeedRefresh && !waitingForKickoff) || reconciling || user.isOfflineProfile || accessDenied) return undefined
    if (volunteersNeedRefresh) void load()
    const refreshId = setInterval(() => {
      if (busyRef.current || appState.current !== 'active') return
      if (volunteersNeedRefresh) void load()
      else void refreshLiveFixture({ checkRevision: !fixtureStale, quiet: waitingForKickoff })
    }, volunteersNeedRefresh || waitingForKickoff ? 5000 : 15000)
    return () => clearInterval(refreshId)
  }, [accessDenied, fixtureFormOpen, fixtureStale, load, match?.hasPresentationState, match?.id, match?.isToday, match?.matchDate, match?.status,
    panel, reconciling, refreshLiveFixture, selectedMatchIsLive, user.isOfflineProfile])

  const open = useCallback(async (summary) => {
    listOffsetBeforeOpening.current = onCaptureScrollPosition?.() || 0
    setFixtureEditFeedback(null)
    const request = ++openRequest.current
    openingDetail.current = { request, matchId: summary.id }
    selectedMatchId.current = summary.id
    setFixtureStale(true)
    setBusy(true); setError('')
    const currentScope = context.id
    const authority = user.getCoachAuthorityGeneration?.()
    const isCurrent = () => mounted.current && openRequest.current === request
      && contextRef.current.id === currentScope && selectedMatchId.current === summary.id
      && authority === user.getCoachAuthorityGeneration?.()
    let previewShown = false
    let summaryShown = false
    let authorised = false
    let completed = false
    const showPreview = (detail, summaryOnly = false) => {
      if (!isCurrent() || completed) return
      matchRef.current = detail; setMatch(detail); setStale(true); setBusy(false)
      if (!previewShown) {
        setScoreDraft({ away: String(detail.awayScore), home: String(detail.homeScore) })
        setEventForm(createCoachMatchDayEventForm('goal', detail))
        if (summaryOnly) setPanel('overview')
        else if (summaryShown) setPanel(current => current === 'overview' && isLiveMatch(detail) ? 'live' : current)
        else setPanel(isLiveMatch(detail) ? 'live' : 'overview')
      }
      if (summaryOnly) summaryShown = true
      else previewShown = true
    }
    if (!userRef.current.isOfflineProfile && !accessDeniedRef.current) showPreview(summary, true)
    const remoteDetail = userRef.current.isOfflineProfile ? null : withMobileAsyncTimeout(
      () => getCoachMatchDayDetail(user, summary.id, { onOverviewReady: detail => {
        authorised = true
        showPreview(detail)
      } }),
    ).then(value => ({ value }), error => ({ error }))
    const savedDetail = accessDeniedRef.current ? Promise.resolve(null) : (async () => {
      const journal = await readCoachMatchDayOutbox(user.id, context, summary.id, { committedSnapshot: true }).catch(() => null)
      if (journal?.baseMatch) return journal.baseMatch
      const saved = await readCoachOfflineResources(user.id, context, ['matchDayDetail']).catch(() => null)
      const detail = saved?.resources?.matchDayDetail
      return detail?.id === summary.id ? detail : null
    })()
    const savedPreview = savedDetail.then(cached => {
      if (cached && !authorised) showPreview(normalizeCoachMatchDay(cached))
      return cached
    })
    try {
      if (!remoteDetail) {
        const cached = await savedPreview
        if (!cached && isCurrent()) setError('This fixture has not been downloaded. Connect and open it once before recording.')
        return
      }
      const result = await remoteDetail
      if (!isCurrent()) return
      if (result.error) {
        if (!isMatchDayAccessDenied(result.error) && !previewShown) await savedPreview
        throw result.error
      }
      const detail = result.value
      showPreview(detail)
      setStale(playersStaleRef.current)
      setFixtureStale(false)
      if (!playersStaleRef.current) { accessDeniedRef.current = false; setAccessDenied(false) }
      if (!playersStaleRef.current) void cache(matches, detail, players).catch(() => { if (isCurrent()) setNotice('The fixture is open online. Phone storage could not be refreshed.') })
    } catch (openError) {
      if (isCurrent()) {
        if (isMatchDayAccessDenied(openError)) clearDenied()
        else setStale(true)
        setError(errorMessage(openError, 'Fixture details could not be loaded.'))
      }
    } finally {
      completed = true
      if (openingDetail.current?.request === request) openingDetail.current = null
      if (isCurrent()) setBusy(false)
    }
  }, [cache, clearDenied, context, matches, onCaptureScrollPosition, players, user])
  const replace = async (operation, verify) => {
    let reconciliationPending = false
    reconciliationPendingRef.current = false
    busyRef.current = true
    setBusy(true); setError(''); setNotice(''); setReconciling(false)
    try {
      const detail = await operation()
      invalidateMobileResource(user, 'coach:match-list')
      const nextMatches = matches.map((item) => item.id === detail.id ? detail : item)
      matchRef.current = detail
      setMatch(detail); setMatches(nextMatches); setScoreDraft({ away: String(detail.awayScore), home: String(detail.homeScore) }); setStale(false)
      setFixtureStale(false)
      // A confirmed server change remains confirmed if its offline cache fails.
      // Storage failures must not start uncertain-server reconciliation.
      void cache(nextMatches, detail, players).catch(() => {
        setNotice((current) => [current, 'The match is saved online. Phone storage is unavailable; reconnect before making offline changes.'].filter(Boolean).join(' '))
      })
      return detail
    } catch (operationError) {
      setReconciling(true)
      let detail
      try {
        detail = await getCoachMatchDayDetail(user, match.id)
      } catch {
        reconciliationPending = true
        reconciliationPendingRef.current = true
        setError(`${errorMessage(operationError, 'The Match Day result is uncertain.')} Refresh to reconcile with the server before retrying.`)
        throw operationError
      }
      const nextMatches = matches.map((item) => item.id === detail.id ? detail : item)
      matchRef.current = detail
      setMatch(detail); setMatches(nextMatches); setScoreDraft({ away: String(detail.awayScore), home: String(detail.homeScore) }); setStale(false)
      setFixtureStale(false)
      void cache(nextMatches, detail, players).catch(() => {})
      setReconciling(false)
      if (verify?.(detail) === true) {
        invalidateMobileResource(user, 'coach:match-list')
        setNotice('The server confirmed that the Match Day change was saved. No retry is needed.')
        return detail
      }
      setError(`${errorMessage(operationError, 'The Match Day change failed.')} The server confirmed it was not saved. Review the current state before retrying.`)
      throw operationError
    } finally { busyRef.current = reconciliationPending; setBusy(false) }
  }
  const confirm = async () => { const action = pending; setPending(null); if (!action) return; try { await action.run() } catch { return } }
  const notifySquad = async (choices) => {
    if (busyRef.current) throw new Error('Another match change is still saving. Try sending notifications again in a moment.')
    busyRef.current = true
    setBusy(true); setError(''); setNotice('')
    const current = captureFixtureScope()
    let results = []; let confirmation = null; let message = ''
    try {
      try { results = await notifyCoachMatchDaySquadDecisions(user, matchRef.current || match, choices) }
      catch (notifyError) { message = errorMessage(notifyError, 'Notifications could not be confirmed. Try again.') }
      // The bulk response confirms each decision revision. Only look up missing receipts after an uncertain request.
      const missing = choices.some(choice => !results.some(item => item.playerId === choice.id
        && item.revision === choice.decisionRevision && typeof item.sent === 'boolean'))
      if (missing && current()) {
        try {
          confirmation = await withMobileAsyncTimeout(() => getCoachMatchDayDetail(user, match.id, { includeVolunteerEligibility: false }), { timeoutMs: 5000 })
        } catch { /* Preserve confirmed rows even if reconciliation is offline. */ }
      }
      const outcomes = reconcileCoachSquadNotificationResults(choices, results, confirmation, message)
      if (current() && matchRef.current?.id === match.id && outcomes.some(item => item.sent)) {
        const saved = matchRef.current
        const receipts = new Map(outcomes.filter(item => item.sent).map(item => [item.playerId, item.revision]))
        const detail = { ...saved, squadDecisions: (saved.squadDecisions || []).map(decision =>
          decision.decisionRevision && receipts.get(decision.playerId) === decision.decisionRevision
            ? { ...decision, notificationConfirmed: true } : decision) }
        matchRef.current = detail
        setMatch(detail)
        setMatches(items => items.map(item => item.id === detail.id ? detail : item))
        invalidateMobileResource(user, 'coach:match-list')
        void cache(matches.map(item => item.id === detail.id ? detail : item), detail, players).catch(() => {})
      }
      return outcomes
    } finally { busyRef.current = false; setBusy(false) }
  }
  const volunteerStale = user.isOfflineProfile || fixtureStale || Boolean(match?.volunteerEligibilityError) || pendingCount > 0
  const actions = getCoachMatchDayActions({ context, match, reconciling, stale: stale || pendingCount > 0,
    offlineReady: offlineReady && !kickoffNeedsReview, volunteerStale })
  let volunteerStatus = ''
  if (user.isOfflineProfile) volunteerStatus = 'Reconnect to check volunteer options.'
  else if (pendingCount > 0) volunteerStatus = 'Sync saved Match Day actions before changing volunteers.'
  else if (fixtureStale) volunteerStatus = refreshing ? 'Checking the latest fixture…' : 'Refresh the fixture to check volunteer options.'
  else if (!match?.volunteerEligibilityError && !actions.canSelectVolunteers && !reconciling) volunteerStatus = 'Volunteer changes are unavailable for this fixture or role.'
  const savedActionsNeedReview = kickoffNeedsReview || canReviewCoachMatchDayActions(outbox.journal)
    || ['42501', '22023', 'P0001'].includes(outbox.journal?.errorCode)
  const finishControl = getCoachMatchDayFinishControl({ context, match, fixtureStale: fixtureStale || user.isOfflineProfile,
    pendingCount, savedActionsNeedReview, reconciling, syncing: outbox.syncing })
  finishRef.current = { userId: user.id, contextId: context.id, match, action: finishControl?.action }
  const resolveFinish = async (recovery) => {
    if (recovery === 'saved-actions') {
      setPanel('saved-actions')
      onRequestScrollTop?.()
      return
    }
    if (user.isOfflineProfile) {
      setError('Reconnect to refresh this fixture before ending the match.')
      return
    }
    if (!match?.id || loadInFlight.current || (busyRef.current && !reconciliationPendingRef.current)) return
    const { id } = match
    const current = () => userRef.current.id === user.id && contextRef.current.id === context.id && selectedMatchId.current === id
    busyRef.current = true
    setBusy(true)
    setError('')
    try {
      const latest = await withMobileAsyncTimeout(() => getCoachMatchDayDetail(user, id))
      if (!current()) return
      matchRef.current = latest
      setMatch(latest)
      setScoreDraft({ away: String(latest.awayScore), home: String(latest.homeScore) })
      setFixtureStale(false)
      setStale(playersStaleRef.current)
      reconciliationPendingRef.current = false
      setReconciling(false)
    } catch (refreshError) {
      if (!current()) return
      if (isMatchDayAccessDenied(refreshError)) clearDenied()
      setError(errorMessage(refreshError, 'The fixture could not be refreshed. Try again when connected.'))
    } finally {
      if (current()) { busyRef.current = reconciliationPendingRef.current; setBusy(false) }
    }
  }
  const reviewSavedActions = async () => {
    setBusy(true)
    try {
      const latest = await getCoachMatchDayDetail(user, match.id)
      setMatch(latest)
      setFixtureStale(false)
      const expectedIds = (outbox.journal?.pending || []).map(command => command.id)
      const removeRedundantStart = isRedundantCoachStart(outbox.journal, latest)
      setPending({ kind: 'review-saved', label: removeRedundantStart
        ? `The match is already running at ${getCoachMatchDayPresentation(latest).displayScore}. Remove only the rejected saved start and apply the remaining actions shown above?`
        : `Apply the ${pendingCount} saved ${pendingCount === 1 ? 'action' : 'actions'} shown above to the latest match at ${getCoachMatchDayPresentation(latest).displayScore}? Review the current score and events first.`,
      run: async () => { try {
        const confirmed = await getCoachMatchDayDetail(user, latest.id)
        if (confirmed.id !== latest.id || confirmed.updatedAt !== latest.updatedAt || confirmed.clubId !== latest.clubId || confirmed.teamId !== latest.teamId
          || confirmed.concludedAt || ['full_time', 'cancelled', 'postponed'].includes(confirmed.status)) throw new Error('The match or your access changed. Saved actions remain on this phone. Refresh and review them again.')
        await outbox.review(confirmed, { removeRedundantStart, expectedIds }); await outbox.retry()
      } catch (reviewError) { setError(errorMessage(reviewError, 'Saved actions could not be reviewed.')) } } })
    } catch (reviewError) { setError(errorMessage(reviewError, 'The latest match could not be loaded.')) }
    finally { setBusy(false) }
  }
  const reportMatch = match
  const captureFixtureScope = () => {
    const fixtureId = match?.id
    const request = openRequest.current
    const authority = user.getCoachAuthorityGeneration?.()
    return () => mounted.current && request === openRequest.current && selectedMatchId.current === fixtureId
      && userRef.current.id === user.id && contextRef.current.id === context.id
      && user.getCoachAuthorityGeneration?.() === authority
  }
  const publishConfirmedAction = (detail, isCurrent) => {
    if (Date.parse(detail.updatedAt) < Date.parse(matchRef.current?.updatedAt)) return
    confirmedActionRef.current = { match: detail, verifiedAt: new Date().toISOString(), isCurrent }
    matchRef.current = detail
    setMatch(detail)
    setFixtureStale(false)
    setMatches(items => items.map(item => item.id === detail.id ? detail : item))
    setScoreDraft({ home: String(detail.homeScore), away: String(detail.awayScore) })
  }
  const capture = async (kind, payload) => {
    if (busyRef.current) return
    const current = captureFixtureScope()
    busyRef.current = true
    setBusy(true); setError('')
    let refreshAfterConflict = false
    try {
      const online = !fixtureStale && !user.isOfflineProfile
      const confirmed = confirmedActionRef.current
      // A cached write can still be pending when the connection drops after a receipt.
      const offlineBase = !online && confirmed?.isCurrent()
        && Date.now() - Date.parse(confirmed.verifiedAt) < MATCH_DAY_OFFLINE_MAX_AGE ? confirmed : null
      const receipt = await outbox.enqueue(kind, payload, {
        verifiedMatch: online ? (pendingCount ? serverMatch : match) : offlineBase?.match,
        verifiedAt: offlineBase?.verifiedAt,
        tryOnline: online && !pendingCount && payload.action !== 'start',
      })
      if (!current()) return
      if (!receipt.queued) publishConfirmedAction(receipt.match, current)
      else setScoreDraft({ home: String(receipt.match.homeScore), away: String(receipt.match.awayScore) })
      return receipt.queued ? receipt.match : matchRef.current
    } catch (captureError) {
      if (!current()) return
      if (isMatchDayAccessDenied(captureError)) clearDenied()
      refreshAfterConflict = captureError?.code === '40001'
      setError(errorMessage(captureError, 'This action was not saved.'))
      throw captureError
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(false)
      if (refreshAfterConflict && current()) void refreshLiveFixture({ quiet: true })
    }
  }
  const kickoff = async () => {
    if (busyRef.current || !actions.timerActions.some(item => item.action === 'start')) return
    const current = captureFixtureScope()
    setStarting(true)
    try {
      if (fixtureStale || user.isOfflineProfile || pendingCount) return await capture('timer', { action: 'start' })
      busyRef.current = true
      setBusy(true); setError(''); setNotice('')
      try {
        const receipt = await outbox.kickoffOnline(serverMatch)
        if (!current()) return
        if (!receipt.queued) publishConfirmedAction(receipt.match, current)
        return receipt.match
      } catch (startError) {
        if (!current()) return
        if (isMatchDayAccessDenied(startError)) clearDenied()
        if (startError?.code === '40001') {
          try {
            const latest = await withMobileAsyncTimeout(() => getCoachMatchDayDetail(user, match.id), { timeoutMs: 6000 })
            if (!current()) return
            publishConfirmedAction(latest, current)
            if (isLiveMatch(latest) || latest.status === 'full_time') return latest
          } catch (failure) {
            if (!current()) return
            if (isMatchDayAccessDenied(failure)) clearDenied()
          }
        }
        setError(errorMessage(startError, 'Kick-off could not be confirmed. Refresh the fixture before trying again.'))
        throw startError
      } finally {
        if (current()) { busyRef.current = false; setBusy(false) }
      }
    } finally {
      if (mounted.current) setStarting(false)
    }
  }
  const runTimer = action => {
    if (action === 'start') return kickoff()
    if (OFFLINE_MATCH_TIMER_ACTIONS.has(action) && (action !== 'full_time' || offlineReady && !stale) && (action !== 'conclude' || offlineReady)) {
      return capture('timer', { action })
    }
    return replace(() => runCoachMatchDayTimerAction(user, match, action), detail => isCoachMatchDayTimerActionApplied(detail, action))
  }
  const saveVolunteer = async (request, role, selected) => {
    if (busyRef.current || !actions.canSelectVolunteers) return
    const current = captureFixtureScope()
    setSavingVolunteer({ role, selected })
    try {
      const detail = await replace(() => selectCoachMatchDayVolunteer(user, match, request, role, selected),
        next => isCoachMatchDayVolunteerSelectionApplied(next, request, role, selected))
      if (!current()) return
      if (detail.volunteerSelectionWarning) setNotice(message => [message, detail.volunteerSelectionWarning].filter(Boolean).join(' '))
      void refreshLiveFixture({ quiet: true })
    } finally {
      if (mounted.current) setSavingVolunteer(null)
    }
  }
  const endWithoutShootoutResult = () => {
    if (busyRef.current || reconciling || fixtureStale || pendingCount > 0) {
      const message = 'Sync saved actions and refresh Match Day before ending the shootout.'
      setError(message)
      throw new Error(message)
    }
    return replace(
      () => endCoachMatchDayWithoutShootoutResult(user, match),
      detail => detail.status === 'full_time' && detail.currentMatchPhase === 'full_time' && !detail.shootoutWinner,
    )
  }
  const runFinish = (action, allowShootoutExit = false) => {
    const latest = finishRef.current
    const confirmedShootoutExit = allowShootoutExit && action === 'end_shootout_without_result'
      && latest?.match?.currentMatchPhase === 'penalties' && latest.action === 'full_time'
    if (!match?.id || !latest || busyRef.current || latest.userId !== user.id || latest.contextId !== context.id
      || selectedMatchId.current !== match.id || latest.match?.id !== match.id
      || latest.match.updatedAt !== match.updatedAt || (latest.action !== action && !confirmedShootoutExit)) {
      setError('The match changed. Review the latest fixture before ending it.')
      return
    }
    return action === 'end_shootout_without_result' ? endWithoutShootoutResult() : runTimer(action)
  }
  const submitEvent = async () => { const validated = validateCoachMatchDayEventParticipants(validateCoachMatchDayEventForm(eventForm), eventForm.eventType === 'substitution' ? getMatchDaySubstitutionPlayers(match, getCoachMatchDaySelectedPlayers(players, match)) : getCoachMatchDaySelectedPlayers(players, match)); const detail = await capture('event', validated); if (detail) setEventForm(createCoachMatchDayEventForm(validated.eventType, detail)); return detail }
  const handleFixtureCreated = async (result) => {
    setFixtureFormOpen(false)
    onRequestScrollTop?.()
    setNotice(result.calendarScopeWarning
      ? `The fixture was added to Coach calendars, but player calendars could not be updated: ${result.calendarScopeWarning}`
      : result.invitationWarning || result.preferencesWarning || result.auditWarning
        || (result.calendarTarget === 'coach'
          ? 'Fixture added to Coach calendars. No player requests or notifications were sent.'
          : result.calendarTarget === 'squad'
            ? 'Fixture added to Coach and player calendars. No availability requests or notifications were sent.'
            : 'Fixture created. Match Day controls are ready.'))
    const summary = normalizeCoachMatchDay(result.match)
    selectedMatchId.current = summary.id
    matchRef.current = summary
    invalidateMobileResource(user, 'coach:calendar')
    invalidateMobileResource(user, 'coach:match-list')
    setMatches((current) => [summary, ...current.filter((item) => item.id !== summary.id)])
    setOlderMatchOffset(offset => offset === null ? null : offset + 1)
    try {
      const detail = await getCoachMatchDayDetail(user, summary.id)
      setMatch(detail)
      setFixtureStale(false)
      setPanel('overview')
      setScoreDraft({ away: String(detail.awayScore), home: String(detail.homeScore) })
    } catch {
      setMatch(summary)
      setFixtureStale(true)
    }
  }

  const handleFixtureUpdated = async (updatedMatch) => {
    setFixtureFormOpen(false)
    setFixtureFormMatch(null)
    onRequestScrollTop?.()
    const summary = normalizeCoachMatchDay(updatedMatch)
    setMatches((current) => current.map((item) => item.id === summary.id ? summary : item))
    matchRef.current = summary
    setMatch(summary)
    setFixtureStale(false)
    setPanel('overview')
    const saveNotice = updatedMatch.parentInvitationsAddedCount
      ? `${updatedMatch.parentInvitationsAddedCount} players added to the fixture. Parent invitations were requested.`
      : updatedMatch.notificationNotice ? `Fixture details updated. ${updatedMatch.notificationNotice}` : 'Fixture details updated. No new availability request was sent.'
    setNotice(saveNotice)
    await cache(matches.map((item) => item.id === summary.id ? summary : item), summary, players).catch(() => {})
    invalidateMobileResource(user, 'coach:calendar')
    invalidateMobileResource(user, 'coach:match-list')
    if (fixtureReturnTarget) onNavigate('calendar', {
      ...fixtureReturnTarget,
      occurrenceDate: summary.matchDate,
      ...(updatedMatch.notificationNotice ? { saveNotice } : {}),
    })
    setFixtureReturnTarget(null)
    if (summary.concludedAt && !fixtureReturnTarget) {
      try {
        const detail = await getCoachMatchDayDetail(user, summary.id)
        if (selectedMatchId.current !== summary.id) return
        matchRef.current = detail
        setMatch(detail)
        await cache(matches.map((item) => item.id === detail.id ? detail : item), detail, players)
      } catch {
        if (selectedMatchId.current === summary.id) setNotice('Fixture saved. Refresh Game Day to reload the match report.')
      }
    }
  }

  const handleFixtureCancelled = async (cancelledMatch, notificationMessage) => {
    const summary = normalizeCoachMatchDay(cancelledMatch)
    const nextMatches = matches.map((item) => item.id === summary.id ? summary : item)
    setMatches(nextMatches)
    setFixtureFormOpen(false)
    setFixtureFormMatch(null)
    setFixtureReturnTarget(null)
    selectedMatchId.current = ''
    matchRef.current = null
    setMatch(null)
    setSquadOpenedFor('')
    setFixtureStale(true)
    setPanel('overview')
    setNotice(`Fixture cancelled.${notificationMessage ? ` ${notificationMessage}` : ''}`)
    await cache(nextMatches, null, players).catch(() => {})
    invalidateMobileResource(user, 'coach:calendar')
    invalidateMobileResource(user, 'coach:match-list')
    onRequestScrollTop?.()
  }

  const cancelFixtureEdit = () => {
    setFixtureFormOpen(false)
    setFixtureFormMatch(null)
    if (fixtureReturnTarget) onNavigate('calendar', fixtureReturnTarget)
    setFixtureReturnTarget(null)
    onRequestScrollTop?.()
  }

  const closeFixture = useCallback(() => {
    setFixtureEditFeedback(null)
    if (pendingSquadCount) {
      setPanel('squad')
      setNotice('Save or discard your squad selections before leaving this fixture.')
      return
    }
    setListReturn({ offset: listOffsetBeforeOpening.current })
    selectedMatchId.current = ''
    matchRef.current = null
    setMatch(null)
    setSquadOpenedFor('')
    setFixtureStale(true)
    setPanel('overview')
  }, [pendingSquadCount])

  useEffect(() => {
    if (!matchDayTarget?.fromMatchDayTab || lastTabRequestId.current === matchDayTarget.requestId || busy || reconciling) return
    lastTabRequestId.current = matchDayTarget.requestId
    if (match?.id) closeFixture()
    setFilter('upcoming')
    setFilterChosen(true)
    onMatchDayTargetHandled?.(matchDayTarget.requestId)
  }, [busy, closeFixture, match?.id, matchDayTarget, onMatchDayTargetHandled, reconciling])

  const loadOlderMatches = async () => {
    if (olderMatchOffset === null || loadingOlder || loadInFlight.current) return
    const scope = context.id
    const offset = olderMatchOffset
    const generation = matchListGeneration.current
    setLoadingOlder(true)
    setError('')
    try {
      const page = await withMobileAsyncTimeout(() => getCoachMatchDayList(user, offset))
      if (contextRef.current.id !== scope || matchListGeneration.current !== generation) return
      setOlderMatchOffset(page.length === COACH_MATCH_DAY_PAGE_SIZE ? offset + page.length : null)
      setMatches(current => [...new Map([...current, ...page].map(item => [item.id, item])).values()])
    } catch (pageError) {
      if (contextRef.current.id === scope) setError(errorMessage(pageError, 'Older matches could not be loaded.'))
    } finally {
      setLoadingOlder(false)
    }
  }

  const fixtureChangesBlocked = loading || refreshing || stale || user.isOfflineProfile || accessDenied || reconciling || pendingCount > 0 || pendingSquadCount > 0
  const canDeleteCurrentFixture = canDeleteCoachFixture({ context, fixture: serverMatch, stale: fixtureChangesBlocked })
  const canCorrectConcludedMatch = match?.status === 'full_time' && Boolean(match.concludedAt) && canDeleteCurrentFixture
  const deleteFixture = async (fixture) => {
    if (busyRef.current || !canDeleteCoachFixture({ context, fixture, stale: fixtureChangesBlocked })) return
    const scope = contextRef.current.id
    busyRef.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await deleteCoachMatchDayFixture(user, fixture)
      if (contextRef.current.id !== scope) return
      const remaining = matches.filter((item) => item.id !== fixture.id)
      if (remaining.length < matches.length) setOlderMatchOffset(offset => offset === null ? null : offset - 1)
      setMatches(remaining)
      closeFixture()
      invalidateMobileResource(user, 'coach:calendar')
      invalidateMobileResource(user, 'coach:match-list')
      setNotice('Match deleted from Game Day and Calendar.')
      await cache(remaining, null, players).catch(() => {})
    } catch (deleteError) {
      if (contextRef.current.id === scope) setError(errorMessage(deleteError, 'The match could not be deleted.'))
    } finally {
      if (contextRef.current.id === scope) {
        busyRef.current = false
        setBusy(false)
      }
    }
  }

  const canResetStart = !fixtureChangesBlocked && !fixtureStale && context.paymentAccess?.canMutate === true
    && Boolean(serverMatch?.updatedAt) && serverMatch?.status === 'live' && serverMatch.currentMatchPhase === 'first_half'
    && ['running', 'paused'].includes(serverMatch.timerStatus) && !serverMatch.homeScore && !serverMatch.awayScore
    && !(serverMatch.events || []).length && !(serverMatch.shootoutEvents || []).length
  const prepareResetStart = () => setPending({
    kind: 'reset-start',
    label: 'Return the match to Ready to start and clear the clock?',
    run: async () => {
      await replace(() => resetCoachMatchDayStart(user, serverMatch), detail => detail.timerStatus === 'not_started')
      setPanel('overview')
      setNotice('Match reset. Ready to start.')
    },
  })

  const prepareFixtureDeletion = () => setPending({
    kind: 'delete-fixture',
    label: `${getCoachMatchDayPresentation(serverMatch).displayName} will be removed from Game Day and Calendar. It cannot be restored in the app.`,
    run: () => deleteFixture(serverMatch),
  })

  const reportHeading = useRef(null)
  const reportPosition = useRef(null)
  const focusPending = useRef(false)
  const focusReport = () => {
    if (reportPosition.current === null) return
    focusPending.current = false
    onRequestScrollTo?.(reportPosition.current)
    if (reportHeading.current) AccessibilityInfo.sendAccessibilityEvent?.(reportHeading.current, 'focus')
  }
  const showReport = () => {
    if (panel === 'report') return focusReport()
    focusPending.current = true
    reportPosition.current = null
    setPanel('report')
  }
  const openFixturePanel = (nextPanel) => {
    if (nextPanel === 'report') return showReport()
    if (nextPanel === 'squad') setSquadOpenedFor(match?.id || '')
    if (nextPanel === 'formation') {
      formationReturnPanelRef.current = panel
      setFormationBoardId('')
      if (stale && !refreshing && !user.isOfflineProfile && openingDetail.current?.matchId !== match?.id) void load()
    }
    setPanel(nextPanel)
    if (nextPanel === 'live') void refreshLiveFixture({ checkRevision: true, quiet: true })
  }

  const focusedLiveMode = Boolean(match && !fixtureFormOpen && panel === 'live')
  const editFeedback = !fixtureFormOpen && match?.id === fixtureEditFeedback?.fixtureId ? fixtureEditFeedback?.message : ''

  const content = <View style={styles.stack}>
    {!match && !fixtureFormOpen ? <><Text accessibilityRole="header" style={styles.title}>Game Day</Text><Text style={styles.body}>Manage fixtures, squads and live match updates.</Text></> : null}
    {!match && !fixtureFormOpen && Number(context.roleRank || 0) >= 20 ? <Button compact disabled={createFixtureDisabled} iconKey="match.create" label="Create match" onPress={() => { setFixtureFormMatch(null); setFixtureFormDate(''); setFixtureFormOpen(true); setError(''); setNotice(''); onRequestScrollTop?.() }} styles={styles} /> : null}
    {fixtureFormOpen ? <>
      {!fixtureFormMatch && (loading || refreshing) ? <Text accessibilityLiveRegion="polite" style={styles.body}>Updating team information before you can save.</Text> : null}
      <CoachFixtureForm key={fixtureFormMatch?.id || fixtureFormDate || 'new'} changesBlocked={fixtureChangesBlocked || (!fixtureFormMatch && !canStartFixture)} defaultMatchDate={fixtureFormDate} match={fixtureFormMatch} matches={matches} onCancel={cancelFixtureEdit} onCancelled={handleFixtureCancelled} onCreated={handleFixtureCreated} onRequestScrollTo={onRequestScrollTo} onUpdated={handleFixtureUpdated} players={players} styles={styles} user={user} />
    </> : null}
    {loading ? <MobileLoadingStatus message="Loading Match Day" /> : null}
    {editFeedback ? <View accessibilityLiveRegion="polite" style={styles.warning}><Text style={styles.dangerText}>{editFeedback}</Text></View> : null}
    {reconciling && !activity ? <View accessibilityLiveRegion="assertive" style={styles.warning}><BrandLoader /><Text style={styles.cardTitle}>Reconciling the last action</Text><Text style={styles.body}>The current fixture remains visible, but changes are blocked until the server result is known.</Text></View> : null}
    {notice && !activity ? <View accessibilityLiveRegion="polite" style={styles.card}><Text style={styles.body}>{notice}</Text></View> : null}
    {activity ? <MobileFailureNotice scopeKey={`${user.id}:${context.id}:${match?.id || ''}`} message={error || (/unavailable|could not|failed|too long/i.test(notice) ? notice : '') || (reconciling ? 'The last action is still being checked. Your fixture remains visible; refresh before making more changes.' : '')} onRetry={load} /> : null}
    {activity ? <MobileFailureNotice scopeKey={`${user.id}:${context.id}:${match?.id || ''}:pending`} message={accessDenied ? '' : outbox.journal?.error || ''} actionLabel={savedActionsNeedReview ? 'Review saved actions' : 'View saved actions'} onRetry={() => setPanel('saved-actions')} /> : null}
    {error && !visibleError ? <MobileLoadingStatus message="Checking Match Day" /> : null}
    {visibleError && !activity ? <View style={styles.warning}><Text style={styles.dangerText}>{visibleError}</Text><Button label="Refresh" onPress={load} secondary styles={styles} /></View> : null}
    {confirmedStale && !activity ? <View style={styles.warning}><Text style={styles.cardTitle}>{offlineReady ? 'Recording on this device' : 'Saved fixture'}</Text><Text style={styles.body}>{offlineReady ? 'Goals, cards, substitutions and clock actions save here while you are offline. Parents receive updates after your connection returns and the actions sync.' : 'Connect and open this fixture once to prepare offline recording.'}</Text></View> : null}
    {pendingCount > 0 && (!activity || panel === 'saved-actions') ? <View accessibilityLiveRegion="polite" style={styles.stack}>
      <Text style={styles.cardTitle}>{pendingCount} {pendingCount === 1 ? 'action' : 'actions'} saved on this device</Text>
      {kickoffNeedsReview ? <Text style={styles.body}>The latest match is shown. Review the saved start before making more changes.</Text> : null}
      <Text style={styles.body}>The score and clock include your pending actions. Keep this account signed in until they sync.</Text>
      {match?.status === 'full_time' ? <Text style={styles.body}>Full time is saved on this device. Saved actions will sync when your connection returns.</Text> : null}
      {outbox.journal.error ? <><Text style={styles.body}>{outbox.journal.error}</Text>
        {canCorrectMatchDayCommand(outbox.journal) ? <><Text style={styles.body}>This event needs a correction. Later actions are waiting safely behind it.</Text><SavedEventCorrection key={outbox.journal.pending[0].id} command={outbox.journal.pending[0]} selectedPlayers={['substitution', 'yellow_card', 'red_card'].includes(outbox.journal.pending[0].payload.eventType) ? getMatchDaySubstitutionPlayers(match, getCoachMatchDaySelectedPlayers(players, match)) : getCoachMatchDaySelectedPlayers(players, match)} onCorrect={outbox.correct} styles={styles} /></> : null}
        {outbox.journal.pending.map(command => <Text key={command.id} style={styles.meta}>{label(command.payload.eventType || command.payload.action || command.kind)}{command.payload.minute !== undefined ? ` at ${command.payload.minute} minutes` : ''}{command.payload.scorerName || command.payload.playerName ? `: ${command.payload.scorerName || command.payload.playerName}` : ''}</Text>)}
        {!stale && serverMatch ? <Text style={styles.body}>Latest server score: {getCoachMatchDayPresentation(serverMatch).displayScore}. Check the match record before discarding any saved actions.</Text> : null}
        <Button danger label="Discard saved actions" onPress={() => setPending({ kind: 'discard-local', label: `Discard all ${pendingCount} unsynced actions from this device? They will not be added to the match. The server record will stay unchanged.`, run: async () => { try { await outbox.discard(serverMatch) } catch (discardError) { setError(discardError.message) } } })} secondary styles={styles} />
      </> : null}
      <Button label="Sync saved actions" onPress={() => void outbox.retry()} secondary styles={styles} />
      {canReviewCoachMatchDayActions(outbox.journal) && serverMatch?.status !== 'full_time' ? <Button disabled={busy} label="Review and apply saved actions" onPress={() => void reviewSavedActions()} styles={styles} /> : null}
      {serverMatch?.status === 'full_time' ? <Text style={styles.body}>The server match has reached full time. Review the saved actions above and sync them, or discard them if they are no longer needed, before concluding.</Text> : null}
    </View> : null}
    {panel === 'saved-actions' && pendingCount === 0 && match ? <View style={styles.stack}>
      <Text accessibilityLiveRegion="polite" style={styles.body}>All recorded actions have synced.</Text>
      <Button label={match.status === 'full_time' ? 'Review result' : 'Return to Game Mode'}
        onPress={match.status === 'full_time' ? showReport : () => { setPanel('live'); onRequestScrollTop?.() }} secondary styles={styles} />
    </View> : null}
    {selectedMatchIsLive && serverMatch && !fixtureFormOpen ? <LiveMatchFollowAction role="coach" matchId={serverMatch.id} textStyle={styles.body} /> : null}
    {showFixtureList ? <MatchList clubLogoUrl={getScopedTeamBranding(context)?.logoUrl || ''} filter={visibleFilter} loadingOlder={loadingOlder} matches={matches} onLoadOlder={olderMatchOffset !== null && !refreshing && !stale && !user.isOfflineProfile ? loadOlderMatches : null} onOpen={open} setFilter={(nextFilter) => { setFilter(nextFilter); setFilterChosen(true) }} styles={styles} /> : null}
    {match && !fixtureFormOpen ? <>{!focusedLiveMode ? <><View style={styles.row}><Button compact iconKey="action.back" label="Back to fixtures" onPress={closeFixture} secondary styles={styles} />{canEditCoachFixture({ context, fixture: serverMatch, stale: fixtureChangesBlocked }) ? <Button compact disabled={busy} iconKey="action.edit" label="Edit fixture" onPress={() => { setFixtureFormMatch(serverMatch); setFixtureFormOpen(true); setError(''); setNotice(''); onRequestScrollTop?.() }} secondary styles={styles} /> : null}
      {match.status === 'full_time' ? <Button compact iconKey={getMatchDayPanelIconKey('report')} label="Match report" onPress={showReport} secondary styles={styles} /> : null}
      </View><FixtureHero clubLogoUrl={getScopedTeamBranding(context)?.logoUrl || ''} match={match} styles={styles} /><FixtureNavigation key={match.id} panel={panel} deleteDisabled={busy} onDelete={canDeleteCurrentFixture ? prepareFixtureDeletion : undefined} onChange={openFixturePanel} styles={styles} /></> : null}
      {reportMatch.status === 'full_time' && !reportMatch.concludedAt && panel === 'overview' ? <View style={styles.stack}><Text style={styles.cardTitle}>Ready for coach review</Text><Text style={styles.body}>Full time has been recorded. Review the result and conclude this match.</Text><Button disabled={busy || reconciling} label="Review and conclude" onPress={showReport} styles={styles} /></View> : null}
      {canCorrectConcludedMatch && panel === 'overview' ? <Button compact disabled={busy} iconKey="action.edit" label="Edit match timeline" onPress={() => { setPanel('timeline'); onRequestScrollTop?.() }} secondary styles={styles} /> : null}
      {panel === 'overview' ? <View style={styles.stack}><View style={styles.card}><Text style={styles.cardTitle}>Fixture details</Text><CoachSavedFormationBoards key={`${user.id}:${context.id}:${match.id}`} context={context} match={match} onEdit={(boardId) => { formationReturnPanelRef.current = 'overview'; setFormationBoardId(boardId); setPanel('formation') }} palette={palette} user={user} /><FixtureDetailRow icon="calendar-month" styles={styles}>{formatFixtureDate(match.matchDate)}</FixtureDetailRow><FixtureDetailRow icon="schedule" styles={styles}>Kick-off: {match.kickoffTimeTbc ? 'TBC' : match.kickoffTime?.slice(0, 5) || 'TBC'}{!match.kickoffTimeTbc && match.arrivalTime ? ` (Arrival ${match.arrivalTime.slice(0, 5)})` : ''}</FixtureDetailRow><FixtureDetailRow icon="place" styles={styles}>{match.venueAddress || match.venueName || 'Venue TBC'}</FixtureDetailRow><ClubKitDisplay clubId={context.clubId || user.clubId} teamId={context.teamId || user.activeTeamId} shirtChoice={match.shirtChoice} textStyle={styles.body} />{match.notes ? <><Text style={styles.fieldLabel}>Match notes</Text><PostedText style={styles.body}>{match.notes}</PostedText></> : null}<Text style={styles.meta}>Clock {match.clockMode}, {match.matchDurationMinutes} minutes | Rule {label(match.conclusionRule, 'normal time')}</Text></View>{actions.timerActions.some((item) => item.action === 'start') ? <View style={styles.card}><Text style={styles.cardTitle}>Ready for kick-off?</Text><Text style={styles.body}>Start the match clock and open the live controller.</Text><Button disabled={busy || reconciling} label={starting ? 'Starting...' : 'Start match'} onPress={() => setPending({ kind: 'start-match', label: 'Start match', run: async () => { const detail = await runTimer('start'); setPanel('live'); return detail } })} styles={styles} /></View> : actions.startBlockedReason ? <View style={styles.warning}><Text style={styles.cardTitle}>Not available to start today</Text><Text style={styles.body}>This fixture is scheduled for {formatFixtureDate(match.matchDate)}. It can only be started on that date. If the match has moved, edit the fixture date first.</Text></View> : <Button label="Open Game Mode" onPress={() => setPanel('live')} styles={styles} />}</View> : null}
      {squadOpenedFor === match.id || panel === 'squad' ? <View style={panel === 'squad' ? undefined : { display: 'none' }}><CoachSquadPanel key={`${user.id}:${user.activeTeamId}:${match.id}`} templateStore={templateStore} actions={actions} busy={busy || reconciling} match={match} palette={palette} onPendingChange={setPendingSquadCount}
        onSetDecisions={(choices) => replace(() => setCoachMatchDaySquadDecisions(user, matchRef.current || match, choices), (detail) => choices.every(({ player, decision }) => isCoachMatchDaySquadDecisionApplied(detail, player.id, decision)))}
        onNotify={notifySquad}
        players={players} styles={styles} /></View> : null}
      {panel === 'formation' ? (
        <CoachFormationWorkspace onBack={closeFormationWorkspace} palette={palette}>
          {({ onMarkerGestureEnd, onMarkerGestureStart, registerBackHandler }) => (
            <CoachFormationBoard
              context={context}
              initialBoardId={formationBoardId}
              startNew={!formationBoardId}
              localMatchDraft={!formationBoardId}
              hasScopedRoster={hasScopedFormationRoster.current && !accessDenied}
              match={match}
              onBack={closeFormationWorkspace}
              onMarkerGestureEnd={onMarkerGestureEnd}
              onMarkerGestureStart={onMarkerGestureStart}
              onRefreshTeam={user.isOfflineProfile ? undefined : load}
              refreshingTeam={refreshing}
              palette={palette}
              players={players}
              registerBackHandler={registerBackHandler}
              stale={stale || (!formationBoardId && fixtureStale)}
              user={user}
            />
          )}
        </CoachFormationWorkspace>
      ) : null}
      {panel === 'volunteers' ? <View style={styles.stack}>
        <CoachGuestScorer key={match.id} match={match} buttonComponent={Button} styles={styles} disabled={stale || busy || reconciling} />
        <VolunteerPanel actions={actions} busy={busy || reconciling || (refreshing && volunteerStale)} match={match}
          saving={savingVolunteer} status={volunteerStatus} onRefresh={!user.isOfflineProfile && (fixtureStale || match.volunteerEligibilityError) ? () => void load() : undefined}
          onDirectSelect={(parent, role) => void saveVolunteer(parent, role, true).catch(() => {})}
          onSelect={(request, role, selected) => setPending({
            label: (selected ? 'Assign ' : 'Remove ') + role,
            run: () => saveVolunteer(request, role, selected),
          })}
          styles={styles} />
      </View> : null}
      {panel === 'live' ? <LivePanel actions={actions} busy={busy || reconciling} canReviewConclude={!reconciling} eventForm={eventForm} finishControl={finishControl} match={match} onEventForm={setEventForm} onFinish={runFinish} onExit={() => setPanel('overview')} onPrepare={setPending} onResetStart={canResetStart ? prepareResetStart : undefined} onResolveEnd={resolveFinish} onReviewConclude={showReport} onScore={(kind) => kind === 'event' ? submitEvent() : capture('score', { homeScore: Number(scoreDraft.home), awayScore: Number(scoreDraft.away) })} onShootout={() => { setPanel('shootout'); onRequestScrollTop?.() }} onTimer={runTimer} players={players} scoreDraft={scoreDraft} setScoreDraft={setScoreDraft} starting={starting} styles={styles} /> : null}
      {panel === 'minutes' ? <CoachMatchMinutesPanel key={`${context.id}:${match.id}`} match={match} players={players} user={user}
        canEdit={context.paymentAccess?.canMutate === true && !fixtureStale && !busy && !reconciling && !pendingCount}
        offline={stale || user.isOfflineProfile} buttonComponent={Button} styles={styles} palette={palette} /> : null}
      {panel === 'timeline' && match.concludedAt ? <ConcludedTimeline key={match.id} busy={busy} canEdit={canCorrectConcludedMatch} match={match} players={players}
        onSave={(change) => replace(() => saveCoachConcludedMatchEvent(user, serverMatch, change), (detail) => detail.events.some(event => event.requestId === change.changeId || event.correctionId === change.changeId))}
        styles={styles} /> : null}
      {panel === 'timeline' && !match.concludedAt ? <TimelinePanel busy={busy || reconciling || stale || pendingCount > 0} match={match} players={players} onCorrectGoal={(event, goal, reason) => replace(() => correctCoachMatchDayGoal(user, match, event, goal, reason), (detail) => isCoachMatchDayGoalCorrectionApplied(detail, event.id, goal, reason))} onPrepare={setPending} onUndo={(event, input) => replace(() => voidCoachMatchDayEvent(user, match, event, input), (detail) => isCoachMatchDayEventVoided(detail, event.id))} styles={styles} /> : null}
      {panel === 'shootout' ? <ShootoutPanel busy={busy || reconciling || stale || pendingCount > 0} match={match} onEndWithoutResult={() => runFinish('end_shootout_without_result', true)} onKick={(kick) => { const priorKickIds = (match.shootoutEvents || []).map((item) => item.id); return replace(() => recordCoachMatchDayShootoutKick(user, match, kick), (detail) => isCoachMatchDayShootoutKickApplied(detail, priorKickIds, kick)) }} players={players} onPrepare={setPending} onVoid={(id) => replace(() => voidCoachMatchDayShootoutKick(user, match, id), (detail) => isCoachMatchDayShootoutKickVoided(detail, id))} styles={styles} /> : null}
      {panel === 'report' ? <View onLayout={event => {
        reportPosition.current = event.nativeEvent.layout.y
        if (focusPending.current) focusReport()
      }}><ReportPanel headingRef={reportHeading} user={user} offline={stale || user.isOfflineProfile} busy={busy || reconciling} canConclude={actions.timerActions.some((item) => item.action === 'conclude')} concludeBlockedReason={actions.blockedReason} onConclude={() => setPending({ kind: 'conclude', label: `Conclude ${getCoachMatchDayPresentation(match).displayName} at ${getCoachMatchDayPresentation(match).displayScore}? Check the score and events first.`, run: () => runTimer('conclude') })} canSave={actions.canSaveFinalReport} context={context} key={`${reportMatch.id}:${reportMatch.finalReport?.updatedAt || ''}`} match={reportMatch} onSave={(notes) => setPending({ label: 'Save final Match Day report', run: () => replace(() => saveCoachMatchDayFinalReport(user, match, notes), (detail) => isCoachMatchDayFinalReportApplied(detail, notes)) })} styles={styles} /></View> : null}
      {publicationBeta && serverMatch?.concludedAt && serverMatch.status === 'full_time' && !fixtureChangesBlocked && match.id === serverMatch.id ?
        <CoachPublication key={[user.id, serverMatch.id, serverMatch.finalReport?.updatedAt, serverMatch.updatedAt].join(':')} match={serverMatch}
          visible={panel === 'report'} user={user} Button={Button} Field={Field} styles={styles} /> :
        publicationBeta && panel === 'report' && match.status === 'full_time' ? <View style={styles.stack}>
          <Text style={styles.cardTitle}>Social match report</Text>
          <Text style={styles.meta}>{!match.concludedAt ? 'Conclude the match above to prepare the social report.' : 'Reconnect and sync saved actions to load the social report.'}</Text>
        </View> : null}
    </> : null}
    <Modal animationType="fade" onRequestClose={() => setPending(null)} transparent visible={Boolean(pending)}><View accessibilityViewIsModal style={styles.modalScreen}><Pressable accessibilityLabel="Cancel Match Day change" onPress={() => setPending(null)} style={styles.modalBackdrop} /><View accessibilityLiveRegion="assertive" style={styles.modalCard}><Text style={styles.cardTitle}>{pending?.kind === 'delete-fixture' ? 'Delete this match?' : pending?.kind === 'reset-start' ? 'Reset match start?' : pending?.kind === 'start-match' ? 'Start this match?' : 'Confirm this change'}</Text><Text style={styles.body}>{pending?.kind === 'start-match' ? `This starts the match clock for ${getCoachMatchDayPresentation(match).displayName} and makes Match Day live.` : pending?.label}</Text>{pending?.kind !== 'delete-fixture' ? <Text style={styles.meta}>{pending?.kind === 'start-match' ? 'Only start when both teams are ready for kick-off.' : 'Match actions save on this device and sync when connected. Other changes need an online connection.'}</Text> : null}<Button danger={pending?.kind === 'delete-fixture'} disabled={busy || reconciling} label={pending?.kind === 'delete-fixture' ? 'Delete match' : pending?.kind === 'start-match' ? 'Start match' : 'Confirm'} onPress={confirm} styles={styles} /><Button label="Cancel" onPress={() => setPending(null)} secondary styles={styles} /></View></View></Modal>
  </View>
  return renderMatchDayViewport ? renderMatchDayViewport(content, {
    viewportKey: match?.id ? 'fixture:' + match.id : 'fixtures',
    initialOffset: match ? 0 : listReturn?.offset || 0,
  }) : content
}
