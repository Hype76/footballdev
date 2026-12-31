import { PostedText } from '../../mobile-core/src/PinnedEventNotes'
import { ClubFeatureWave } from '../../mobile-core/src/ClubFeatureWave.js'
import { openCoachResource } from '../../mobile-core/src/coachResourceOpenCore.js'
import { openCoachSavedResource } from './coachAccountOfflineService'
import { MobileSwitch as Switch } from '../../mobile-core/src/MobileSwitch.js'
import { formatFixtureDateTime } from '../../../src/lib/calendar-datetime-integrity.js'
import { getResourceDisplayTitle } from '../../../src/lib/resource-date-presentation.js'
import { formatUkDateTime } from '../../../src/lib/date-format.js'
import { getMatchDayDisplayParts } from '../../../src/lib/matchday-display.js'
import { getCoachInviteHistory } from '../../mobile-core/src/coachInviteHistoryData'
import { COACH_RESOURCE_CATEGORIES, groupCoachResources } from '../../mobile-core/src/coachResourceBrowseCore'
import { CoachTeamAssessments } from './TeamAssessmentWorkspace'
import { DevelopmentOfflineEditor } from './DevelopmentOfflineEditor'
import { CoachDevelopmentTemplateBuilder } from './CoachDevelopmentTemplateBuilder.js'
import { canBuildCoachDevelopmentTemplate } from '../../mobile-core/src/coachDevelopmentTemplateCore.js'
import { mergeUnfinishedDevelopmentDrafts } from '../../mobile-core/src/developmentOfflineCore'
import { subscribeDevelopmentSync, syncCoachDevelopmentDrafts } from './coachDevelopmentSync'
import { CoachMatchInviteTable } from './CoachMatchInviteTable'
import { useCoachMatchInvites } from './useCoachMatchInvites'
import { CoachNativeResourceUpload as CoachResourceUploadAction } from './CoachNativeResourceUpload'
import { InviteStatusBadge } from '../../mobile-core/src/InviteStatusBadge'
import { canRespondToCoachInviteOnBehalf, getCoachInviteAttendanceChoice, getCoachInviteAvailabilityTargets, projectCoachInviteReceipt } from '../../mobile-core/src/coachPhase31ECore'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { invalidateMobileResource, peekMobileResource, readMobileResource } from '../../mobile-core/src/mobileResourceCache'
import { hasCompleteCoachAvailabilitySnapshot, restoreCoachAvailabilitySnapshot } from '../../mobile-core/src/coachAvailabilityCache.js'
import { BrandLoader } from '../../mobile-core/src/BrandLoader'
import { MobileLoadingStatus } from '../../mobile-core/src/MobileHeaderActivity'
import { useMobileActivity, useMobileOffline } from '../../mobile-core/src/MobileActivityContext'
import { MobileFailureNotice } from '../../mobile-core/src/MobileFailureNotice'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { Alert, AppState, FlatList, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  createCoachExternalResource,
  createCoachFollowUpKey,
  createCoachMatchAvailabilityRequests,
  createCoachPoll,
  deleteCoachPoll,
  getCoachChatMessages,
  getCoachChatRooms,
  getCoachParentChatRooms,
  getCoachParentChatUnread,
  getCoachDevelopmentWorkspace,
  getCoachInvitesAndAvailability,
  getCoachMatchInvites,
  getCoachMessages,
  getCoachPolls,
  getCoachResourceAccessUrl,
  getCoachResources,
  markCoachChatRead,
  previewCoachInviteRemoval,
  previewCoachInviteResend,
  recordCoachInviteIntent,
  removeCoachInviteFromEvent,
  removeCoachResourceSharing,
  sendCoachChatMessage,
  setCoachResourceSharing,
  setCoachPollStatus,
  setCoachInviteAvailabilityOnBehalf,
  submitOwnTrainingCoachAttendance,
  subscribeToCoachChatRoom,
  submitCoachPollVote,
} from '../../mobile-core/src/coachPhase31EData'
import { getMobileChatMessagesFingerprint } from '../../mobile-core/src/mobileChatCore'
import {
  COACH_PHASE_31E_BACKEND_DELTAS,
  buildCoachAvailabilityTimeline,
  getCoachAvailabilityMatches,
  buildCoachChatRoomSections,
  canResendSelectedCoachInvites,
  canFollowUpSelectedCoachInvites,
  collapseCoachInvitesByPlayer,
  getCoachInviteDeliveryProgress,
  getCoachChatModalTopInset,
  getCoachPlayersWithoutAvailabilityRequest,
  getSelectedCoachInvites,
  getCoachPhase31EOfflinePolicy,
  getCoachChatRoomDisplay,
  getCoachResourceErrorMessage,
  hasUsableCoachPhase31ECache,
  isCoachMatchAvailabilityRequestCreationApplied,
  isCoachInviteParticipationRemoved,
  isSyntheticCoachTarget,
  summarizeCoachInvites,
  summarizeCoachPoll,
  toggleCoachInvitePlayerSelection,
} from '../../mobile-core/src/coachPhase31ECore'
import { getMobileRuntimeConfig } from '../../mobile-core/src/config'
import { getCoachPlayerList } from '../../mobile-core/src/coachPlayersData'
import { useConfirmedConnectionIssue, useConfirmedConnectionMessage } from '../../mobile-core/src/useConfirmedConnectionIssue'
import { createCoachOfflineResourceSaver, peekCoachOfflineResource, readCoachDevelopmentDrafts, readCoachOfflineResources, saveCoachOfflineResources } from './offline'
import { getCoachFriendlyError } from './coachFriendlyErrors'
import { useAttendanceOutbox, useAttendanceUiGuard } from '../../mobile-core/src/useAttendanceOutbox'
import { attendanceTargetKey, hasUnsettledAttendanceChoice, withCoachAttendanceResponse } from '../../mobile-core/src/attendanceOutboxCore'
import { AttendancePendingRows } from '../../mobile-core/src/AttendancePendingRows'
import { readCoachAttendanceCommands, updateCoachAttendanceCommands } from './offline'
import { expiryDurationToIso } from '../../../src/lib/expiry-duration.js'
import { formatParentProductDateTime } from '../../mobile-core/src/parentDateTimeCore'
import { withMobileAsyncTimeout } from '../../mobile-core/src/http'

function formatCoachChatDateTime(value) {
  return formatParentProductDateTime(value, {
    fallback: 'Date not available',
    year: 'numeric',
  })
}

const config = getMobileRuntimeConfig('coach')

const LOADERS = {
  development: getCoachDevelopmentWorkspace,
  resources: getCoachResources,
  chat: getCoachChatRooms,
  messages: getCoachMessages,
  polls: getCoachPolls,
  invites: getCoachInvitesAndAvailability,
}

const TITLES = {
  development: 'Development', resources: 'Resources', chat: 'Chat', messages: 'Messages', polls: 'Polls', invites: 'Invites and availability',
}

function phaseStyles(palette) {
  return StyleSheet.create({
    stack: { gap: 12 },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    featureHeading: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    featureCopy: { flex: 1, gap: 3, minWidth: 0 },
    featureIcon: { alignItems: 'center', backgroundColor: palette.selected, borderRadius: 12, height: 42, justifyContent: 'center', width: 42 },
    featureLink: { alignItems: 'center', backgroundColor: palette.selected, borderRadius: 22, flexDirection: 'row', gap: 8, justifyContent: 'flex-start' },
    chatRoomCard: { alignItems: 'center', backgroundColor: palette.surface, borderColor: palette.border, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 11, padding: 12 },
    chatRoomUnread: { backgroundColor: palette.selected, borderColor: palette.accentText },
    chatRoomUnreadDot: { backgroundColor: palette.accentText, borderRadius: 5, height: 10, position: 'absolute', right: -2, top: -2, width: 10 },
    inviteTile: { alignItems: 'center', backgroundColor: palette.surface, borderColor: palette.border, borderLeftWidth: 5, borderRadius: 16, borderWidth: 1, flexDirection: 'row', gap: 10, minHeight: 64, padding: 13 },
    inviteTileExpanded: { minHeight: 44, paddingHorizontal: 10, paddingVertical: 5 },
    inviteTileMeta: { alignItems: 'center', flexDirection: 'row', gap: 7 },
    inviteTileChip: { alignItems: 'center', backgroundColor: palette.selected, borderRadius: 16, flexDirection: 'row', gap: 5, paddingHorizontal: 8, paddingVertical: 4 },
    chatRoomContext: { color: palette.textMuted, fontSize: 12, lineHeight: 17 },
    chatRoomSection: { gap: 8, paddingTop: 4 },
    chatRoomSectionHeader: { alignItems: 'center', flexDirection: 'row', gap: 8 },
    chatRoomSectionCount: { backgroundColor: palette.selected, borderRadius: 12, color: palette.accentText, fontSize: 12, fontWeight: '800', marginLeft: 'auto', overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 3 },
    chatModal: { backgroundColor: palette.background, flex: 1 },
    chatModalHeader: { backgroundColor: palette.surfaceRaised, borderBottomColor: palette.border, borderBottomWidth: 1, gap: 12, paddingBottom: 14, paddingHorizontal: 14, paddingTop: 14 },
    chatMessageList: { flex: 1 },
    chatMessageListContent: { flexGrow: 1, gap: 8, justifyContent: 'flex-end', padding: 14 },
    chatComposer: { alignItems: 'flex-end', backgroundColor: palette.surface, borderTopColor: palette.border, borderTopWidth: 1, flexDirection: 'row', gap: 8, padding: 10 },
    chatComposerInput: { flex: 1, maxHeight: 110, minHeight: 48 },
    messageBubble: { alignSelf: 'flex-start', backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 16, borderWidth: 1, gap: 4, maxWidth: '88%', padding: 11 },
    messageBubbleOwn: { alignSelf: 'flex-end', backgroundColor: palette.selected, borderColor: palette.accentText },
    messageHeader: { alignItems: 'baseline', flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
    messageTime: { color: palette.textMuted, fontSize: 11, lineHeight: 16 },
    confirmationScreen: { flex: 1, justifyContent: 'center', padding: 20 },
    confirmationBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0, 0, 0, 0.72)' },
    confirmationCard: { backgroundColor: palette.surfaceRaised, borderColor: palette.danger, borderRadius: 18, borderWidth: 1, gap: 12, padding: 18 },
    confirmationError: { color: palette.danger, fontSize: 14, fontWeight: '800', lineHeight: 20 },
    confirmationActions: { flexDirection: 'row', gap: 10 },
    confirmationAction: { flex: 1 },
    developmentChoice: { alignItems: 'center', borderBottomColor: palette.border, borderBottomWidth: 1, flexDirection: 'row', gap: 12, minHeight: 58, paddingHorizontal: 4, paddingVertical: 8 },
    developmentEditor: { borderBottomColor: palette.border, borderBottomWidth: 1, gap: 8, paddingVertical: 12 },
    developmentHeader: { borderBottomColor: palette.border, borderBottomWidth: 1, gap: 6, paddingBottom: 12 },
    developmentChoiceCopy: { flex: 1, gap: 2, minWidth: 0 },
    developmentSelector: { alignItems: 'center', borderBottomColor: palette.border, borderBottomWidth: 1, flexDirection: 'row', gap: 12, minHeight: 64, paddingHorizontal: 4, paddingVertical: 10 },
    developmentSelectorCopy: { flex: 1, gap: 2, minWidth: 0 },
    panel: { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: 18, borderWidth: 1, gap: 8, padding: 14 },
    panelSelected: { borderColor: palette.accentText, borderWidth: 2 },
    title: { color: palette.textPrimary, fontSize: 26, fontWeight: '900' },
    heading: { color: palette.textPrimary, fontSize: 17, fontWeight: '900' },
    body: { color: palette.textSecondary, fontSize: 14, lineHeight: 20 },
    helper: { color: palette.textSecondary, fontSize: 12, lineHeight: 17 },
    availabilityRow: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between', minHeight: 36, paddingHorizontal: 8, paddingVertical: 5 },
    availabilityPlayer: { flex: 1, gap: 2 },
    availabilityPlayerName: { alignItems: 'center', flexDirection: 'row', gap: 7 },
    carpoolNeed: { color: palette.danger },
    carpoolOffer: { color: palette.accentText },
    availabilitySelected: { color: palette.accentText, fontSize: 11, fontWeight: '900', textTransform: 'uppercase' },
    availabilityStatus: { fontSize: 13, fontWeight: '900', textTransform: 'capitalize' },
    availabilityAvailable: { color: palette.success },
    availabilityUnavailable: { color: palette.danger },
    availabilityMaybe: { color: palette.warning },
    availabilityAwaiting: { color: palette.textMuted },
    availabilityDelivery: { color: palette.textMuted, fontSize: 11, lineHeight: 16, textAlign: 'right' },
    availabilityDeliveryActive: { color: palette.textSecondary },
    availabilityDeliveryItem: { color: palette.textMuted, fontSize: 10, fontWeight: '900' },
    availabilityDeliveryTicks: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, justifyContent: 'flex-end', marginTop: 2 },
    label: { color: palette.textPrimary, fontSize: 13, fontWeight: '800' },
    status: { color: palette.accentText, fontSize: 12, fontWeight: '900', textTransform: 'uppercase' },
    input: { backgroundColor: palette.background, borderColor: palette.border, borderRadius: 12, borderWidth: 1, color: palette.textPrimary, fontSize: 16, minHeight: 48, paddingHorizontal: 12, paddingVertical: 10 },
    inputMultiline: { minHeight: 96, textAlignVertical: 'top' },
    primary: { alignItems: 'center', backgroundColor: palette.accent, borderColor: palette.accentText, borderWidth: 1, borderRadius: 12, minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 10 },
    primaryText: { color: palette.accentForeground, fontSize: 14, fontWeight: '900' },
    secondary: { alignItems: 'center', backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderRadius: 12, borderWidth: 1, minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 10 },
    secondaryText: { color: palette.textPrimary, fontSize: 14, fontWeight: '800' },
    destructive: { alignItems: 'center', backgroundColor: palette.surfaceRaised, borderColor: palette.danger, borderRadius: 12, borderWidth: 1, minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 10 },
    destructiveText: { color: palette.danger, fontSize: 14, fontWeight: '900' },
    danger: { color: palette.danger, fontSize: 14, fontWeight: '800' },
    disabled: { opacity: 0.48 },
    divider: { backgroundColor: palette.border, height: 1 },
  })
}



function InviteDeliveryTicks({ invite, styles }) {
  const progress = getCoachInviteDeliveryProgress(invite)
  const label = `Sent ${progress.sent ? 'yes' : 'no'}, delivered ${progress.delivered ? 'yes' : 'no'}, seen ${progress.seen ? 'yes' : 'no'}`

  return <View accessibilityLabel={label} style={styles.availabilityDeliveryTicks}>
    {[
      ['Sent', progress.sent],
      ['Delivered', progress.delivered],
      ['Seen', progress.seen],
    ].map(([name, active]) => <Text key={name} style={[styles.availabilityDeliveryItem, active && styles.availabilityDeliveryActive]}>{active ? '✓' : '·'} {name}</Text>)}
  </View>
}

function InviteCarpoolIcon({ invite, styles }) {
  if (invite.kind !== 'match' || (!invite.transportNeedsLift && !invite.transportCanOfferLift)) return null
  const needsLift = invite.transportNeedsLift === true
  const label = needsLift
    ? 'Needs a lift'
    : 'Offering a lift'
  return <MaterialIcons accessibilityLabel={label} name="directions-car" size={20} style={needsLift ? styles.carpoolNeed : styles.carpoolOffer} />
}

function Button({ destructive = false, disabled = false, icon, label, onPress, secondary = false, styles, variantStyle }) {
  return (
    <Pressable accessibilityLabel={label} accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [destructive ? styles.destructive : secondary ? styles.secondary : styles.primary, icon && { flexDirection: 'row', gap: 8 }, variantStyle, disabled && styles.disabled, pressed && { opacity: 0.65 }]}>
      {icon ? <MaterialIcons name={icon} size={18} color={secondary ? styles.status.color : styles.primaryText.color} /> : null}
      <Text style={destructive ? styles.destructiveText : secondary ? styles.secondaryText : styles.primaryText}>{label}</Text>
    </Pressable>
  )
}

function Empty({ copy, styles }) {
  return <View style={styles.panel}><Text style={styles.body}>{copy}</Text></View>
}

