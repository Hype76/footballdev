import { formatFootballSeasonLabel } from '../../../src/lib/football-season.js'
import { MobileSwitch as Switch } from '../../mobile-core/src/MobileSwitch.js'
import { openCoachResource } from '../../mobile-core/src/coachResourceOpenCore.js'
import { openCoachSavedResource } from './coachAccountOfflineService'
import { CoachCalendarSync } from './CoachCalendarSync'
import { openVenueDirections } from '../../mobile-core/src/venueDirections'
import { canEditCoachFixture, canRemoveCoachCancelledFixture } from '../../mobile-core/src/coachFixtureEditCore'
import { removeCoachCancelledFixture } from '../../mobile-core/src/coachMatchDayData'
import { formatUkDate, formatUkDateTime } from '../../../src/lib/date-format.js'
import { VenueMapPreview } from '../../mobile-core/src/VenueMapPreview'
import { PinnedEventNotes } from '../../mobile-core/src/PinnedEventNotes'
import { BrandLoader } from '../../mobile-core/src/BrandLoader'
import { getCoachFormationAuthorityScope } from './coachFormationEntryCore'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { invalidateMobileResource, peekMobileResource, readMobileResource } from '../../mobile-core/src/mobileResourceCache'
import { Alert, AppState, Keyboard, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import {
  buildCoachCalendarMonth,
  coachCalendarFormFromEvent,
  filterCoachCalendarEvents,
  formatCoachCalendarEventDateTime,
  getCoachCalendarContextModel,
  getCoachCalendarMonthKey,
  getCoachCalendarMutationPolicy,
  getCoachCalendarEventResourceIds,
  getCoachCalendarTrainingWindow,
  groupCoachCalendarEvents,
  formatCoachCalendarFormDate,
  shiftCoachCalendarMonth,
  toggleCoachCalendarResourceId,
} from '../../mobile-core/src/coachCalendarCore'
import {
  cancelCoachCalendarEvent,
  changeCoachCalendarSeriesState,
  commitCoachCalendarChangeNotification,
  deleteCoachCalendarEvent,
  getCoachCalendarResources,
  prepareCoachCalendarChangeNotification,
  previewCoachCalendarChangeNotification,
  saveCoachCalendarEvent,
  saveCoachTrainingInvitation,
  syncCoachCalendarEventResources,
} from '../../mobile-core/src/coachCalendarData'
import { getCoachTeamNotificationDisplayName } from '../../mobile-core/src/coachTeamNotificationData'
import { deriveTeamNotificationDisplayName } from '../../../src/lib/team-notification-display.js'
import { buildCalendarEditReview, getCalendarReviewAudience } from '../../../src/lib/calendar-edit-review.js'
import { getMatchDayShirtChoiceLabel } from '../../../src/lib/matchday-model.js'
import { getCoachResourceAccessUrl, getCoachResources } from '../../mobile-core/src/coachPhase31EData'
import {
  coachPlayerFormFromPlayer,
  filterCoachPlayers,
  formatCoachParentAppInstallationStatus,
  getCoachPlayerMutationPolicy,
} from '../../mobile-core/src/coachPlayersCore'
import { getCoachClubPlayerTypes, getCoachPlayerDetail, getCoachPlayerList, previewCoachTeamRemoval, removeCoachTeamMember, saveCoachPlayer } from '../../mobile-core/src/coachPlayersData'
import { getCoachPlayerStats } from '../../mobile-core/src/coachPlayerStatsData'
import { getCoachAdultPlayerLinkStatus, getCoachParentLinks, revokeCoachParentAccess, sendCoachAdultPlayerSetupInvite, sendCoachParentInvite } from '../../mobile-core/src/coachParentContactsData'
import { sendNewMatchdayParentInvites } from '../../mobile-core/src/coachParentAutoInvite'
import { getCoachParentInviteStatus } from '../../mobile-core/src/coachParentInviteStatus'
import { getPlayerParentInviteContacts, getUnlistedParentAccessLinks } from '../../../src/lib/parent-portal-invite-actions.js'
import {
  coachSessionFormFromSession,
  filterCoachSessions,
  getCoachSessionMutationPolicy,
} from '../../mobile-core/src/coachSessionsCore'
import {
  addCoachSessionPlayers,
  completeCoachSession,
  getCoachSessionDetail,
  getCoachSessionList,
  saveCoachSession,
  updateCoachSessionPlayerNotes,
} from '../../mobile-core/src/coachSessionsData'
import { createCoachOfflineResourceSaver, readCoachOfflineResources, saveCoachOfflineResources } from './offline'
import { getCoachOfflineSaveWarning } from './coachOfflineErrors'
import { getCoachFriendlyError } from './coachFriendlyErrors'
import { CoachDateTimeField } from './CoachDateTimeField'
import { withMobileAsyncTimeout } from '../../mobile-core/src/http'
import { useConfirmedConnectionIssue, useConfirmedConnectionMessage } from '../../mobile-core/src/useConfirmedConnectionIssue'
import { getMobileIconName } from '../../mobile-core/src/mobileIconSystem'
import { adultPlayerLinkStatusLabel, getAdultPlayerSetupEmail, isAdultPlayerBirthDate } from '../../../src/lib/adult-player-setup.js'
import { CAPABILITIES, getFeatureAccess } from '../../../src/lib/paywall-access.js'
import { PLAYER_SECTIONS, canPlayerJoinSession } from '../../../src/lib/player-participation.js'

const message = getCoachFriendlyError

function useDomainStyles(palette) {
  return useMemo(() => StyleSheet.create({
    action: { alignItems: 'center', backgroundColor: palette.accent, borderColor: palette.accentText, borderWidth: 1, borderRadius: 12, flexDirection: 'row', gap: 7, justifyContent: 'center', minHeight: 48, paddingHorizontal: 14, paddingVertical: 10 },
    actionDisabled: { opacity: 0.45 },
    actionText: { color: palette.accentForeground, fontSize: 14, fontWeight: '900' },
    body: { color: palette.textSecondary, fontSize: 14, lineHeight: 20 },
    card: { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: 16, borderWidth: 1, gap: 8, padding: 14 },
    calendarEventRow: { borderBottomColor: palette.border, borderBottomWidth: 1, gap: 6, minHeight: 48, paddingVertical: 12 },
    calendarMore: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 48, paddingVertical: 10 },
    calendar: { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: 16, borderWidth: 1, gap: 10, padding: 10 },
    calendarDay: { alignItems: 'center', borderColor: 'transparent', borderRadius: 10, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 58, minWidth: 0, paddingVertical: 5 },
    calendarDayOutside: { backgroundColor: palette.background, borderColor: palette.border, borderStyle: 'dashed' },
    calendarDaySelected: { backgroundColor: palette.selected, borderColor: palette.accentText, borderStyle: 'solid' },
    calendarDayToday: { borderColor: palette.accentText },
    calendarDayText: { color: palette.textPrimary, fontSize: 13, fontWeight: '800' },
    calendarDayTextSelected: { color: palette.selectedForeground },
    calendarEventCount: { color: palette.accentText, fontSize: 10, fontWeight: '900', minHeight: 13 },
    calendarEventMarkers: { alignItems: 'center', flexDirection: 'row', gap: 2, justifyContent: 'center', minHeight: 16 },
    calendarHeader: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
    calendarMonth: { color: palette.textPrimary, flex: 1, fontSize: 17, fontWeight: '900', textAlign: 'center' },
    calendarNav: { alignItems: 'center', backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 10, borderWidth: 1, justifyContent: 'center', minHeight: 40, minWidth: 74, paddingHorizontal: 8 },
    calendarNavText: { color: palette.textPrimary, fontSize: 12, fontWeight: '900' },
    calendarWeek: { flexDirection: 'row', gap: 4 },
    calendarWeekday: { color: palette.textMuted, flex: 1, fontSize: 10, fontWeight: '900', textAlign: 'center' },
    chip: { alignItems: 'center', backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 999, borderWidth: 1, justifyContent: 'center', minHeight: 44, paddingHorizontal: 13 },
    chipActive: { backgroundColor: palette.selected, borderColor: palette.accentText },
    chipText: { color: palette.textSecondary, fontSize: 12, fontWeight: '800' },
    chipTextActive: { color: palette.selectedForeground },
    danger: { color: palette.danger, fontSize: 13, fontWeight: '800', lineHeight: 19 },
    field: { gap: 5 },
    fieldLabel: { color: palette.textPrimary, fontSize: 13, fontWeight: '900' },
    filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
    form: { backgroundColor: palette.surface, borderColor: palette.accentText, borderRadius: 16, borderWidth: 1, gap: 12, padding: 14 },
    input: { backgroundColor: palette.background, borderColor: palette.border, borderRadius: 12, borderWidth: 1, color: palette.textPrimary, fontSize: 15, minHeight: 48, paddingHorizontal: 12, paddingVertical: 10 },
    inputText: { color: palette.textPrimary, fontSize: 15 },
    inputMultiline: { minHeight: 90, textAlignVertical: 'top' },
    label: { color: palette.textMuted, fontSize: 12, fontWeight: '800' },
    meta: { color: palette.textMuted, fontSize: 12, fontWeight: '700', lineHeight: 17 },
    pickerActions: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end' },
    pickerButton: { alignItems: 'center', borderColor: palette.border, borderRadius: 10, borderWidth: 1, minHeight: 42, justifyContent: 'center', minWidth: 88, paddingHorizontal: 12 },
    pickerButtonText: { color: palette.accentText, fontSize: 14, fontWeight: '900' },
    pickerPanel: { backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 12, borderWidth: 1, gap: 8, overflow: 'hidden', padding: 8 },
    profileAction: { alignItems: 'center', flexDirection: 'row', gap: 5, justifyContent: 'center', minHeight: 44, minWidth: 44, paddingHorizontal: 6, paddingVertical: 7 },
    profileActionText: { color: palette.accentText, fontSize: 12, fontWeight: '900' },
    profileConfirmation: { borderTopColor: palette.border, borderTopWidth: 1, gap: 10, paddingTop: 12 },
    profileHeader: { alignItems: 'center', borderBottomColor: palette.border, borderBottomWidth: 1, flexDirection: 'row', gap: 10, paddingBottom: 12 },
    profileIdentity: { alignItems: 'center', backgroundColor: palette.selected, borderRadius: 999, height: 42, justifyContent: 'center', width: 42 },
    profileRow: { alignItems: 'center', borderBottomColor: palette.border, borderBottomWidth: 1, flexDirection: 'row', gap: 10, minHeight: 62, paddingVertical: 10 },
    profileSection: { borderBottomColor: palette.border, borderBottomWidth: 1, gap: 10, paddingBottom: 12 },
    profileSectionButton: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between', minHeight: 44 },
    profileSectionTitle: { color: palette.textPrimary, flexShrink: 1, fontSize: 16, fontWeight: '900' },
    profileStat: { alignItems: 'center', flex: 1, gap: 2, minWidth: 88, paddingVertical: 4 },
    playerCard: { alignItems: 'center', borderBottomColor: palette.border, borderBottomWidth: 1, flexDirection: 'row', gap: 11, minHeight: 72, paddingHorizontal: 2, paddingVertical: 10 },
    playerCopy: { flex: 1, gap: 3, minWidth: 0 },
    readiness: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    readinessDot: { borderRadius: 999, borderWidth: 1, height: 10, width: 10 },
    readinessDotOff: { backgroundColor: palette.textMuted, borderColor: palette.textMuted, opacity: 0.55 },
    readinessDotOn: { backgroundColor: palette.success, borderColor: palette.success },
    readinessDots: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
    row: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
    secondary: { alignItems: 'center', backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 7, justifyContent: 'center', minHeight: 46, paddingHorizontal: 13, paddingVertical: 9 },
    secondaryText: { color: palette.textPrimary, fontSize: 13, fontWeight: '900' },
    stack: { gap: 12 },
    title: { color: palette.textPrimary, fontSize: 27, fontWeight: '900' },
    cardTitle: { color: palette.textPrimary, fontSize: 17, fontWeight: '900' },
    warning: { backgroundColor: palette.surfaceRaised, borderColor: palette.warning, borderRadius: 14, borderWidth: 1, gap: 4, padding: 12 },
    warningText: { color: palette.warning, fontSize: 12, fontWeight: '800', lineHeight: 17 },
  }), [palette])
}

function Button({ disabled = false, iconKey = '', label, onPress, secondary = false, styles }) {
  const contentStyle = secondary ? styles.secondaryText : styles.actionText
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [secondary ? styles.secondary : styles.action, disabled && styles.actionDisabled, pressed && { opacity: 0.75 }]}
    >
      {iconKey ? <MaterialIcons name={getMobileIconName(iconKey)} size={21} style={contentStyle} /> : null}
      <Text style={contentStyle}>{label}</Text>
    </Pressable>
  )
}

function Field({ label, multiline = false, onChangeText, styles, value }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        multiline={multiline}
        onChangeText={onChangeText}
        style={[styles.input, multiline && styles.inputMultiline]}
        value={String(value ?? '')}
      />
    </View>
  )
}

function ParentAppInstallationStatus({ player, styles }) {
  if (player.parentAppInstallationStatusAvailable !== true) return null
  const contactCount = Number(player.parentAppContactCount || 0)
  const installedCount = Math.min(contactCount, Number(player.parentAppInstalledContactCount || 0))
  const label = formatCoachParentAppInstallationStatus({
    available: true,
    contactCount,
    installedCount,
  })
  return (
    <View accessibilityLabel={label} accessibilityRole="text" style={styles.readiness}>
      {contactCount > 0 ? (
        <View style={styles.readinessDots}>
          {Array.from({ length: contactCount }, (_, index) => (
            <View
              key={`${player.id}:parent-app:${index}`}
              style={[styles.readinessDot, index < installedCount ? styles.readinessDotOn : styles.readinessDotOff]}
            />
          ))}
        </View>
      ) : null}
      <Text style={styles.meta}>{label}</Text>
    </View>
  )
}