function CoachResourcesHeader({ context, onNavigate, styles }) {
  return <View style={{ gap: 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: styles.divider.backgroundColor }}>
    <Pressable accessibilityRole="button" onPress={() => { Keyboard.dismiss(); onNavigate('more') }} style={{ minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' }}><Text style={styles.heading}>Back to More</Text></Pressable>
    <Text accessibilityRole="header" style={styles.title}>Resources</Text>
    <Text style={styles.body}>{context.teamName || context.clubName} | {context.roleLabel}</Text>
  </View>
}

function CoachOfflineCopyWarning({ message, onRetry, palette, styles }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
    <Text accessibilityLiveRegion="polite" style={[styles.body, { flex: 1 }]}>{message}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Retry saving offline copy" onPress={onRetry} style={{ minHeight: 44, minWidth: 64, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: palette.accentText, fontWeight: '700' }}>Retry</Text></Pressable>
  </View>
}

export function CoachPhase31EScreen({ chatNotificationTarget, domain, context, onChatNotificationTargetHandled, onNavigate, onCaptureScrollPosition, onRestoreScrollPosition, palette, reloadHome, user }) {
  const styles = useMemo(() => phaseStyles(palette), [palette])
  const dataScope = JSON.stringify([user.id, context.id, context.authorityId, context.authoritySource, context.clubId, context.teamId, context.role, domain])
  const [dataState, setDataState] = useState(() => ({
    scope: dataScope,
    value: domain === 'invites' ? restoreCoachAvailabilitySnapshot(peekCoachOfflineResource(user.id, context, 'phase31e:invites')) : null,
  }))
  const data = dataState.scope === dataScope ? dataState.value : null
  const setData = useCallback(value => setDataState(previous => ({
    scope: dataScope,
    value: typeof value === 'function' ? value(previous.scope === dataScope ? previous.value : null) : value,
  })), [dataScope])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(!data)
  const [notice, setNotice] = useState('')
  const [offlineWarning, setOfflineWarning] = useState({ scope: '', message: '' })
  const [stale, setStale] = useState(Boolean(data))
  const [savedAt, setSavedAt] = useState('')
  const [invitesRefreshing, setInvitesRefreshing] = useState(false)
  const activity = useMobileActivity(loading)
  useMobileOffline(stale)
  const dataRef = useRef(null)
  dataRef.current = data
  const focusedAvailabilityRef = useRef(false)
  const onAvailabilityFocus = useCallback(focused => { focusedAvailabilityRef.current = focused }, [])
  const confirmedStale = useConfirmedConnectionIssue(stale)
  const visibleError = useConfirmedConnectionMessage(error)
  const offlinePolicy = getCoachPhase31EOfflinePolicy(domain)

  const captureLoadScope = useAttendanceUiGuard(JSON.stringify([user.id, context.id, context.authorityId, context.authoritySource, context.clubId, context.teamId, context.role, domain]))
  const attendanceLoadGeneration = useRef(0)
  const inviteSaveRef = useRef(0)
  const deniedScopeRef = useRef('')
  const load = useCallback(async ({ silent = false, reuseFresh = false } = {}) => {
    const scopeCurrent = captureLoadScope()
    const generation = ++attendanceLoadGeneration.current
    const current = () => scopeCurrent() && generation === attendanceLoadGeneration.current
    const loader = LOADERS[domain]
    if (!loader) return
    const saveInvitesCache = domain === 'invites' ? createCoachOfflineResourceSaver(user, context, { requireExistingDocument: true }) : null
    const saveInviteSnapshot = (value) => {
      const saveId = ++inviteSaveRef.current
      const saveCurrent = () => scopeCurrent() && saveId === inviteSaveRef.current
      void saveInvitesCache(value).then(() => {
        if (saveCurrent()) setOfflineWarning({ scope: dataScope, message: '' })
      }).catch(error => {
        const reason = `${error?.code || ''} ${error?.message || ''}`.toLowerCase()
        const reference = /scope|boundary|profile|context/.test(reason) ? 'ACCESS'
          : /payload_too_large/.test(reason) ? 'CACHE'
            : /quota|disk.*full|database.*full|not enough.*storage/.test(reason) ? 'SPACE'
              : /crypto|key_store|key_readback|securestore|secure.store/.test(reason) ? 'SECURE' : 'DEVICE'
        const message = /recovery_required/.test(reason)
          ? 'Saved offline work needs recovery. Keep app data and contact support. Reference: RECOVERY.'
          : `Offline copy unavailable. Stay online and retry. Reference: ${reference}.`
        if (saveCurrent()) setOfflineWarning({ scope: dataScope, message })
      })
    }
    const memoryKey = `coach:phase31e:${domain}`
    const deniedAtStart = deniedScopeRef.current === dataScope
    // Freshness controls network reuse, not whether saved content stays visible.
    const fresh = reuseFresh && !deniedAtStart ? peekMobileResource(user, memoryKey) : undefined
    const recent = reuseFresh && !deniedAtStart && (domain !== 'invites' || !dataRef.current)
      ? peekMobileResource(user, memoryKey, { allowStale: true }) : undefined
    if (recent !== undefined) {
      setData(recent); setStale(user.isOfflineProfile || fresh === undefined || domain === 'invites'); setLoading(false); setError('')
      if (domain !== 'invites' && fresh !== undefined && !user.isOfflineProfile) return
    }
    if (!silent) {
      setLoading(recent === undefined && !dataRef.current)
      setError('')
      setNotice('')
    }
    let hasCachedValue = false
    let onlinePublished = false
    const hadVisibleData = Boolean(dataRef.current || recent !== undefined)
    const restoreSaved = (deniedAtStart ? Promise.resolve(null) : readCoachOfflineResources(user.id, context, [`phase31e:${domain}`])).catch(() => null).then(cached => {
      if (!current()) return
      const savedValue = cached?.resources?.[`phase31e:${domain}`]
      const cachedValue = domain === 'invites' ? restoreCoachAvailabilitySnapshot(savedValue) : savedValue
      hasCachedValue = offlinePolicy.cache && (domain === 'chat'
        ? Boolean(savedValue && Array.isArray(savedValue.staff) && Array.isArray(savedValue.parent))
        : hasUsableCoachPhase31ECache(domain, savedValue, cachedValue))
      if (hasCachedValue && !onlinePublished && !hadVisibleData) {
        // Restore Training even if the independent Match read finished first.
        setData(previous => previous ? { ...cachedValue, ...previous } : cachedValue)
        setSavedAt(cached.resourceMetadata?.[`phase31e:${domain}`]?.savedAt || cached.savedAt || '')
        setStale(true)
        setLoading(false)
        setError('')
      }
    })
    // Encrypted phone storage must not delay online requests.
    if (user.isOfflineProfile) await restoreSaved
    else await Promise.resolve()
    if (!current()) return false
    if (user.isOfflineProfile) {
      setStale(true); setLoading(false)
      if (!hasCachedValue && !hadVisibleData) setError('This section has not been saved on this phone yet. Connect to load it; Coach saves information automatically.')
      return
    }
    if (domain === 'invites') setInvitesRefreshing(true)
    const cacheWarning = 'Loaded, but this section could not be saved on this device. Stay online and try again later.'
    let acceptingMatches = true
    let liveInviteRowsPublished = false
    try {
      const next = await readMobileResource(user, memoryKey, () => withMobileAsyncTimeout(async () => {
        const loaded = await loader(user, domain === 'development' ? {
          onWorkspaceReady(workspace) {
            if (!current() || deniedAtStart) return
            onlinePublished = true
            const readyWorkspace = { ...workspace, records: dataRef.current?.records || workspace.records }
            setData(readyWorkspace)
            setStale(false)
            setLoading(false)
            setError('')
            // Keep the form and draft reachable after a restart even when history never returns.
            void saveCoachOfflineResources(user.id, context, { [`phase31e:${domain}`]: {
              ...readyWorkspace, historyLoading: false, historyError: 'Connect to refresh recent records.',
            } }).catch(() => {
              if (current()) setNotice('The assessment opened, but its form could not be saved for offline use. Stay online and retry.')
            })
          },
        } : domain === 'invites' ? {
          onAvailabilityReady(snapshot) {
            if (!current() || !acceptingMatches || deniedAtStart) return
            onlinePublished = true
            liveInviteRowsPublished = true
            setData(previous => ({ ...previous, ...snapshot, availabilityCacheVersion: 1 }))
            setStale(false)
            setLoading(false)
            setError('')
            // These sources are complete. Save them before optional player and
            // offline-command enrichment can time out or the app is backgrounded.
            saveInviteSnapshot({ 'phase31e:invites': {
              ...snapshot, ...(dataRef.current?.players ? { players: dataRef.current.players } : {}), availabilityCacheVersion: 1,
            } })
          },
          onMatchReady(snapshot) {
            if (!current() || !acceptingMatches || deniedAtStart) return
            setData(previous => ({ ...previous, ...snapshot, matchAvailabilityVerified: true }))
            setLoading(false)
            setError('')
          },
        } : domain === 'chat' ? {
          onStaffRoomsReady(staff) {
            if (!current() || !acceptingMatches || deniedAtStart || hadVisibleData || hasCachedValue) return
            onlinePublished = true
            setData({ staff, parent: [], parentLoading: true })
            setStale(false)
            setLoading(false)
            setError('')
          },
        } : undefined)
        return domain === 'development' && loaded.historyError && current()
          ? { ...loaded, records: dataRef.current?.records || loaded.records } : loaded
      }, domain === 'invites' ? { timeoutMs: 30000 } : {}), { force: domain === 'invites' || !reuseFresh })
      if (!current()) return false
      deniedScopeRef.current = ''
      onlinePublished = true
      setData(next)
      setStale(false)
      setError('')
      try {
        const offlineValue = next
        if (domain === 'invites') saveInviteSnapshot({ [`phase31e:${domain}`]: offlineValue })
        else void saveCoachOfflineResources(user.id, context, { [`phase31e:${domain}`]: offlineValue }).then(() => {
          if (current()) setNotice(value => value === cacheWarning ? '' : value)
        }).catch(() => {
          if (current()) setNotice(cacheWarning)
        })
      } catch {
        if (current()) setNotice('Loaded, but this section could not be saved on this device. Stay online and try again later.')
      }
      return current()
    } catch (loadError) {
      if (!current()) return false
      if (loadError?.code === '42501' || loadError?.status === 403 || loadError?.statusCode === 403) {
        deniedScopeRef.current = dataScope
        onlinePublished = true
        invalidateMobileResource(user, memoryKey)
        const revoked = domain === 'chat' ? { 'phase31e:chat-closed': null } : {}
        void saveCoachOfflineResources(user.id, context, { [`phase31e:${domain}`]: null, ...revoked }).catch(() => {})
        setData(null)
        setStale(true)
        setError(getCoachFriendlyError(loadError, 'Your access to this section could not be confirmed.'))
        return false
      }
      if (domain === 'development' && dataRef.current?.historyLoading) {
        setData(previous => ({ ...previous, historyLoading: false, historyError: 'Recent records could not be refreshed. Your assessment drafts are still available.' }))
      }
      if (domain === 'chat') setData(previous => previous?.parentLoading ? { ...previous, parentLoading: false } : previous)
      if (onlinePublished || dataRef.current || recent !== undefined || hasCachedValue) {
        setStale(!liveInviteRowsPublished)
      }
      if (!silent && !onlinePublished && !hasCachedValue && recent === undefined && !dataRef.current) setError(getCoachFriendlyError(loadError, `${TITLES[domain]} could not be loaded.`))
      return false
    } finally {
      acceptingMatches = false
      if (current() && domain === 'invites') setInvitesRefreshing(false)
      if (current() && !silent) setLoading(false)
    }
  }, [captureLoadScope, context, dataScope, domain, offlinePolicy.cache, setData, user])

  useEffect(() => { void load({ reuseFresh: true }) }, [load])

  useEffect(() => {
    if (domain !== 'invites') return undefined
    // The open fixture already refreshes itself. Avoid rereading the entire
    // domain and restarting its focused read on every background tick.
    const refreshInvites = () => { if (AppState.currentState === 'active' && !focusedAvailabilityRef.current) void load({ silent: true }) }
    const interval = setInterval(refreshInvites, 30000)
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') refreshInvites()
    })
    return () => { clearInterval(interval); subscription.remove() }
  }, [domain, load])

  useEffect(() => {
    if (domain !== 'polls') return undefined
    const refreshResults = () => { if (AppState.currentState === 'active') void load({ silent: true }) }
    const interval = setInterval(refreshResults, 15000)
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') refreshResults()
    })
    return () => {
      clearInterval(interval)
      subscription.remove()
    }
  }, [domain, load])

  const common = { context, palette, chatNotificationTarget, data, load, notice, onAvailabilityFocus, onChatNotificationTargetHandled, onNavigate, onCaptureScrollPosition, onRestoreScrollPosition, placeholderColor: palette.textSecondary, reloadHome, setNotice, stale, styles, user }
  return (
    <View style={styles.stack}>
      {domain === 'resources' ? <>
        <CoachResourcesHeader context={context} onNavigate={onNavigate} styles={styles} />
        {confirmedStale && !activity ? <Text accessibilityLabel="Offline stale data" style={styles.status}>Offline and read-only</Text> : null}
        {notice ? <MobileFailureNotice message={/could not|failed|unavailable|too long/i.test(notice) ? notice : ''} scopeKey={dataScope} onRetry={() => load({ silent: true })} /> : null}
      </> : !['chat', 'invites'].includes(domain) ? <View style={domain === 'development' ? styles.developmentHeader : styles.panel}>
        <Text accessibilityRole="header" style={styles.title}>{TITLES[domain]}</Text>
        <Text style={styles.body}>{context.teamName || context.clubName} | {context.roleLabel}</Text>
        {confirmedStale && !activity ? <Text accessibilityLabel="Offline stale data" style={styles.status}>{domain === 'development' ? 'Saved information. Private drafts work offline.' : 'Offline and read-only'}</Text> : null}
        {notice ? <MobileFailureNotice message={/could not|failed|unavailable|too long/i.test(notice) ? notice : ''} scopeKey={dataScope} onRetry={() => load({ silent: true })} /> : null}
      </View> : <>
        {domain === 'invites' && data ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
          <View style={{ flex: 1 }} />
          <Pressable accessibilityRole="button" accessibilityLabel="Refresh invitations" disabled={invitesRefreshing} onPress={() => void load({ silent: true })} style={{ minHeight: 44, minWidth: 72, alignItems: 'center', justifyContent: 'center', opacity: invitesRefreshing ? 0.5 : 1 }}><Text style={{ color: palette.accentText, fontWeight: '700' }}>Refresh</Text></Pressable>
        </View> : confirmedStale && !activity ? <Text accessibilityLabel="Offline stale data" style={styles.status}>{domain === 'invites' ? 'Showing saved invitations. Reconnect to refresh.' : 'Offline and read-only'}</Text> : null}
        {domain === 'invites' && offlineWarning.scope === dataScope && offlineWarning.message ? <CoachOfflineCopyWarning message={offlineWarning.message} onRetry={() => void load({ silent: true })} palette={palette} styles={styles} /> : null}
        {/could not|failed|unavailable|too long/i.test(notice) ? domain === 'invites'
          ? <Text accessibilityLiveRegion="polite" style={styles.danger}>{notice}</Text>
          : <MobileFailureNotice message={notice} scopeKey={dataScope} onRetry={() => load({ silent: true })} /> : null}
      </>}
      {confirmedStale && data && savedAt ? <Text style={styles.status}>Last saved {formatUkDateTime(savedAt)}</Text> : null}
      {loading ? <MobileLoadingStatus message={`Loading ${TITLES[domain]}`} /> : null}
      {!activity && !loading && error && !visibleError ? <MobileLoadingStatus message="Checking for the latest information" /> : null}
      {activity && domain !== 'invites' ? <MobileFailureNotice message={error} scopeKey={dataScope} onRetry={load} /> : !activity && visibleError ? <View style={domain === 'invites' ? styles.stack : styles.panel}><Text accessibilityLiveRegion="assertive" style={styles.danger}>{visibleError}</Text><Button label="Try again" onPress={load} styles={styles} /></View> : null}
      {data && !error && domain === 'development' ? <CoachTeamAssessments key={JSON.stringify([dataScope, user.roleRank, user.status, user.hasActivePlanAccess])} {...common} setData={setData}>
        {team => <DevelopmentDomain {...common} setData={setData} team={team} />}
      </CoachTeamAssessments> : null}
      {data && !error && domain === 'resources' ? <ResourcesDomain {...common} /> : null}
      {data && !error && domain === 'chat' ? <ChatDomain key={dataScope} {...common} /> : null}
      {data && !error && domain === 'messages' ? <MessagesDomain {...common} /> : null}
      {data && !error && domain === 'polls' ? <PollsDomain {...common} /> : null}
      {data && !error && domain === 'invites' ? <InvitesDomain {...common} /> : null}
    </View>
  )
}

function DevelopmentDomain({ context, data, load, setData, setNotice, stale, styles, user, team }) {
  const [selection, setSelection] = useState({ scope: '', playerId: '', formId: '' })
  const [playerPickerOpen, setPlayerPickerOpen] = useState(false)
  const [formPickerOpen, setFormPickerOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [templateBuilderOpen, setTemplateBuilderOpen] = useState(false)
  const [queued, setQueued] = useState({})
  const [closedEditor, setClosedEditor] = useState('')
  const [retryingCancellation, setRetryingCancellation] = useState('')
  const lifetime = useRef(null)
  const scope = JSON.stringify([user.id, context.id, context.authorityId, context.authoritySource,
    context.clubId, context.teamId, context.role, user.roleRank, user.status, user.hasActivePlanAccess])
  const renderToken = useMemo(() => ({ scope }), [scope])
  useLayoutEffect(() => {
    const token = { active: true, renderToken, scope: renderToken.scope }
    setRetryingCancellation('')
    lifetime.current = token
    return () => { token.active = false }
  }, [renderToken])
  useLayoutEffect(() => {
    if (lifetime.current?.scope === scope) Object.assign(lifetime.current, { load, setNotice, closedEditor, queued })
  }, [scope, load, setNotice, closedEditor, queued])
  useEffect(() => {
    const token = lifetime.current
    if (token.selectionTouched || token.restoredDraft || (token.restoreStarted && token.restoreDrafts === data.drafts)) return
    token.restoreStarted = true
    token.restoreDrafts = data.drafts
    const generation = token.restoreGeneration = (token.restoreGeneration || 0) + 1
    const current = () => token === lifetime.current && token.active && !token.selectionTouched
      && token.restoreGeneration === generation
    void readCoachDevelopmentDrafts(user.id, context).then(local => {
      if (!current()) return
      const drafts = mergeUnfinishedDevelopmentDrafts(data.drafts || [], Object.values(local || {}))
        .filter(draft => data.players?.some(player => player.id === draft.playerId)
          && data.forms?.some(form => form.id === draft.formId))
        .sort((left, right) => (Date.parse(right.savedAt || right.lastSavedAt) || 0)
          - (Date.parse(left.savedAt || left.lastSavedAt) || 0))
      const draft = drafts[0]
      token.restoredDraft = Boolean(draft)
      setSelection({ scope, playerId: draft?.playerId || '', formId: draft?.formId || '' })
    }).catch(() => {
      if (current()) token.setNotice('Saved drafts could not be checked. Select a Player and form to open saved work safely.')
    })
  }, [scope, user.id, context, data.drafts, data.players, data.forms])
  useEffect(() => {
    const token = lifetime.current
    return subscribeDevelopmentSync(event => {
      if (token !== lifetime.current || !token.active || !['finalised', 'finalisation_failed', 'discarded', 'discard_failed', 'sync_failed'].includes(event?.kind)
        || event.userId !== user.id || event.contextId !== context.id) return
      if (event.kind === 'sync_failed') {
        setQueued(previous => Object.fromEntries(Object.entries(previous).map(([key, entry]) =>
          key.startsWith(`${scope}:`) && entry.kind === 'discard' && entry.state !== 'complete'
            ? [key, { ...entry, state: 'failed', copy: event.copy }] : [key, entry])))
        return
      }
      if (['finalisation_failed', 'discard_failed'].includes(event.kind)) {
        const key = `${scope}:${event.key}`
        setQueued(previous => previous[key]?.draftId && previous[key].draftId !== event.draftId ? previous
          : ({ ...previous, [key]: { ...previous[key], draftId: event.draftId, state: 'failed', copy: event.copy } }))
        token.setNotice('')
        return
      }
      const copy = event.kind === 'discarded' ? 'Assessment cancelled.' : event.shared === false ? 'Private development record finalised.' : 'Development record finalised and shared.'
      const key = `${scope}:${event.key}`
      if (token.queued[key]?.state === 'complete' && token.queued[key].draftId === event.draftId) return
      if (token.queued[key]?.draftId && token.queued[key].draftId !== event.draftId) return
      setQueued(previous => ({ ...previous, [key]: { ...previous[key], draftId: event.draftId, kind: event.kind === 'discarded' ? 'discarded' : previous[key]?.kind, state: 'complete', copy } }))
      setSelection(previous => previous.scope === scope && JSON.stringify([previous.playerId, previous.formId]) === event.key
        ? { scope, playerId: '', formId: '' } : previous)
      setClosedEditor(previous => previous === key ? '' : previous)
      token.setNotice(copy)
      void token.load({ silent: true })
    })
  }, [scope, user.id, context.id])
  const playerId = selection.scope === scope ? selection.playerId : ''
  const formId = selection.scope === scope ? selection.formId : ''
  const player = data.players?.find((item) => item.id === playerId)
  const activePlayerId = player?.id || ''
  const form = data.forms?.find((item) => item.id === formId)
  const activeFormId = form?.id || ''
  const records = data.records?.filter((record) => !activePlayerId || record.playerId === activePlayerId) || []
  const selectedKey = JSON.stringify([activePlayerId, activeFormId])
  const selectedQueued = queued[`${scope}:${selectedKey}`]
  const editorClosed = closedEditor === `${scope}:${selectedKey}`
  const callbackToken = renderToken
  const onQueued = result => {
    if (callbackToken !== lifetime.current?.renderToken || !lifetime.current.active || callbackToken.scope !== scope) return
    if (result.kind === 'draft') {
      setNotice('Private draft saved on this phone. Syncing in the background.')
      return
    }
    const key = `${scope}:${JSON.stringify([result.playerId, result.formId])}`
    const copy = result.kind === 'discarded' ? 'Assessment cancelled.' : result.kind === 'discard' ? result.error || 'Assessment cleared on this phone. Cancellation will sync when connected.' : result.shared === false ? 'Saved on this phone. Finishing in the background.' : 'Saved on this phone. Sharing in the background.'
    setQueued(previous => previous[key]?.draftId === result.draftId && previous[key]?.state === 'complete' ? previous
      : ({ ...previous, [key]: { ...result, state: result.kind === 'discarded' ? 'complete' : result.kind === 'discard' && result.error ? 'failed' : 'pending', copy } }))
    setClosedEditor(key)
    Keyboard.dismiss()
    setNotice('')
  }

  const retryCancellation = async () => {
    const token = lifetime.current
    const key = `${scope}:${selectedKey}`
    if (token.retryingCancellation || selectedQueued?.kind !== 'discard') return
    token.retryingCancellation = true
    setRetryingCancellation(key)
    const current = () => token === lifetime.current && token.active && token.scope === scope
    const updatePending = change => setQueued(previous => previous[key]?.draftId !== selectedQueued.draftId
      || previous[key]?.state === 'complete' ? previous : { ...previous, [key]: change(previous[key]) })
    try {
      await syncCoachDevelopmentDrafts(user, context, current)
      const saved = (await readCoachDevelopmentDrafts(user.id, context))[selectedKey]
      if (!current()) return
      if (token.queued[key]?.draftId !== selectedQueued.draftId || token.queued[key]?.state === 'complete') return
      if (!saved || saved.id !== selectedQueued.draftId) {
        updatePending(entry => ({ ...entry, kind: 'discarded', state: 'complete', copy: 'Assessment cancelled.' }))
        setClosedEditor(previous => previous === key ? '' : previous)
        void token.load({ silent: true })
      } else {
        updatePending(entry => ({ ...entry, state: 'failed', copy: saved.error || 'Cancellation is kept on this phone. Retry when connected.' }))
      }
    } catch {
      if (current()) updatePending(entry => ({ ...entry, state: 'failed', copy: 'Cancellation is kept on this phone. Saved work could not be checked. Retry when connected.' }))
    } finally {
      token.retryingCancellation = false
      if (current()) setRetryingCancellation('')
    }
  }

  const selectPlayer = (nextPlayer) => {
    if (!nextPlayer?.id) return
    team?.selected?.(nextPlayer, form)
    lifetime.current.selectionTouched = true
    setSelection(previous => ({ scope, playerId: nextPlayer.id, formId: previous.scope === scope ? previous.formId : '' }))
    setPlayerPickerOpen(false)
    setHistoryOpen(false)
  }
  const selectDevelopmentForm = (nextForm) => {
    if (!nextForm?.id) return
    team?.selected?.(player, nextForm)
    lifetime.current.selectionTouched = true
    setSelection(previous => ({ scope, playerId: previous.scope === scope ? previous.playerId : '', formId: nextForm.id }))
    setFormPickerOpen(false)
    if (nextForm.id !== activeFormId) setNotice(`${nextForm.name} selected.`)
  }

  const templateSaved = saved => {
    if (callbackToken !== lifetime.current?.renderToken || !lifetime.current.active || callbackToken.scope !== scope) return
    setData?.(previous => previous ? { ...previous, forms: [...(previous.forms || []).filter(form => form.id !== saved.id), saved] } : previous)
    void load({ silent: true })
  }
  if (team?.editor) return team.editor
  if (templateBuilderOpen && canBuildCoachDevelopmentTemplate(user)) return <CoachDevelopmentTemplateBuilder key={scope} context={context} onBack={() => { setTemplateBuilderOpen(false); void load({ silent: true }) }} onSaved={templateSaved} onUse={saved => { setSelection(previous => ({ scope, playerId: previous.scope === scope ? previous.playerId : '', formId: saved.id })); setNotice(saved.saveWarning || (saved.auditPending ? 'Template saved. Activity confirmation could not be completed yet.' : '')); setTemplateBuilderOpen(false); void load({ silent: true }) }} stale={stale} styles={styles} user={user} />
  const templateBuilderAction = canBuildCoachDevelopmentTemplate(user) ? <Pressable accessibilityRole="button" accessibilityLabel="Build a new assessment template" onPress={() => { setTemplateBuilderOpen(true); Keyboard.dismiss() }} style={styles.developmentSelector}><MaterialIcons color={styles.status.color} name="post-add" size={27} /><View style={styles.developmentSelectorCopy}><Text style={styles.heading}>Build a new assessment template</Text><Text style={styles.helper}>Create a form for player development</Text></View><MaterialIcons color={styles.status.color} name="chevron-right" size={27} /></Pressable> : null
  if (!data.players?.length || !data.forms?.length) return <View style={styles.stack}>{team?.list}{templateBuilderAction}<Empty copy="No active Player and dynamic Development form combination is available in this Team." styles={styles} /></View>
  return (
    <View style={styles.stack}>
      <View style={styles.stack}>
        <Pressable accessibilityLabel="Choose Development Player" accessibilityRole="button" accessibilityState={{ expanded: playerPickerOpen }} aria-expanded={playerPickerOpen} onPress={() => { setPlayerPickerOpen((current) => !current); setFormPickerOpen(false) }} style={styles.developmentSelector}>
          <MaterialIcons color={styles.status.color} name="person" size={27} /><View style={styles.developmentSelectorCopy}><Text style={styles.label}>Player</Text><Text numberOfLines={1} style={styles.heading}>{player?.playerName || 'Select'}</Text></View><MaterialIcons color={styles.status.color} name={playerPickerOpen ? 'expand-less' : 'expand-more'} size={27} />
        </Pressable>
        {playerPickerOpen ? <View>{data.players.map((item) => {
          const selected = item.id === activePlayerId
          return <Pressable accessibilityLabel={`${item.playerName}. ${selected ? 'Selected Player' : 'Choose this Player'}`} accessibilityRole="radio" accessibilityState={{ selected }} key={item.id} onPress={() => selectPlayer(item)} style={styles.developmentChoice}><View style={styles.developmentChoiceCopy}><Text style={styles.label}>{item.playerName}</Text><Text style={styles.helper}>{selected ? 'Selected Player' : 'Choose Player'}</Text></View><MaterialIcons color={styles.status.color} name={selected ? 'check-circle' : 'chevron-right'} size={22} /></Pressable>
        })}</View> : null}
        <Pressable accessibilityLabel="Choose Development form" accessibilityRole="button" accessibilityState={{ expanded: formPickerOpen }} aria-expanded={formPickerOpen} onPress={() => { if (!formPickerOpen) team?.refreshForms?.(); setFormPickerOpen((current) => !current); setPlayerPickerOpen(false) }} style={styles.developmentSelector}>
          <MaterialIcons color={styles.status.color} name="description" size={27} /><View style={styles.developmentSelectorCopy}><Text style={styles.label}>Form</Text><Text numberOfLines={1} style={styles.heading}>{form?.name || 'Select'}</Text></View><MaterialIcons color={styles.status.color} name={formPickerOpen ? 'expand-less' : 'expand-more'} size={27} />
        </Pressable>
        {formPickerOpen ? <View>{data.forms.map((item) => {
          const selected = item.id === activeFormId
          return <Pressable accessibilityLabel={`${item.name}. ${selected ? 'Selected form' : 'Choose this form'}`} accessibilityRole="radio" accessibilityState={{ selected }} key={item.id} onPress={() => selectDevelopmentForm(item)} style={styles.developmentChoice}><View style={styles.developmentChoiceCopy}><Text style={styles.label}>{item.name}</Text><Text style={styles.helper}>{team?.hasShared?.(player, item) ? 'Shared answers available' : selected ? 'Selected form' : `${item.fields.length} fields`}</Text></View><MaterialIcons color={styles.status.color} name={selected ? 'check-circle' : 'chevron-right'} size={22} /></Pressable>
        })}</View> : null}
      </View>
      <View style={styles.stack}>
        <Pressable accessibilityLabel={historyOpen ? 'Hide recent forms' : 'Show recent forms'} accessibilityRole="button" accessibilityState={{ expanded: historyOpen }} aria-expanded={historyOpen} onPress={() => setHistoryOpen((current) => !current)} style={styles.developmentSelector}><MaterialIcons color={styles.status.color} name="history" size={27} /><View style={styles.developmentSelectorCopy}><Text style={styles.heading}>Recent forms</Text><Text style={styles.helper}>{records.length} saved record{records.length === 1 ? '' : 's'}{player ? ` for ${player.playerName}` : ''}</Text></View><MaterialIcons color={styles.status.color} name={historyOpen ? 'expand-less' : 'chevron-right'} size={27} /></Pressable>
        {historyOpen && data.historyLoading ? <Text accessibilityLiveRegion="polite" style={styles.body}>Checking recent records...</Text> : null}
        {historyOpen && data.historyError ? <View style={styles.stack}><Text accessibilityLiveRegion="polite" style={styles.body}>{data.historyError}</Text><Button label="Retry recent records" onPress={() => void load({ silent: true })} secondary styles={styles} /></View> : null}
        {historyOpen ? (records.length ? records.slice(0, 10).map((record) => <Text key={record.id} style={styles.body}>{record.date || 'No date'} | {record.status} | {record.formName || 'Development record'} | {record.averageScore ?? 'No score'}</Text>) : !data.historyLoading && !data.historyError ? <Text style={styles.body}>No Development history for this Player.</Text> : null) : null}
      </View>
      {team?.list}
      {team?.templateAction(form)}
      {templateBuilderAction}
      {!player || !form ? <Text style={styles.body}>Select a Player and form to start Development.</Text> : editorClosed ? <View style={styles.stack}>
        <Text accessibilityLiveRegion="polite" style={styles.body}>{selectedQueued?.copy || 'Your saved assessment is kept on this phone.'}</Text>
        {selectedQueued?.kind === 'discard' && selectedQueued.state === 'pending'
          ? <Text accessibilityLiveRegion="polite" style={styles.helper}>You can leave this screen. Cancellation will finish in the background.</Text>
          : <Button disabled={retryingCancellation === `${scope}:${selectedKey}`} label={selectedQueued?.state === 'complete' ? 'Start another assessment' : selectedQueued?.kind === 'discard' ? retryingCancellation === `${scope}:${selectedKey}` ? 'Checking cancellation...' : 'Retry cancellation' : 'Open saved assessment'} onPress={() => { if (selectedQueued?.kind === 'discard' && selectedQueued.state !== 'complete') void retryCancellation(); else setClosedEditor('') }} secondary styles={styles} />}
      </View> : team?.openOwner(player, form) || <DevelopmentOfflineEditor key={`${user.id}:${context.id}:${activePlayerId}:${activeFormId}`} team={team} context={context} form={form} player={player} serverDraft={data.drafts?.find(item => item.playerId === activePlayerId && item.formId === activeFormId && !(selectedQueued?.state === 'complete' && ['discard', 'discarded'].includes(selectedQueued.kind) && item.id === selectedQueued.draftId))} stale={stale} styles={{ ...styles, panel: styles.developmentEditor }} user={user} onQueued={onQueued} />}
    </View>
  )
}

function ResourcesDomain({ context, data, load, setNotice, stale, styles, user }) {
  const [search, setSearch] = useState('')
  const [expandedCategories, setExpandedCategories] = useState({})
  const [playerSearch, setPlayerSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [category, setCategory] = useState('general')
  const [busy, setBusy] = useState('')
  const [resourceNotice, setResourceNotice] = useState('')
  const [parentVisible, setParentVisible] = useState(true)
  const [players, setPlayers] = useState([])
  const [playersLoading, setPlayersLoading] = useState(false)
  const [playerLoadAttempt, setPlayerLoadAttempt] = useState(0)
  const [playerLoadError, setPlayerLoadError] = useState('')
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const mutationInFlight = useRef(false)
  const openGeneration = useRef(0)
  const openingResource = useRef(false)
  const mounted = useRef(false)
  const scope = `${user?.id}:${user?.clubId}:${user?.activeTeamId}:${user?.role}:${user?.roleRank}:${user?.status}:${user?.accountStatus}:${user?.hasActivePlanAccess}:${user?.planKey}:${stale}`
  const scopeRef = useRef(scope)
  scopeRef.current = scope
  useEffect(() => {
    mounted.current = true
    openGeneration.current += 1
    if (openingResource.current) { openingResource.current = false; mutationInFlight.current = false; setBusy('') }
    return () => { mounted.current = false; openGeneration.current += 1; Keyboard.dismiss() }
  }, [scope])
  const groups = useMemo(() => groupCoachResources(data, search), [data, search])
  const selected = data.find((resource) => resource.id === selectedId)
  const links = selected?.links || []
  const canManage = !stale && Number(user.roleRank || 0) >= 50
  const visiblePlayers = players.filter(player => player.playerName.toLowerCase().includes(playerSearch.trim().toLowerCase()))
  useEffect(() => {
    if (!selectedId) return undefined
    let active = true
    setPlayers([])
    setPlayersLoading(true)
    setPlayerLoadError('')
    getCoachPlayerList(user)
      .then(rows => { if (active) setPlayers(rows) })
      .catch(error => { if (active) setPlayerLoadError(getCoachFriendlyError(error)) })
      .finally(() => { if (active) setPlayersLoading(false) })
    return () => { active = false }
  }, [selectedId, user, playerLoadAttempt])
  const report = (message) => { setResourceNotice(message); setNotice(message) }
  const mutate = async (label, action, success) => {
    if (mutationInFlight.current || !canManage) return
    mutationInFlight.current = true
    setBusy(label)
    setResourceNotice('')
    try {
      await action()
      await load({ silent: true })
      report(success)
    } catch (error) { report(getCoachResourceErrorMessage(error)) }
    finally { mutationInFlight.current = false; setBusy('') }
  }
  const open = async (resource) => {
    Keyboard.dismiss()
    if (mutationInFlight.current) return
    mutationInFlight.current = true
    openingResource.current = true
    setBusy(`open:${resource.id}`)
    const generation = openGeneration.current
    const current = () => mounted.current && openGeneration.current === generation && scopeRef.current === scope
    try {
      const opened = await openCoachResource({ user, context, resource, openSaved: openCoachSavedResource,
        getAccessUrl: getCoachResourceAccessUrl, linking: Linking, isCurrent: current })
      if (opened && current()) report('Resource opened.')
    } catch (error) { if (current()) report(getCoachResourceErrorMessage(error)) }
    finally { if (current()) { openingResource.current = false; mutationInFlight.current = false; setBusy('') } }
  }
  const create = () => mutate('Creating resource...', async () => {
    await createCoachExternalResource(user, { title, externalUrl: url, category })
    setCreateOpen(false)
    setTitle('')
    setUrl('')
    setExpandedCategories(current => ({ ...current, [category]: true }))
  }, 'External Resource created.')
  const shareWithTeam = () => mutate('Sharing resource...', () => setCoachResourceSharing(user, selected, [{ linkedId: user.activeTeamId, linkedType: 'team', teamId: user.activeTeamId }], 'Shared from Football Player Coach'), 'Resource shared with the active Team.')
  const removeSharing = linkId => mutate('Removing assignment...', () => removeCoachResourceSharing(user, selected, linkId), 'Resource assignment removed.')
  const togglePlayerSharing = (player) => {
    const existingLink = links.find(link => link.linkedType === 'player' && link.linkedId === player.id)
    return mutate('Updating player access...', () => existingLink
      ? removeCoachResourceSharing(user, selected, existingLink.id)
      : setCoachResourceSharing(user, selected, [{ linkedId: player.id, linkedType: 'player', parentVisible, teamId: user.activeTeamId }], 'Shared from Football Player Coach'), `Resource ${existingLink ? 'removed from' : 'assigned to'} ${player.playerName}.`)
  }
  const assignedPlayerIds = new Set(links.filter(link => link.linkedType === 'player').map(link => link.linkedId))
  const unassignedPlayers = players.filter(player => !assignedPlayerIds.has(player.id))
  const assignAllPlayers = () => mutate('Assigning Players...', () => setCoachResourceSharing(user, selected, unassignedPlayers.map(player => ({ linkedId: player.id, linkedType: 'player', parentVisible, teamId: user.activeTeamId })), 'Shared from Football Player Coach'), `Resource assigned to ${unassignedPlayers.length} Player${unassignedPlayers.length === 1 ? '' : 's'}.`)
  const closeAccess = () => { if (!mutationInFlight.current) { Keyboard.dismiss(); setSelectedId(''); setResourceNotice('') } }
  return (
    <View style={styles.stack}>
      <CoachResourceUploadAction user={user} stale={stale} load={load} styles={styles} />
      <TextInput accessibilityLabel="Search resources" placeholder="Search resources" placeholderTextColor={styles.helper.color} onChangeText={setSearch} onSubmitEditing={() => Keyboard.dismiss()} returnKeyType="done" style={styles.input} value={search} />
      <Text accessibilityLiveRegion="polite" style={styles.helper}>{groups.reduce((count, group) => count + group.resources.length, 0)} of {data.length} resources</Text>
      {groups.map(group => {
        const expanded = Boolean(search.trim()) || expandedCategories[group.category] === true
        return <View key={group.category} style={{ borderBottomWidth: 1, borderBottomColor: styles.divider.backgroundColor, paddingVertical: 8, gap: 8 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${group.label} resources`} accessibilityState={{ expanded }} onPress={() => setExpandedCategories(current => ({ ...current, [group.category]: !expanded }))} disabled={Boolean(search.trim())} style={[styles.row, { minHeight: 44, alignItems: 'center' }]}>
            <Text style={[styles.heading, { flex: 1 }]}>{group.label} ({group.resources.length})</Text><Text style={styles.body}>{search.trim() ? 'Matches' : expanded ? 'Hide' : 'Show'}</Text>
          </Pressable>
          {expanded ? group.resources.map(resource => <View key={resource.id} style={{ borderTopWidth: 1, borderTopColor: styles.divider.backgroundColor, paddingVertical: 10, gap: 6 }}>
            <Text style={styles.heading}>{getResourceDisplayTitle(resource)}</Text>
            {resource.description ? <Text numberOfLines={2} style={styles.body}>{resource.description}</Text> : null}
            {resource.type === 'external_link' ? <Text style={styles.helper}>Online link. Internet connection required.</Text> : null}
            <View style={styles.row}>
              <Button label={busy === `open:${resource.id}` ? 'Opening resource...' : 'Open Resource'} disabled={Boolean(busy)} onPress={() => void open(resource)} secondary styles={styles} />
              <Button label="Manage access" disabled={Boolean(busy)} onPress={() => { setSelectedId(resource.id); setPlayerSearch(''); setResourceNotice('') }} secondary styles={styles} />
            </View>
          </View>) : null}
        </View>
      })}
      {!groups.length ? <Empty copy={data.length ? 'No resources match your search.' : 'No active Team Resources are available.'} styles={styles} /> : null}
      {selected ? <Modal animationType="slide" onRequestClose={closeAccess} visible>
        <SafeAreaView style={styles.chatModal}>
          <View style={styles.chatModalHeader}>
            <Button disabled={Boolean(busy)} label="Back to Resources" onPress={closeAccess} secondary styles={styles} />
            <Text style={styles.heading}>Manage resource access</Text>
            <Text style={styles.body}>{getResourceDisplayTitle(selected)}</Text>
            {busy ? <Text accessibilityLiveRegion="polite" style={styles.helper}>{busy}</Text> : null}
            {resourceNotice ? <Text accessibilityLiveRegion="polite" style={styles.body}>{resourceNotice}</Text> : null}
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 14, gap: 12 }}>
            {!canManage ? <Text style={styles.body}>{stale ? 'Reconnect to change resource access.' : 'Your role can view resource access. A Team Admin can change it.'}</Text> : null}
            {selected.isFormationBoard ? <Text style={styles.body}>This Formation Board is already a Team Resource. Choose individual Players to share it with their families.</Text> : <Button disabled={!canManage || Boolean(busy)} label="Share with active Team" onPress={shareWithTeam} secondary styles={styles} />}
            <View style={styles.row}><Text style={[styles.label, { flex: 1 }]}>Visible to the Player's family</Text><Switch accessibilityLabel="Visible to the Player's family" disabled={!canManage || Boolean(busy)} onValueChange={setParentVisible} value={parentVisible} /></View>
            <Text style={styles.helper}>Applies to new player assignments.</Text>
            <TextInput accessibilityLabel="Search players to assign" placeholder="Search players" placeholderTextColor={styles.helper.color} onChangeText={setPlayerSearch} style={styles.input} value={playerSearch} />
            {playersLoading ? <Text accessibilityLiveRegion="polite" style={styles.body}>Loading players...</Text> : null}
            {playerLoadError ? <View style={styles.stack}><Text style={styles.body}>{playerLoadError}</Text><Button label="Retry loading players" onPress={() => setPlayerLoadAttempt(value => value + 1)} secondary styles={styles} /></View> : null}
            {players.length ? <Button disabled={!canManage || Boolean(busy) || !unassignedPlayers.length} label="Assign to all Players" onPress={assignAllPlayers} secondary styles={styles} /> : null}
            {visiblePlayers.map(player => {
              const assigned = assignedPlayerIds.has(player.id)
              return <View key={player.id} style={{ borderBottomWidth: 1, borderBottomColor: styles.divider.backgroundColor, paddingVertical: 8, gap: 6 }}>
                <Text style={styles.heading}>{player.playerName}</Text>
                <Button disabled={!canManage || Boolean(busy)} label={`${assigned ? 'Remove from' : 'Assign to'} ${player.playerName}`} onPress={() => void togglePlayerSharing(player)} secondary={!assigned} styles={styles} />
              </View>
            })}
            {!playersLoading && !playerLoadError && !visiblePlayers.length ? <Text style={styles.body}>{players.length ? 'No players match your search.' : 'No active Players are available in this Team.'}</Text> : null}
            {links.filter(link => link.linkedType !== 'player').map(link => <View key={link.id} style={styles.panel}><Text style={styles.body}>{link.linkedType} | {link.parentVisible ? 'Parent shared' : 'Coaches only'} | {link.shareDescription || 'No description'}</Text><Button disabled={!canManage || Boolean(busy)} label="Remove assignment" onPress={() => void removeSharing(link.id)} secondary styles={styles} /></View>)}
          </ScrollView>
        </SafeAreaView>
      </Modal> : null}
      <Button disabled={Boolean(busy)} label={createOpen ? 'Close new resource' : 'Add secure external link'} onPress={() => setCreateOpen(!createOpen)} secondary styles={styles} />
      {createOpen ? <View style={{ borderTopWidth: 1, borderTopColor: styles.divider.backgroundColor, paddingVertical: 12, gap: 12 }}>
        <Text style={styles.heading}>Add secure external link</Text>
        <TextInput accessibilityLabel="Resource title" placeholder="Resource title" placeholderTextColor={styles.helper.color} onChangeText={setTitle} style={styles.input} value={title} />
        <TextInput accessibilityLabel="HTTPS Resource URL" placeholder="https://" placeholderTextColor={styles.helper.color} autoCapitalize="none" keyboardType="url" onChangeText={setUrl} style={styles.input} value={url} />
        <Text style={styles.label}>Category</Text>
        <View style={styles.row}>{COACH_RESOURCE_CATEGORIES.map(item => <Button disabled={Boolean(busy)} key={item.value} label={item.label} onPress={() => setCategory(item.value)} secondary={category !== item.value} styles={styles} />)}</View>
        <Button disabled={!canManage || Boolean(busy) || !title.trim() || !url.trim()} label={busy === 'Creating resource...' ? busy : 'Create Resource'} onPress={create} styles={styles} />
      </View> : null}
    </View>
  )
}

function ChatDomain({ chatNotificationTarget, context, data, load, notice, onChatNotificationTargetHandled, palette, placeholderColor, reloadHome, setNotice, stale, styles, user }) {
  const safeAreaInsets = useSafeAreaInsets()
  const chatModalTopInset = getCoachChatModalTopInset({ platform: Platform.OS, safeAreaTop: safeAreaInsets.top })
  const [deniedRoomIds, setDeniedRoomIds] = useState([])
  const [closedChat, setClosedChat] = useState({ open: false, loading: false, rooms: [], error: '' })
  const [linkedRoom, setLinkedRoom] = useState(null)
  const closedRequest = useRef(0)
  const chatMounted = useRef(true)
  const roomSections = useMemo(() => buildCoachChatRoomSections([
    ...(data.staff || []), ...(data.parent || []).filter(room => room.status !== 'closed'),
  ].filter(item => !deniedRoomIds.includes(item.id))), [data, deniedRoomIds])
  const activeRoomCount = roomSections.reduce((total, section) => total + section.total, 0)
  const closedRooms = useMemo(() => closedChat.rooms.filter(item => !deniedRoomIds.includes(item.id)), [closedChat.rooms, deniedRoomIds])
  const rooms = useMemo(() => [
    ...roomSections.flatMap(section => [...section.activeRooms, ...section.emptyRooms]),
    ...closedRooms,
    ...(linkedRoom && !deniedRoomIds.includes(linkedRoom.id) ? [linkedRoom] : []),
  ], [roomSections, closedRooms, linkedRoom, deniedRoomIds])
  const readSavedClosedRooms = useCallback(async () => {
    const saved = await readCoachOfflineResources(user.id, context, ['phase31e:chat-closed', 'phase31e:chat'])
    const resources = saved?.resources
    return resources?.['phase31e:chat-closed'] ?? resources?.['phase31e:chat']?.parent?.filter(room => room.status === 'closed') ?? []
  }, [context, user.id])
  useEffect(() => {
    chatMounted.current = true
    return () => {
      chatMounted.current = false
      closedRequest.current += 1
    }
  }, [])
  const loadClosedRooms = async () => {
    const request = ++closedRequest.current
    const authority = user.getCoachAuthorityGeneration?.()
    const isCurrent = () => request === closedRequest.current && authority === user.getCoachAuthorityGeneration?.()
    setClosedChat(previous => ({ ...previous, open: true, loading: true, error: '' }))
    try {
      const rooms = user.isOfflineProfile
        ? await readSavedClosedRooms()
        : await withMobileAsyncTimeout(() => getCoachParentChatRooms(user, 'closed'))
      if (!isCurrent()) return
      setClosedChat({ open: true, loading: false, rooms, error: '' })
      if (!user.isOfflineProfile) {
        const save = createCoachOfflineResourceSaver(user, context, { isCurrent })
        void save({ 'phase31e:chat-closed': rooms }).catch(() => {})
      }
    } catch (error) {
      if (!isCurrent()) return
      const denied = error?.code === '42501' || [401, 403].includes(error?.status ?? error?.statusCode)
      if (denied) {
        setLinkedRoom(null)
        void saveCoachOfflineResources(user.id, context, { 'phase31e:chat-closed': [] }).catch(() => {})
      }
      setClosedChat(previous => ({ ...previous, loading: false, rooms: denied ? [] : previous.rooms, error: getCoachFriendlyError(error, 'Closed chats could not be loaded.') }))
    }
  }
  const [roomId, setRoomId] = useState('')
  const [messages, setMessages] = useState([])
  const [roomHistoryStale, setRoomHistoryStale] = useState(false)
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [markingAllRead, setMarkingAllRead] = useState(false)
  const [expandedEmptySections, setExpandedEmptySections] = useState({})
  const messageListRef = useRef(null)
  const activeRoomIdRef = useRef('')
  const messagesRef = useRef([])
  const roomRefreshRef = useRef(false)
  const openRequest = useRef(0)
  const roomVisit = useRef(0)
  const sendInFlight = useRef(false)
  const denyRoom = useCallback(deniedRoom => {
    setDeniedRoomIds(ids => ids.includes(deniedRoom.id) ? ids : [...ids, deniedRoom.id])
    invalidateMobileResource(user, `coach:chat-room:${deniedRoom.kind}:${deniedRoom.id}`)
    invalidateMobileResource(user, 'coach:phase31e:chat')
    void saveCoachOfflineResources(user.id, context, { 'phase31e:chat': null, 'phase31e:chat-closed': null, [`chatMessages:${deniedRoom.kind}:${deniedRoom.id}`]: null }).catch(() => {})
    setMessages([])
    setRoomId('')
    activeRoomIdRef.current = ''
  }, [context, user])
  useEffect(() => () => { openRequest.current += 1; activeRoomIdRef.current = '' }, [user])
  const activeRoomId = rooms.some((item) => item.id === roomId) ? roomId : ''
  const room = rooms.find((item) => item.id === activeRoomId)
  activeRoomIdRef.current = activeRoomId
  messagesRef.current = messages
  const unreadRooms = rooms.filter((item) => Number(item.unreadCount || 0) > 0)
  const clearClosedUnread = useCallback(ids => {
    const reset = room => room && ids.includes(room.id) ? { ...room, unreadCount: 0 } : room
    setClosedChat(previous => previous.rooms.some(room => ids.includes(room.id))
      ? { ...previous, rooms: previous.rooms.map(reset) } : previous)
    setLinkedRoom(reset)
  }, [])
  const open = useCallback(async (nextRoom) => {
    roomVisit.current += 1
    const request = ++openRequest.current
    const generation = user.getCoachAuthorityGeneration?.()
    const isCurrent = () => request === openRequest.current && activeRoomIdRef.current === nextRoom.id && generation === user.getCoachAuthorityGeneration?.()
    const memoryKey = `coach:chat-room:${nextRoom.kind}:${nextRoom.id}`
    const offlineKey = `chatMessages:${nextRoom.kind}:${nextRoom.id}`
    setMessages(peekMobileResource(user, memoryKey, { allowStale: true }) || [])
    setRoomHistoryStale(true)
    setBody('')
    setRoomId(nextRoom.id)
    activeRoomIdRef.current = nextRoom.id
    setNotice('Loading current room history...')
    let livePublished = false, denied = false
    const restoreSaved = readCoachOfflineResources(user.id, context, [offlineKey]).then(cached => {
      if (!isCurrent() || livePublished || denied) return false
      const saved = cached?.resources?.[offlineKey]
      if (!Array.isArray(saved)) return false
      setMessages(saved); setRoomHistoryStale(true)
      setNotice(user.isOfflineProfile ? 'Showing saved Chat history. Connect to refresh or send messages.' : '')
      return true
    }).catch(() => false)
    if (user.isOfflineProfile) {
      if (!await restoreSaved && isCurrent()) setNotice('No saved Chat history is available for this conversation.')
      return
    }
    try {
      const next = await readMobileResource(user, memoryKey, () => getCoachChatMessages(user, nextRoom), { force: true })
      if (!isCurrent()) return
      livePublished = true
      setMessages(next)
      setRoomHistoryStale(false)
      setNotice('')
      const save = createCoachOfflineResourceSaver(user, context, { isCurrent })
      void save({ [offlineKey]: next }).catch(() => {})
      await markCoachChatRead(user, nextRoom)
      if (!isCurrent()) return
      clearClosedUnread([nextRoom.id])
      await Promise.all([load({ silent: true }), reloadHome({ refresh: true, chatOnly: true })])
    } catch (error) {
      if (isCurrent()) {
        if (error?.code === '42501' || [401, 403].includes(error?.status) || [401, 403].includes(error?.statusCode) || /permission denied|row.level security|not authori[sz]ed/i.test(String(error?.message || ''))) {
          denied = true
          denyRoom(nextRoom)
          setNotice(getCoachFriendlyError(error))
          return
        }
        if (!await restoreSaved && isCurrent()) setNotice(getCoachFriendlyError(error))
      }
    }
  }, [clearClosedUnread, context, denyRoom, load, reloadHome, setNotice, user])
  useEffect(() => {
    const targetId = String(chatNotificationTarget?.id || '').trim()
    if (!targetId || chatNotificationTarget?.contextId !== user.activeCoachContextId) return
    const targetRoom = rooms.find((item) => item.id === targetId && (!chatNotificationTarget.kind || item.kind === chatNotificationTarget.kind))
    if (!targetRoom && data.parentLoading && chatNotificationTarget.kind !== 'staff') return
    let cancelled = false
    const generation = user.getCoachAuthorityGeneration?.()
    const resolveTarget = async () => {
      let resolved = targetRoom
      if (!resolved && chatNotificationTarget.kind !== 'staff') {
        try {
          const history = user.isOfflineProfile ? await readSavedClosedRooms()
            : await withMobileAsyncTimeout(() => getCoachParentChatRooms(user, 'closed', targetId))
          resolved = history.find(item => item.id === targetId)
        } catch {
          // Fail closed if the target's current authorization cannot be verified.
        }
      }
      if (cancelled || generation !== user.getCoachAuthorityGeneration?.()) return
      onChatNotificationTargetHandled()
      if (!resolved) {
        setMessages([])
        setBody('')
        setNotice('This Coach Chat is stale or no longer authorised.')
        return
      }
      if (!targetRoom) setLinkedRoom(resolved)
      void open(resolved)
    }
    void resolveTarget()
    return () => { cancelled = true }
  }, [chatNotificationTarget, data.parentLoading, onChatNotificationTargetHandled, open, readSavedClosedRooms, rooms, setNotice, user])

  useEffect(() => {
    if (!room?.id || user.isOfflineProfile) return undefined
    let disposed = false
    const refreshOpenRoom = async () => {
      if (disposed || roomRefreshRef.current || AppState.currentState !== 'active') return
      roomRefreshRef.current = true
      const request = ++openRequest.current
      const generation = user.getCoachAuthorityGeneration?.()
      const isCurrent = () => !disposed && activeRoomIdRef.current === room.id && request === openRequest.current && generation === user.getCoachAuthorityGeneration?.()
      try {
        const next = await getCoachChatMessages(user, room)
        if (!isCurrent()) return
        setRoomHistoryStale(false)
        setNotice(current => current === 'Loading current room history...' || current.startsWith('Showing saved Chat history.') ? '' : current)
        if (getMobileChatMessagesFingerprint(next) === getMobileChatMessagesFingerprint(messagesRef.current)) return
        setMessages(next)
        messagesRef.current = next
        const save = createCoachOfflineResourceSaver(user, context, { isCurrent })
        void save({ [`chatMessages:${room.kind}:${room.id}`]: next }).catch(() => {})
        await markCoachChatRead(user, room)
        if (!isCurrent()) return
        await Promise.all([load({ silent: true }), reloadHome({ refresh: true, chatOnly: true })])
      } catch (error) {
        if (isCurrent() && (error?.code === '42501' || error?.status === 403 || error?.statusCode === 403)) {
          denyRoom(room)
          setNotice(getCoachFriendlyError(error))
        }
        // The secured fallback refresh will try again without disrupting the open composer.
      } finally {
        roomRefreshRef.current = false
      }
    }
    const unsubscribe = subscribeToCoachChatRoom(user, room, { onChange: refreshOpenRoom })
    const interval = setInterval(() => void refreshOpenRoom(), 15000)
    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void refreshOpenRoom()
    })
    return () => {
      disposed = true
      clearInterval(interval)
      appStateSubscription.remove()
      unsubscribe()
    }
  }, [context, denyRoom, load, reloadHome, room, setNotice, user])
  const send = async () => {
    if (sendInFlight.current || !room || !body.trim() || stale || roomHistoryStale || user.isOfflineProfile) return
    const visit = roomVisit.current
    const generation = user.getCoachAuthorityGeneration?.()
    const isCurrentRoom = () => chatMounted.current && activeRoomIdRef.current === room.id
      && visit === roomVisit.current && generation === user.getCoachAuthorityGeneration?.()
    sendInFlight.current = true
    setSending(true)
    try {
      await sendCoachChatMessage(user, room, body)
      if (!isCurrentRoom()) return
      setBody('')
      setNotice('')
    } catch (error) {
      if (isCurrentRoom()) setNotice(getCoachFriendlyError(error))
      return
    } finally {
      sendInFlight.current = false
      if (chatMounted.current) setSending(false)
    }
    const request = ++openRequest.current
    try {
      const next = await getCoachChatMessages(user, room)
      if (isCurrentRoom() && request === openRequest.current) setMessages(next)
    } catch (error) {
      if (isCurrentRoom() && request === openRequest.current
        && (error?.code === '42501' || [401, 403].includes(error?.status ?? error?.statusCode))) {
        denyRoom(room)
        setNotice(getCoachFriendlyError(error))
      }
      // Live updates and the periodic refresh can recover the history after a successful send.
    }
  }
  const markAllRead = async () => {
    if (markingAllRead || stale || user.isOfflineProfile) return
    const authority = user.getCoachAuthorityGeneration?.()
    const isCurrent = () => chatMounted.current && authority === user.getCoachAuthorityGeneration?.()
    const stopIfStale = () => {
      if (isCurrent()) return false
      if (chatMounted.current) setMarkingAllRead(false)
      return true
    }
    setMarkingAllRead(true)
    setNotice('Marking all Chat conversations as read...')
    let unread = unreadRooms
    let unreadSummaryFailed = false
    try {
      const parentUnread = (await getCoachParentChatUnread(user)).filter(item => item.unreadCount > 0)
      unread = [...new Map([...unreadRooms, ...parentUnread].map(item => [item.kind + ':' + item.id, item])).values()]
    } catch {
      unreadSummaryFailed = true
    }
    if (stopIfStale()) return
    const results = await Promise.allSettled(unread.map((item) => markCoachChatRead(user, item)))
    if (stopIfStale()) return
    const failedCount = results.filter((result) => result.status === 'rejected').length
    clearClosedUnread(unread.filter((item, index) => item.kind === 'parent' && results[index].status === 'fulfilled').map(item => item.id))
    await Promise.all([load({ silent: true }), reloadHome({ refresh: true, chatOnly: true })])
    if (stopIfStale()) return
    setNotice(unreadSummaryFailed ? 'Some Chat unread counts could not be checked. Refresh Chat and try again.' : failedCount ? `${failedCount} Chat conversation${failedCount === 1 ? '' : 's'} could not be marked as read.` : 'All Chat conversations are marked as read.')
    setMarkingAllRead(false)
  }
  useEffect(() => {
    if (!room) return undefined
    const handle = setTimeout(() => messageListRef.current?.scrollToEnd({ animated: false }), 30)
    return () => clearTimeout(handle)
  }, [messages.length, room])
  if (!room) {
    return (
      <View style={styles.stack}>
        <View style={[styles.featureHeading, { minHeight: 55 }]}>
          <ClubFeatureWave color={palette.accent} />
          <View style={styles.featureIcon}><MaterialIcons name="chat-bubble-outline" size={24} color={palette.accentText} /></View>
          <View style={styles.featureCopy}>
            <Text accessibilityRole="header" style={styles.title}>Chat</Text>
            {!data.parentLoading ? <Text style={styles.body}>{activeRoomCount} community conversation{activeRoomCount === 1 ? '' : 's'}.</Text> : null}
          </View>
        </View>
        {(!data.parentLoading || unreadRooms.length > 0) ? <Button disabled={markingAllRead || stale || user.isOfflineProfile} label={markingAllRead ? 'Marking all as read...' : 'Mark all as read'} icon="mark-email-read" onPress={() => void markAllRead()} styles={styles} variantStyle={{ borderRadius: 24 }} /> : null}
        {data.parentLoading ? <MobileLoadingStatus message="Loading Parent Chat" /> : !roomSections.length
          ? <Text style={styles.body}>No open chats for this Team.</Text> : null}
        {roomSections.map((section) => {
          const sectionIcon = section.key === 'staff' ? 'sports' : 'groups'
          const expanded = expandedEmptySections[section.key] === true
          const visibleRooms = expanded ? [...section.activeRooms, ...section.emptyRooms] : section.activeRooms
          return (
            <View key={section.key} style={styles.chatRoomSection}>
              <View style={styles.chatRoomSectionHeader}>
                <MaterialIcons name={sectionIcon} size={24} color={palette.accentText} />
                <Text accessibilityRole="header" style={styles.heading}>{section.title}</Text>
                <Text style={styles.chatRoomSectionCount}>{section.total}</Text>
              </View>
              {visibleRooms.map((item) => {
                const display = getCoachChatRoomDisplay(item)
                return (
                  <Pressable accessibilityRole="button" key={`${item.kind}:${item.id}`} onPress={() => void open(item)} style={[styles.chatRoomCard, item.unreadCount > 0 && styles.chatRoomUnread]}>
                    <View style={styles.featureIcon}>
                      <MaterialIcons name={sectionIcon} size={23} color={palette.accentText} />
                      {item.unreadCount ? <View style={styles.chatRoomUnreadDot} /> : null}
                    </View>
                    <View style={styles.featureCopy}>
                      <View style={styles.row}><Text style={styles.status}>{section.title}</Text>{item.unreadCount ? <Text style={styles.status}>{item.unreadCount} unread</Text> : null}</View>
                      <Text style={styles.heading}>{display.title}</Text>
                      {display.context ? <Text style={styles.chatRoomContext}>{display.context}</Text> : null}
                      <Text numberOfLines={1} style={styles.body}>{item.latestMessage || 'No messages yet'}</Text>
                    </View>
                    <MaterialIcons name="chevron-right" size={22} color={palette.accentText} />
                  </Pressable>
                )
              })}
              {section.emptyRooms.length ? (
                <Button
                  label={expanded ? `Hide ${section.emptyRooms.length} with no messages` : `Show ${section.emptyRooms.length} with no messages`}
                  onPress={() => setExpandedEmptySections((current) => ({ ...current, [section.key]: !expanded }))}
                  secondary
                  styles={styles}
                />
              ) : null}
            </View>
          )
        })}
        <Pressable
          accessibilityRole="button" accessibilityLabel="Closed chats"
          accessibilityState={{ expanded: closedChat.open }}
          onPress={() => {
            if (closedChat.open) {
              closedRequest.current += 1
              setClosedChat(previous => ({ ...previous, open: false, loading: false }))
            } else void loadClosedRooms()
          }}
          style={[styles.row, { minHeight: 44, alignItems: 'center' }]}
        >
          <Text style={styles.heading}>Closed chats</Text>
          <MaterialIcons name={closedChat.open ? 'expand-less' : 'expand-more'} size={22} color={palette.accentText} />
        </Pressable>
        {closedChat.open ? <>
          {closedChat.loading ? <MobileLoadingStatus message="Loading closed chats" /> : null}
          {closedChat.error ? <MobileFailureNotice message={closedChat.error} scopeKey={context.id} onRetry={loadClosedRooms} /> : null}
          {!closedChat.loading && !closedChat.error && !closedRooms.length ? <Text style={styles.body}>No closed chats found.</Text> : null}
          {closedRooms.map(item => {
            const display = getCoachChatRoomDisplay(item)
            return <Pressable key={item.id} accessibilityRole="button" onPress={() => void open(item)}
              style={[styles.row, { alignItems: 'center', minHeight: 44 }]}>
              <View style={styles.featureCopy}>
                <Text style={styles.heading}>{display.title}</Text>
                {display.context ? <Text style={styles.chatRoomContext}>{display.context}</Text> : null}
                {item.unreadCount ? <Text style={styles.status}>{item.unreadCount} unread</Text> : null}
              </View>
              <MaterialIcons name="chevron-right" size={22} color={palette.accentText} />
            </Pressable>
          })}
        </> : null}
        <Button label="Refresh Chat" onPress={load} secondary styles={styles} />
      </View>
    )
  }
  const display = getCoachChatRoomDisplay(room)
  return (
    <Modal animationType="slide" onRequestClose={() => { activeRoomIdRef.current = ''; setRoomId(''); setMessages([]); setBody(''); setNotice('') }} visible>
      <SafeAreaView edges={['right', 'bottom', 'left']} style={styles.chatModal}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.chatModal}>
          <View style={[styles.chatModalHeader, { paddingTop: chatModalTopInset + 14 }]}>
            <ClubFeatureWave color={palette.accent} />
            <Button icon="arrow-back" label="Back to conversations" onPress={() => { activeRoomIdRef.current = ''; setRoomId(''); setMessages([]); setBody(''); setNotice('') }} secondary styles={styles} variantStyle={styles.featureLink} />
            <View style={styles.featureHeading}>
              <View style={styles.featureIcon}><MaterialIcons name="groups" size={24} color={palette.accentText} /></View>
              <View style={styles.featureCopy}>
                <Text accessibilityRole="header" style={styles.heading}>{display.title}</Text>
                {display.context ? <Text style={styles.chatRoomContext}>{display.context}</Text> : null}
              </View>
            </View>
            {notice ? <Text accessibilityLiveRegion="assertive" style={styles.danger}>{notice}</Text> : null}
          </View>
          <FlatList
            contentContainerStyle={styles.chatMessageListContent}
            data={messages}
            keyExtractor={(message) => String(message.id)}
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={styles.body}>No messages in this conversation yet.</Text>}
            onContentSizeChange={() => messageListRef.current?.scrollToEnd({ animated: false })}
            ref={messageListRef}
            renderItem={({ item: message }) => <View style={[styles.messageBubble, message.senderId === user.id && styles.messageBubbleOwn]}><View style={styles.messageHeader}><Text style={styles.label}>{message.senderName}</Text><Text style={styles.messageTime}>{formatCoachChatDateTime(message.createdAt)}</Text></View><PostedText selectable={!message.deletedAt} style={styles.body}>{message.deletedAt ? 'Message deleted.' : message.body}</PostedText></View>}
            style={styles.chatMessageList}
          />
          <View style={styles.chatComposer}>
            <TextInput accessibilityLabel="Chat message" editable={!sending && !stale && !roomHistoryStale && !user.isOfflineProfile && room.canPost} multiline onChangeText={setBody} placeholder="Message" placeholderTextColor={placeholderColor} style={[styles.input, styles.chatComposerInput]} value={body} />
            <Button icon="send" disabled={sending || stale || roomHistoryStale || user.isOfflineProfile || !room.canPost || !body.trim() || (!config.isProduction && !isSyntheticCoachTarget(room.title))} label={sending ? 'Sending...' : config.isProduction ? 'Send' : 'Send to FP TEST channel'} onPress={send} styles={styles} />
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  )
}

function MessagesDomain({ data, styles }) {
  const messageDelta = COACH_PHASE_31E_BACKEND_DELTAS.find((item) => item.capability === 'Standalone Coach Messages inbox')
  return (
    <View style={styles.stack}>
      {data.length ? data.map((message) => <View key={message.id} style={styles.panel}><Text style={styles.heading}>{message.subject}</Text><Text style={styles.body}>{message.channel || 'system'} | {message.status} | {message.createdAt || 'No date'}</Text><PostedText style={styles.body}>{message.body || message.action || 'Recorded communication event'}</PostedText></View>) : <Empty copy="No Team communication history is available." styles={styles} />}
      <View style={styles.panel}><Text style={styles.heading}>Current product boundary</Text><Text style={styles.body}>{messageDelta?.authority}. Compose remains inside the canonical domain workflow, so this screen does not invent a second sending system.</Text></View>
    </View>
  )
}

function PollsDomain({ data, load, placeholderColor, setNotice, stale, styles, user }) {
  const [selectedId, setSelectedId] = useState('')
  const [createFormOpen, setCreateFormOpen] = useState(false)
  const [allowMultiple, setAllowMultiple] = useState(true)
  const [allowVoteChanges, setAllowVoteChanges] = useState(true)
  const [anonymous, setAnonymous] = useState(false)
  const [audience, setAudience] = useState('parents')
  const [creating, setCreating] = useState(false)
  const [expiryDuration, setExpiryDuration] = useState('')
  const [description, setDescription] = useState('')
  const [maxChoices, setMaxChoices] = useState('')
  const [notifyResultsOnClose, setNotifyResultsOnClose] = useState(false)
  const [options, setOptions] = useState(['', ''])
  const [title, setTitle] = useState('')
  const [votingOptionId, setVotingOptionId] = useState('')
  const [showArchive, setShowArchive] = useState(false)
  const selected = data.find((poll) => poll.id === selectedId)
  const archivedCount = data.filter((poll) => poll.status === 'closed').length
  const visiblePolls = showArchive ? data : data.filter((poll) => poll.status !== 'closed')
  const create = async () => {
    const pollOptions = options.map((label, index) => ({ id: `option-${index + 1}`, label: label.trim() })).filter((option) => option.label)
    if (!title.trim() || pollOptions.length < 2) {
      setNotice('Add a Poll title and at least two options.')
      return
    }
    setCreating(true)
    try {
      const closesAt = expiryDurationToIso(expiryDuration, { allowBlank: true })
      await createCoachPoll(user, {
        allowMultiple,
        allowVoteChanges,
        anonymous,
        audience,
        closesAt,
        description,
        maxChoices: allowMultiple ? Number(maxChoices || 0) || null : null,
        notifyResultsOnClose: audience === 'parents' && notifyResultsOnClose,
        options: pollOptions,
        title: title.trim(),
      })
      setTitle('')
      setDescription('')
      setExpiryDuration('')
      setOptions(['', ''])
      setMaxChoices('')
      setNotifyResultsOnClose(false)
      setCreateFormOpen(false)
      await load()
      setNotice(audience === 'parents'
        ? 'Poll created. Parent app notifications are queued using each family\'s communication preference.'
        : 'Coach Poll created.')
    } catch (error) { setNotice(getCoachFriendlyError(error)) }
    finally { setCreating(false) }
  }
  const archive = async () => {
    try {
      await setCoachPollStatus(user, selected, 'closed')
      setSelectedId('')
      setNotice(selected?.notifyResultsOnClose
        ? 'Poll archived. Final results are queued using each Parent communication preference.'
        : 'Poll archived.')
      await load()
    } catch (error) { setNotice(getCoachFriendlyError(error)) }
  }
  const close = () => Alert.alert('Archive this Poll?', 'Responses remain in the canonical history.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Archive', onPress: () => void archive() },
    ])
  const reopen = async () => { try { await setCoachPollStatus(user, selected, 'open'); setNotice('Poll reopened.'); await load() } catch (error) { setNotice(getCoachFriendlyError(error)) } }
  const remove = () => Alert.alert('Delete this archived Poll?', 'This is available only when the Poll has no votes and is not linked to Matchday history.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      try {
        await deleteCoachPoll(user, selected)
        setSelectedId('')
        setNotice('Poll deleted.')
        await load()
      } catch (error) { setNotice(getCoachFriendlyError(error)) }
    } },
  ])
  const vote = async (poll, optionId) => {
    setVotingOptionId(`${poll.id}:${optionId}`)
    try {
      await submitCoachPollVote(user, poll, optionId)
      await load()
      setNotice('Your Poll response has been saved.')
    } catch (error) { setNotice(getCoachFriendlyError(error)) }
    finally { setVotingOptionId('') }
  }
  return (
    <View style={styles.stack}>
      <View style={styles.row}>
        <Button disabled={stale} label="Refresh results" onPress={() => void load({ silent: true })} secondary styles={styles} />
        <Button disabled={stale} label={createFormOpen ? 'Close form' : 'Create Poll'} onPress={() => setCreateFormOpen((current) => !current)} secondary={!createFormOpen} styles={styles} />
        {archivedCount ? <Button label={showArchive ? 'Hide archive' : `Show archive (${archivedCount})`} onPress={() => setShowArchive((current) => !current)} secondary styles={styles} /> : null}
      </View>
      {createFormOpen ? <View style={styles.panel}>
        <Text style={styles.heading}>Create Poll</Text>
        <Text style={styles.body}>Create a question for Parents or Coaches.</Text>
        <Text style={styles.label}>Question</Text>
        <TextInput accessibilityLabel="Poll question" onChangeText={setTitle} placeholder="Poll question" placeholderTextColor={placeholderColor} style={styles.input} value={title} />
        <Text style={styles.label}>Description, optional</Text>
        <TextInput accessibilityLabel="Poll description" multiline onChangeText={setDescription} placeholder="Helpful details" placeholderTextColor={placeholderColor} style={[styles.input, styles.inputMultiline]} value={description} />
        <Text style={styles.label}>Poll expiry (DD:HH:MM), optional</Text>
        <TextInput accessibilityLabel="Poll expiry DD:HH:MM" autoCapitalize="none" onChangeText={setExpiryDuration} placeholder="Example: 02:06:30" placeholderTextColor={placeholderColor} style={styles.input} value={expiryDuration} />
        <Text style={styles.body}>Days, hours, minutes. Leave blank to keep the Poll open until a Coach archives it.</Text>
        <Text style={styles.label}>Audience</Text>
        <View style={styles.row}><Button label="Parents" onPress={() => setAudience('parents')} secondary={audience !== 'parents'} styles={styles} /><Button label="Coaches" onPress={() => setAudience('staff')} secondary={audience !== 'staff'} styles={styles} /></View>
        <Text style={styles.label}>Options</Text>
        {options.map((option, index) => <View key={index} style={styles.row}><TextInput accessibilityLabel={`Poll option ${index + 1}`} onChangeText={(value) => setOptions((current) => current.map((item, itemIndex) => itemIndex === index ? value : item))} placeholder={`Option ${index + 1}`} placeholderTextColor={placeholderColor} style={[styles.input, { flex: 1 }]} value={option} />{options.length > 2 ? <Button label="Remove" onPress={() => setOptions((current) => current.filter((_, itemIndex) => itemIndex !== index))} secondary styles={styles} /> : null}</View>)}
        {options.length < 8 ? <Button label="Add option" onPress={() => setOptions((current) => [...current, ''])} secondary styles={styles} /> : null}
        <View style={styles.row}><Text style={styles.label}>Allow more than one answer</Text><Switch accessibilityLabel="Allow more than one answer" onValueChange={setAllowMultiple} value={allowMultiple} /></View>
        {allowMultiple ? <><Text style={styles.label}>Maximum choices, optional</Text><TextInput accessibilityLabel="Maximum Poll choices" keyboardType="number-pad" onChangeText={setMaxChoices} placeholder="Leave blank for unlimited" placeholderTextColor={placeholderColor} style={styles.input} value={maxChoices} /><Text style={styles.body}>{maxChoices ? `Parents can choose up to ${maxChoices} answers.` : 'Parents can choose any number of answers and tap again to remove one.'}</Text></> : null}
        <View style={styles.row}><Text style={styles.label}>Allow answer changes</Text><Switch accessibilityLabel="Allow Poll answer changes" onValueChange={setAllowVoteChanges} value={allowVoteChanges} /></View>
        <View style={styles.row}><Text style={styles.label}>Hide voter names</Text><Switch accessibilityLabel="Hide Poll voter names" onValueChange={setAnonymous} value={anonymous} /></View>
        {audience === 'parents' ? <View style={styles.row}><View style={{ flex: 1 }}><Text style={styles.label}>Send final results</Text><Text style={styles.body}>Send the ranked result when this Poll closes, reaches its deadline, or everyone has replied.</Text></View><Switch accessibilityLabel="Send final Poll results" onValueChange={setNotifyResultsOnClose} value={notifyResultsOnClose} /></View> : null}
        <Button disabled={stale || creating || Number(user.roleRank || 0) < 50 || !title.trim() || options.filter((option) => option.trim()).length < 2} label={creating ? 'Creating Poll...' : 'Create Poll'} onPress={() => void create()} styles={styles} />
      </View> : null}
      {visiblePolls.length ? visiblePolls.map((poll) => {
        const currentOptionIds = poll.currentOptionIds || []
        const expanded = poll.id === selectedId
        const rankedOptions = summarizeCoachPoll(poll)
        const totalVotes = rankedOptions.reduce((sum, option) => sum + option.count, 0)
        return (
          <View key={poll.id} style={[styles.panel, expanded && styles.panelSelected]}>
            <Pressable accessibilityRole="button" onPress={() => setSelectedId(expanded ? '' : poll.id)}>
              <Text style={styles.heading}>{poll.title}</Text>
              <Text style={styles.body}>{poll.status} | {totalVotes} vote{totalVotes === 1 ? '' : 's'} | {expanded ? 'Hide results' : 'View results'}</Text>
            </Pressable>
            {expanded ? <>
              <Text style={styles.body}>{poll.audience === 'staff' ? 'Coaches' : 'Parents'} | {poll.anonymous ? 'Anonymous' : 'Named responses'} | {poll.allowMultiple ? poll.maxChoices ? `Up to ${poll.maxChoices}` : 'Unlimited choices' : 'One choice'}</Text>
              {poll.notifyResultsOnClose ? <Text style={styles.body}>{poll.resultsNotifiedAt ? 'Final results sent' : 'Final results will be sent automatically'}</Text> : null}
              {rankedOptions.map((option) => {
                const chosen = currentOptionIds.includes(option.id)
                const atLimit = poll.allowMultiple && Number(poll.maxChoices || 0) > 0 && currentOptionIds.length >= Number(poll.maxChoices) && !chosen
                const lockedChoice = chosen && poll.allowVoteChanges !== true
                const lockedSingleChoice = !poll.allowMultiple && currentOptionIds.length > 0 && poll.allowVoteChanges !== true
                return <View key={option.id} style={styles.row}><View style={{ flex: 1, minWidth: 0 }}><Text style={styles.body}>{option.rank}. {option.label}: {option.count}</Text>{!poll.anonymous ? poll.votes.filter(vote => vote.optionId === option.id && vote.voterName).map((vote, index) => <Text key={index} style={styles.body}>{vote.voterName}</Text>) : null}</View>{poll.audience === 'staff' && poll.status === 'open' ? <Button disabled={stale || Boolean(votingOptionId) || atLimit || lockedChoice || lockedSingleChoice} label={votingOptionId === `${poll.id}:${option.id}` ? 'Saving...' : chosen ? lockedChoice ? 'Saved' : 'Remove my answer' : 'Choose'} onPress={() => void vote(poll, option.id)} secondary={!chosen} styles={styles} /> : null}</View>
              })}
              {poll.closesAt ? <Text style={styles.body}>Deadline: {formatUkDateTime(new Date(poll.closesAt))}</Text> : null}
              <View style={styles.row}><Button disabled={stale || poll.status === 'closed' || Number(user.roleRank || 0) < 50} label="Archive Poll" onPress={close} secondary styles={styles} /><Button disabled={stale || poll.status !== 'closed' || Number(user.roleRank || 0) < 50} label="Restore Poll" onPress={() => void reopen()} secondary styles={styles} />{poll.status === 'closed' && totalVotes === 0 ? <Button disabled={stale || Number(user.roleRank || 0) < 50} label="Delete Poll" onPress={remove} secondary styles={styles} /> : null}</View>
            </> : null}
          </View>
        )
      }) : <Empty copy={showArchive ? 'No archived Polls are available.' : 'No open Team or Club Polls are available.'} styles={styles} />}
    </View>
  )
}

function CoachInviteTile({ actionLabel, date, expanded, onPress, palette, styles, summary, title, training = false, venue }) {
  const typeIcon = training ? 'sports' : 'sports-soccer'
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={actionLabel} accessibilityState={{ expanded }} onPress={onPress}
      style={[styles.inviteTile, { borderLeftColor: palette.accentText }, expanded && styles.inviteTileExpanded, expanded && { backgroundColor: palette.selected }]}>
      <View style={styles.featureCopy}>
        {expanded ? <View style={styles.inviteTileMeta}>
          <MaterialIcons name={typeIcon} size={20} color={palette.accentText} />
          <View style={styles.featureCopy}>
            <Text style={[styles.heading, { fontSize: 14 }]}>{title}</Text>
            <Text style={styles.helper}>{date}</Text>
          </View>
        </View> : <>
          <View style={styles.inviteTileMeta}>
            <MaterialIcons name={typeIcon} size={17} color={palette.accentText} />
            <Text style={styles.status}>{training ? 'Training' : 'Match'}</Text>
          </View>
          <Text style={styles.heading}>{title}</Text>
          <View style={styles.inviteTileMeta}><MaterialIcons name="event" size={17} color={palette.textSecondary} /><Text style={[styles.helper, { flex: 1 }]}>{date}</Text></View>
          {venue ? <View style={styles.inviteTileMeta}><MaterialIcons name="place" size={17} color={palette.textSecondary} /><Text style={[styles.helper, { flex: 1 }]}>{venue}</Text></View> : null}
        </>}
        {!expanded && (summary ? (
          <View style={styles.row}>
            {summary.map((label) => <View key={label} style={styles.inviteTileChip}><MaterialIcons name="groups" size={16} color={palette.accentText} /><Text style={styles.label}>{label}</Text></View>)}
          </View>
        ) : <Text style={styles.helper}>Saved totals need refreshing</Text>)}
      </View>
      <MaterialIcons name={expanded ? 'expand-less' : 'chevron-right'} size={24} color={palette.accentText} />
    </Pressable>
  )
}

async function readSavedMatchInvites(user, context) {
  const saved = await readCoachOfflineResources(user.id, context, ['phase31e:invites:fixture'])
  return saved?.resources?.['phase31e:invites:fixture']
}

function createMatchInviteSaver(user, context, fixtureId) {
  const save = createCoachOfflineResourceSaver(user, context, { requireExistingDocument: true })
  return snapshot => save({ 'phase31e:invites:fixture': {
    fixtureId, rows: snapshot.rows, checkedAt: snapshot.checkedAt,
  } })
}

function InvitesDomain({ data: serverData, context, load: loadDomain, onAvailabilityFocus, onNavigate, onCaptureScrollPosition, onRestoreScrollPosition, palette, reloadHome, setNotice, stale: domainStale, styles, user }) {
  const [matchId, setMatchId] = useState('')
  const [trainingKey, setTrainingKey] = useState('')
  const today = new Date().toISOString().slice(0, 10)
  const focusedFixture = getCoachAvailabilityMatches(serverData.matches || [], user.activeTeamId, today).find(match => match.id === matchId)
  const hasFocusedFixture = Boolean(focusedFixture)
  useEffect(() => {
    onAvailabilityFocus?.(hasFocusedFixture)
    return () => onAvailabilityFocus?.(false)
  }, [hasFocusedFixture, onAvailabilityFocus])
  const focusedInvites = useCoachMatchInvites({ user, context, fixture: focusedFixture,
    cachedRows: hasCompleteCoachAvailabilitySnapshot(serverData) ? (serverData.match || []).filter(invite => invite.eventId === matchId) : [],
    cachedRowsComplete: hasCompleteCoachAvailabilitySnapshot(serverData),
    sourceRevision: serverData.match,
    loadRows: getCoachMatchInvites, readSaved: readSavedMatchInvites, createSaver: createMatchInviteSaver })
  const fixtureSnapshot = focusedFixture
    ? { fixtureId: matchId, rows: focusedInvites.rows, complete: focusedInvites.hasCompleteRows }
    : focusedInvites.lastSnapshot ? { ...focusedInvites.lastSnapshot, complete: true } : null
  const matchRows = fixtureSnapshot ? [...(serverData.match || []).filter(invite => invite.eventId !== fixtureSnapshot.fixtureId), ...fixtureSnapshot.rows] : serverData.match || []
  const stale = focusedFixture ? focusedInvites.stale : domainStale
  const refreshFocusedInvites = focusedInvites.refresh
  const load = useCallback(options => focusedFixture ? refreshFocusedInvites() : loadDomain(options), [focusedFixture, refreshFocusedInvites, loadDomain])
  const attendanceScope = JSON.stringify(['coach', user.id, context.id, context.authorityId, context.authoritySource, context.clubId, context.role, context.teamId])
  const captureAttendanceScope = useAttendanceUiGuard(attendanceScope)
  const [confirmedResponses, setConfirmedResponses] = useState({ scope: '', values: {} })
  const attendanceRefresh = useRef(null)
  const latestAttendanceLoad = useRef(load)
  useLayoutEffect(() => { latestAttendanceLoad.current = load }, [load])
  const refreshConfirmedAttendance = () => {
    invalidateMobileResource(user, 'coach:home-availability-summary')
    clearTimeout(attendanceRefresh.current)
    const current = captureAttendanceScope()
    attendanceRefresh.current = setTimeout(() => {
      if (!current()) return
      void Promise.resolve(latestAttendanceLoad.current({ silent: true })).catch(() => {})
    }, 300)
  }
  const attendanceOutbox = useAttendanceOutbox({
    scope: attendanceScope,
    read: () => readCoachAttendanceCommands(user, context),
    update: change => updateCoachAttendanceCommands(user, context, change),
    onConfirmed: refreshConfirmedAttendance,
  })
  const projectResponse = invite => {
    const choice = getCoachInviteAttendanceChoice(invite)
    const projected = attendanceOutbox.project(invite, choice)
    const receipt = confirmedResponses.scope === attendanceScope ? confirmedResponses.values[attendanceTargetKey(choice)] : null
    return projectCoachInviteReceipt(projected, receipt)
  }
  const rememberResponse = (invite, status, respondedAt) => {
    const key = attendanceTargetKey(getCoachInviteAttendanceChoice(invite))
    if (!key || !['available', 'unavailable'].includes(status)) return
    setConfirmedResponses(current => ({ scope: attendanceScope, values: {
      ...(current.scope === attendanceScope ? current.values : {}),
      [key]: { status, respondedAt: respondedAt || new Date().toISOString() },
    } }))
  }
  const checkUnsettledResponse = async (invite, current) => {
    const commands = await readCoachAttendanceCommands(user, context)
    if (!current()) throw new Error('The attendance workspace changed. Reopen this invitation.')
    if (hasUnsettledAttendanceChoice([...commands, ...attendanceOutbox.commands], attendanceScope, getCoachInviteAttendanceChoice(invite))) {
      throw new Error('A saved response still needs confirmation. Check its status before changing it again.')
    }
  }
  // Choose the request using its original response time before attendance
  // enrichment replaces duplicate timestamps with a shared baseline.
  const data = { ...serverData, match: collapseCoachInvitesByPlayer(matchRows).map(projectResponse), training: (serverData.training || []).map(projectResponse), trainingCoaches: (serverData.trainingCoaches || []).map(projectResponse) }
  const loadInviteHistory = useCallback((invite) => getCoachInviteHistory(user, invite), [user])
  const [availabilityConfirm, setAvailabilityConfirm] = useState(null)
  useEffect(() => () => clearTimeout(attendanceRefresh.current), [attendanceScope])
  const focusedEvent = useRef('')
  focusedEvent.current = matchId || trainingKey
  const availabilitySaving = useRef(false)
  useEffect(() => {
    setAvailabilityConfirm(null)
    setSelectedPlayerIds([])
    setBulkAction('')
    if (availabilitySaving.current) setNotice(current => current === 'Saving availability...' ? '' : current)
    availabilitySaving.current = false
  }, [attendanceScope, setNotice])
  const [selectedPlayerIds, setSelectedPlayerIds] = useState([])
  const [requestPanelOpen, setRequestPanelOpen] = useState(false)
  const [showEventActions, setShowEventActions] = useState(false)
  const [bulkAction, setBulkAction] = useState('')
  const activity = useMobileActivity(Boolean(bulkAction) || focusedInvites.checking, 'Updating invitations')
  const [removalConfirmation, setRemovalConfirmation] = useState(null)
  const trainingGroups = [...(data.training || [])
    .filter((invite) => !invite.cancelled && !invite.stale)
    .filter((invite) => !invite.occurrenceDate || invite.occurrenceDate >= today)
    .reduce((groups, invite) => {
      const key = `${invite.eventId}:${invite.occurrenceDate || 'date-to-be-confirmed'}`
      const group = groups.get(key) || { key, eventId: invite.eventId, occurrenceDate: invite.occurrenceDate, title: invite.title, invites: [] }
      group.invites.push(invite)
      groups.set(key, group)
      return groups
    }, new Map()).values()]
    .sort((left, right) => String(left.occurrenceDate || '9999').localeCompare(String(right.occurrenceDate || '9999')))
    .slice(0, 20)
  const openMatches = getCoachAvailabilityMatches(data.matches || [], user.activeTeamId, today)
  const availabilityTimeline = buildCoachAvailabilityTimeline({
    matches: openMatches,
    trainingGroups,
  })
  const eventListScrollPosition = useRef(0)
  const pendingScrollPosition = useRef(null)
  // The keyed list/detail container restores only after its new native layout
  // is measured, so a longer list is not scrolled against the old detail height.
  const restorePendingScrollPosition = () => {
    if (pendingScrollPosition.current === null) return
    onRestoreScrollPosition?.(pendingScrollPosition.current)
    pendingScrollPosition.current = null
  }
  const showAvailability = (kind, id) => {
    const closing = kind === 'match' ? matchId === id : trainingKey === id
    if (!matchId && !trainingKey) eventListScrollPosition.current = onCaptureScrollPosition?.() || 0
    pendingScrollPosition.current = closing ? eventListScrollPosition.current : 0
    setMatchId(!closing && kind === 'match' ? id : '')
    setTrainingKey(!closing && kind === 'training' ? id : '')
    setSelectedPlayerIds([])
    setRequestPanelOpen(false)
    setPlayerIds([])
    setShowEventActions(false)
  }
  const backToEvents = () => {
    if (!matchId && !trainingKey) return onNavigate('more')
    showAvailability(matchId ? 'match' : 'training', matchId || trainingKey)
  }
  const [playerIds, setPlayerIds] = useState([])
  const [creating, setCreating] = useState(false)
  const [uncertainAttempt, setUncertainAttempt] = useState(null)
  const selectedMatch = openMatches.find((match) => match.id === matchId)
  const selectedMatchInvites = [...collapseCoachInvitesByPlayer((data.match || [])
    .filter((invite) => invite.eventId === matchId && !invite.cancelled && !invite.stale))]
    .sort((left, right) => left.playerName.localeCompare(right.playerName))
  const selectedTrainingInvites = [...collapseCoachInvitesByPlayer(trainingGroups.find((group) => group.key === trainingKey)?.invites || [])]
    .sort((left, right) => left.playerName.localeCompare(right.playerName))
  const selectedTrainingCoachAttendance = (data.trainingCoaches || [])
    .filter((attendance) => `${attendance.eventId}:${attendance.occurrenceDate || 'date-to-be-confirmed'}` === trainingKey)
    .sort((left, right) => left.coachName.localeCompare(right.coachName))
  const activeInvites = matchId ? selectedMatchInvites : selectedTrainingInvites
  const selectedInvites = getSelectedCoachInvites(activeInvites, selectedPlayerIds)
  const selectedRemovedInvite = selectedInvites.length === 1 && isCoachInviteParticipationRemoved(selectedInvites[0])
  const availableTargets = getCoachInviteAvailabilityTargets(user, selectedInvites, 'available', stale)
  const unavailableTargets = getCoachInviteAvailabilityTargets(user, selectedInvites, 'unavailable', stale)
  const availablePlayers = getCoachPlayersWithoutAvailabilityRequest(data.players, data.match, matchId, selectedMatch?.fixtureType)
  const matchRequestPlayerCount = selectedMatchInvites.length
  const resendTargets = selectedInvites.filter(invite => canResendSelectedCoachInvites([invite]))
  const followUpTargets = selectedInvites.filter(invite => canFollowUpSelectedCoachInvites([invite]))
  const [followUp, setFollowUp] = useState(null)
  const [followUpMessage, setFollowUpMessage] = useState('Please could you confirm whether you can attend? Thank you.')
  const [followUpNotice, setFollowUpNotice] = useState('')
  const followUpAttempt = useRef(null)
  const resendAttempt = useRef(null)
  const [pendingResend, setPendingResend] = useState(null)
  const resendContext = JSON.stringify([user.id, user.clubId, user.activeTeamId])
  const currentResendContext = useRef(resendContext)
  currentResendContext.current = resendContext
  const respondToTrainingAsCoach = (attendance, status) => withCoachAttendanceResponse(attendanceScope, getCoachInviteAttendanceChoice(attendance), async () => {
    const current = captureAttendanceScope()
    if (attendance.coachUserId !== user.id || attendance.teamId !== user.activeTeamId || attendance.attendancePending) throw new Error('Choose your own current Training invitation.')
    if (attendance.cancelled || Date.parse(attendance.occurrenceStartsAt) <= Date.now()) throw new Error('This Training response window has closed.')
    if (attendance.attendancePreparation) {
      const result = await attendanceOutbox.enqueue(attendance.attendancePreparation, status, attendance.title || 'Training attendance', { preferOnline: !stale && !user.isOfflineProfile })
      if (!current()) return { stale: true }
      if (result.status === 'saved') {
        const label = result.receipt.current.status === 'available' ? 'Attending' : 'Not attending'
        setNotice(`Your Training response is now ${label}.`)
      } else if (result.status === 'conflict') {
        setNotice(result.error)
      }
      return result
    }
    if (stale || user.isOfflineProfile) throw new Error('Reconnect and refresh Training Invites before changing your response.')
    await checkUnsettledResponse(attendance, current)
    const result = await submitOwnTrainingCoachAttendance(user, attendance, status)
    if (!current()) return { stale: true }
    rememberResponse(attendance, result.status, result.respondedAt)
    refreshConfirmedAttendance()
    const label = result.status === 'available' ? 'Attending' : 'Not attending'
    setNotice(result.changed ? `Your Training response is now ${label}.` : `Your Training response is already ${label}.`)
    return result
  })
  const sendFollowUp = async () => {
    if (bulkAction || stale || !followUp?.length || !followUpMessage.trim()) return
    setBulkAction('follow_up')
    setFollowUpNotice('')
    const signature = followUpMessage.trim()
    if (followUpAttempt.current?.signature !== signature) followUpAttempt.current = { signature, keys: {} }
    const results = await Promise.allSettled(followUp.map(invite => {
      const target = JSON.stringify([invite.eventId, invite.occurrenceDate, invite.playerId])
      followUpAttempt.current.keys[target] ||= createCoachFollowUpKey()
      return recordCoachInviteIntent(user, invite, 'follow_up', { message: followUpMessage, idempotencyKey: followUpAttempt.current.keys[target] })
    }))
    const failed = results.flatMap((result, index) => result.status === 'rejected' ? [followUp[index].playerId] : [])
    const queued = results.filter(result => result.status === 'fulfilled').length
    setSelectedPlayerIds(failed)
    setBulkAction('')
    if (!failed.length) { setFollowUp(null); followUpAttempt.current = null }
    else setFollowUp(followUp.filter(invite => failed.includes(invite.playerId)))
    const message = failed.length ? `${queued} of ${followUp.length} follow-ups queued. ${getCoachFriendlyError(results.find(result => result.status === 'rejected').reason)}` : `Follow-up queued for ${queued} Player${queued === 1 ? '' : 's'}. Existing responses have not changed.`
    setFollowUpNotice(message)
    setNotice(message)
  }
  const selectionDisabled = stale || Boolean(bulkAction)
  const toggleSelection = (playerId) => setSelectedPlayerIds((current) => toggleCoachInvitePlayerSelection(current, playerId))
  const refreshAfterBulkAction = async () => {
    await load()
    await reloadHome?.({ refresh: true })
  }
  const recordSelectedResends = async (units, context) => {
    if (context !== currentResendContext.current || stale || bulkAction) return
    setBulkAction('resend')
    const results = await Promise.allSettled(units.map(({ invite, key, preview }) => recordCoachInviteIntent(user, invite, 'resend', {
      idempotencyKey: key, renewalRequired: preview.renewalRequired === true,
      expectedRenewalRequests: preview.expectedRenewalRequests,
    })))
    const failed = units.filter((_, index) => results[index].status === 'rejected')
    setPendingResend(failed.length ? { context, units: failed } : null)
    if (!failed.length) resendAttempt.current = null
    setSelectedPlayerIds(failed.map(unit => unit.invite.playerId))
    const recipientCount = results.filter(result => result.status === 'fulfilled')
      .reduce((total, result) => total + Number(result.value?.recipientCount || 0), 0)
    const copy = failed.length ? 'Some resend results could not be confirmed. Retry using the same request keys.'
      : config.isProduction ? `Invitations queued to ${recipientCount} eligible contacts. Saved responses are preserved.` : 'Resend intent recorded. External delivery remains disabled.'
    try { await refreshAfterBulkAction(); setNotice(copy) }
    catch (error) { setNotice(`${copy} ${getCoachFriendlyError(error)}`) }
    finally { setBulkAction('') }
  }
  const resendInvites = async (invites, retryUnits = null) => {
    if (bulkAction || stale || !invites.length || (!retryUnits && pendingResend?.context === resendContext)) return
    const context = resendContext
    const signature = JSON.stringify([context, ...invites.map(invite => [invite.kind, invite.eventId, invite.occurrenceDate, invite.playerId])])
    if (resendAttempt.current?.signature !== signature) resendAttempt.current = { signature, keys: {} }
    const units = retryUnits || invites.map(invite => {
      const target = JSON.stringify([invite.kind, invite.eventId, invite.occurrenceDate, invite.playerId])
      resendAttempt.current.keys[target] ||= createCoachFollowUpKey()
      return { invite, key: resendAttempt.current.keys[target] }
    })
    setBulkAction('preview_resend')
    try {
      const previews = await Promise.all(units.map(unit => previewCoachInviteResend(user, unit.invite, { idempotencyKey: unit.key })))
      if (context !== currentResendContext.current) return
      const remaining = units.flatMap((unit, index) => previews[index].alreadyCompleted ? [] : [{ ...unit, preview: previews[index] }])
      if (!remaining.length) {
        setPendingResend(null); setSelectedPlayerIds([]); resendAttempt.current = null
        await refreshAfterBulkAction(); setNotice('The previous resend completed. No additional invitations were queued.')
        return
      }
      // Stable keys survive unknown HTTP outcomes. Only a fresh preview is confirmed.
      setPendingResend({ context, units: remaining })
      const count = remaining.reduce((total, unit) => total + Number(unit.preview.recipientCount || 0), 0)
      const addresses = remaining.flatMap(unit => unit.preview.recipients || []).map(recipient => recipient.address).join(', ')
      const confirm = () => void recordSelectedResends(remaining, context)
      if (!config.isProduction) { setBulkAction(''); confirm(); return }
      Alert.alert('Confirm invitation resend?', `Queue ${count} emails to ${addresses || 'eligible contacts'}. Saved availability and history are preserved.`, [
        { text: 'Cancel', style: 'cancel', onPress: () => setPendingResend(null) },
        { text: 'Resend', onPress: confirm },
      ])
    } catch (error) {
      setNotice(getCoachFriendlyError(error))
    } finally { setBulkAction('') }
  }
  const resend = () => void resendInvites(resendTargets)
  const commitSelectedRemovals = async (invites, confirmInProgress) => {
    setBulkAction('remove')
    const results = await Promise.allSettled(invites.map((invite) => removeCoachInviteFromEvent(user, invite, { confirmInProgress })))
    const successful = results.filter((result) => result.status === 'fulfilled')
    const failedPlayerIds = results.flatMap((result, index) => result.status === 'rejected' ? [invites[index].playerId] : [])
    setSelectedPlayerIds(failedPlayerIds)
    const resultNotice = failedPlayerIds.length
      ? `${successful.length} of ${invites.length} Players removed from the event. ${failedPlayerIds.length} failed and remain selected so you can review them.`
      : `${invites.length} Player${invites.length === 1 ? '' : 's'} removed from the event. Team membership, Player records, and previous response history were preserved. No removal notification was sent.`
    try { await refreshAfterBulkAction(); setNotice(resultNotice) } catch (error) { setNotice(`${successful.length} of ${invites.length} Players were removed. The latest availability could not be refreshed: ${getCoachFriendlyError(error)}`) }
    finally { setBulkAction('') }
  }
  const openRemovalConfirmation = () => {
    const invites = [...selectedInvites]
    if (!invites.length) return
    setRemovalConfirmation({ error: '', invites, previewed: false, requiresInProgressConfirmation: false })
  }
  const confirmSelectedRemoval = async () => {
    const confirmation = removalConfirmation
    if (!confirmation || bulkAction) return
    const invites = [...confirmation.invites]
    if (confirmation.previewed) {
      setRemovalConfirmation(null)
      await commitSelectedRemovals(invites, confirmation.requiresInProgressConfirmation)
      return
    }
    setBulkAction('preview')
    const previews = await Promise.allSettled(invites.map((invite) => previewCoachInviteRemoval(user, invite)))
    const failed = previews.filter((result) => result.status === 'rejected')
    if (failed.length) {
      const error = `Removal was not started because ${failed.length} of ${invites.length} selected Players could not be verified. ${getCoachFriendlyError(failed[0].reason)}`
      setRemovalConfirmation((current) => current ? { ...current, error } : current)
      setBulkAction('')
      return
    }
    const requiresInProgressConfirmation = previews.some((result) => result.value.requiresInProgressConfirmation)
    if (requiresInProgressConfirmation) {
      setRemovalConfirmation((current) => current ? { ...current, error: '', previewed: true, requiresInProgressConfirmation: true } : current)
      setBulkAction('')
      return
    }
    setRemovalConfirmation(null)
    await commitSelectedRemovals(invites, false)
  }
  const createRequests = async () => {
    const attempt = { matchId: selectedMatch?.id || '', playerIds: [...playerIds] }
    setCreating(true)
    setUncertainAttempt(null)
    try {
      const result = await createCoachMatchAvailabilityRequests(user, selectedMatch, playerIds)
      const selectedCount = Number(result.selectedPlayerCount || playerIds.length)
      const createdCount = Number(result.createdPlayerCount || 0)
      const existingCount = Number(result.existingPlayerCount || 0)
      const missingCount = Number(result.missingContactCount || 0)
      setNotice(result.complete
        ? `${createdCount} of ${selectedCount} Player request${selectedCount === 1 ? '' : 's'} created. ${existingCount} already existed. ${result.queuedCount} recipient message${result.queuedCount === 1 ? '' : 's'} queued. App delivery follows each Parent's communication choice.`
        : `${createdCount} of ${selectedCount} Player request${selectedCount === 1 ? '' : 's'} created. ${existingCount} already existed. ${missingCount} Player${missingCount === 1 ? ' has' : 's have'} no eligible Parent or Adult Player contact, so no invitation was sent for ${missingCount === 1 ? 'that Player' : 'those Players'}.`)
      setPlayerIds([])
      await load()
    } catch (error) {
      try {
        const current = await getCoachInvitesAndAvailability(user)
        if (isCoachMatchAvailabilityRequestCreationApplied(current, attempt.matchId, attempt.playerIds)) {
          setNotice('The server confirmed that all selected Match availability requests were created. No retry is needed.')
          setPlayerIds([])
        } else {
          setNotice(`${getCoachFriendlyError(error, 'The request could not be completed.')} Review current invitations before retrying.`)
        }
        await load()
      } catch {
        setUncertainAttempt(attempt)
        setNotice(`${getCoachFriendlyError(error, 'The request could not be completed.')} Check the current invitations before retrying.`)
      }
    } finally { setCreating(false) }
  }
  const reconcile = async () => {
    if (!uncertainAttempt) return
    setCreating(true)
    try {
      const current = await getCoachInvitesAndAvailability(user)
      const applied = isCoachMatchAvailabilityRequestCreationApplied(current, uncertainAttempt.matchId, uncertainAttempt.playerIds)
      setNotice(applied ? 'The server confirmed that all selected Match availability requests were created. No retry is needed.' : 'The server confirmed that the complete request set was not created. Review current invitations before retrying.')
      if (applied) setPlayerIds([])
      setUncertainAttempt(null)
      await load()
    } catch (error) { setNotice(`${getCoachFriendlyError(error, 'The request could not be completed.')} Check the current invitations before retrying.`) }
    finally { setCreating(false) }
  }
  const confirmCreate = () => Alert.alert('Send Match availability requests?', `This creates ${playerIds.length} Player request${playerIds.length === 1 ? '' : 's'}. Email and app delivery follow each Parent's saved communication choice. Existing request identity is reused.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Create requests', onPress: () => void createRequests() },
  ])
  const recordAvailabilityOnBehalf = async () => {
    if (!availabilityConfirm || bulkAction || availabilitySaving.current) return
    const { invites, status } = availabilityConfirm
    const eventKey = focusedEvent.current
    const liveScope = captureAttendanceScope()
    availabilitySaving.current = true
    setAvailabilityConfirm(null)
    setBulkAction(status)
    setNotice('Saving availability...')
    try {
      const results = await Promise.allSettled(invites.map(invite => withCoachAttendanceResponse(attendanceScope, getCoachInviteAttendanceChoice(invite), async () => {
        if (!liveScope() || !canRespondToCoachInviteOnBehalf(user, invite) || invite.attendancePending || (stale && !invite.attendancePreparation)) {
          throw new Error('Refresh invitations for your current team before changing this response.')
        }
        if (invite.attendancePreparation) {
          const result = await attendanceOutbox.enqueue(invite.attendancePreparation, status, invite.title || 'Player attendance', {
            // The server checks the prepared target and revision for both
            // Match and Training. A cached list does not mean the phone is offline.
            preferOnline: !user.isOfflineProfile && (!stale || ['coach_player_training', 'coach_player_match'].includes(invite.attendancePreparation.route)),
          })
          if (result.status === 'saved') return 'saved'
          if (result.status === 'conflict') return 'review'
          return 'queued'
        }
        await checkUnsettledResponse(invite, liveScope)
        const receipt = await setCoachInviteAvailabilityOnBehalf(user, invite, status)
        if (liveScope()) rememberResponse(invite, receipt.responseStatus, receipt.respondedAt)
        return 'saved'
      })))
      if (!liveScope()) return
      const failed = results.flatMap((result, index) => result.status === 'rejected' ? [invites[index].playerId] : [])
      const saved = results.filter(result => result.status === 'fulfilled' && result.value === 'saved').length
      const queued = results.filter(result => result.status === 'fulfilled' && result.value === 'queued').length
      const review = invites.length - saved - queued - failed.length
      const label = status === 'available' ? 'Available' : 'Unavailable'
      const messages = [
        saved ? `Recorded ${label} for ${saved} player${saved === 1 ? '' : 's'}.` : '',
        queued ? `Queued ${label} for ${queued} player${queued === 1 ? '' : 's'} on this device.` : '',
        review ? `Review ${review} response${review === 1 ? '' : 's'} because the invitation or answer changed.` : '',
        failed.length ? `${failed.length} could not be saved and remain selected. ${getCoachFriendlyError(results.find(result => result.status === 'rejected').reason)}` : '',
      ].filter(Boolean)
      if (focusedEvent.current === eventKey) setSelectedPlayerIds(failed)
      setNotice(messages.join(' '))
      if (saved) refreshConfirmedAttendance()
    } finally {
      if (liveScope()) { availabilitySaving.current = false; setBulkAction('') }
    }
  }
  const confirmAvailabilityOnBehalf = (status) => {
    const invites = status === 'available' ? availableTargets : unavailableTargets
    if (invites.length && !availabilitySaving.current && !bulkAction) setAvailabilityConfirm({ invites, status })
  }
  const renderSelectedInviteActions = () => selectedInvites.length ? (
    <View style={styles.stack}>
      <Text style={styles.body}>{selectedInvites.length} Player{selectedInvites.length === 1 ? '' : 's'} selected.</Text>
      <Modal visible={Boolean(availabilityConfirm)} transparent animationType="fade" onRequestClose={() => setAvailabilityConfirm(null)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.5)' }}>
          {availabilityConfirm ? <View accessibilityViewIsModal style={{ backgroundColor: palette.surface, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 20, paddingBottom: 28, gap: 14 }}>
            <Text accessibilityRole="header" style={styles.cardTitle}>{availabilityConfirm.status === 'available' ? 'Confirm availability' : 'Confirm unavailability'}</Text>
            <Text style={styles.body}>{availabilityConfirm.invites.length === 1 ? availabilityConfirm.invites[0].playerName : `${availabilityConfirm.invites.length} players`} will be marked {availabilityConfirm.status === 'available' ? 'Available' : 'Unavailable'} for {availabilityConfirm.invites[0].title}. This records a staff response. It does not sign in as or impersonate the Parent or Player. Squad selection is unchanged.</Text>
            <Button disabled={Boolean(bulkAction)} destructive={availabilityConfirm.status === 'unavailable'} label="Confirm response" onPress={() => void recordAvailabilityOnBehalf()} styles={styles} />
            <Button label="Cancel" onPress={() => setAvailabilityConfirm(null)} secondary styles={styles} />
          </View> : null}
        </View>
      </Modal>
      {selectedRemovedInvite ? <Text style={styles.body}>This player was removed from this match. A manager or admin can use Resend invite to review and send a fresh invitation before recording availability.</Text> : null}
      <View style={styles.row}>
        <Button disabled={Boolean(bulkAction) || !availableTargets.length} label={bulkAction === 'available' ? 'Recording Available...' : selectedInvites.length === 1 ? 'Accept on behalf of player' : 'Accept on behalf of players'} onPress={() => confirmAvailabilityOnBehalf('available')} styles={styles} />
        <Button destructive disabled={Boolean(bulkAction) || !unavailableTargets.length} label={bulkAction === 'unavailable' ? 'Recording Unavailable...' : 'Mark unavailable'} onPress={() => confirmAvailabilityOnBehalf('unavailable')} styles={styles} />
      </View>
      <Button disabled={!resendTargets.length || selectionDisabled || pendingResend?.context === resendContext || Number(user.roleRank || 0) < 50} label={bulkAction === 'resend' ? 'Resending Invitations...' : `Resend ${resendTargets.length || selectedInvites.length} invite${(resendTargets.length || selectedInvites.length) === 1 ? '' : 's'}`} onPress={resend} secondary styles={styles} />
      <Button disabled={!followUpTargets.length || selectionDisabled || Number(user.roleRank || 0) < 20} label={followUpTargets.length && followUpTargets.length < selectedInvites.length ? `Send follow-up to ${followUpTargets.length}` : 'Send follow-up message'} onPress={() => { setFollowUp(followUpTargets); setFollowUpNotice(''); followUpAttempt.current = null }} secondary styles={styles} />
      <Modal visible={Boolean(followUp)} transparent animationType="fade" onRequestClose={() => { if (!bulkAction) setFollowUp(null) }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: palette.background }}>
          <Text accessibilityRole="header" style={styles.title}>Follow-up message</Text>
          <Text style={styles.cardTitle}>{followUp?.[0]?.title || selectedMatch?.opponent || 'Team event'}</Text>
          <Text style={styles.body}>{followUp?.[0]?.kind === 'match' && selectedMatch ? formatFixtureDateTime(selectedMatch) : formatParentProductDateTime(followUp?.[0]?.eventAt || followUp?.[0]?.eventDate || followUp?.[0]?.occurrenceDate)}</Text>
          <Text style={styles.body}>To the eligible contacts for {followUp?.length || 0} selected Players. Their current responses stay unchanged.</Text>
          <Text style={styles.body}>Parents can answer Attending, Not attending or Maybe directly from this reminder.</Text>
          <TextInput accessibilityLabel="Follow-up message" multiline maxLength={500} value={followUpMessage} onChangeText={setFollowUpMessage} editable={!bulkAction} style={[styles.input, { minHeight: 120, textAlignVertical: 'top' }]} placeholderTextColor={palette.textSecondary} />
          <Button label={bulkAction === 'follow_up' ? 'Sending...' : 'Send message'} disabled={Boolean(bulkAction) || stale || !followUpMessage.trim()} onPress={() => void sendFollowUp()} styles={styles} />
          <Button label="Cancel" disabled={Boolean(bulkAction)} onPress={() => setFollowUp(null)} secondary styles={styles} />
          {followUpNotice ? <Text accessibilityLiveRegion="polite" style={styles.body}>{followUpNotice}</Text> : null}
        </KeyboardAvoidingView>
      </Modal>
      {pendingResend?.context === resendContext ? <Button disabled={Boolean(bulkAction) || stale || Number(user.roleRank || 0) < 50} label="Review previous resend result" onPress={() => void resendInvites(pendingResend.units.map(unit => unit.invite), pendingResend.units)} secondary styles={styles} /> : null}
      <Button destructive disabled={selectionDisabled || Number(user.roleRank || 0) < 20} label={bulkAction === 'remove' ? 'Removing Players...' : `Remove ${selectedInvites.length} from event`} onPress={openRemovalConfirmation} styles={styles} />
      {!resendTargets.length ? <Text style={styles.body}>Resend can be reviewed for unanswered invitations or restored match participation. The server checks current recipient access.</Text> : null}
    </View>
  ) : null
  const renderTrainingAvailability = (group) => {
    const trainingSummary = summarizeCoachInvites(collapseCoachInvitesByPlayer(group.invites))
    const expanded = group.key === trainingKey
    return (
      <View key={`training:${group.key}`} style={styles.stack}>
        <CoachInviteTile training title={group.title || 'Training'}
          actionLabel={`${expanded ? 'Hide' : 'Open'} availability for ${group.title || 'Training'}`} expanded={expanded}
          date={group.occurrenceDate ? new Date(`${group.occurrenceDate}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Date to be confirmed'}
          onPress={() => showAvailability('training', group.key)} palette={palette} styles={styles}
          summary={hasCompleteCoachAvailabilitySnapshot(serverData, 'training') ? [`Attending ${trainingSummary.attending}`, `Awaiting ${trainingSummary.awaitingResponse}`] : null} />
        {expanded ? <>
          {hasCompleteCoachAvailabilitySnapshot(serverData, 'training') ? <CoachMatchInviteTable coachAttendance={selectedTrainingCoachAttendance} currentCoachId={user.id} onCoachRespond={respondToTrainingAsCoach} onLoadHistory={loadInviteHistory} key={group.key} kind="training" invites={selectedTrainingInvites} players={data.players} palette={palette} selectedPlayerIds={selectedPlayerIds} selectionDisabled={Boolean(bulkAction) || (stale && !activeInvites.some(invite => invite.attendancePreparation))} onToggleSelection={toggleSelection} onFilterChange={() => setSelectedPlayerIds([])} /> : <Text style={styles.helper}>Connect to refresh complete player availability.</Text>}
          {renderSelectedInviteActions()}
        </> : null}
      </View>
    )
  }
  const renderMatchAvailability = (match) => {
    const matchInvites = collapseCoachInvitesByPlayer((data.match || []).filter((invite) => invite.eventId === match.id && !invite.cancelled && !invite.stale))
    const matchSummary = summarizeCoachInvites(matchInvites)
    const expanded = match.id === matchId
    const { firstTeam, secondTeam } = getMatchDayDisplayParts({ ...match, clubName: match.clubName || user.clubName })
    return (
      <View key={`match:${match.id}`} style={styles.stack}>
        <CoachInviteTile title={`${firstTeam} v ${secondTeam}`}
          actionLabel={`${expanded ? 'Hide' : 'Open'} availability for ${match.opponent || 'match'}`} expanded={expanded}
          date={`${match.matchDate ? new Date(`${match.matchDate}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Date to be confirmed'} · ${match.kickoffTimeTbc ? 'Time TBC' : match.kickoffTime?.slice(0, 5) || 'Time TBC'}`}
          venue={match.venueName} onPress={() => showAvailability('match', match.id)} palette={palette} styles={styles}
          summary={hasCompleteCoachAvailabilitySnapshot(serverData) || fixtureSnapshot?.fixtureId === match.id && fixtureSnapshot.complete ? [`Available ${matchSummary.available}`, `Awaiting ${matchSummary.awaiting}`] : null} />
        {expanded ? <>
          {requestPanelOpen ? <View style={styles.stack}>
            <Text style={styles.heading}>Create availability requests</Text>
            <Text style={styles.body}>{availablePlayers.length} Team Player{availablePlayers.length === 1 ? '' : 's'} currently {availablePlayers.length === 1 ? 'has' : 'have'} no request for this fixture. {playerIds.length} selected to receive one. Players who already have a request or response are excluded and cannot be resent from this action.</Text>
            {availablePlayers.length ? <>
              <Button label={playerIds.length === availablePlayers.length ? 'Clear selection' : 'Select all'} onPress={() => setPlayerIds(playerIds.length === availablePlayers.length ? [] : availablePlayers.map((player) => player.id))} secondary styles={styles} />
              <View style={styles.row}>{availablePlayers.map((player) => { const selectedPlayer = playerIds.includes(player.id); return <Button key={player.id} label={player.playerName} onPress={() => setPlayerIds((current) => selectedPlayer ? current.filter((id) => id !== player.id) : [...current, player.id])} secondary={!selectedPlayer} styles={styles} /> })}</View>
              <Button disabled={stale || creating || Boolean(uncertainAttempt) || playerIds.length === 0 || Number(user.roleRank || 0) < 20} label={`Review and send ${playerIds.length} request${playerIds.length === 1 ? '' : 's'}`} onPress={confirmCreate} styles={styles} />
            </> : <Text style={styles.body}>Every active Player already has a request.</Text>}
            {uncertainAttempt ? <Button disabled={creating || stale} label="Reconcile last request" onPress={() => void reconcile()} secondary styles={styles} /> : null}
          </View> : null}
          {focusedInvites.hasCompleteRows ? <CoachMatchInviteTable onLoadHistory={loadInviteHistory} key={match.id} invites={selectedMatchInvites} players={data.players} palette={palette} selectedPlayerIds={selectedPlayerIds} selectionDisabled={Boolean(bulkAction) || (stale && !activeInvites.some(invite => invite.attendancePreparation))} onToggleSelection={toggleSelection} onFilterChange={() => setSelectedPlayerIds([])} /> : <Text style={styles.helper}>Connect to refresh complete player availability.</Text>}
          {renderSelectedInviteActions()}
        </> : null}
      </View>
    )
  }
  return (
    <View key={matchId || trainingKey || 'event-list'} onLayout={restorePendingScrollPosition} style={styles.stack}>
      <AttendancePendingRows outbox={attendanceOutbox} onRefresh={() => load({ silent: true })} styles={styles} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="All events" onPress={backToEvents} style={{ minHeight: 44, width: 32, alignItems: 'center', justifyContent: 'center' }}><MaterialIcons name="chevron-left" size={28} color={palette.textPrimary} /></Pressable>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={{ color: palette.textPrimary, fontSize: 23, fontWeight: '800' }}>{trainingKey ? 'Training Invites' : 'Match Invites'}</Text>
          {focusedFixture ? <Text accessibilityLiveRegion="polite" numberOfLines={1} style={[styles.helper, { fontSize: 11, lineHeight: 14, minHeight: 14 }]}>{focusedInvites.saveFailed ? 'Offline copy unavailable. Retry saving.' : !activity ? focusedInvites.checking ? 'Checking players...' : focusedInvites.stale ? user.isOfflineProfile ? 'Saved | offline' : 'Saved | check failed' : `Players checked ${new Date(focusedInvites.checkedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}</Text> : null}
        </View>
        {focusedFixture ? <Pressable accessibilityRole="button" accessibilityLabel={focusedInvites.saveFailed ? 'Retry saving invitations on this phone' : 'Refresh this fixture'} accessibilityState={{ disabled: focusedInvites.checking || user.isOfflineProfile }} disabled={focusedInvites.checking || user.isOfflineProfile} onPress={() => void (focusedInvites.saveFailed ? focusedInvites.retrySave() : focusedInvites.refresh())} style={{ minHeight: 44, width: 44, alignItems: 'center', justifyContent: 'center' }}><MaterialIcons name="refresh" size={24} color={palette.accentText} /></Pressable> : null}
        {matchId || trainingKey ? <Pressable accessibilityRole="button" accessibilityLabel="Invitation actions" accessibilityState={{ expanded: showEventActions }} onPress={() => setShowEventActions(value => !value)} style={{ minHeight: 44, width: 40, alignItems: 'center', justifyContent: 'center' }}><MaterialIcons name="more-horiz" size={24} color={palette.textPrimary} /></Pressable> : null}
      </View>
      {showEventActions && (selectedMatch || trainingKey) ? <View accessibilityLabel="Invitation actions menu" style={styles.panel}>
        {selectedMatch ? <>
          <Text style={styles.helper}>{matchRequestPlayerCount} Players have a request. {availablePlayers.length} current Team Players have no request.</Text>
          {availablePlayers.length ? <Button disabled={selectionDisabled || Number(user.roleRank || 0) < 20} label={requestPanelOpen ? 'Hide request setup' : `Choose ${availablePlayers.length} Team Players with no request`} onPress={() => { setRequestPanelOpen((current) => { const next = !current; setPlayerIds(next ? availablePlayers.map((player) => player.id) : []); return next }); setShowEventActions(false) }} secondary styles={styles} /> : null}
          <Button label="Open Calendar" onPress={() => onNavigate('calendar', { sourceId: selectedMatch.id, sourceType: 'match_day', occurrenceDate: selectedMatch.matchDate })} secondary styles={styles} />
          <Button label="Open Match Day" onPress={() => onNavigate('matchday', { fixtureId: selectedMatch.id })} secondary styles={styles} />
        </> : <Button label="Open Calendar" onPress={() => { const group = trainingGroups.find((item) => item.key === trainingKey); if (group) onNavigate('calendar', { sourceId: group.eventId, sourceType: 'calendar_event', occurrenceDate: group.occurrenceDate }) }} secondary styles={styles} />}
        <Button label="Close actions" onPress={() => setShowEventActions(false)} secondary styles={styles} />
      </View> : null}
      {!matchId && !trainingKey ? <Text style={styles.body}>Choose an upcoming Match or Training session to see its availability.</Text> : null}
      {openMatches.length > 0 && !matchId && !trainingKey && (domainStale || user.isOfflineProfile) ? <Text accessibilityLiveRegion="polite" style={styles.helper}>Showing last saved fixture details. Connect and refresh to check for changes.</Text> : null}
      {availabilityTimeline.length
        ? availabilityTimeline.filter((entry) => matchId ? entry.kind === 'match' && entry.item.id === matchId : trainingKey ? entry.kind === 'training' && entry.item.key === trainingKey : true).map((entry) => entry.kind === 'training'
            ? renderTrainingAvailability(entry.item)
            : renderMatchAvailability(entry.item))
        : <Empty copy="No upcoming Match or Training availability request is available." styles={styles} />}
      <Modal animationType="fade" onRequestClose={() => setRemovalConfirmation(null)} transparent visible={Boolean(removalConfirmation)}>
        <View accessibilityViewIsModal style={styles.confirmationScreen}>
          <Pressable accessibilityLabel="Cancel Player removal" accessibilityRole="button" onPress={() => setRemovalConfirmation(null)} style={styles.confirmationBackdrop} />
          <View accessibilityLiveRegion="assertive" style={styles.confirmationCard}>
            <Text style={styles.heading}>Remove {removalConfirmation?.invites.length || 0} Player{removalConfirmation?.invites.length === 1 ? '' : 's'} from event?</Text>
            <Text style={styles.body}>Team membership and Player records stay unchanged. Previous response and delivery history is preserved. No removal notification will be sent.{removalConfirmation?.invites[0]?.kind === 'training' ? ' For Training, only the selected session is affected.' : ''}{removalConfirmation?.requiresInProgressConfirmation ? ' This event is in progress, but recorded Match or attendance history will remain.' : ''}</Text>
            {removalConfirmation?.error ? <Text accessibilityLiveRegion="assertive" style={styles.confirmationError}>{removalConfirmation.error}</Text> : null}
            <View style={styles.confirmationActions}>
              <View style={styles.confirmationAction}><Button disabled={Boolean(bulkAction)} label="Cancel" onPress={() => setRemovalConfirmation(null)} secondary styles={styles} /></View>
              <View style={styles.confirmationAction}><Button destructive disabled={Boolean(bulkAction)} label={bulkAction === 'preview' ? 'Checking...' : removalConfirmation?.previewed ? 'Confirm removal' : 'Remove from event'} onPress={() => void confirmSelectedRemoval()} styles={styles} /></View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  )
}