function Chips({ onChange, options, styles, value }) {
  return (
    <View style={styles.filterRow}>
      {options.map((option) => {
        const selected = value === option.value
        return (
          <Pressable accessibilityRole="button" accessibilityState={{ selected }} key={option.value} onPress={() => onChange(option.value)} style={[styles.chip, selected && styles.chipActive]}>
            <Text style={[styles.chipText, selected && styles.chipTextActive]}>{option.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function getSavedLocationOptions(events = []) {
  const seen = new Set()
  return [...events]
    .sort((left, right) => new Date(right?.startsAt || 0) - new Date(left?.startsAt || 0))
    .map((event) => String(event?.location || '').trim())
    .filter((location) => {
      const key = location.toLowerCase()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 8)
}

function LocationField({ label = 'Location', locations, onChange, styles, value }) {
  return (
    <View style={styles.stack}>
      {locations.length ? (
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Saved locations</Text>
          <Chips onChange={onChange} options={locations.map((location) => ({ label: location, value: location }))} styles={styles} value={value} />
        </View>
      ) : null}
      <Field label={label} onChangeText={onChange} styles={styles} value={value} />
      <Text style={styles.meta}>Choose a saved location or type a different one.</Text>
    </View>
  )
}

function DomainHeader({ copy, styles, title }) {
  return <View style={styles.stack}><Text accessibilityRole="header" style={styles.title}>{title}</Text><Text style={styles.body}>{copy}</Text></View>
}

function DomainState({ error, loading, onRetry, savedAt, stale, styles }) {
  const confirmedStale = useConfirmedConnectionIssue(stale)
  const visibleError = useConfirmedConnectionMessage(error)
  if (loading) return <View style={styles.card}><BrandLoader /><Text style={styles.body}>Loading...</Text></View>
  if (error && !visibleError) return <View style={styles.card}><BrandLoader /><Text style={styles.body}>Checking for the latest information...</Text></View>
  if (visibleError) return <View style={styles.warning}><Text style={styles.danger}>{visibleError}</Text>{onRetry ? <Button label="Try again" onPress={onRetry} secondary styles={styles} /> : null}</View>
  if (confirmedStale) return <View style={styles.warning}><Text style={styles.cardTitle}>You are offline</Text><Text style={styles.body}>Showing saved information. Connect before making changes.</Text>{savedAt ? <Text style={styles.meta}>Last saved {formatUkDateTime(savedAt)}</Text> : null}</View>
  return null
}

async function resolveWithOffline(network, offline, applyOffline, keepSaved = result => Boolean(result?.error && !operationalAccessDenied(result.error))) {
  const first = await Promise.race([
    network.then(result => ({ result })),
    offline.then(cached => ({ cached })),
  ])
  if ('result' in first) {
    const cached = keepSaved(first.result) ? await offline : null
    if (cached) applyOffline(cached)
    return { result: first.result, cached }
  }
  applyOffline(first.cached)
  return { result: await network, cached: first.cached }
}

function operationalAuthorityScope(user, context) {
  return JSON.stringify([getCoachFormationAuthorityScope(user, context), user?.activeCoachContextId, user?.accountStatus, user?.planStatus, context?.paymentAccess])
}

function operationalAccessDenied(error) {
  return error?.code === '42501' || [401, 403].includes(Number(error?.status || error?.statusCode)) || /permission denied|row.level security|not authori[sz]ed/i.test(String(error?.message || ''))
}

async function loadCoachOfflineDetail({ user, context, resourceKey, resourceCacheKey, load, validate, readSaved, deniedValue = null, isCurrent, allowOffline = true, onCurrent, onOffline, onDenied, onSaveError }) {
  const generation = user.getCoachAuthorityGeneration?.()
  const current = () => isCurrent() && generation === user.getCoachAuthorityGeneration?.()
  const saveSnapshot = createCoachOfflineResourceSaver(user, context, { isCurrent: current })
  const cached = allowOffline ? (readSaved ? readSaved() : readCoachOfflineResources(user.id, context, [resourceKey])).catch(() => null) : Promise.resolve(null)
  const network = user.isOfflineProfile
    ? Promise.resolve({ error: new Error('Network request failed. Showing saved details where available.') })
    : Promise.resolve().then(load).then(value => ({ value }), error => ({ error }))
  let usedOffline = false
  const applyOffline = cache => {
    const value = cache?.resources?.[resourceKey]
    if (!current() || !allowOffline || !validate(value)) return
    usedOffline = true
    onOffline(value)
  }
  const first = await Promise.race([network.then(result => ({ result })), cached.then(cache => ({ cache }))])
  if ('cache' in first) applyOffline(first.cache)
  const result = first.result || await network
  if (!current()) return
  if (result.error) {
    if (operationalAccessDenied(result.error) || Number(result.error.status || result.error.statusCode) === 401) {
      onDenied()
      invalidateMobileResource(user, resourceCacheKey || (resourceKey.startsWith('playerDetail:') ? 'coach:player-detail:' + resourceKey.slice('playerDetail:'.length) : 'coach:session-detail:' + resourceKey.slice('sessionDetail:'.length)))
      await saveSnapshot({ [resourceKey]: deniedValue }).catch(error => { if (current()) onSaveError(error, true) })
    } else if (!usedOffline) applyOffline(await cached)
    if (current()) throw result.error
    return
  }
  if (!validate(result.value)) throw new Error('The selected details could not be verified. Refresh and try again.')
  onCurrent(result.value)
  await saveSnapshot({ [resourceKey]: result.value }).catch(error => { if (current()) onSaveError(error, false) })
}

function formatResourceCategory(value) {
  return String(value || 'general').trim().replaceAll('_', ' ').replaceAll('-', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function CoachCalendarScreen(props) {
  return <CoachCalendarScoped key={operationalAuthorityScope(props.user, props.context)} {...props} />
}

function CoachCalendarScoped({ calendarTarget, context, contexts, onNavigate, onQuickActionHandled, onSelectContext, onTabData, palette, quickAction, user }) {
  const styles = useDomainStyles(palette)
  const [resourceEditor, setResourceEditor] = useState(null)
  const [resourceQuery, setResourceQuery] = useState('')
  const [resourceCategory, setResourceCategory] = useState('all')
  const [resourceError, setResourceError] = useState('')
  const resourceRequest = useRef(0)
  const resourceOpenScope = useRef(true)
  useLayoutEffect(() => { resourceOpenScope.current = true; return () => { resourceOpenScope.current = false } }, [])
  const [attachmentCategory, setAttachmentCategory] = useState('all')
  const [attachmentPickerOpen, setAttachmentPickerOpen] = useState(false)
  const [events, setEvents] = useState([])
  const [error, setError] = useState('')
  const [cacheWarning, setCacheWarning] = useState('')
  const [filter, setFilter] = useState('upcoming')
  const [trainingWeeks, setTrainingWeeks] = useState(4)
  const [form, setForm] = useState(null)
  const [formError, setFormError] = useState('')
  const [loading, setLoading] = useState(true)
  const [tabDataStatus, setTabDataStatus] = useState('')
  useEffect(() => { if (tabDataStatus) onTabData?.(tabDataStatus) }, [onTabData, tabDataStatus])
  const [players, setPlayers] = useState([])
  const [resources, setResources] = useState([])
  const [saving, setSaving] = useState(false)
  const [selected, setSelected] = useState(null)
  const [cancellationReason, setCancellationReason] = useState('')
  const [cancellingEvent, setCancellingEvent] = useState(false)
  const [pauseForm, setPauseForm] = useState(null)
  const [selectedDate, setSelectedDate] = useState('')
  const [focusedEventId, setFocusedEventId] = useState('')
  const handledTarget = useRef(null)
  const calendarEditBaseline = useRef(null)
  const calendarSaveScope = useRef(null)
  useLayoutEffect(() => {
    calendarSaveScope.current = { pending: false }
    return () => { calendarSaveScope.current = null }
  }, [context.id, user.id])
  const [saveConfirmation, setSaveConfirmation] = useState('')
  const removalScope = `${user.id}:${context.id}:${context.authorityId}:${context.role}:${context.teamId}`
  useEffect(() => { setTrainingWeeks(4) }, [removalScope])
  const removalScopeRef = useRef(removalScope)
  removalScopeRef.current = removalScope
  const removing = useRef(false)
  useEffect(() => () => { removalScopeRef.current = '' }, [])
  const [stale, setStale] = useState(false)
  useLayoutEffect(() => {
    if (calendarSaveScope.current) calendarSaveScope.current.writable = !stale && !user.isOfflineProfile
  }, [context.id, stale, user.id, user.isOfflineProfile])
  const [teamNotificationName, setTeamNotificationName] = useState(
    () => deriveTeamNotificationDisplayName(user.activeTeamName || context?.teamName || ''),
  )
  const hasCalendarSnapshot = useRef(false)
  const [savedAt, setSavedAt] = useState('')
  const calendarDenied = useRef(false)
  const calendarLoadSequence = useRef(0)
  const canRefreshCalendar = useRef(false)
  canRefreshCalendar.current = !form && !resourceEditor && !saving
  const calendarDependenciesRef = useRef({ players, resources })
  calendarDependenciesRef.current = { players, resources }
  const [visibleMonth, setVisibleMonth] = useState(() => getCoachCalendarMonthKey())
  const contextModel = getCoachCalendarContextModel({ context, contexts })
  const policy = getCoachCalendarMutationPolicy({ context, event: selected })
  const isMatchday = String(context?.planKey || '').trim().toLowerCase() === 'matchday'
  const removeCancelledFixture = event => {
    if (removing.current || !canRemoveCoachCancelledFixture({ context, fixture: event, stale: stale || user.isOfflineProfile })) return
    const current = () => removalScopeRef.current === removalScope
    Alert.alert('Remove cancelled fixture?', 'Remove this cancelled fixture from Calendar and Match Day. This cannot be restored from the app.', [
      { text: 'Keep fixture', style: 'cancel' }, { text: 'Remove fixture', style: 'destructive', onPress: async () => {
        if (!current() || removing.current) return
        removing.current = true; setSaving(true); setError('')
        try {
          await removeCoachCancelledFixture(user, event.sourceId, current)
          if (!current()) return
          invalidateMobileResource(user, 'coach:calendar')
          invalidateMobileResource(user, 'coach:match-list')
          setEvents(previous => previous.filter(item => item.id !== event.id)); setSelected(null)
          setSaveConfirmation('Cancelled fixture removed.')
          await load()
        } catch (failure) { if (current()) setError(message(failure, 'Fixture removal could not be completed. Try again when connected.')) }
        finally { removing.current = false; if (current()) setSaving(false) }
      } },
    ])
  }
  const canViewDevelopment = getFeatureAccess({ ...context, teamId: context?.activeTeamId || context?.teamId }, CAPABILITIES.basicDevelopmentRecords).allowed

  const load = useCallback(async ({ reuseFresh = false, revalidate = false } = {}) => {
    const request = ++calendarLoadSequence.current
    const isCurrent = () => request === calendarLoadSequence.current
    setError(''); setCacheWarning('')
    const recent = reuseFresh && !revalidate && !calendarDenied.current ? peekMobileResource(user, 'coach:calendar') : undefined
    if (recent !== undefined) {
      hasCalendarSnapshot.current = true; setEvents(recent); setLoading(false); setTabDataStatus('saved')
    }
    else setLoading(!hasCalendarSnapshot.current)
    setStale(true)
    let savedRequest
    const readSavedCalendar = () => {
      savedRequest ||= calendarDenied.current
        ? Promise.resolve(null)
        : readCoachOfflineResources(user.id, context, ['calendar', 'calendarPlayers', 'calendarResourceOptions']).catch(() => null)
      return savedRequest
    }
    const applySavedCalendar = saved => {
      if (!isCurrent()) return
      if (Array.isArray(saved?.resources?.calendar)) {
        hasCalendarSnapshot.current = true
        setEvents(saved.resources.calendar)
        setTabDataStatus('saved')
        setSavedAt(saved.savedAt || '')
        setPlayers(Array.isArray(saved.resources.calendarPlayers) ? saved.resources.calendarPlayers : [])
        setResources(Array.isArray(saved.resources.calendarResourceOptions) ? saved.resources.calendarResourceOptions : [])
        setLoading(false)
      }
    }
    const cache = hasCalendarSnapshot.current ? Promise.resolve(null) : readSavedCalendar()
    if (user.isOfflineProfile) {
      applySavedCalendar(await cache)
      if (!isCurrent()) return
      if (!hasCalendarSnapshot.current) setError('Calendar has not been saved on this phone yet.')
      setLoading(false)
      return
    }
    const options = { force: !reuseFresh || calendarDenied.current }
    const optionalResults = Promise.allSettled([
      user.activeTeamId ? readMobileResource(user, 'coach:players', () => getCoachPlayerList(user), options) : Promise.resolve([]),
      user.activeTeamId ? readMobileResource(user, 'coach:phase31e:resources', () => getCoachResources(user), options) : Promise.resolve([]),
    ])
    const network = recent !== undefined
      ? Promise.resolve({ value: recent })
      : readMobileResource(user, 'coach:calendar', () => getCoachCalendarResources(user), { force: true })
        .then(value => ({ value }), error => ({ error }))
    const { result, cached } = await resolveWithOffline(network, cache, applySavedCalendar)
    if (!isCurrent()) return
    try {
      if (result.error) throw result.error
      const rows = result.value
      calendarDenied.current = false
      hasCalendarSnapshot.current = true
      setEvents(rows)
      setTabDataStatus(recent === undefined ? 'success' : 'cached')
      setLoading(false)
      const [playerResult, resourceResult] = await optionalResults
      if (!isCurrent()) return
      if (playerResult.status === 'rejected' || resourceResult.status === 'rejected') setError('Some Calendar information could not be refreshed. Try again before making changes.')
      const fallback = (playerResult.status === 'rejected' || resourceResult.status === 'rejected') ? cached || await readSavedCalendar() : cached
      if (!isCurrent()) return
      const playerRows = playerResult.status === 'fulfilled' ? playerResult.value : operationalAccessDenied(playerResult.reason) ? [] : fallback?.resources?.calendarPlayers || calendarDependenciesRef.current.players
      const resourceRows = resourceResult.status === 'fulfilled' ? resourceResult.value : operationalAccessDenied(resourceResult.reason) ? [] : fallback?.resources?.calendarResourceOptions || calendarDependenciesRef.current.resources
      setPlayers(playerRows)
      setResources(resourceRows)
      if (user.activeTeamId) {
        const savedTeamNotificationName = await getCoachTeamNotificationDisplayName(user).catch(() => (
          deriveTeamNotificationDisplayName(user.activeTeamName || context?.teamName || '')
        ))
        if (!isCurrent()) return
        setTeamNotificationName(savedTeamNotificationName)
      }
      const dependenciesStale = playerResult.status === 'rejected' || resourceResult.status === 'rejected'
      setStale(dependenciesStale)
      if (dependenciesStale) setError('Some Calendar information could not be refreshed. Try again before making changes.')
      if (!dependenciesStale) await saveCoachOfflineResources(user.id, context, {
        calendar: rows, calendarPlayers: playerRows, calendarResourceOptions: resourceRows,
      }, { skipUnchangedCalendar: true }).catch(() => {
        if (isCurrent()) setCacheWarning('Calendar is up to date, but this phone could not save an offline copy.')
      })
    } catch (loadError) {
      if (!isCurrent()) return
      if (operationalAccessDenied(loadError)) {
        calendarDenied.current = true
        invalidateMobileResource(user, 'coach:calendar')
        void saveCoachOfflineResources(user.id, context, { calendar: null, calendarPlayers: null, calendarResourceOptions: null }).catch(() => {})
        resourceRequest.current += 1
        hasCalendarSnapshot.current = false; setEvents([]); setPlayers([]); setResources([]); setSelected(null); setForm(null); setResourceEditor(null); setStale(true)
      }
      if (!hasCalendarSnapshot.current) {
        setTabDataStatus('error')
        setError(message(loadError, 'Calendar could not be loaded.'))
      }
    } finally {
      if (isCurrent()) setLoading(false)
    }
  }, [context, user])

  useEffect(() => { void load({ reuseFresh: true }) }, [load])
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && canRefreshCalendar.current) void load({ reuseFresh: true, revalidate: true })
    })
    return () => subscription.remove()
  }, [load])
  const calendarMonth = useMemo(
    () => buildCoachCalendarMonth(events, visibleMonth, selectedDate),
    [events, selectedDate, visibleMonth],
  )
  const selectedDay = calendarMonth.days.find((day) => day.date === selectedDate)
  const savedLocations = useMemo(() => getSavedLocationOptions(events), [events])
  const attachmentCategories = useMemo(() => [...new Set(resources.map((resource) => String(resource.category || 'general').trim().toLowerCase()).filter(Boolean))].sort(), [resources])
  const upcomingEvents = useMemo(() => filterCoachCalendarEvents(events, filter), [events, filter])
  const trainingWindow = useMemo(() => getCoachCalendarTrainingWindow(upcomingEvents, trainingWeeks), [upcomingEvents, trainingWeeks])
  const visibleEvents = useMemo(() => focusedEventId ? events.filter(event => event.id === focusedEventId) : selectedDate
    ? events.filter((event) => event.calendarDate === selectedDate)
    : filter === 'upcoming' ? trainingWindow.events : upcomingEvents, [events, filter, focusedEventId, selectedDate, trainingWindow, upcomingEvents])
  const groups = useMemo(() => groupCoachCalendarEvents(visibleEvents), [visibleEvents])
  useEffect(() => {
    if (!calendarTarget || handledTarget.current === calendarTarget) return
    const event = events.find(item => (calendarTarget.eventId ? item.id === calendarTarget.eventId : item.sourceId === calendarTarget.sourceId)
      && (!calendarTarget.sourceType || item.sourceType === calendarTarget.sourceType)
      && (!calendarTarget.occurrenceDate || (item.occurrenceDate || item.calendarDate) === calendarTarget.occurrenceDate))
    if (!event) return
    handledTarget.current = calendarTarget
    if (calendarTarget.saveNotice) setSaveConfirmation(calendarTarget.saveNotice)
    setSelected(event)
    setFocusedEventId(event.id)
    setSelectedDate(event.calendarDate)
    setVisibleMonth(event.calendarDate.slice(0, 7))
    setForm(null)
  }, [calendarTarget, events])

  const openForm = (event = null) => {
    if (!event && isMatchday) {
      onNavigate('matchday', { intent: 'create-fixture', matchDate: selectedDate || '' })
      return
    }
    setFormError('')
    setSaveConfirmation('')
    setSelected(event)
    setAttachmentCategory('all')
    setAttachmentPickerOpen(false)
    const nextForm = coachCalendarFormFromEvent(event
      ? { ...event, resourceIds: getCoachCalendarEventResourceIds(resources, event.sourceId, event.occurrenceDate || event.calendarDate, event.sourceType) }
      : null, context)
    const openedForm = {
      ...nextForm,
      notificationTeamName: nextForm.notificationTeamName || teamNotificationName,
      ...(!event && selectedDate ? { date: formatCoachCalendarFormDate(selectedDate) } : {}),
      ...(!event && !nextForm.location && savedLocations[0] ? { location: savedLocations[0] } : {}),
    }
    calendarEditBaseline.current = event ? { sourceId: event.sourceId, form: openedForm } : null
    setForm(openedForm)
  }
  useEffect(() => {
    if (quickAction?.route !== 'calendar') return
    if (isMatchday) {
      onQuickActionHandled?.()
      onNavigate('matchday', { intent: 'create-fixture', matchDate: selectedDate || '' })
      return
    }
    setFocusedEventId('')
    setSelected(null)
    setFormError('')
    setSaveConfirmation('')
    setAttachmentCategory('all')
    setAttachmentPickerOpen(false)
    const nextForm = coachCalendarFormFromEvent(null, context)
    setForm({
      ...nextForm,
      notificationTeamName: nextForm.notificationTeamName || teamNotificationName,
      ...(!nextForm.location && savedLocations[0] ? { location: savedLocations[0] } : {}),
    })
    onQuickActionHandled?.()
  }, [context, isMatchday, onNavigate, onQuickActionHandled, quickAction, savedLocations, selectedDate, teamNotificationName])
  const chooseNotification = (actionLabel, itemTitle) => new Promise((resolve) => {
    Alert.alert(
      `Notify everyone about this ${actionLabel}?`,
      `${itemTitle || 'This Calendar item'} will be ${actionLabel}. Would you like to notify everyone involved?`,
      [
        { onPress: () => resolve(null), style: 'cancel', text: 'Go back' },
        { onPress: () => resolve(false), text: `Do not notify` },
        { onPress: () => resolve(true), text: 'Notify everyone' },
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    )
  })
  const confirmSaveNotification = (review, audience, recipientCount) => new Promise((resolve) => {
    const changed = review.changes.map((change) => `${change.category}: ${change.detail}`).join('\n')
    Alert.alert(
      'Review calendar changes',
      `${changed}\n\nRecipients: ${audience}. ${recipientCount} parent contacts in scope.\n\nNotification preview\n${review.notificationTitle}: ${review.notificationBody}\nOpens the affected calendar event.`,
      [
        { text: 'Go back', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Send notification & save', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    )
  })
  const save = async (notifyEveryone = false) => {
    const scope = calendarSaveScope.current
    if (!form || !scope?.writable || scope.pending) return
    const isCurrentSave = () => calendarSaveScope.current === scope
    const canContinue = () => {
      if (!isCurrentSave()) return false
      if (scope.writable) return true
      setFormError('The connection changed. Reconnect and try saving again.')
      return false
    }
    scope.pending = true
    Keyboard.dismiss()
    setSaving(true)
    setError('')
    setFormError('')
    setSaveConfirmation('')
    try {
      const original = selected
        ? calendarEditBaseline.current?.sourceId === selected.sourceId
          ? calendarEditBaseline.current.form
          : coachCalendarFormFromEvent({
            ...selected,
            resourceIds: getCoachCalendarEventResourceIds(resources, selected.sourceId, selected.occurrenceDate || selected.calendarDate, selected.sourceType),
          }, context)
        : null
      const review = original ? buildCalendarEditReview({
        before: original,
        after: form,
        playerNames: Object.fromEntries(players.map((player) => [String(player.id), player.playerName])),
        resourceNames: Object.fromEntries(resources.map((resource) => [String(resource.id), resource.title])),
      }) : null
      if (review && !review.changes.length) {
        setFormError('No changes to save.')
        return
      }
      if (notifyEveryone && review) {
        const preview = await previewCoachCalendarChangeNotification(selected, form).catch(() => null)
        if (!canContinue()) return
        if (!preview?.recipientCount) {
          setFormError(preview ? 'There are no eligible parent contacts for this update. You can still choose Save only.' : 'Could not check who can receive this update. Try again or choose Save only.')
          return
        }
        if (!await confirmSaveNotification(review, getCalendarReviewAudience(form, players), preview.recipientCount) || !canContinue()) return
      }
      const preparation = notifyEveryone && review ? await prepareCoachCalendarChangeNotification(selected, 'rescheduled', form) : null
      if (!canContinue()) return
      if (notifyEveryone && (!preparation?.preparationId || !preparation.recipientCount)) {
        setFormError('Notification recipients could not be confirmed. Try again or choose Save only.')
        return
      }
      const attachmentOccurrenceDate = selected?.occurrenceDate || selected?.calendarDate || form?.date
      const savedEvent = await saveCoachCalendarEvent(user, form, selected)
      invalidateMobileResource(user, 'coach:calendar')
      invalidateMobileResource(user, 'coach:match-list')
      if (!isCurrentSave()) return
      let attachmentMessage = ''
      if (savedEvent.teamId && Number(user.roleRank || 0) >= 50) {
        try {
          await syncCoachCalendarEventResources(user, savedEvent, form?.resourceIds || [], attachmentOccurrenceDate)
        } catch (attachmentError) {
          attachmentMessage = ` The event was saved, but its Resources could not be updated: ${message(attachmentError, 'edit the event and try again.')}`
        }
      }
      if (!isCurrentSave()) return
      let notificationMessage = ''
      if (preparation?.preparationId && !scope.writable) {
        notificationMessage = ' The connection changed before a notification could be sent.'
      } else if (preparation?.preparationId) {
        try {
          const delivery = await commitCoachCalendarChangeNotification(preparation.preparationId)
          notificationMessage = delivery.recipientCount
            ? ` Notification requested for ${delivery.recipientCount} parent contact${delivery.recipientCount === 1 ? '' : 's'}.`
            : ' No parent contacts were eligible for this update.'
        } catch (notificationError) {
          notificationMessage = ` The change was saved, but notifications could not be completed: ${message(notificationError, 'try again from the web Calendar.')}`
        }
      }
      if (!isCurrentSave()) return
      setSaveConfirmation(`${form?.eventType === 'match' ? 'Match saved.' : 'Event saved.'}${attachmentMessage}${notificationMessage}`)
      setForm(null)
      setSelected(null)
      await load()
    } catch (saveError) {
      if (isCurrentSave()) setFormError(message(saveError, 'Calendar event could not be saved.'))
    } finally {
      scope.pending = false
      if (isCurrentSave()) setSaving(false)
    }
  }
  const openEventResource = async (resource) => {
    const generation = user.getCoachAuthorityGeneration?.()
    const isCurrent = () => resourceOpenScope.current && generation === user.getCoachAuthorityGeneration?.()
    try {
      await openCoachResource({ user, context, resource, openSaved: openCoachSavedResource,
        getAccessUrl: getCoachResourceAccessUrl, linking: Linking, isCurrent })
    } catch (resourceError) {
      if (isCurrent()) setError(message(resourceError, 'This Resource could not be opened.'))
    }
  }
  const canAddEventResource = (event) => !stale && !user.isOfflineProfile
    && Number(user.roleRank || 0) >= 50 && Number(context?.roleRank || 0) >= 50
    && context?.paymentAccess?.canMutate === true
    && (event?.sourceType !== 'calendar_event' || getCoachCalendarMutationPolicy({ context, event }).canEdit)
    && ['calendar_event', 'match_day', 'assessment_session'].includes(event?.sourceType) && event?.teamId === user.activeTeamId
    && Boolean(event?.teamId) && !['cancelled', 'deleted'].includes(event?.status)

  useEffect(() => () => { resourceRequest.current += 1 }, [user])

  const openResourceEditor = async (event) => {
    if (!canAddEventResource(event) || saving) return
    const request = ++resourceRequest.current
    setResourceQuery('')
    setResourceCategory('all')
    setResourceError('')
    setResourceEditor({ event, loading: true, selectedIds: [], attachedIds: [], options: [] })
    try {
      const options = await getCoachResources(user)
      if (request !== resourceRequest.current) return
      const attachedIds = getCoachCalendarEventResourceIds(options, event.sourceId, event.occurrenceDate || event.calendarDate, event.sourceType)
      setResources(options)
      setResourceEditor({ event, loading: false, selectedIds: [], attachedIds, options })
    } catch (loadError) {
      if (request !== resourceRequest.current) return
      setResourceError(message(loadError, 'Resources could not be loaded. Try again.'))
      setResourceEditor({ event, loading: false, failed: true, selectedIds: [], attachedIds: [], options: [] })
    }
  }
  const saveEventResources = async () => {
    if (!resourceEditor || resourceEditor.loading || resourceEditor.failed || saving || !canAddEventResource(resourceEditor.event)) return
    setSaving(true)
    setResourceError('')
    try {
      const event = resourceEditor.event
      // Refresh the existing links so adding a Resource preserves current attachments.
      const latest = await getCoachResources(user)
      const attachedIds = getCoachCalendarEventResourceIds(latest, event.sourceId, event.occurrenceDate || event.calendarDate, event.sourceType)
      await syncCoachCalendarEventResources(user, event, [...new Set([...attachedIds, ...resourceEditor.selectedIds])], event.occurrenceDate || event.calendarDate)
      invalidateMobileResource(user, 'coach:phase31e:resources')
      invalidateMobileResource(user, 'coach:calendar')
      await load()
      setResourceEditor(null)
      setSaveConfirmation('Resources added to this event.')
    } catch (saveError) {
      setResourceError(message(saveError, 'Resources could not be added. Try again.'))
    } finally { setSaving(false) }
  }
  const changeEventState = async (changeAction) => {
    if (!selected) return
    const actionLabel = changeAction === 'cancelled' ? 'cancelled' : 'deleted'
    const notifyEveryone = await chooseNotification(actionLabel, selected.title)
    if (notifyEveryone === null) return
    setSaving(true)
    setError('')
    setSaveConfirmation('')
    try {
      const preparation = notifyEveryone ? await prepareCoachCalendarChangeNotification(selected, changeAction) : null
      if (changeAction === 'cancelled') await cancelCoachCalendarEvent(user, selected, cancellationReason)
      else await deleteCoachCalendarEvent(user, selected)
      invalidateMobileResource(user, 'coach:calendar')
      let notificationMessage = ''
      if (preparation?.preparationId) {
        try {
          const delivery = await commitCoachCalendarChangeNotification(preparation.preparationId)
          notificationMessage = ` ${delivery.recipientCount || 0} involved contact${delivery.recipientCount === 1 ? '' : 's'} notified.`
        } catch (notificationError) {
          notificationMessage = ` The change was saved, but notifications could not be completed: ${message(notificationError, 'try again from the web Calendar.')}`
        }
      }
      setSelected(null)
      setCancellingEvent(false)
      setCancellationReason('')
      setSaveConfirmation(`Event ${actionLabel}.${notificationMessage}`)
      await load()
    } catch (changeError) {
      setError(message(changeError, `Calendar event could not be ${actionLabel}.`))
    } finally {
      setSaving(false)
    }
  }

  const saveSeriesState = async (pause) => {
    if (!selected || saving || stale || user.isOfflineProfile) return
    setSaving(true)
    setError('')
    try {
      await changeCoachCalendarSeriesState(user, selected, pause)
      invalidateMobileResource(user, 'coach:calendar')
      setSelected(null)
      setPauseForm(null)
      setSaveConfirmation(pause ? 'The selected dates have been paused.' : 'The original event is back on the Calendar.')
      await load()
    } catch (saveError) {
      setError(message(saveError, 'Calendar event could not be changed.'))
    } finally {
      setSaving(false)
    }
  }

  if (resourceEditor) {
    const options = resourceEditor.options.filter((resource) => (
      (resourceCategory === 'all' || String(resource.category || 'general').trim().toLowerCase() === resourceCategory)
      && `${resource.title || ''} ${resource.description || ''}`.toLowerCase().includes(resourceQuery.trim().toLowerCase())
    ))
    const categories = [...new Set(resourceEditor.options.map((resource) => String(resource.category || 'general').trim().toLowerCase()))].sort()
    return (
      <View style={styles.stack}>
        <Button disabled={saving} label="Back to event" onPress={() => { resourceRequest.current += 1; setResourceEditor(null) }} secondary styles={styles} />
        <DomainHeader copy={`${resourceEditor.event.title} | ${formatUkDate(resourceEditor.event.occurrenceDate || resourceEditor.event.calendarDate)}`} styles={styles} title="Add resource" />
        {resourceEditor.loading ? <Text style={styles.body}>Loading Resources...</Text> : null}
        {resourceError ? <View accessibilityRole="alert" style={styles.warning}><Text style={styles.danger}>{resourceError}</Text></View> : null}
        {resourceEditor.failed ? <Button label="Retry Resources" onPress={() => void openResourceEditor(resourceEditor.event)} secondary styles={styles} /> : null}
        {!resourceEditor.loading && !resourceEditor.failed ? <>
          <Text style={styles.body}>Choose Resources for this event. Existing attachments will stay attached.</Text>
          <TextInput accessibilityLabel="Search event Resources" placeholder="Search Resources" placeholderTextColor={palette.textMuted} onChangeText={setResourceQuery} style={styles.input} value={resourceQuery} />
          <Chips onChange={setResourceCategory} options={[{ label: 'All categories', value: 'all' }, ...categories.map((value) => ({ label: value.replaceAll('_', ' '), value }))]} styles={styles} value={resourceCategory} />
          {options.map((resource) => {
            const attached = resourceEditor.attachedIds.includes(resource.id)
            const checked = resourceEditor.selectedIds.includes(resource.id)
            return <Button key={resource.id} disabled={attached || saving} label={`${attached ? 'Attached' : checked ? 'Selected' : 'Add'} ${resource.title}`} onPress={() => setResourceEditor((current) => ({ ...current, selectedIds: toggleCoachCalendarResourceId(current.selectedIds, resource.id) }))} secondary={!checked} styles={styles} />
          })}
          {!options.length ? <Text style={styles.body}>{resourceEditor.options.length ? 'No Resources match this search.' : 'No active Team Resources are available.'}</Text> : null}
          <Button disabled={saving || stale || !resourceEditor.selectedIds.length} label={saving ? 'Saving Resources...' : `Add selected Resources (${resourceEditor.selectedIds.length})`} onPress={() => void saveEventResources()} styles={styles} />
        </> : null}
      </View>
    )
  }

  return (
    <View style={styles.stack}>
      <DomainHeader copy="Calendar events, Match Day fixtures, Sessions, recurrence, and training availability in Europe/London time." styles={styles} title="Calendar" />
      {!form && !resourceEditor && !focusedEventId ? (
        <Button disabled={loading || saving} label="Refresh calendar" onPress={() => void load({ reuseFresh: true })} secondary styles={styles} />
      ) : null}
      <CoachCalendarSync key={`${user.id}:${context.id}`} user={user} context={context} offline={stale || user.isOfflineProfile} styles={styles} />
      {focusedEventId ? <Button label="Back to Calendar" onPress={() => { setFocusedEventId(''); setSelected(null) }} secondary styles={styles} /> : null}
      {!focusedEventId ? <><View accessibilityLabel={`${calendarMonth.title} Calendar`} style={styles.calendar}>
        <View style={styles.calendarHeader}>
          <Pressable accessibilityRole="button" onPress={() => setVisibleMonth(shiftCoachCalendarMonth(visibleMonth, -1))} style={styles.calendarNav}>
            <Text style={styles.calendarNavText}>Previous</Text>
          </Pressable>
          <Text accessibilityRole="header" style={styles.calendarMonth}>{calendarMonth.title}</Text>
          <Pressable accessibilityRole="button" onPress={() => setVisibleMonth(shiftCoachCalendarMonth(visibleMonth, 1))} style={styles.calendarNav}>
            <Text style={styles.calendarNavText}>Next</Text>
          </Pressable>
        </View>
        <View style={styles.calendarWeek}>
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <Text key={day} style={styles.calendarWeekday}>{day}</Text>)}
        </View>
        {calendarMonth.weeks.map((week) => (
          <View key={week[0].date} style={styles.calendarWeek}>
            {week.map((day) => (
              <Pressable
                accessibilityLabel={`${day.dateLabel}, ${day.events.length} ${day.events.length === 1 ? 'event' : 'events'}${day.eventSummary ? `: ${day.eventSummary}` : ''}`}
                accessibilityRole="button"
                accessibilityState={{ selected: day.isSelected }}
                aria-selected={day.isSelected}
                key={day.date}
                onPress={() => {
                  setSelectedDate(day.date)
                  if (!form) setSelected(null)
                  if (!day.inMonth) setVisibleMonth(day.date.slice(0, 7))
                }}
                style={[styles.calendarDay, !day.inMonth && styles.calendarDayOutside, day.isToday && styles.calendarDayToday, day.isSelected && styles.calendarDaySelected]}
              >
                <Text style={[styles.calendarDayText, day.isSelected && styles.calendarDayTextSelected]}>{day.dayNumber}</Text>
                <View accessible={false} style={styles.calendarEventMarkers}>
                  {day.eventMarkers.map((marker, index) => <MaterialIcons accessible={false} key={`${marker.icon}:${index}`} name={marker.icon} size={14} color={day.isSelected ? palette.selectedForeground : palette.accentText} />)}
                </View>
                <Text accessible={false} style={[styles.calendarEventCount, day.isSelected && styles.calendarDayTextSelected]}>{day.hiddenEventCount ? `+${day.hiddenEventCount}` : ''}</Text>
              </Pressable>
            ))}
          </View>
        ))}
        <View style={styles.filterRow}>
          <Button label="Today" onPress={() => { setVisibleMonth(calendarMonth.today.slice(0, 7)); setSelectedDate(calendarMonth.today) }} secondary styles={styles} />
          {selectedDate ? <Button label="Show all dates" onPress={() => { setSelectedDate(''); if (!form) setSelected(null) }} secondary styles={styles} /> : null}
        </View>
      </View>
      {selectedDate ? (
        <View style={styles.card}>
          <Text style={styles.label}>Selected day</Text>
          <Text style={styles.cardTitle}>{selectedDay?.dateLabel || selectedDate}</Text>
          <Text style={styles.body}>{visibleEvents.length} {visibleEvents.length === 1 ? 'Calendar item' : 'Calendar items'}</Text>
        </View>
      ) : null}
      <View style={styles.card}>
        <Text style={styles.label}>Calendar scope</Text>
        <Text style={styles.cardTitle}>{contextModel.currentLabel}</Text>
        <Text style={styles.body}>{contextModel.isTeamScope
          ? 'Assessment sessions for this authorised Team appear in Upcoming, Cancelled, or History according to their status.'
          : 'Club Calendar items are shown here. Assessment sessions are Team-scoped, so choose an authorised Team to see them.'}</Text>
        {contextModel.options.length > 1 ? (
          <View style={styles.stack}>
            <Text style={styles.fieldLabel}>{contextModel.teamContextCount > 1 ? 'Choose Calendar Team' : 'Choose Calendar scope'}</Text>
            <Chips
              onChange={onSelectContext}
              options={contextModel.options.map((option) => ({ label: option.label, value: option.id }))}
              styles={styles}
              value={contextModel.selectedContextId}
            />
          </View>
        ) : null}
        {contextModel.isTeamScope ? (
          <View style={styles.filterRow}>
            {canViewDevelopment ? <><Button label="Open Assessment Sessions" onPress={() => onNavigate('sessions')} secondary styles={styles} /><Button label="Open Development" onPress={() => onNavigate('development')} secondary styles={styles} /></> : null}
          </View>
        ) : null}
      </View></> : null}
      <DomainState error={error} loading={loading} savedAt={savedAt} onRetry={load} stale={stale} styles={styles} />
      {cacheWarning ? <Text style={styles.warningText}>{cacheWarning}</Text> : null}
      {calendarTarget && handledTarget.current !== calendarTarget && !loading && !stale ? <Text accessibilityRole="alert" style={styles.warningText}>This event is no longer available in this Calendar. Refresh the Calendar to check again.</Text> : null}
      {saveConfirmation ? <View style={styles.card}><Text style={styles.cardTitle}>{saveConfirmation}</Text></View> : null}
      {!selectedDate ? <Chips onChange={setFilter} options={[{ label: 'Upcoming', value: 'upcoming' }, { label: 'History', value: 'history' }, { label: 'Cancelled', value: 'cancelled' }, { label: 'All', value: 'all' }]} styles={styles} value={filter} /> : null}
      {policy.canCreate && !stale && !form && !focusedEventId ? <Button label={isMatchday ? 'Create match' : 'Create event'} onPress={() => openForm()} styles={styles} /> : null}
      {form ? (
        <View style={styles.form}>
          <Text style={styles.cardTitle}>{selected ? 'Edit event' : 'Create event'}</Text>
          <Chips onChange={(value) => setForm({ ...form, eventType: value })} options={(isMatchday ? ['match'] : ['general', 'training', 'match', 'meeting', 'tournament', 'social', 'other']).map((value) => ({ label: value, value }))} styles={styles} value={form.eventType} />
          {form.eventType === 'match'
            ? <Field label="Opponent" onChangeText={(value) => setForm({ ...form, opponent: value })} styles={styles} value={form.opponent} />
            : <Field label="Title" onChangeText={(value) => setForm({ ...form, title: value })} styles={styles} value={form.title} />}
          {contextModel.isTeamScope ? <>
            <Field label="Your Team notification name" onChangeText={(value) => setForm({ ...form, notificationTeamName: value })} placeholder="Example: U14 JPL" styles={styles} value={form.notificationTeamName} />
            <Text style={styles.meta}>This is Your Team, not the opponent. It is used in notifications only. The official Team name does not change.</Text>
            <View style={styles.row}><Text style={styles.fieldLabel}>Remember this name for Your Team</Text><Switch accessibilityLabel="Remember this name for Your Team" onValueChange={(value) => setForm({ ...form, rememberNotificationTeamName: value })} value={form.rememberNotificationTeamName === true} /></View>
          </> : null}
          <CoachDateTimeField label="Date" mode="date" onChange={(value) => setForm({ ...form, date: value })} styles={styles} value={form.date} />
          <CoachDateTimeField label="Start time" mode="time" onChange={(value) => setForm({ ...form, startTime: value })} styles={styles} value={form.startTime} />
          <CoachDateTimeField label="End time" mode="time" onChange={(value) => setForm({ ...form, endTime: value })} styles={styles} value={form.endTime} />
          <LocationField locations={savedLocations} onChange={(value) => setForm({ ...form, location: value })} styles={styles} value={form.location} />
          <Field label="Notes" multiline onChangeText={(value) => setForm({ ...form, notes: value })} styles={styles} value={form.notes} />
          <View style={styles.row}><Text style={styles.fieldLabel}>Pin shared notes</Text><Switch accessibilityLabel="Pin shared notes" disabled={!form.notes?.trim()} onValueChange={(value) => setForm({ ...form, notesPinned: value })} value={Boolean(form.notesPinned && form.notes?.trim())} /></View>
          <Text style={styles.meta}>Pinned notes appear first in event details for everyone who can see this event. Repeating dates share the same notes and pin setting.</Text>
          {contextModel.isTeamScope && Number(user.roleRank || 0) >= 50 ? (
            <View style={styles.stack}>
              <Text style={styles.fieldLabel}>Event attachments</Text>
              <Text style={styles.body}>Attachments apply only to {formatCoachCalendarFormDate(selected?.occurrenceDate || selected?.calendarDate || form.date)}. Other dates in this repeat series keep their own attachments.</Text>
              {(form.resourceIds || []).length > 0 ? (
                <View style={styles.stack}>
                  <Text style={styles.label}>Selected attachments</Text>
                  {resources.filter((resource) => (form.resourceIds || []).includes(resource.id)).map((resource) => (
                    <Button key={resource.id} label={`Remove ${resource.title}`} onPress={() => setForm({ ...form, resourceIds: toggleCoachCalendarResourceId(form.resourceIds, resource.id) })} styles={styles} />
                  ))}
                </View>
              ) : <Text style={styles.body}>No attachments selected for this date.</Text>}
              {resources.length ? <Button label={attachmentPickerOpen ? 'Close attachment picker' : 'Add or change attachments'} onPress={() => setAttachmentPickerOpen((current) => !current)} secondary styles={styles} /> : <><Text style={styles.body}>No active Team Resources are available.</Text><Button label="Open Resources" onPress={() => onNavigate('resources')} secondary styles={styles} /></>}
              {attachmentPickerOpen && resources.length ? (
                <View style={styles.pickerPanel}>
                  <Text style={styles.fieldLabel}>1. Choose a category</Text>
                  <Chips onChange={setAttachmentCategory} options={[{ label: 'All', value: 'all' }, ...attachmentCategories.map((category) => ({ label: formatResourceCategory(category), value: category }))]} styles={styles} value={attachmentCategory} />
                  <Text style={styles.fieldLabel}>2. Select one or more Resources</Text>
                  {resources.filter((resource) => attachmentCategory === 'all' || String(resource.category || 'general').trim().toLowerCase() === attachmentCategory).map((resource) => {
                    const attached = (form.resourceIds || []).includes(resource.id)
                    return <Button key={resource.id} label={`${attached ? 'Selected' : 'Add'} ${resource.title}`} onPress={() => setForm({ ...form, resourceIds: toggleCoachCalendarResourceId(form.resourceIds, resource.id) })} secondary={!attached} styles={styles} />
                  })}
                </View>
              ) : null}
            </View>
          ) : null}
          {form.eventType !== 'match' ? <><Text style={styles.fieldLabel}>Repeat</Text><Chips onChange={(value) => setForm({ ...form, recurrenceFrequency: value })} options={['none', 'weekly', 'fortnightly', 'monthly'].map((value) => ({ label: value, value }))} styles={styles} value={form.recurrenceFrequency} />{form.recurrenceFrequency !== 'none' ? <CoachDateTimeField label="Repeat until" mode="date" onChange={(value) => setForm({ ...form, recurrenceUntil: value })} styles={styles} value={form.recurrenceUntil} /> : null}</> : null}
          <View style={styles.row}><Text style={styles.fieldLabel}>Visible to parents</Text><Switch accessibilityLabel="Visible to parents" onValueChange={(value) => setForm({ ...form, parentVisible: value })} value={form.parentVisible} /></View>
          {form.parentVisible ? <Chips onChange={(value) => setForm({ ...form, parentAudience: value })} options={[{ label: 'Involved Players', value: 'involved_players' }, { label: 'Team parents', value: 'all_team_parents' }, ...(context.role === 'admin' ? [{ label: 'Club parents', value: 'all_club_parents' }] : [])]} styles={styles} value={form.parentAudience} /> : null}
          {form.parentVisible && form.parentAudience === 'involved_players' ? (
            <View style={styles.stack}>
              <Text style={styles.fieldLabel}>Involved Players</Text>
              {players.filter((player) => canPlayerJoinSession(player, form.eventType)).map((player) => {
                const selectedPlayer = form.involvedPlayerIds.includes(player.id)
                return <Button key={player.id} label={`${selectedPlayer ? 'Remove' : 'Add'} ${player.playerName}`} onPress={() => setForm({ ...form, involvedPlayerIds: selectedPlayer ? form.involvedPlayerIds.filter((id) => id !== player.id) : [...form.involvedPlayerIds, player.id] })} secondary styles={styles} />
              })}
              {players.length === 0 ? <Text style={styles.body}>No active Players are available in this Team context.</Text> : null}
            </View>
          ) : null}
          {formError ? <View accessibilityRole="alert" style={styles.warning}><Text style={styles.danger}>{formError}</Text></View> : null}
          {selected ? <>
            <Button disabled={saving || stale || user.isOfflineProfile} label={saving ? 'Saving...' : 'Notify everyone and save'} onPress={() => void save(true)} styles={styles} />
            <Button disabled={saving || stale || user.isOfflineProfile} label="Save only" onPress={() => void save()} secondary styles={styles} />
            {form.requestTrainingAvailability ? <Text style={styles.meta}>Scheduled availability requests and reminders follow the saved schedule with either option.</Text> : null}
          </> : <Button disabled={saving || stale || user.isOfflineProfile} label={saving ? 'Saving...' : 'Save event'} onPress={() => void save()} styles={styles} />}
          <Button disabled={saving} label="Cancel" onPress={() => { setForm(null); setFormError(''); setSelected(null); setAttachmentPickerOpen(false) }} secondary styles={styles} />
        </View>
      ) : null}
      {!loading && !stale && groups.length === 0 ? <Text style={styles.body}>No Calendar items match this filter.</Text> : null}
      {groups.map((group) => (
        <View key={formatUkDate(group.date, 'Date to be confirmed')} style={styles.stack}>
          <Text style={styles.label}>{formatUkDate(group.date)}</Text>
          {group.events.map((event) => (
            <Pressable accessibilityRole="button" key={event.id} onPress={() => { setPauseForm(null); setSelected(selected?.id === event.id ? null : event) }} style={styles.calendarEventRow}>
              {event.status === 'cancelled' && event.cancellationReason ? <Text style={styles.body}>Reason: {event.cancellationReason}</Text> : null}
              {event.pauseReason ? <Text style={styles.body}>Reason: {event.pauseReason}</Text> : null}
              {event.status === 'cancelled' ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}><MaterialIcons name="cancel" color={palette.danger} size={24} /><Text accessibilityRole="header" style={[styles.cardTitle, { color: palette.danger }]}>{event.pauseReason ? 'PAUSED' : 'CANCELLED'}</Text></View> : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><MaterialIcons accessibilityLabel={event.sourceType === 'match_day' || event.eventType === 'match' ? 'Match' : event.eventType === 'training' ? 'Training' : event.sourceType === 'assessment_session' || event.eventType === 'development' ? 'Development' : 'Calendar event'} name={event.sourceType === 'match_day' || event.eventType === 'match' ? 'sports-soccer' : event.eventType === 'training' ? 'fitness-center' : event.sourceType === 'assessment_session' || event.eventType === 'development' ? 'trending-up' : 'event'} size={26} color={palette.accentText} /><Text style={[styles.cardTitle, { flex: 1 }]}>{event.title}</Text></View>
              {selected?.id === event.id ? <PinnedEventNotes notes={event.notes} pinned={event.notesPinned} styles={styles} colors={palette} /> : null}
              {selected?.id === event.id && process.env.EXPO_PUBLIC_COACH_REPORT_BETA === 'true'
                  && context.teamId && context.paymentAccess?.canMutate && Number(context.roleRank) >= 20
                  && event.teamId === context.teamId && event.status !== 'cancelled'
                  && ((event.sourceType === 'calendar_event' && event.eventType === 'tournament')
                    || (event.sourceType === 'match_day' && event.fixtureType === 'tournament' && event.status === 'scheduled'))
                  ? <Button label="Open tournament" secondary styles={styles} onPress={() => onNavigate('quick-match', {
                    id: event.sourceId, title: event.title, mode: 'tournament', occurrenceDate: event.occurrenceDate,
                    kind: event.sourceType === 'match_day' ? 'fixture' : 'calendar',
                  })} /> : null}
              {selected?.id === event.id && !stale && !user.isOfflineProfile ? <>
                {getCoachCalendarMutationPolicy({ context, event }).canRestore ? (
                  <Button disabled={saving} label="Restore event" secondary styles={styles} onPress={() => Alert.alert(
                    'Restore event?', 'Check for overlapping replacements before restoring the original event.',
                    [{ text: 'Go back', style: 'cancel' }, { text: 'Restore event', onPress: () => void saveSeriesState() }],
                  )} />
                ) : null}
                {['weekly', 'fortnightly', 'monthly'].includes(event.recurrenceFrequency) && event.canEdit !== false && event.sourceType === 'calendar_event' && getCoachCalendarMutationPolicy({ context, event }).canEdit ? (
                  pauseForm ? <>
                    <CoachDateTimeField displayUkDate label="Pause from" mode="date" outputFormat="iso" onChange={from => setPauseForm(current => ({ ...current, from }))} styles={styles} value={pauseForm.from} />
                    <CoachDateTimeField displayUkDate label="Pause through" mode="date" outputFormat="iso" onChange={through => setPauseForm(current => ({ ...current, through }))} styles={styles} value={pauseForm.through} />
                    <TextInput accessibilityLabel="Reason for pause" placeholder="Reason for pause" placeholderTextColor={palette.textMuted} maxLength={1000} onChangeText={reason => setPauseForm(current => ({ ...current, reason }))} style={styles.input} value={pauseForm.reason} />
                    <Button label="Pause series" disabled={saving || !pauseForm.from || !pauseForm.through || pauseForm.through < pauseForm.from || !pauseForm.reason.trim()} onPress={() => void saveSeriesState(pauseForm)} styles={styles} />
                    <Button label="Go back" disabled={saving} onPress={() => setPauseForm(null)} secondary styles={styles} />
                  </> : <Button label="Pause repeat series" disabled={saving} onPress={() => setPauseForm({ from: event.occurrenceDate, through: event.occurrenceDate, reason: '' })} secondary styles={styles} />
                ) : null}
              </> : null}
              <Text style={styles.meta}>{formatCoachCalendarEventDateTime(event)} | {event.eventType} | {event.teamName || context.teamName || 'Club-wide'} | {event.status}</Text>
              {event.sourceType === 'match_day' ? <Text style={styles.meta}>{event.homeAway === 'away' ? 'Away' : 'Home'} fixture | {getMatchDayShirtChoiceLabel(event.shirtChoice)}</Text> : null}
              {event.dateTimeIssue === 'invalid_local_time' ? <Text style={styles.warningText}>Please update this event's time before editing it.</Text> : null}
              {event.location ? <Text selectable={selected?.id === event.id} style={styles.body}>{event.location}</Text> : null}
              {event.availabilitySummary ? <Text style={styles.meta}>Attending {event.availabilitySummary.attending} | Maybe {event.availabilitySummary.maybe} | Awaiting response {event.availabilitySummary.awaitingResponse} | Not attending {event.availabilitySummary.notAttending} | Invitation not sent {event.availabilitySummary.invitationNotSent} | Delivery issue {event.availabilitySummary.deliveryIssue}</Text> : null}
              {selected?.id === event.id ? <>{!event.notesPinned ? <Text selectable={Boolean(event.notes)} style={styles.body}>{event.notes || 'No notes.'}</Text> : null}<VenueMapPreview key={event.location} location={event.location} offline={stale} colors={palette} styles={styles} />{event.location ? <Button label="Get directions" onPress={() => void openVenueDirections(event.location).catch(() => setError('Directions could not be opened.'))} secondary styles={styles} /> : null}{getCoachCalendarEventResourceIds(resources, event.sourceId, event.occurrenceDate || event.calendarDate, event.sourceType).map((resourceId) => {
                const resource = resources.find((item) => item.id === resourceId)
                return resource ? <Button key={resource.id} label={`Open ${resource.title}`} onPress={() => void openEventResource(resource)} secondary styles={styles} /> : null
              })}{canAddEventResource(event) ? <Button disabled={saving} label="Add resource" onPress={() => void openResourceEditor(event)} secondary styles={styles} /> : null}{event.sourceType === 'match_day' ? <>{canRemoveCoachCancelledFixture({ context, fixture: event, stale: stale || user.isOfflineProfile }) ? <Button danger disabled={saving} label="Remove cancelled fixture" onPress={() => removeCancelledFixture(event)} secondary styles={styles} /> : null}<Button label="Open Match Day" onPress={() => onNavigate('matchday', { fixtureId: event.sourceId })} secondary styles={styles} />{canEditCoachFixture({ context, fixture: event, stale: stale || user.isOfflineProfile }) ? <Button label="Edit fixture" onPress={() => onNavigate('matchday', { fixtureId: event.sourceId, intent: 'edit-fixture', returnCalendarTarget: { sourceId: event.sourceId, sourceType: 'match_day' } })} secondary styles={styles} /> : null}</> : null}{event.sourceType === 'assessment_session' && canViewDevelopment ? <View style={styles.filterRow}><Button label="Open Session" onPress={() => onNavigate('sessions')} secondary styles={styles} /><Button label="Open Development" onPress={() => onNavigate('development')} secondary styles={styles} /></View> : null}{cancellingEvent && selected?.id === event.id ? <><Text style={styles.body}>{event.recurrenceFrequency && event.recurrenceFrequency !== 'none' ? 'This cancels the whole repeating series.' : 'Cancel this event?'}</Text><TextInput accessibilityLabel="Cancellation reason (optional)" placeholder="Reason (optional)" placeholderTextColor={palette.textMuted} onChangeText={setCancellationReason} style={styles.input} value={cancellationReason} /><Button disabled={saving} label="Confirm cancellation" onPress={() => void changeEventState('cancelled')} secondary styles={styles} /><Button disabled={saving} label="Go back" onPress={() => setCancellingEvent(false)} secondary styles={styles} /></> : null}{!stale && getCoachCalendarMutationPolicy({ context, event }).canEdit ? <><Button label="Edit event" onPress={() => openForm(event)} secondary styles={styles} /><View style={styles.filterRow}><Button disabled={saving} label="Cancel event" onPress={() => { setCancellationReason(''); setCancellingEvent(true) }} secondary styles={styles} /><Button danger disabled={saving} label="Delete event" onPress={() => void changeEventState('deleted')} secondary styles={styles} /></View></> : !['calendar_event', 'match_day'].includes(event.sourceType) ? <Text style={styles.meta}>Edit this item from its {event.sourceType === 'match_day' ? 'Match Day' : event.sourceType === 'assessment_session' ? 'Assessment Session' : 'web'} screen.</Text> : null}</> : null}
            </Pressable>
          ))}
        </View>
      ))}
      {!form && !selectedDate && !focusedEventId && filter === 'upcoming' && trainingWindow.hasMoreTraining ? <Pressable accessibilityLabel="Load another 4 weeks" accessibilityRole="button" onPress={() => setTrainingWeeks(weeks => weeks + 4)} style={styles.calendarMore}><MaterialIcons color={palette.accentText} name="expand-more" size={24} /><Text style={styles.label}>Load another 4 weeks</Text></Pressable> : null}
    </View>
  )
}

export function CoachPlayersScreen(props) {
  return <CoachPlayersScoped key={operationalAuthorityScope(props.user, props.context)} {...props} />
}

function TeamRemovalAction({ context, onRemoved, palette, player, styles, user }) {
  const [scope, setScope] = useState('')
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const sequence = useRef(0)
  const submitting = useRef(false)
  useEffect(() => () => { sequence.current += 1 }, [])
  const choose = async next => {
    if (submitting.current) return
    const request = ++sequence.current
    const authority = user.getCoachAuthorityGeneration?.()
    setScope(next)
    setError('')
    setPreview(null)
    if (!next) return
    try {
      const result = await previewCoachTeamRemoval(user, player, next)
      if (request === sequence.current) setPreview({ ...result, authority })
    } catch (failure) {
      if (request === sequence.current) setError(message(failure, 'Could not check the impact. Reconnect and try again.'))
    }
  }
  const confirm = async () => {
    if (submitting.current || !preview || preview.scope !== scope) return
    if (preview.authority !== user.getCoachAuthorityGeneration?.()) {
      setPreview(null)
      setError('Your access has changed. Close this window and refresh the player.')
      return
    }
    submitting.current = true
    setSaving(true)
    setError('')
    try {
      const result = await removeCoachTeamMember(user, player, preview)
      for (const key of ['players', 'calendar', 'sessions', 'match-list', 'player-detail:' + player.id, 'player-detail-stats:' + player.id]) {
        invalidateMobileResource(user, 'coach:' + key)
      }
      if (preview.authority === user.getCoachAuthorityGeneration?.()) onRemoved(player, result)
    } catch (failure) {
      setError(message(failure, 'Removal was not confirmed. Refresh the squad to check.'))
      submitting.current = false
      setSaving(false)
    }
  }
  const archive = preview?.playerAction === 'archive'
  const future = scope === 'team_and_future_events'
  const danger = [styles.profileActionText, { color: palette.danger, fontSize: 15 }]
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="Delete from team" onPress={() => void choose('team_only')} style={[styles.profileAction, { alignSelf: 'flex-start' }]}>
      <MaterialIcons name="person-remove" size={21} color={palette.danger} /><Text style={danger}>Delete from team</Text>
    </Pressable>
    {scope ? <Modal visible transparent animationType="fade" onRequestClose={() => void choose('')}>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.6)', padding: 20 }}>
        <View accessibilityViewIsModal style={{ backgroundColor: palette.surface, borderRadius: 14, padding: 20, width: '100%', maxWidth: 440, maxHeight: '85%' }}>
          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <Text accessibilityRole="header" style={styles.cardTitle}>{archive ? 'Archive ' + player.playerName + '?' : 'Remove ' + player.playerName + ' from ' + (context.teamName || player.team || 'this team') + '?'}</Text>
            {archive ? <Text style={styles.body}>This is their only team. Archiving removes them from the active squad and upcoming events. Their history and parent links are kept. Restore them within three months from Archived Players on the website.</Text> : preview ? <>
            <Text style={styles.body}>This player belongs to more than one team. Only this team membership will be removed. Their other teams, parent links and history will be kept.</Text>
            <Pressable accessibilityRole="checkbox" accessibilityLabel="Also remove from upcoming team events" accessibilityState={{ checked: future, disabled: saving }}
              disabled={saving} style={styles.profileRow} onPress={() => void choose(future ? 'team_only' : 'team_and_future_events')}>
              <MaterialIcons name={future ? 'check-box' : 'check-box-outline-blank'} size={24} color={palette.accentText} />
              <Text style={[styles.body, { flex: 1 }]}>Also remove from upcoming team events</Text>
            </Pressable>
            <Text accessibilityLiveRegion="polite" style={styles.body}>{future
              ? `Upcoming events affected: ${preview.upcomingStandaloneEventsAffected + preview.recurringOccurrencesAffected}. Unsent invitations stopped: ${preview.unsentInvitationsSuppressed}. Existing response links for those events will stop working.`
              : 'Existing events and invitations will stay unchanged.'}</Text></> : !error ? <Text style={styles.meta}>Checking team membership...</Text> : null}
            {error ? <Text accessibilityLiveRegion="assertive" style={styles.warningText}>{error}</Text> : null}
            <View style={styles.profileConfirmation}>
              <Pressable accessibilityRole="button" disabled={!preview || saving} accessibilityState={{ disabled: !preview || saving, busy: saving }}
                onPress={() => void confirm()} style={styles.profileAction}><Text style={danger}>{saving ? 'Removing...' : archive ? 'Archive player' : future ? 'Remove from team and events' : 'Remove from team only'}</Text></Pressable>
              <Pressable accessibilityRole="button" disabled={saving} onPress={() => void choose('')} style={styles.profileAction}><Text style={styles.body}>Cancel</Text></Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal> : null}
  </>
}

function CoachPlayersScoped({ context, onNavigate, onQuickActionHandled, onRequestScrollTop, onTabData, palette, quickAction, user }) {
  const styles = useDomainStyles(palette)
  const [players, setPlayers] = useState([])
  const [playerTypeNames, setPlayerTypeNames] = useState(PLAYER_SECTIONS)
  useEffect(() => {
    let active = true
    getCoachClubPlayerTypes(user).then((types) => {
      if (active) setPlayerTypeNames(types.map((type) => type.name))
    }).catch((error) => console.error('Player types could not be loaded.', error))
    return () => { active = false }
  }, [user])
  const availablePlayerTypes = [...new Set([...playerTypeNames, ...players.map((player) => player.section)])]
  const [focusedPlayer, setFocusedPlayer] = useState(null)
  const [removalNotice, setRemovalNotice] = useState('')
  const [openingPlayerId, setOpeningPlayerId] = useState('')
  const playerRequest = useRef(0)
  useEffect(() => () => { playerRequest.current += 1 }, [user])
  const [detail, setDetail] = useState(null)
  const [detailStale, setDetailStale] = useState(false)
  const deniedDetails = useRef(new Set())
  const [developmentOpen, setDevelopmentOpen] = useState(false)
  const [openedEvaluation, setOpenedEvaluation] = useState(null)
  const [evaluationDetailScope, setEvaluationDetailScope] = useState(null)
  const [profileSections, setProfileSections] = useState({ contacts: false, notes: false, stats: false, details: false })
  const [profileStats, setProfileStats] = useState(null)
  const [statsFixtureLimit, setStatsFixtureLimit] = useState(8)
  const [error, setError] = useState('')
  const [cacheWarning, setCacheWarning] = useState('')
  const [form, setForm] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tabDataStatus, setTabDataStatus] = useState('')
  useEffect(() => { if (tabDataStatus) onTabData?.(tabDataStatus) }, [onTabData, tabDataStatus])
  const [query, setQuery] = useState('')
  const [section, setSection] = useState('all')
  const [saving, setSaving] = useState(false)
  const saveRequest = useRef(false)
  const [stale, setStale] = useState(false)
  const [contactBusy, setContactBusy] = useState('')
  const hasPlayersSnapshot = useRef(false)
  const [savedAt, setSavedAt] = useState('')
  const playersDenied = useRef(false)
  const playersLoadSequence = useRef(0)
  const contactRequest = useRef(false)
  const [contactNotice, setContactNotice] = useState('')
  const [inviteResults, setInviteResults] = useState({})
  const [adultLinkStatus, setAdultLinkStatus] = useState(null)
  const [adultStatusRefresh, setAdultStatusRefresh] = useState(0)
  const [revokeTarget, setRevokeTarget] = useState(null)
  const playerPolicy = getCoachPlayerMutationPolicy({ context, player: detail?.player })
  const policy = stale || detailStale || detail?.partial ? { ...playerPolicy, canCreate: false, canEdit: false }
    : detail?.membershipOnly ? { ...playerPolicy, canEdit: false } : playerPolicy
  const statsPlayerId = detail?.player?.id
  useEffect(() => { setStatsFixtureLimit(8) }, [statsPlayerId])
  const matchStats = profileStats && profileStats.playerId === statsPlayerId ? profileStats.value : null
  useEffect(() => {
    if (!profileSections.stats || !statsPlayerId || deniedDetails.current.has(`playerDetail:${statsPlayerId}`)) return undefined
    const resourceKey = `playerStats:${statsPlayerId}`
    const resourceCacheKey = `coach:player-detail-stats:${statsPlayerId}`
    const request = playerRequest.current
    const generation = user.getCoachAuthorityGeneration?.()
    let active = true
    let saved = null
    let denied = false
    const isCurrent = () => active && request === playerRequest.current && generation === user.getCoachAuthorityGeneration?.()
    setProfileStats({ playerId: statsPlayerId, value: null, loading: true })
    const showStats = response => {
      if (!isCurrent()) return
      saved = response.stats
      setProfileStats({ playerId: statsPlayerId, value: saved })
    }
    void loadCoachOfflineDetail({
      user, context, resourceKey, resourceCacheKey, isCurrent,
      allowOffline: !deniedDetails.current.has(resourceKey),
      deniedValue: { playerId: statsPlayerId, denied: true },
      readSaved: async () => {
        const profileKey = 'playerDetail:' + statsPlayerId
        const cached = await readCoachOfflineResources(user.id, context, [resourceKey, profileKey])
        if (cached?.resources?.[resourceKey] || deniedDetails.current.has(resourceKey)) return cached
        const profile = cached?.resources?.[profileKey]
        const player = profile?.player
        if (player?.id !== statsPlayerId || player.clubId !== user.clubId || player.teamId !== user.activeTeamId) return null
        return { resources: { [resourceKey]: { playerId: statsPlayerId, stats: profile.matchStats } } }
      },
      validate: response => response?.playerId === statsPlayerId && Boolean(response.stats?.season),
      load: () => readMobileResource(user, resourceCacheKey, () => withMobileAsyncTimeout(async () => ({
        playerId: statsPlayerId,
        stats: await getCoachPlayerStats(user, statsPlayerId),
      }))),
      onCurrent: response => { deniedDetails.current.delete(resourceKey); showStats(response) },
      onOffline: showStats,
      onDenied: () => {
        denied = true
        saved = null
        deniedDetails.current.add(resourceKey)
        setProfileStats({ playerId: statsPlayerId, value: null, error: 'Access to these match stats has changed.' })
      },
      onSaveError: (_error, clearing) => {
        if (clearing) setCacheWarning('Access changed, but this phone could not clear the saved match stats.')
      },
    }).catch(() => {
      if (isCurrent()) setProfileStats({
        playerId: statsPlayerId, value: saved,
        error: denied ? 'Access to these match stats has changed.' : 'Match stats could not be refreshed.',
      })
    })
    return () => { active = false }
  }, [context, profileSections.stats, statsPlayerId, user])
  const adultPlayerId = detail?.player?.id
  const adultContactType = detail?.player?.contactType
  useEffect(() => {
    let current = true
    setAdultLinkStatus(null)
    if (!adultPlayerId || !['self', 'both'].includes(adultContactType) || !policy.canEdit) return () => { current = false }
    setAdultLinkStatus({ playerId: adultPlayerId, state: 'loading' })
    getCoachAdultPlayerLinkStatus(adultPlayerId).then(
      result => { if (current) setAdultLinkStatus({ playerId: adultPlayerId, state: result.state }) },
      () => { if (current) setAdultLinkStatus({ playerId: adultPlayerId, state: 'unavailable' }) },
    )
    return () => { current = false }
  }, [adultPlayerId, adultContactType, policy.canEdit, user.id, user.clubId, user.activeTeamId, adultStatusRefresh])
  const evaluationScope = useMemo(() => ({ userId: user.id, clubId: user.clubId, teamId: user.activeTeamId,
    roleRank: user.roleRank, contextId: context.id, contextTeamId: context.teamId, authorityId: context.authorityId,
    authoritySource: context.authoritySource, role: context.role, canViewDevelopment: policy.canViewDevelopment }),
  [user.id, user.clubId, user.activeTeamId, user.roleRank, context.id, context.teamId,
    context.authorityId, context.authoritySource, context.role, policy.canViewDevelopment])
  const canOpenEvaluation = policy.canViewDevelopment && Number(user.roleRank || 0) >= 20
    && detail?.player?.clubId === user.clubId && detail?.player?.teamId === user.activeTeamId
    && context.teamId === user.activeTeamId && evaluationDetailScope === evaluationScope
  const playerEvaluations = detail?.evaluations.filter(record => !record.playerId || record.playerId === detail.player.id) || []
  const selectedEvaluation = canOpenEvaluation && openedEvaluation?.scope === evaluationScope
    && openedEvaluation.playerId === detail?.player?.id
    ? playerEvaluations.find(record => record.id === openedEvaluation.id) : null
  const load = useCallback(async ({ reuseFresh = false } = {}) => {
    const request = ++playersLoadSequence.current
    const isCurrent = () => request === playersLoadSequence.current
    const recent = reuseFresh && !playersDenied.current ? peekMobileResource(user, 'coach:players') : undefined
    if (recent !== undefined && !user.isOfflineProfile) { hasPlayersSnapshot.current = true; setPlayers(recent); setStale(false); setLoading(false); setError(''); setTabDataStatus('cached'); return }
    setError(''); setCacheWarning(''); setLoading(!hasPlayersSnapshot.current); setStale(true)
    const offline = hasPlayersSnapshot.current || playersDenied.current ? Promise.resolve(null) : readCoachOfflineResources(user.id, context, ['players']).catch(() => null)
    const applySavedPlayers = cached => {
      if (!isCurrent()) return
      if (Array.isArray(cached?.resources?.players)) {
        hasPlayersSnapshot.current = true; setPlayers(cached.resources.players); setLoading(false); setTabDataStatus('saved'); setSavedAt(cached.savedAt || '')
      }
    }
    if (user.isOfflineProfile) {
      applySavedPlayers(await offline)
      if (!isCurrent()) return
      if (!hasPlayersSnapshot.current) setError('Players have not been saved on this phone yet.')
      setLoading(false)
      return
    }
    let playerSource = 'network'
    const network = readMobileResource(user, 'coach:players', () => getCoachPlayerList(user), { force: !reuseFresh || playersDenied.current, onSource: source => { playerSource = source } })
      .then(value => ({ value }), error => ({ error }))
    const { result } = await resolveWithOffline(network, offline, applySavedPlayers)
    if (!isCurrent()) return
    try {
      if (result.error) throw result.error
      const rows = result.value
      playersDenied.current = false
      hasPlayersSnapshot.current = true
      setPlayers(rows); setStale(false); setLoading(false); setTabDataStatus(playerSource === 'cache' ? 'cached' : 'success')
      await saveCoachOfflineResources(user.id, context, { players: rows }).catch(() => { if (isCurrent()) setCacheWarning('Players are up to date, but this phone could not save an offline copy.') })
    } catch (loadError) {
      if (!isCurrent()) return
      if (operationalAccessDenied(loadError)) {
        playersDenied.current = true
        invalidateMobileResource(user, 'coach:players')
        void saveCoachOfflineResources(user.id, context, { players: null }).catch(() => {})
        playerRequest.current += 1
        hasPlayersSnapshot.current = false; setPlayers([]); setFocusedPlayer(null); setDetail(null); setForm(null); setStale(true)
      }
      if (!hasPlayersSnapshot.current) {
        setTabDataStatus('error')
        setError(message(loadError, 'Players could not be loaded.'))
      }
    } finally { if (isCurrent()) setLoading(false) }
  }, [context, user])
  useEffect(() => { void load({ reuseFresh: true }) }, [load])
  useEffect(() => {
    if (quickAction?.intent !== 'create-player' || !policy.canCreate) return
    playerRequest.current += 1
    setOpeningPlayerId('')
    setFocusedPlayer(null)
    setDetail(null)
    setForm(coachPlayerFormFromPlayer(null, { canCreateTrial: policy.canCreateTrial }))
    onQuickActionHandled?.()
  }, [onQuickActionHandled, quickAction, policy.canCreate, policy.canCreateTrial])
  const visible = filterCoachPlayers(players, { query, section, status: 'active' })
  const openPlayer = async (player, { force = false } = {}) => {
    setRemovalNotice('')
    const request = ++playerRequest.current
    const requestScope = evaluationScope
    const authority = user.getCoachAuthorityGeneration?.()
    let acceptPreview = true
    const isCurrent = () => request === playerRequest.current && authority === user.getCoachAuthorityGeneration?.()
    setFocusedPlayer(player)
    setForm(null)
    setOpeningPlayerId(player.id)
    setProfileStats(null)
    if (force) invalidateMobileResource(user, `coach:player-detail-stats:${player.id}`)
    onRequestScrollTop?.()
    setError('')
    setDetail(null)
    setDetailStale(false)
    setDevelopmentOpen(false)
    setOpenedEvaluation(null)
    setEvaluationDetailScope(null)
    setProfileSections({ contacts: false, notes: false, stats: false, details: false })
    setContactNotice('')
    setInviteResults({})
    setRevokeTarget(null)
    try {
      const resourceKey = `playerDetail:${player.id}`
      await loadCoachOfflineDetail({ user, context, resourceKey,
        load: () => readMobileResource(user, 'coach:player-detail:' + player.id, () => withMobileAsyncTimeout(() => getCoachPlayerDetail(user, player.id, {
          onPlayerReady: currentPlayer => {
            if (!acceptPreview || !isCurrent() || currentPlayer.id !== player.id || currentPlayer.clubId !== user.clubId || currentPlayer.teamId !== user.activeTeamId) return
            if (deniedDetails.current.has(resourceKey)) return
            setDetail(current => current || { player: currentPlayer, evaluations: [], fields: [], sessions: [], parentLinks: [], partial: true })
          },
        })), { force }),
        validate: value => value?.player?.id === player.id && value.player.clubId === user.clubId && value.player.teamId === user.activeTeamId,
        isCurrent,
        allowOffline: !deniedDetails.current.has(resourceKey),
        onCurrent: value => { deniedDetails.current.delete(resourceKey); setDetail(value); setDetailStale(false); setEvaluationDetailScope(requestScope); setOpeningPlayerId('') },
        onOffline: value => { setDetail(value); setDetailStale(true); setEvaluationDetailScope(requestScope) },
        onDenied: () => { deniedDetails.current.add(resourceKey); setDetail(null); setDetailStale(true); setEvaluationDetailScope(null) },
        onSaveError: (_error, clearing) => setCacheWarning(clearing ? 'Access changed, but saved Player details could not be cleared on this phone.' : 'Player details are up to date, but this phone could not save an offline copy.'),
      })
    } catch (detailError) {
      if (request === playerRequest.current) setError(message(detailError, 'Player details could not be loaded.'))
    } finally {
      acceptPreview = false
      if (request === playerRequest.current) setOpeningPlayerId('')
    }
  }
  const closePlayer = () => {
    playerRequest.current += 1
    setOpeningPlayerId('')
    setFocusedPlayer(null)
    setDetail(null)
    setProfileStats(null)
    setDevelopmentOpen(false)
    setOpenedEvaluation(null)
    setEvaluationDetailScope(null)
    setProfileSections({ contacts: false, notes: false, stats: false, details: false })
    setForm(null)
    setError('')
    setContactNotice('')
    setRevokeTarget(null)
    onRequestScrollTop?.()
  }
  const save = async () => {
    if (saveRequest.current || !form || stale || detailStale) return
    saveRequest.current = true
    const request = playerRequest.current
    setSaving(true); setError('')
    try {
      const dateOfBirth = String(form.dateOfBirth || '').trim().replace(/^(\d{2}):(\d{2}):(\d{4})$/, '$3-$2-$1')
      if (form.contactType === 'self' && dateOfBirth && !isAdultPlayerBirthDate(dateOfBirth)) {
        throw new Error('Enter the date of birth as DD:MM:YYYY for a player aged 18 or over.')
      }
      const saved = await saveCoachPlayer(user, { ...form, dateOfBirth }, detail?.player || null)
      setPlayers((current) => (current.some((player) => player.id === saved.id)
        ? current.map((player) => player.id === saved.id ? saved : player)
        : [...current, saved]).sort((a, b) => a.playerName.localeCompare(b.playerName)))
      invalidateMobileResource(user, `coach:player-detail:${saved.id}`)
      invalidateMobileResource(user, 'coach:players')
      const adultEmail = getAdultPlayerSetupEmail(saved)
      const adultReady = Boolean(adultEmail) && isAdultPlayerBirthDate(saved.dateOfBirth)
      const parentReady = getPlayerParentInviteContacts(saved).length > 0
        && getFeatureAccess({ ...user, teamId: user.activeTeamId }, CAPABILITIES.parentInvitations).allowed
      const [parents, adult] = await Promise.allSettled([
        parentReady ? getCoachParentLinks(user, saved.id, { includeRevoked: true }).then(existingLinks => sendNewMatchdayParentInvites({
          user, player: saved, existingLinks, sendInvite: sendCoachParentInvite,
          onSending: email => { if (request === playerRequest.current) setContactBusy(email) },
        })) : {},
        adultReady ? sendCoachAdultPlayerSetupInvite(saved.id) : null,
      ])
      if (request !== playerRequest.current) return
      const results = parents.status === 'fulfilled' ? parents.value : {}
      if (adultReady) {
        results[adultEmail] = adult.status === 'fulfilled'
          ? { status: adult.value.state === 'linked' ? 'accepted' : adult.value.state === 'delivery_unknown' ? 'delivery_unknown' : 'sent', confirmedByServer: true }
          : { status: 'failed', message: adult.reason?.message }
      }
      const openingRequest = playerRequest.current + 1
      await openPlayer(saved)
      if (openingRequest === playerRequest.current) {
        setInviteResults(results)
        const attempts = Object.values(results)
        const failed = parents.status === 'rejected' || attempts.some(result => result.status === 'failed')
        const notice = failed ? 'Player saved. An invitation could not be sent. Edit the player and select Save Player to retry.'
          : attempts.length ? 'Player saved. See each contact for their invitation status.'
          : ['self', 'both'].includes(saved.contactType) && !adultReady
            ? 'Player saved. Player login requires one Player email and a date of birth confirming they are 18 or over.'
            : 'Player saved.'
        setContactNotice(notice)
        if (attempts.length || ['self', 'both'].includes(saved.contactType) || failed) setProfileSections(current => ({ ...current, contacts: true }))
      }
    } catch (saveError) {
      if (request === playerRequest.current) setError(message(saveError, 'Player could not be saved.'))
    } finally { saveRequest.current = false; setSaving(false); setContactBusy('') }
  }
  const cancelForm = () => { setForm(null); setError(''); onRequestScrollTop?.() }
  const editPlayer = () => { setForm(coachPlayerFormFromPlayer(detail.player)); setContactNotice(''); onRequestScrollTop?.() }
  const toggleProfileSection = (sectionName) => setProfileSections((current) => ({ ...current, [sectionName]: !current[sectionName] }))
  const updateContact = (index, changes) => setForm((current) => ({ ...current, parentContacts: current.parentContacts.map((contact, i) => i === index ? { ...contact, ...changes } : contact) }))
  const removeParent = async (link) => {
    if (contactRequest.current || saveRequest.current || !detail || !policy.canEdit) return
    contactRequest.current = true
    const request = playerRequest.current
    const player = detail.player
    setContactBusy(link.email || link.id); setContactNotice(''); setError('')
    try {
      await revokeCoachParentAccess(user, player.id, link.id)
      invalidateMobileResource(user, `coach:player-detail:${player.id}`)
      invalidateMobileResource(user, 'coach:players')
      if (request !== playerRequest.current) return
      setDetail(current => current?.player.id === player.id
        ? { ...current, parentLinks: (current.parentLinks || []).filter(item => item.id !== link.id) }
        : current)
      setInviteResults(current => ({ ...current, [link.email.toLowerCase()]: { status: 'revoked' } }))
      if (['self', 'both'].includes(player.contactType)) setAdultStatusRefresh(value => value + 1)
      setRevokeTarget(null)
      setContactNotice('Parent access removed for this player. You can now edit or remove their contact details.')
    } catch (revokeError) {
      if (request === playerRequest.current) setError(message(revokeError, 'Parent access could not be removed.'))
    } finally { contactRequest.current = false; setContactBusy('') }
  }
  const onRemoved = (player, result) => {
    playersLoadSequence.current += 1
    const remaining = players.filter(item => item.id !== player.id)
    setPlayers(remaining)
    closePlayer()
    const archived = result.playerAction === 'archive'
    setRemovalNotice(archived ? player.playerName + ' archived. Restore from Archived Players on the website within three months.' : player.playerName + ' removed from this team.' + (result.scope === 'team_and_future_events'
      ? ' Upcoming events removed: ' + result.affectedOccurrenceCount + '.' : ' Existing events are unchanged.'))
    void saveCoachOfflineResources(user.id, context, {
      players: remaining, ['playerDetail:' + player.id]: null, ['playerStats:' + player.id]: null,
      calendarPlayers: null, matchDayPlayers: null, sessionPlayers: null,
      ...(archived || result.scope === 'team_and_future_events' ? { calendar: null } : {}),
    }).catch(() => setCacheWarning('Player removed. Refresh Players to update the saved squad on this phone.'))
  }
  const removalAction = policy.canRemoveFromTeam && !stale && !detailStale && !detail?.partial
    && !user.isDemo && !user.isOfflineProfile && user.hasActivePlanAccess && Number(user.roleRank) >= 50
    && !loading && !openingPlayerId && !saving && !contactBusy
    ? <TeamRemovalAction key={detail.player.id} context={context} onRemoved={onRemoved}
      palette={palette} player={detail.player} styles={styles} user={user} /> : null
  const profileIdentity = detail?.player || (focusedPlayer && !deniedDetails.current.has(`playerDetail:${focusedPlayer.id}`) ? focusedPlayer : null)
  return (
    <View style={styles.stack}>
      {focusedPlayer && !form ? <Pressable accessibilityLabel="Back to Players" accessibilityRole="button" onPress={closePlayer} style={[styles.profileAction, { alignSelf: 'flex-start' }]}><MaterialIcons color={palette.accentText} name="arrow-back" size={20} /><Text style={styles.profileActionText}>Players</Text></Pressable> : null}
      {form ? <Button disabled={saving} label={detail ? 'Back to player profile' : 'Back to Players'} onPress={cancelForm} secondary styles={styles} /> : null}
      <DomainHeader copy={focusedPlayer ? "Player information, contacts and development history." : "Your squad and trial players."} styles={styles} title={focusedPlayer ? "Player profile" : "Players"} />
      <DomainState error={error} loading={!focusedPlayer && loading} savedAt={savedAt} onRetry={focusedPlayer ? () => openPlayer(focusedPlayer) : load} stale={stale || detailStale} styles={styles} />
      {cacheWarning ? <Text style={styles.warningText}>{cacheWarning}</Text> : null}
      {!focusedPlayer && !form ? <>
      {removalNotice ? <Text accessibilityLiveRegion="polite" style={styles.body}>{removalNotice}</Text> : null}
      <Field label="Search Players" onChangeText={setQuery} styles={styles} value={query} />
      <Chips onChange={setSection} options={[{ label: 'All', value: 'all' }, ...availablePlayerTypes.filter((value) => policy.canCreateTrial || value !== 'Trial').map((value) => ({ label: value, value }))]} styles={styles} value={section} />
      {policy.canCreate && !form ? <Button iconKey="action.add-player" label="Add Player" onPress={() => { setDetail(null); setForm(coachPlayerFormFromPlayer(null, policy)) }} styles={styles} /> : null}
      </> : null}
      {form ? (
        <View style={styles.stack}>
          <Text style={styles.cardTitle}>{detail ? 'Edit Player' : 'Add Player'}</Text>
          <Field label="Player name" onChangeText={(value) => setForm({ ...form, playerName: value })} styles={styles} value={form.playerName} />
          <Chips onChange={(value) => setForm({ ...form, section: value })} options={[...new Set([...availablePlayerTypes, form.section])].filter((value) => policy.canCreateTrial || value !== 'Trial').map((value) => ({ label: value, value }))} styles={styles} value={form.section} />
          <Field label="Shirt number" onChangeText={(value) => setForm({ ...form, shirtNumber: value })} styles={styles} value={form.shirtNumber} />
          <Field label="Positions, separated by commas" onChangeText={(value) => setForm({ ...form, positions: value })} styles={styles} value={form.positions} />
          <Chips onChange={(value) => setForm({
            ...form,
            contactType: value,
            parentContacts: value === 'both'
              ? ['self', 'parent'].reduce((contacts, type) => contacts.some(contact => contact.type === type)
                ? contacts : [...contacts, { email: '', name: '', type }], form.parentContacts.map(contact => ({ ...contact, type: contact.type === 'self' ? 'self' : 'parent' })))
              : form.parentContacts.some(contact => contact.type === value)
              ? form.parentContacts
              : form.parentContacts.every(contact => !contact.email && !contact.name)
                ? [{ email: '', name: '', type: value }]
                : [...form.parentContacts, { email: '', name: '', type: value }],
          })} options={[{ label: 'Parent contact', value: 'parent' }, { label: 'Adult Player', value: 'self' }, { label: 'Player and Parents', value: 'both' }]} styles={styles} value={form.contactType} />
          {['self', 'both'].includes(form.contactType) ? <Field label="Player date of birth (DD:MM:YYYY)" onChangeText={(dateOfBirth) => setForm({ ...form, dateOfBirth })} styles={styles} value={String(form.dateOfBirth || '').replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3:$2:$1')} /> : null}
          <Text style={styles.cardTitle}>Contacts</Text>
          {form.parentContacts.map((contact, index) => {
            const linked = detail?.parentLinks?.some((link) => link.email.toLowerCase() === contact.email.toLowerCase())
            return <View key={index} style={styles.calendarEventRow}>
              {form.contactType === 'both' ? <Choice disabled={saving || linked} label={`Contact ${index + 1} for`} onChange={(type) => updateContact(index, { type })} options={[{ label: 'Player', value: 'self' }, { label: 'Parent or guardian', value: 'parent' }]} styles={styles} value={contact.type} /> : null}
              <Field label={`Contact ${index + 1} name`} onChangeText={(name) => updateContact(index, { name })} styles={styles} value={contact.name} />
              <Field label={`Contact ${index + 1} email`} onChangeText={(email) => updateContact(index, { email })} styles={styles} value={contact.email} />
              {linked ? <Text style={styles.meta}>To change this email or remove the contact, go back and remove their Parent access first.</Text> : null}
              <Button disabled={saving || linked} label={`Remove contact ${index + 1}`} onPress={() => setForm({ ...form, parentContacts: form.parentContacts.filter((_, i) => i !== index) })} secondary styles={styles} />
            </View>
          })}
          <Button disabled={saving} label="Add another contact" onPress={() => setForm({ ...form, parentContacts: [...form.parentContacts, { name: '', email: '', type: form.contactType === 'self' ? 'self' : 'parent' }] })} secondary styles={styles} />
          <Field label="Private notes" multiline onChangeText={(value) => setForm({ ...form, notes: value })} styles={styles} value={form.notes} />
          {user?.planKey === 'matchday' ? <Text style={styles.meta}>New parent contacts receive an invitation automatically when you save.</Text> : null}
          <Button disabled={saving} label={saving ? (contactBusy ? 'Sending invitations...' : 'Saving...') : 'Save Player'} onPress={save} styles={styles} />
          <Button disabled={saving} label="Cancel" onPress={cancelForm} secondary styles={styles} />
        </View>
      ) : null}
      {profileIdentity && !form ? (
          <View style={styles.profileHeader}>
            <View style={styles.profileIdentity}><MaterialIcons accessibilityLabel="Player" color={palette.accentText} name="person" size={27} /></View>
            <View style={{ flex: 1, gap: 2, minWidth: 0 }}><Text style={styles.cardTitle}>{profileIdentity.playerName}</Text><Text style={styles.meta}>{profileIdentity.section} | {profileIdentity.positions.join(', ') || 'No position'} | Shirt {profileIdentity.shirtNumber || 'not set'}</Text></View>
            {detail && policy.canEdit ? <Pressable accessibilityLabel="Edit Player" accessibilityRole="button" accessibilityState={{ disabled: Boolean(contactBusy) }} disabled={Boolean(contactBusy)} onPress={editPlayer} style={styles.profileAction}><MaterialIcons color={palette.accentText} name="edit" size={18} /><Text style={styles.profileActionText}>Edit</Text></Pressable> : null}
          </View>
      ) : null}
      {detail?.membershipOnly && !form ? <View style={styles.profileSection}>
        <Text style={styles.fieldLabel}>Player details</Text>
        <Text style={styles.meta}>This player also belongs to another team. Only this team membership can be changed here.</Text>
        {removalAction}
      </View> : detail && !form ? (
        <View style={styles.stack}>
          <View style={styles.profileSection}>
            {(() => {
              const unlistedLinks = getUnlistedParentAccessLinks({ contacts: detail.player.parentContacts, links: detail.parentLinks || [] })
              const contactCount = detail.player.parentContacts.length + unlistedLinks.length
              return <>
                <View style={styles.row}><Pressable accessibilityLabel={profileSections.contacts ? 'Hide parent and player contacts' : 'Show parent and player contacts'} accessibilityRole="button" accessibilityState={{ expanded: profileSections.contacts }} aria-expanded={profileSections.contacts} onPress={() => toggleProfileSection('contacts')} style={[styles.profileSectionButton, { flex: 1 }]}><Text style={styles.profileSectionTitle}>Parent and player contacts ({contactCount})</Text><MaterialIcons color={palette.textMuted} name={profileSections.contacts ? 'expand-less' : 'expand-more'} size={24} /></Pressable>{policy.canEdit ? <Pressable accessibilityLabel="Manage contacts" accessibilityRole="button" accessibilityState={{ disabled: Boolean(contactBusy) }} disabled={Boolean(contactBusy)} onPress={editPlayer} style={styles.profileAction}><MaterialIcons color={palette.accentText} name="manage-accounts" size={18} /><Text style={styles.profileActionText}>Manage</Text></Pressable> : null}</View>
                {profileSections.contacts && detail.partial ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{openingPlayerId ? 'Checking Parent access...' : 'Parent access could not be loaded.'}</Text> : null}
                {profileSections.contacts && !detail.partial ? <>
                  {contactNotice ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{contactNotice}</Text> : null}
                  {detail.parentLinksError ? <Text style={styles.danger}>{detail.parentLinksError}</Text> : null}
                  {['self', 'both'].includes(detail.player.contactType) && policy.canEdit ? <View style={styles.profileRow}>
                    <View style={{ flex: 1 }}><Text style={styles.fieldLabel}>Player account</Text><Text accessibilityLiveRegion="polite" style={styles.meta}>{adultPlayerLinkStatusLabel(adultLinkStatus?.playerId === detail.player.id ? adultLinkStatus.state : 'loading')}</Text></View>
                    <Pressable accessibilityRole="button" accessibilityLabel="Refresh Player account status" onPress={() => setAdultStatusRefresh(value => value + 1)} style={styles.profileAction}><Text style={styles.profileActionText}>Refresh</Text></Pressable>
                  </View> : null}
                  {detail.player.parentContacts.length ? detail.player.parentContacts.map((contact, index) => {
                    const link = detail.parentLinks?.find((item) => item.email.toLowerCase() === contact.email.toLowerCase())
                    const inviteStatus = getCoachParentInviteStatus({ contact, inviteResults, isSending: contactBusy === contact.email, link })
                    return <View key={`${contact.email}:${index}`} style={styles.profileRow}>
                      <MaterialIcons color={palette.accentText} name={contact.type === 'self' ? 'person' : 'groups'} size={25} />
                      <View style={{ flex: 1, gap: 2, minWidth: 0 }}><Text style={styles.fieldLabel}>{contact.name || (contact.type === 'self' ? 'Adult player' : 'Parent contact')}</Text><Text selectable style={styles.body}>{contact.email || 'No email added'}</Text>{contact.type !== 'self' || inviteStatus.state === 'failed' ? <Text accessibilityLiveRegion="polite" style={inviteStatus.state === 'failed' ? [styles.meta, { color: palette.danger }] : styles.meta}>{inviteStatus.label}</Text> : null}</View>
                      {policy.canEdit && link ? <Pressable accessibilityLabel="Remove Parent access" accessibilityRole="button" accessibilityState={{ disabled: Boolean(contactBusy) }} disabled={Boolean(contactBusy)} onPress={() => setRevokeTarget(link)} style={styles.profileAction}><MaterialIcons color={palette.danger} name="delete-outline" size={20} /></Pressable> : null}
                    </View>
                  }) : <Text style={styles.body}>No contacts added yet. Add a parent contact to invite them to the Parent app.</Text>}
                  {unlistedLinks.map((link) => <View key={link.id} style={styles.profileRow}>
                    <MaterialIcons color={palette.accentText} name="group-add" size={25} /><View style={{ flex: 1, gap: 2, minWidth: 0 }}><Text style={styles.fieldLabel}>Additional Parent access</Text><Text selectable style={styles.body}>{link.email}</Text><Text style={styles.meta}>{link.status === 'active' ? 'Parent app linked' : 'Invitation pending'}. This account is not in the contact list.</Text></View>
                    {policy.canEdit ? <Pressable accessibilityLabel="Remove Parent access" accessibilityRole="button" accessibilityState={{ disabled: Boolean(contactBusy) }} disabled={Boolean(contactBusy)} onPress={() => setRevokeTarget(link)} style={styles.profileAction}><MaterialIcons color={palette.danger} name="delete-outline" size={20} /></Pressable> : null}
                  </View>)}
                  {revokeTarget ? <View style={styles.profileConfirmation}>
                    <Text style={styles.cardTitle}>Remove Parent access?</Text>
                    <Text style={styles.body}>{revokeTarget.email} will lose Parent app access to this player. Their contact details stay until you edit them.</Text>
                    <View style={styles.filterRow}><Pressable accessibilityLabel={contactBusy ? 'Removing access...' : 'Confirm remove access'} accessibilityRole="button" accessibilityState={{ disabled: Boolean(contactBusy), busy: Boolean(contactBusy) }} disabled={Boolean(contactBusy)} onPress={() => removeParent(revokeTarget)} style={styles.profileAction}><MaterialIcons color={palette.danger} name="delete-outline" size={20} /><Text style={[styles.profileActionText, { color: palette.danger }]}>{contactBusy ? 'Removing access...' : 'Remove access'}</Text></Pressable><Pressable accessibilityLabel="Keep access" accessibilityRole="button" accessibilityState={{ disabled: Boolean(contactBusy) }} disabled={Boolean(contactBusy)} onPress={() => setRevokeTarget(null)} style={styles.profileAction}><Text style={styles.profileActionText}>Keep access</Text></Pressable></View>
                  </View> : null}
                </> : null}
              </>
            })()}
          </View>
          {policy.canViewPlayerNotes ? <View style={styles.profileSection}>
            <Pressable accessibilityLabel={profileSections.notes ? 'Hide private notes' : 'Show private notes'} accessibilityRole="button" accessibilityState={{ expanded: profileSections.notes }} aria-expanded={profileSections.notes} onPress={() => toggleProfileSection('notes')} style={styles.profileSectionButton}><Text style={styles.profileSectionTitle}>Private notes</Text><MaterialIcons color={palette.textMuted} name={profileSections.notes ? 'expand-less' : 'expand-more'} size={24} /></Pressable>
            {profileSections.notes ? <Text style={styles.body}>{detail.player.notes || 'No private notes.'}</Text> : null}
          </View> : null}
          <View style={styles.profileSection}>
            <Pressable accessibilityLabel={profileSections.stats ? 'Hide match stats' : 'Show match stats'} accessibilityRole="button" accessibilityState={{ expanded: profileSections.stats }} aria-expanded={profileSections.stats} onPress={() => toggleProfileSection('stats')} style={styles.profileSectionButton}><Text style={styles.profileSectionTitle}>Match stats</Text><MaterialIcons color={palette.textMuted} name={profileSections.stats ? 'expand-less' : 'expand-more'} size={24} /></Pressable>
            {profileSections.stats ? <>
            {matchStats?.season ? <>
              <Text style={styles.meta}>{formatFootballSeasonLabel(matchStats.season)}</Text>
              {[
                ['Matchday squad', matchStats.matchdaySquad],
                ...(matchStats.appearances == null ? [] : [['Recorded appearances', matchStats.appearances]]),
                ['Recorded minutes', matchStats.playingMinutes],
                ['Goals', matchStats.goals], ['Assists', matchStats.assists], ['POM', matchStats.playerOfTheMatch],
                ...(matchStats.yellowCards == null ? [] : [['Yellow cards', matchStats.yellowCards], ['Red cards', matchStats.redCards]]),
              ].map(([label, value]) => <View key={label} style={[styles.profileSectionButton, { paddingVertical: 6 }]}><Text style={styles.body}>{label}</Text><Text style={styles.profileSectionTitle}>{value ?? 'Unavailable'}</Text></View>)}
              {matchStats.appearances > matchStats.playingTimeMatches ? <Text style={styles.meta}>Minutes available for {matchStats.playingTimeMatches} of {matchStats.appearances} recorded appearances.</Text> : null}
              {matchStats.fixtures?.slice(0, statsFixtureLimit).map(fixture => <Pressable key={fixture.id} accessibilityRole="button"
                accessibilityHint="Opens Match minutes" onPress={() => onNavigate('matchday', { fixtureId: fixture.id, intent: 'match-minutes' })}
                style={[styles.profileSection, { paddingVertical: 8 }]}>
                <View style={styles.profileSectionButton}><Text style={[styles.profileSectionTitle, { flex: 1 }]}>{fixture.opponent || 'Opponent'}</Text><Text style={styles.body}>{fixture.seconds === null ? 'Minutes unavailable' : `${Math.round(fixture.seconds / 60)} min`}</Text></View>
                <Text style={styles.meta}>{fixture.date ? fixture.date.split('-').reverse().join(':') + ' | ' : ''}{fixture.starts ? 'Started' : fixture.appeared ? 'Played' : fixture.seconds === 0 ? 'Unused' : 'Appearance unconfirmed'}</Text>
                <Text style={styles.meta}>Goals {fixture.goals} | Assists {fixture.assists} | Yellow {fixture.yellowCards} | Red {fixture.redCards}</Text>
              </Pressable>)}
              {matchStats.fixtures?.length > statsFixtureLimit ? <Pressable accessibilityRole="button" onPress={() => setStatsFixtureLimit(value => value + 8)} style={styles.profileSectionButton}><Text style={styles.profileSectionTitle}>Show more fixtures</Text></Pressable> : null}
            </> : <Text style={styles.body}>{profileStats?.error || (profileStats?.loading ? 'Loading match stats...' : 'No match stats available yet.')}</Text>}
            </> : null}
          </View>
          <View style={styles.profileSection}>
            <Pressable accessibilityLabel="Refresh player details" accessibilityRole="button" accessibilityState={{ busy: Boolean(openingPlayerId), disabled: Boolean(openingPlayerId) }} disabled={Boolean(openingPlayerId)} onPress={() => openPlayer(detail.player, { force: true })} style={styles.profileSectionButton}><Text style={styles.profileSectionTitle}>Player details</Text><MaterialIcons color={palette.accentText} name="refresh" size={22} /></Pressable>
            <Pressable accessibilityLabel={profileSections.details ? 'Hide player details' : 'Show player details'} accessibilityRole="button" accessibilityState={{ expanded: profileSections.details }} aria-expanded={profileSections.details} onPress={() => toggleProfileSection('details')} style={styles.profileSectionButton}><Text style={styles.meta}>Custom fields and Session history</Text><MaterialIcons color={palette.textMuted} name={profileSections.details ? 'expand-less' : 'expand-more'} size={24} /></Pressable>
            {profileSections.details && detail.partial ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{openingPlayerId ? 'Loading custom fields and Session history...' : 'Custom fields and Session history could not be loaded.'}</Text> : null}
            {profileSections.details && !detail.partial ? <><Text style={styles.fieldLabel}>Custom fields</Text><Text style={styles.body}>{detail.fields.map((field) => field.label).join(', ') || 'No enabled fields.'}</Text><Text style={styles.fieldLabel}>Session history</Text>{detail.sessions.length ? detail.sessions.map((session) => <Text key={session.id} style={styles.body}>{formatUkDate(session.sessionDate)} | {session.title} | {session.status}</Text>) : <Text style={styles.body}>No Session history.</Text>}</> : null}

          </View>
          {policy.canViewDevelopment ? <View style={styles.profileSection}>
            <View style={styles.row}><Text style={styles.profileSectionTitle}>Development</Text><View style={styles.filterRow}><Pressable accessibilityLabel="Open Development" accessibilityRole="button" onPress={() => onNavigate('development')} style={styles.profileAction}><MaterialIcons color={palette.accentText} name="trending-up" size={18} /></Pressable><Pressable accessibilityLabel="Open Resources" accessibilityRole="button" onPress={() => onNavigate('resources')} style={styles.profileAction}><MaterialIcons color={palette.accentText} name="folder-open" size={18} /></Pressable></View></View>
            {playerEvaluations.length ? <>
              <Text style={styles.meta}>{playerEvaluations.length} saved record{playerEvaluations.length === 1 ? '' : 's'}. Latest: {formatUkDate(playerEvaluations[0]?.date, 'No date')} | Score {playerEvaluations[0]?.averageScore ?? 'not scored'}.</Text>
              <Pressable accessibilityLabel={developmentOpen ? 'Hide recent records' : 'Show recent records'} accessibilityRole="button" accessibilityState={{ expanded: developmentOpen }} aria-expanded={developmentOpen} onPress={() => setDevelopmentOpen((current) => !current)} style={styles.profileSectionButton}><Text style={styles.profileActionText}>{developmentOpen ? 'Hide recent records' : 'Show recent records'}</Text><MaterialIcons color={palette.accentText} name={developmentOpen ? 'expand-less' : 'expand-more'} size={24} /></Pressable>
              {developmentOpen ? selectedEvaluation ? <View accessibilityLabel="Saved development record" style={styles.stack}>
                <Pressable accessibilityLabel="Back to recent records" accessibilityRole="button" onPress={() => setOpenedEvaluation(null)} style={styles.profileAction}><MaterialIcons color={palette.accentText} name="arrow-back" size={20} /><Text style={styles.profileActionText}>Recent records</Text></Pressable>
                <Text accessibilityRole="header" style={styles.profileSectionTitle}>{selectedEvaluation.formName || selectedEvaluation.session || 'Development record'}</Text>
                <Text style={styles.meta}>{detail.player.playerName} | {formatUkDate(selectedEvaluation.date, 'No date')} | {selectedEvaluation.status || 'Saved record'} | Average {selectedEvaluation.averageScore ?? 'not scored'}</Text>
                {(() => {
                  const hasSnapshot = selectedEvaluation.hasFormSnapshot === true
                  const fields = (hasSnapshot ? selectedEvaluation.formFields : detail.fields).filter(field => field && typeof field === 'object')
                  const permitted = field => {
                    const rawRank = field.minimum_role_rank ?? field.minimumRoleRank ?? field.roleRank ?? 20
                    const rank = Number(rawRank)
                    return ['number', 'string'].includes(typeof rawRank) && String(rawRank).trim() !== '' && Number.isFinite(rank) && rank >= 0 && Number(user.roleRank || 0) >= rank
                  }
                  const formatValue = (value, field) => {
                    const option = (Array.isArray(field?.options) ? field.options : []).find(item => item && typeof item === 'object' && (item.value === value || item.id === value))
                    if (option) return option.label || String(value)
                    if (typeof value === 'boolean') return value ? 'Yes' : 'No'
                    if (Array.isArray(value)) return value.map(item => formatValue(item, field)).join(', ') || 'Not answered'
                    return value === null || value === undefined || value === '' ? 'Not answered' : typeof value === 'object' ? JSON.stringify(value) : String(value)
                  }
                  const responses = Object.entries(selectedEvaluation.fieldValues || {}).filter(([id]) => {
                    const field = fields.find(item => String(item.id) === id)
                    return field ? permitted(field) : !hasSnapshot
                  }).map(([id, value], index) => {
                    const field = fields.find(item => String(item.id) === id)
                    return { key: `response:${id}`, label: field?.label || `Saved response ${index + 1}`, value: formatValue(value, field) }
                  })
                  const responseLabels = new Set(responses.map(item => item.label))
                  const hiddenLabels = new Set(fields.filter(field => !permitted(field)).map(field => field.label))
                  const scores = Object.entries(selectedEvaluation.scores || {}).filter(([label]) => !responseLabels.has(label) && !hiddenLabels.has(label)
                    && (!hasSnapshot || fields.some(field => field.label === label && permitted(field))))
                    .map(([label, value]) => ({ key: `score:${label}`, label, value: formatValue(value) }))
                  return [...responses, ...scores].map(item => <View key={item.key} style={styles.profileRow}><Text style={[styles.fieldLabel, { flex: 1 }]}>{item.label}</Text><Text selectable style={[styles.body, { flex: 1 }]}>{item.value}</Text></View>)
                })()}
                <Text style={styles.fieldLabel}>Coach summary note</Text><Text selectable style={styles.body}>{selectedEvaluation.comments || 'No comments'}</Text>
                <Text style={styles.meta}>Saved record. Read-only.</Text>
              </View> : playerEvaluations.slice(0, 5).map((evaluation) => <Pressable accessibilityLabel={`Open development record ${evaluation.formName || evaluation.session || 'Evaluation'}, ${formatUkDate(evaluation.date, 'No date')}`} accessibilityRole="button" accessibilityState={{ disabled: !canOpenEvaluation }} disabled={!canOpenEvaluation} key={evaluation.id} onPress={() => { if (!canOpenEvaluation) return; setOpenedEvaluation({ id: evaluation.id, playerId: detail.player.id, scope: evaluationScope }); onRequestScrollTop?.() }} style={styles.profileRow}><MaterialIcons color={palette.accentText} name="description" size={22} /><View style={{ flex: 1, minWidth: 0 }}><Text style={styles.fieldLabel}>{evaluation.formName || evaluation.session || 'Development record'}</Text><Text style={styles.body}>{formatUkDate(evaluation.date, 'No date')} | Score {evaluation.averageScore ?? 'not scored'} | {evaluation.comments || 'No comments'}</Text></View><MaterialIcons color={palette.accentText} name="chevron-right" size={22} /></Pressable>) : null}
              {developmentOpen && playerEvaluations.length > 5 ? <Text style={styles.meta}>Showing the 5 most recent records. Open Development for the full history.</Text> : null}
            </> : <Text style={styles.body}>{detail.partial ? (openingPlayerId ? 'Loading Development records...' : 'Development records could not be loaded.') : 'No Development records.'}</Text>}
          </View> : null}
          {removalAction}
        </View>
      ) : null}
      {!focusedPlayer && !form && !loading && !stale && visible.length === 0 ? <Text style={styles.body}>No active Players match this view.</Text> : null}
      {openingPlayerId ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{detail?.partial ? 'Loading profile sections...' : 'Opening ' + (focusedPlayer?.playerName || 'Player') + '...'}</Text> : null}
      {!focusedPlayer && !form ? visible.map((player) => <Pressable accessibilityState={{ busy: openingPlayerId === player.id }} accessibilityRole="button" key={player.id} onPress={() => openPlayer(player)} style={styles.playerCard}><MaterialIcons name="person-outline" size={28} style={styles.secondaryText} /><View style={styles.playerCopy}><Text numberOfLines={1} style={styles.cardTitle}>{player.playerName}</Text><Text numberOfLines={1} style={styles.meta}>{player.section} | {player.positions.join(', ') || 'No position'} | Shirt {player.shirtNumber || 'not set'}</Text><ParentAppInstallationStatus player={player} styles={styles} /></View><MaterialIcons name="chevron-right" size={22} style={styles.secondaryText} /></Pressable>) : null}
    </View>
  )
}

function TrainingSessionRow({ event, onOpen, palette, styles }) {
  const summary = event.availabilitySummary
  const statuses = [
    ['attending', 'Attending', 'check-circle', palette.success],
    ['awaitingResponse', 'Awaiting', 'schedule', palette.textSecondary],
    ['notAttending', 'Not attending', 'cancel', palette.danger],
    ['maybe', 'Maybe', 'help-outline', palette.warning],
    ['invitationNotSent', 'Not sent', 'mail-outline', palette.textSecondary],
    ['deliveryIssue', 'Delivery issue', 'error-outline', palette.warning],
  ]
  return <Pressable accessibilityRole="button" accessibilityLabel={`Open training session ${event.title}`} onPress={onOpen} style={styles.profileSection}>
    <View style={styles.row}><MaterialIcons name="sports" size={26} color={palette.accentText} /><View style={styles.playerCopy}><Text style={styles.cardTitle}>{event.title}</Text><Text style={styles.meta}>{formatCoachCalendarEventDateTime(event)}</Text></View><MaterialIcons name="chevron-right" size={24} color={palette.accentText} /></View>
    {summary ? <View style={styles.filterRow}>{statuses.filter(([key], index) => index < 3 || Number(summary[key]) > 0).map(([key, title, icon, color]) => <View accessibilityLabel={`${title}: ${Number(summary[key] || 0)}`} key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3 }}><MaterialIcons name={icon} size={18} color={color} /><Text style={styles.meta}>{title} {Number(summary[key] || 0)}</Text></View>)}</View> : null}
  </Pressable>
}

export function CoachSessionsScreen(props) {
  return <CoachSessionsScoped key={operationalAuthorityScope(props.user, props.context)} {...props} />
}

function CoachSessionsScoped({ context, onNavigate, onQuickActionHandled, palette, quickAction, user }) {
  const domainStyles = useDomainStyles(palette)
  const styles = { ...domainStyles, action: [domainStyles.profileAction, { alignSelf: 'flex-start' }], secondary: [domainStyles.profileAction, { alignSelf: 'flex-start' }], actionText: domainStyles.profileActionText, secondaryText: domainStyles.profileActionText, chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, borderBottomWidth: 2, borderBottomColor: 'transparent' }, chipActive: { borderBottomColor: palette.accentText }, chipTextActive: { color: palette.accentText } }
  const [sessions, setSessions] = useState([])
  const [players, setPlayers] = useState([])
  const [detail, setDetail] = useState(null)
  const [detailStale, setDetailStale] = useState(false)
  const deniedDetails = useRef(new Set())
  const [error, setError] = useState('')
  const [cacheWarning, setCacheWarning] = useState('')
  const [filter, setFilter] = useState('upcoming')
  const [form, setForm] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [stale, setStale] = useState(false)
  const [trainingEvents, setTrainingEvents] = useState([])
  const [trainingLocations, setTrainingLocations] = useState([])
  const [trainingForm, setTrainingForm] = useState(null)
  const [trainingNotice, setTrainingNotice] = useState('')
  const hasSessionsSnapshot = useRef(false)
  const [savedAt, setSavedAt] = useState('')
  const sessionsDenied = useRef(false)
  const sessionsLoadSequence = useRef(0)
  const sessionDetailSequence = useRef(0)
  const sessionDataRef = useRef({ players, trainingEvents, trainingLocations })
  sessionDataRef.current = { players, trainingEvents, trainingLocations }
  const sessionPolicy = getCoachSessionMutationPolicy({ context, session: detail?.session })
  const policy = stale || detailStale ? { ...sessionPolicy, canCreate: false, canEdit: false, canComplete: false, canAddPlayers: false, canUpdatePlayerNotes: false } : sessionPolicy
  const createTrainingForm = useCallback(() => ({
    ...coachCalendarFormFromEvent(null, context),
    eventType: 'training',
    notifyParents: true,
    parentAudience: 'all_team_parents',
    parentVisible: true,
    requestTrainingAvailability: true,
    trainingAvailabilitySendDaysBefore: 2,
    ...((trainingLocations[0] || '').trim() ? { location: trainingLocations[0] } : {}),
  }), [context, trainingLocations])
  const load = useCallback(async ({ reuseFresh = false } = {}) => {
    const request = ++sessionsLoadSequence.current
    const isCurrent = () => request === sessionsLoadSequence.current
    setError(''); setCacheWarning(''); setLoading(!hasSessionsSnapshot.current); setStale(true)
    let savedRequest
    const readSavedSessions = () => {
      savedRequest ||= sessionsDenied.current ? Promise.resolve(null)
        : readCoachOfflineResources(user.id, context, ['sessions', 'sessionPlayers', 'trainingEvents', 'trainingLocations']).catch(() => null)
      return savedRequest
    }
    const applySavedSessions = saved => {
      if (!isCurrent()) return
      if (Array.isArray(saved?.resources?.sessions)) {
        hasSessionsSnapshot.current = true
        setSessions(saved.resources.sessions)
        setPlayers(Array.isArray(saved.resources.sessionPlayers) ? saved.resources.sessionPlayers : [])
        setTrainingEvents(Array.isArray(saved.resources.trainingEvents) ? saved.resources.trainingEvents : [])
        setTrainingLocations(Array.isArray(saved.resources.trainingLocations) ? saved.resources.trainingLocations : [])
        setSavedAt(saved.savedAt || '')
        setLoading(false)
      }
    }
    const cache = hasSessionsSnapshot.current ? Promise.resolve(null) : readSavedSessions()
    if (user.isOfflineProfile) {
      applySavedSessions(await cache)
      if (!isCurrent()) return
      if (!hasSessionsSnapshot.current) setError('Sessions have not been saved on this phone yet.')
      setLoading(false)
      return
    }
    const saveOfflineCopy = createCoachOfflineResourceSaver(user, context)
    const network = Promise.allSettled([
      withMobileAsyncTimeout(() => readMobileResource(user, 'coach:sessions', () => getCoachSessionList(user), { force: !reuseFresh || sessionsDenied.current })),
      withMobileAsyncTimeout(() => readMobileResource(user, 'coach:players', () => getCoachPlayerList(user), { force: !reuseFresh || sessionsDenied.current })),
      withMobileAsyncTimeout(() => readMobileResource(user, 'coach:calendar', () => getCoachCalendarResources(user), { force: !reuseFresh || sessionsDenied.current })),
    ])
    const { result, cached } = await resolveWithOffline(network, cache, applySavedSessions,
      ([sessions]) => sessions.status === 'rejected' && !operationalAccessDenied(sessions.reason))
    if (!isCurrent()) return
    try {
      const [sessionResult, playerResult, calendarResult] = result
      if (sessionResult.status === 'rejected') throw sessionResult.reason
      const rows = sessionResult.value
      sessionsDenied.current = false
      hasSessionsSnapshot.current = true
      setSessions(rows); setLoading(false)
      const dependenciesStale = playerResult.status === 'rejected' || calendarResult.status === 'rejected'
      if (dependenciesStale) setError('Some Session information could not be refreshed. Try again before making changes.')
      const fallback = dependenciesStale ? cached || await readSavedSessions() : cached
      if (!isCurrent()) return
      const playerRows = playerResult.status === 'fulfilled'
        ? playerResult.value
        : operationalAccessDenied(playerResult.reason) ? [] : Array.isArray(fallback?.resources?.sessionPlayers) ? fallback.resources.sessionPlayers : sessionDataRef.current.players
      const calendarRows = calendarResult.status === 'fulfilled' ? calendarResult.value : []
      const nextTrainingEvents = calendarResult.status === 'fulfilled' ? filterCoachCalendarEvents(calendarRows, 'upcoming')
        .filter((event) => event.sourceType === 'calendar_event' && event.eventType === 'training') : operationalAccessDenied(calendarResult.reason) ? [] : fallback?.resources?.trainingEvents || sessionDataRef.current.trainingEvents
      const nextTrainingLocations = calendarResult.status === 'fulfilled'
        ? getSavedLocationOptions(calendarRows)
        : operationalAccessDenied(calendarResult.reason) ? [] : Array.isArray(fallback?.resources?.trainingLocations) ? fallback.resources.trainingLocations : sessionDataRef.current.trainingLocations
      setSessions(rows); setPlayers(playerRows); setTrainingEvents(nextTrainingEvents); setTrainingLocations(nextTrainingLocations); setStale(dependenciesStale)
      if (dependenciesStale) setError('Some Session information could not be refreshed. Try again before making changes.')
      try {
        if (!dependenciesStale) await saveOfflineCopy({ sessionPlayers: playerRows, sessions: rows, trainingEvents: nextTrainingEvents, trainingLocations: nextTrainingLocations })
      } catch (cacheError) {
        // The live read succeeded. A rejected cache write must not report a load failure.
        if (isCurrent()) setCacheWarning(getCoachOfflineSaveWarning(cacheError))
      }
    } catch (loadError) {
      if (!isCurrent()) return
      const accessDenied = operationalAccessDenied(loadError)
      if (accessDenied) {
        sessionsDenied.current = true
        invalidateMobileResource(user, 'coach:sessions')
        void saveCoachOfflineResources(user.id, context, { sessions: null, sessionPlayers: null, trainingEvents: null, trainingLocations: null }).catch(() => {})
        sessionDetailSequence.current += 1
        hasSessionsSnapshot.current = false
        setSessions([]); setPlayers([]); setTrainingEvents([]); setTrainingLocations([]); setDetail(null); setForm(null); setTrainingForm(null); setStale(true)
      }
      setError(accessDenied
        ? 'Your current access does not allow these Sessions to be loaded. Refresh your workspace or contact a club administrator.'
        : hasSessionsSnapshot.current ? '' : message(loadError, 'Sessions could not be loaded.'))
    } finally { if (isCurrent()) setLoading(false) }
  }, [context, user])
  useEffect(() => { void load({ reuseFresh: true }) }, [load])
  useEffect(() => {
    if (quickAction?.intent !== 'create-session') return
    setDetail(null)
    setForm(null)
    setTrainingForm(createTrainingForm())
    onQuickActionHandled?.()
  }, [createTrainingForm, onQuickActionHandled, quickAction])
  const visible = filterCoachSessions(sessions, filter)
  const openSession = async (session) => {
    const request = ++sessionDetailSequence.current
    const resourceKey = `sessionDetail:${session.id}`
    setError(''); setDetail(null); setDetailStale(false)
    try {
      await loadCoachOfflineDetail({ user, context, resourceKey,
        load: () => readMobileResource(user, `coach:session-detail:${session.id}`, () => withMobileAsyncTimeout(() => getCoachSessionDetail(user, session.id)), { force: true }),
        validate: value => value?.session?.id === session.id && value.session.teamId === user.activeTeamId,
        isCurrent: () => request === sessionDetailSequence.current,
        allowOffline: !deniedDetails.current.has(resourceKey),
        onCurrent: value => { deniedDetails.current.delete(resourceKey); setDetail(value); setDetailStale(false) },
        onOffline: value => { setDetail(value); setDetailStale(true) },
        onDenied: () => { deniedDetails.current.add(resourceKey); setDetail(null); setDetailStale(true) },
        onSaveError: (_error, clearing) => setCacheWarning(clearing ? 'Access changed, but saved Session details could not be cleared on this phone.' : 'Session details are up to date, but this phone could not save an offline copy.'),
      })
    } catch (detailError) { if (request === sessionDetailSequence.current) setError(message(detailError, 'Session details could not be loaded.')) }
  }

  const save = async () => {
    if (stale || detailStale) return
    setSaving(true); setError('')
    try { await saveCoachSession(user, form, detail?.session || null); setForm(null); setDetail(null); await load() }
    catch (saveError) { setError(message(saveError, 'Session could not be saved.')) }
    finally { setSaving(false) }
  }
  const saveTraining = async () => {
    if (stale || detailStale) return
    Keyboard.dismiss()
    setSaving(true); setError(''); setTrainingNotice('')
    try {
      const result = await saveCoachTrainingInvitation(user, trainingForm)
      setTrainingNotice(result.deliveryError || (result.requestTrainingAvailability
        ? 'Training session saved. Parents can now respond.'
        : 'Training session saved and shared with parents.'))
      setTrainingForm(null)
      await load()
    } catch (saveError) { setError(message(saveError, 'Training session could not be saved.')) }
    finally { setSaving(false) }
  }
  const complete = async () => {
    if (stale || detailStale) return
    setSaving(true); setError('')
    try { await completeCoachSession(user, detail.session); setDetail(null); await load() }
    catch (completeError) { setError(message(completeError, 'Session could not be completed.')) }
    finally { setSaving(false) }
  }
  const addPlayer = async (player) => {
    if (stale || detailStale) return
    setSaving(true); setError('')
    const request = sessionDetailSequence.current
    const generation = user.getCoachAuthorityGeneration?.()
    try {
      await addCoachSessionPlayers(user, detail.session, [player])
      if (request !== sessionDetailSequence.current || generation !== user.getCoachAuthorityGeneration?.()) return
      await openSession(detail.session)
    }
    catch (addError) { setError(message(addError, 'Player could not be added to this Session.')) }
    finally { setSaving(false) }
  }
  const saveNotes = async (sessionPlayer, notes) => {
    if (stale || detailStale) return
    setSaving(true); setError('')
    const request = sessionDetailSequence.current
    const generation = user.getCoachAuthorityGeneration?.()
    try {
      await updateCoachSessionPlayerNotes(user, detail.session, sessionPlayer.id, notes)
      if (request !== sessionDetailSequence.current || generation !== user.getCoachAuthorityGeneration?.()) return
      await openSession(detail.session)
    }
    catch (notesError) { setError(message(notesError, 'Player notes could not be saved.')) }
    finally { setSaving(false) }
  }
  return (
    <View style={styles.stack}>
      <DomainHeader copy="Training, attendance and player assessments." styles={styles} title="Sessions" />
      <DomainState error={error} loading={loading} savedAt={savedAt} onRetry={load} stale={stale || detailStale} styles={styles} />
      {cacheWarning && !error ? <View accessibilityLiveRegion="polite" style={styles.profileSection}><View style={styles.row}><MaterialIcons name="cloud-off" size={20} color={palette.warning} /><Text style={[styles.body, { flex: 1 }]}>{cacheWarning}</Text></View><Pressable accessibilityRole="button" accessibilityState={{ disabled: loading }} disabled={loading} onPress={() => load()} style={styles.profileAction}><MaterialIcons name="refresh" size={20} color={palette.accentText} /><Text style={styles.profileActionText}>Try saving offline again</Text></Pressable></View> : null}
      {trainingNotice ? <View style={styles.profileSection}><Text style={styles.cardTitle}>{trainingNotice}</Text></View> : null}
      {policy.canCreate && !trainingForm && !form ? <Pressable accessibilityRole="button" accessibilityLabel="Create training session" onPress={() => { setDetail(null); setTrainingForm(createTrainingForm()) }} style={[styles.profileAction, { alignSelf: 'flex-start' }]}><MaterialIcons name="add" size={23} color={palette.accentText} /><Text style={styles.profileActionText}>Create training session</Text></Pressable> : null}
      {trainingForm ? (
        <View style={styles.profileSection}>
          <Text style={styles.cardTitle}>Create training session</Text>
          <Field label="Title" onChangeText={(value) => setTrainingForm({ ...trainingForm, title: value })} styles={styles} value={trainingForm.title} />
          <CoachDateTimeField label="Date" mode="date" onChange={(value) => setTrainingForm({ ...trainingForm, date: value })} styles={styles} value={trainingForm.date} />
          <CoachDateTimeField label="Start time" mode="time" onChange={(value) => setTrainingForm({ ...trainingForm, startTime: value })} styles={styles} value={trainingForm.startTime} />
          <CoachDateTimeField label="End time" mode="time" onChange={(value) => setTrainingForm({ ...trainingForm, endTime: value })} styles={styles} value={trainingForm.endTime} />
          <LocationField locations={trainingLocations} onChange={(value) => setTrainingForm({ ...trainingForm, location: value })} styles={styles} value={trainingForm.location} />
          <Field label="Session notes" multiline onChangeText={(value) => setTrainingForm({ ...trainingForm, notes: value })} styles={styles} value={trainingForm.notes} />
          <Text style={styles.fieldLabel}>Repeat</Text>
          <Chips onChange={(value) => setTrainingForm({ ...trainingForm, recurrenceFrequency: value })} options={['none', 'weekly', 'fortnightly', 'monthly'].map((value) => ({ label: value, value }))} styles={styles} value={trainingForm.recurrenceFrequency} />
          {trainingForm.recurrenceFrequency !== 'none' ? <CoachDateTimeField label="Repeat until" mode="date" onChange={(value) => setTrainingForm({ ...trainingForm, recurrenceUntil: value })} styles={styles} value={trainingForm.recurrenceUntil} /> : null}
          <View style={styles.row}><Text style={styles.fieldLabel}>Notify parents now</Text><Switch accessibilityLabel="Notify parents now" onValueChange={(value) => setTrainingForm({ ...trainingForm, notifyParents: value, parentVisible: value || trainingForm.requestTrainingAvailability })} value={trainingForm.notifyParents} /></View>
          <Text style={styles.meta}>When enabled, the first invitation is sent as soon as you save.</Text>
          <View style={styles.row}><Text style={styles.fieldLabel}>Ask parents to respond</Text><Switch accessibilityLabel="Ask parents to respond" onValueChange={(value) => setTrainingForm({ ...trainingForm, notifyParents: value || trainingForm.notifyParents, parentVisible: value || trainingForm.notifyParents, requestTrainingAvailability: value })} value={trainingForm.requestTrainingAvailability} /></View>
          {trainingForm.requestTrainingAvailability ? <View style={styles.stack}><Text style={styles.fieldLabel}>Send availability request</Text><Chips onChange={(value) => setTrainingForm({ ...trainingForm, trainingAvailabilitySendDaysBefore: value })} options={[0, 1, 2, 3, 7].map((value) => ({ label: value === 0 ? 'At the session start' : `${value} ${value === 1 ? 'day' : 'days'} before`, value }))} styles={styles} value={trainingForm.trainingAvailabilitySendDaysBefore} /><Text style={styles.meta}>This schedules the availability request. Automatic reminders for unanswered requests are controlled by the team admin in Settings.</Text></View> : null}
          {(trainingForm.notifyParents || trainingForm.requestTrainingAvailability) ? <Chips onChange={(value) => setTrainingForm({ ...trainingForm, parentAudience: value })} options={[{ label: 'Team parents', value: 'all_team_parents' }, { label: 'Selected Players', value: 'involved_players' }]} styles={styles} value={trainingForm.parentAudience} /> : null}
          {(trainingForm.notifyParents || trainingForm.requestTrainingAvailability) && trainingForm.parentAudience === 'involved_players' ? <View style={styles.stack}><Text style={styles.fieldLabel}>Choose Players</Text>{players.filter((player) => canPlayerJoinSession(player, 'training')).map((player) => { const selectedPlayer = trainingForm.involvedPlayerIds.includes(player.id); return <Button key={player.id} label={`${selectedPlayer ? 'Remove' : 'Add'} ${player.playerName}`} onPress={() => setTrainingForm({ ...trainingForm, involvedPlayerIds: selectedPlayer ? trainingForm.involvedPlayerIds.filter((id) => id !== player.id) : [...trainingForm.involvedPlayerIds, player.id] })} secondary styles={styles} /> })}</View> : null}
          <Button disabled={saving || stale} label={saving ? 'Saving...' : 'Save training session'} onPress={saveTraining} styles={styles} />
          <Button label="Cancel" onPress={() => setTrainingForm(null)} secondary styles={styles} />
        </View>
      ) : null}
      {trainingEvents.length && !trainingForm && !form ? <View style={styles.stack}><Text style={styles.profileSectionTitle}>Upcoming training</Text>{trainingEvents.slice(0, 8).map((event) => <TrainingSessionRow event={event} key={event.id} onOpen={() => onNavigate('calendar', { sourceId: event.sourceId || event.id, sourceType: 'calendar_event', occurrenceDate: event.occurrenceDate })} palette={palette} styles={styles} />)}</View> : null}
      <Text style={styles.cardTitle}>Assessment Sessions</Text>
      <Chips onChange={setFilter} options={[{ label: 'Upcoming', value: 'upcoming' }, { label: 'Completed', value: 'completed' }, { label: 'History', value: 'history' }, { label: 'All', value: 'all' }]} styles={styles} value={filter} />
      {policy.canCreate && !form && !trainingForm ? <Button label="Create assessment Session" onPress={() => { setDetail(null); setForm(coachSessionFormFromSession()) }} secondary styles={styles} /> : null}
      {form ? (
        <View style={styles.profileSection}>
          <Text style={styles.cardTitle}>{detail ? 'Edit Session' : 'Create Session'}</Text>
          <Chips onChange={(value) => setForm({ ...form, sessionType: value })} options={[{ label: 'Training', value: 'training' }, { label: 'Match', value: 'match' }]} styles={styles} value={form.sessionType} />
          <Field label="Title" onChangeText={(value) => setForm({ ...form, title: value })} styles={styles} value={form.title} />
          {form.sessionType === 'match' ? <Field label="Opponent" onChangeText={(value) => setForm({ ...form, opponent: value })} styles={styles} value={form.opponent} /> : null}
          <CoachDateTimeField label="Date" mode="date" onChange={(value) => setForm({ ...form, sessionDate: value })} outputFormat="iso" styles={styles} value={form.sessionDate} />
          <CoachDateTimeField label="Start time" mode="time" onChange={(value) => setForm({ ...form, startTime: value })} styles={styles} value={form.startTime} />
          <CoachDateTimeField label="End time" mode="time" onChange={(value) => setForm({ ...form, endTime: value })} styles={styles} value={form.endTime} />
          {form.sessionType === 'match' ? <CoachDateTimeField label="Arrival time" mode="time" onChange={(value) => setForm({ ...form, arrivalTime: value })} styles={styles} value={form.arrivalTime} /> : null}
          <LocationField locations={trainingLocations} onChange={(value) => setForm({ ...form, location: value })} styles={styles} value={form.location} />
          <Field label="Session notes" multiline onChangeText={(value) => setForm({ ...form, notes: value })} styles={styles} value={form.notes} />
          <Button disabled={saving || stale} label={saving ? 'Saving...' : 'Save Session'} onPress={save} styles={styles} />
          <Button label="Cancel" onPress={() => setForm(null)} secondary styles={styles} />
        </View>
      ) : null}
      {detail && !form ? (
        <View style={styles.profileSection}>
          <Text style={styles.cardTitle}>{detail.session.title}</Text>
          <Text style={styles.meta}>{formatUkDate(detail.session.sessionDate)} | {detail.session.startTime || 'Time not set'} | {detail.session.location || 'Location not set'} | {detail.session.status}</Text>
          <Text style={styles.body}>{detail.session.notes || 'No Session notes.'}</Text>
          <Text style={styles.cardTitle}>Session Players</Text>
          {detail.players.length ? detail.players.map((sessionPlayer) => <SessionPlayerNotes disabled={saving || !policy.canUpdatePlayerNotes} key={sessionPlayer.id} onSave={(notes) => saveNotes(sessionPlayer, notes)} sessionPlayer={sessionPlayer} styles={styles} />) : <Text style={styles.body}>No Players added yet.</Text>}
          {policy.canAddPlayers ? <><Text style={styles.cardTitle}>Add Players</Text>{players.filter((player) => canPlayerJoinSession(player, detail.session.sessionType) && !detail.players.some((row) => row.playerId === player.id)).map((player) => <Button disabled={saving} key={player.id} label={`Add ${player.playerName}`} onPress={() => addPlayer(player)} secondary styles={styles} />)}</> : null}
          {policy.canEdit ? <Button label="Edit Session" onPress={() => setForm(coachSessionFormFromSession(detail.session))} styles={styles} /> : null}
          {policy.canComplete ? <Button disabled={saving} label="Complete Session" onPress={complete} styles={styles} /> : null}
          <View style={styles.filterRow}><Button label="Open Players" onPress={() => onNavigate('players')} secondary styles={styles} /><Button label="Open Development" onPress={() => onNavigate('development')} secondary styles={styles} /></View>
          <Button label="Close" onPress={() => { sessionDetailSequence.current += 1; setDetail(null); setDetailStale(false) }} secondary styles={styles} />
          <Text style={styles.meta}>The authoritative model records inclusion and notes. It does not define separate present, absent, or late attendance states.</Text>
        </View>
      ) : null}
      {!loading && !stale && visible.length === 0 ? <Text style={styles.body}>No Sessions match this filter.</Text> : null}
      {visible.map((session) => <Pressable accessibilityRole="button" key={session.id} onPress={() => openSession(session)} style={styles.profileSection}><Text style={styles.cardTitle}>{session.title}</Text><Text style={styles.meta}>{formatUkDate(session.sessionDate)} | {session.startTime || 'Time not set'} | {session.sessionType} | {session.status}</Text></Pressable>)}
    </View>
  )
}

function SessionPlayerNotes({ disabled, onSave, sessionPlayer, styles }) {
  const [notes, setNotes] = useState(sessionPlayer.notes)
  return (
    <View style={styles.profileSection}>
      <Text style={styles.cardTitle}>{sessionPlayer.playerName}</Text>
      <Field label={`Notes for ${sessionPlayer.playerName}`} multiline onChangeText={setNotes} styles={styles} value={notes} />
      <Button disabled={disabled} label="Save Player notes" onPress={() => onSave(notes)} secondary styles={styles} />
    </View>
  )
}
