import { resolveCoachSavedKit } from './coachAccountOfflineService'
import { getFormationBoardShirtKit, sortFormationBench } from '../../../src/lib/formation-board-shirt.js'
import { loadMobileClubKits, peekMobileClubKits } from '../../mobile-core/src/mobileKitCache'
import { FormationPitchLines, FormationPlayerArtwork, FormationSubArtwork, formationVisualStyles } from '../../mobile-core/src/FormationBoardVisuals'
import { BrandLoader } from '../../mobile-core/src/BrandLoader'
import AsyncStorage from '@react-native-async-storage/async-storage'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { Component, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, AppState, Image, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, Vibration, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import {
  applyMobileFormationPreset,
  assignMobileFormationPlayerToSlot,
  createMobileFormationDraft,
  createMobileFormationPreferenceKey,
  getMobileFormationCapacity,
  getMobileAvailableFormationPlayers,
  getMobileFormationPitchRatio,
  getMobileFormationPlayerAvailability,
  getMobileFormationDraftSlots,
  getMobileFormationSelectedPlayerIds,
  getMobileFormationSlotLabel,
  getMobileFormationSlotShortLabel,
  isCustomMobileFormationPreset,
  MOBILE_CUSTOM_FORMATS,
  MOBILE_FORMATION_GAME_FORMATS,
  moveMobileFormationPlayer,
  moveMobileFormationSlot,
  moveMobileFormationPlayersToBench,
  parseMobileFormationPreferences,
  placeMobileFormationLineup,
  placeMobileFormationPlayerInNextSlot,
  serializeMobileFormationPreferences,
  setMobileFormationSquad,
  swapMobileFormationPlayers,
  toggleMobileFormationSquadPlayer,
} from '../../mobile-core/src/coachFormationBoardCore'
import {
  createCoachFormationBoard,
  getCoachFormationBoard,
  getCoachFormationBoardSummaries,
  getCoachFormationRecoveryCandidates,
  saveCoachFormationBoard,
  saveCoachMatchFormationBoard,
  submitCoachMatchStartingSquad,
  getCoachFormationPresets,
  getCoachFormationPublications,
} from '../../mobile-core/src/coachFormationBoardData'
import { readCoachOfflineResources, saveCoachFormationLocalDraft, saveCoachOfflineResources } from './offline'
import { findFormationLocalDraft, formationContentKey, formationDraftKey, formationMatchesBoard, getActiveFormationPublication, getDistinctFormationTitle, getFormationSaveLabel } from '../../mobile-core/src/coachFormationDraftCore'
import { recordCoachPerformanceSample } from './coachPerformanceDiagnostics'
import { coachTimingClock } from './coachPerformanceDiagnosticsCore'
import { getCoachFriendlyError } from './coachFriendlyErrors'
import { isRetryableFormationSaveError } from './coachFormationSaveQueueCore'
import { canEditCoachFormationBoard, getCoachFormationMarkerVisualPosition, getCoachFormationRouteScope, reconcileCoachFormationDraftAuthority } from './coachFormationEntryCore'
import { isFormationMarkerTap } from './formationMarkerTapCore'
import { getCoachOfflineFormationView } from './coachOfflineFormationView'
import { getMobileIconName } from '../../mobile-core/src/mobileIconSystem'

import { withMobileAsyncTimeout } from '../../mobile-core/src/http'
import { CoachFormationWorkspaceContext } from './coachFormationWorkspaceContext'

const normalize = (value) => String(value ?? '').trim()
const BOARD_TABS = Object.freeze([
  Object.freeze({ icon: 'grid-view', label: 'Formation', value: 'formation' }),
  Object.freeze({ icon: 'groups', label: 'Players', value: 'players' }),
  Object.freeze({ icon: 'save', label: 'Save', value: 'share' }),
])

function createStyles(palette, fullScreen = false) {
  return StyleSheet.create({
    action: { alignItems: 'center', backgroundColor: palette.accent, borderRadius: 12, flex: 1, flexDirection: 'row', gap: 7, justifyContent: 'center', minHeight: 48, minWidth: 132, paddingHorizontal: 14, paddingVertical: 11 },
    actionDanger: { backgroundColor: palette.surfaceRaised },
    actionDisabled: { opacity: 0.45 },
    actionSecondary: { backgroundColor: palette.surfaceRaised },
    actionText: { color: palette.accentForeground, fontSize: 14, fontWeight: '900', textAlign: 'center' },
    actionTextDanger: { color: palette.danger },
    actionTextSecondary: { color: palette.textPrimary },
    bench: { backgroundColor: fullScreen ? 'rgba(3,35,20,0.94)' : palette.surfaceRaised, borderBottomColor: palette.border, borderBottomWidth: 1, borderTopColor: palette.border, borderTopWidth: 1, paddingBottom: 4 },
    benchContent: { gap: 18, paddingHorizontal: 4, paddingTop: 2 },
    benchHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 44 },
    benchPlayer: { alignItems: 'center', minWidth: 74 },
    benchPlayerButton: { borderBottomColor: 'transparent', borderBottomWidth: 3, paddingBottom: 2 },
    benchPlayerButtonSelected: { borderBottomColor: palette.accentText },
    body: { color: palette.textSecondary, fontSize: 14, lineHeight: 21 },
    card: { borderTopColor: palette.border, borderTopWidth: 1, gap: 11, paddingVertical: 14 },
    chip: { alignItems: 'center', backgroundColor: palette.surfaceRaised, borderRadius: 999, flexDirection: 'row', gap: 6, minHeight: 44, paddingHorizontal: 13, paddingVertical: 10 },
    chipSelected: { backgroundColor: palette.selected },
    chipText: { color: palette.textPrimary, fontSize: 13, fontWeight: '800' },
    chipTextSelected: { color: palette.textPrimary },
    count: { color: palette.accentText, fontSize: 13, fontWeight: '900' },
    dock: { backgroundColor: fullScreen ? 'rgba(3,35,20,0.94)' : 'transparent', borderTopColor: palette.border, borderTopWidth: 1, flexDirection: 'row', gap: 4, paddingTop: 9 },
    dockItem: { alignItems: 'center', borderRadius: 18, flex: 1, gap: 4, justifyContent: 'center', minHeight: 60, paddingHorizontal: 6, paddingVertical: 6 },
    dockItemActive: { backgroundColor: palette.selected },
    dockItemDisabled: { opacity: 0.48 },
    dockItemShare: { backgroundColor: 'rgb(11,67,36)' },
    dockLabel: { color: fullScreen ? 'white' : palette.textSecondary, fontSize: 12, fontWeight: '700', textAlign: 'center' },
    dockLabelActive: { color: palette.selectedForeground },
    dockLabelShare: { color: 'rgb(104,242,162)' },
    eyebrow: { color: palette.accentText, fontSize: 11, fontWeight: '900', letterSpacing: 1.1, textTransform: 'uppercase' },
    heading: { color: palette.textPrimary, fontSize: 20, fontWeight: '900' },
    input: { backgroundColor: palette.surfaceRaised, borderBottomColor: palette.border, borderBottomWidth: 1, color: palette.textPrimary, fontSize: 15, minHeight: 50, paddingHorizontal: 4, paddingVertical: 10 },
    label: { color: palette.textPrimary, fontSize: 14, fontWeight: '900' },
    loadingNotice: { alignItems: 'center', flex: 1, gap: 10, justifyContent: 'center', padding: 20 },
    modalBackdrop: { backgroundColor: 'rgba(0,0,0,0.62)', flex: 1, justifyContent: 'flex-end' },
    modalKeyboardArea: { flex: 1, justifyContent: 'flex-end' },
    modalPanel: { backgroundColor: palette.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 12, maxHeight: '88%', padding: 16, paddingBottom: 24 },
    modalPlayer: { alignItems: 'center', borderBottomColor: palette.border, borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 58, paddingVertical: 10 },
    emptySlot: { alignItems: 'center', backgroundColor: 'rgba(4,45,25,0.7)', borderColor: 'rgba(255,255,255,0.9)', borderRadius: 25, borderStyle: 'dashed', borderWidth: 2, height: 46, justifyContent: 'center', position: 'absolute', transform: [{ translateX: -23 }, { translateY: -23 }], width: 46, zIndex: 4 },
    emptySlotLabel: { backgroundColor: 'rgba(16,24,40,0.9)', borderRadius: 7, color: 'rgb(255,255,255)', fontSize: 9, fontWeight: '900', left: -2, paddingHorizontal: 3, paddingVertical: 2, position: 'absolute', textAlign: 'center', top: 46, width: 48 },
    ...formationVisualStyles,
    markerDragging: { opacity: 0.78, transform: [{ translateX: -32 }, { translateY: -25 }, { scale: 1.08 }] },
    markerSelection: { borderColor: fullScreen ? 'rgb(185,255,218)' : palette.accentText, borderRadius: 31, borderWidth: 3, height: 49, position: 'absolute', top: -2, width: 56 },
    planHeader: { alignItems: 'center', gap: 2, paddingBottom: 2 },
    planHeaderRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', width: '100%' },
    planTitle: { color: palette.textPrimary, flex: 1, fontSize: 20, fontWeight: '700', paddingHorizontal: 8, textAlign: 'center' },
    statusRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
    statusDot: { color: palette.textSecondary, fontSize: 13 },
    statusMuted: { color: palette.textSecondary, fontSize: 13, fontWeight: '700' },
    topIcon: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 44 },
    row: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    rowBetween: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
    savedBoard: { borderBottomColor: palette.border, borderBottomWidth: 1, gap: 4, minHeight: 56, paddingVertical: 12 },
    selectedPanel: { borderLeftColor: palette.accentText, borderLeftWidth: 2, gap: 8, paddingLeft: 12, paddingVertical: 8 },
    sheetHandle: { alignSelf: 'center', backgroundColor: palette.border, borderRadius: 3, height: 5, marginBottom: 2, width: 48 },
    stack: { gap: 12 },
    shirtSmall: { height: 54, resizeMode: 'contain', width: 60 },
    shirtSmallName: { backgroundColor: fullScreen ? 'rgb(3,35,20)' : palette.surfaceRaised, borderRadius: 6, color: fullScreen ? 'white' : palette.textPrimary, fontSize: 12, fontWeight: '700', lineHeight: 15, marginTop: -8, maxWidth: 78, paddingHorizontal: 6, paddingVertical: 2, textAlign: 'center' },
    shirtSmallNumber: { color: 'rgb(5,62,34)', fontSize: 15, fontWeight: '900', left: 0, position: 'absolute', right: 0, textAlign: 'center', top: 18 },
    shirtWrap: { alignItems: 'center', height: 54, width: 60 },
    statusText: { color: palette.accentText, fontSize: 12, fontWeight: '700' },
    warning: { borderLeftColor: palette.warning, borderLeftWidth: 2, gap: 8, paddingLeft: 12, paddingVertical: 8 },
    workspace: { gap: 8 },
    canvas: { backgroundColor: 'rgb(10,108,47)', flex: 1, gap: 0, overflow: 'hidden' },
    field: { bottom: 112, left: 2, position: 'absolute', right: 2, top: 44 },
    pitchCanvas: { aspectRatio: undefined, borderRadius: 0, borderWidth: 2, flex: 1, height: '100%' },
    canvasFooter: { bottom: 0, left: 0, position: 'absolute', right: 0, zIndex: 25 },
    menuToggle: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 48, position: 'absolute', right: 4, top: 0, zIndex: 45 },
    menuDismiss: { ...StyleSheet.absoluteFillObject, top: 44, zIndex: 34 },
    toolsMenu: { backgroundColor: 'rgb(3,35,20)', borderTopWidth: 0, flexDirection: 'column', gap: 0, paddingTop: 0, position: 'absolute', right: 4, top: 44, width: 200, zIndex: 45 },
    menuItem: { borderBottomColor: 'rgba(255,255,255,0.2)', borderBottomWidth: 1, borderRadius: 0, flex: 0, flexDirection: 'row', gap: 12, justifyContent: 'flex-start', minHeight: 48, paddingHorizontal: 16 },
    canvasText: { color: 'white' },
    canvasUndo: { alignSelf: 'flex-end', backgroundColor: 'rgba(3,35,20,0.94)', paddingHorizontal: 10, position: 'absolute', right: 4, top: 48, zIndex: 30 },
    canvasAlert: { backgroundColor: palette.surface, maxHeight: 140, paddingHorizontal: 8 },
  })
}

function Action({ danger = false, disabled = false, iconKey = '', label, onPress, secondary = false, styles }) {
  const contentStyle = [styles.actionText, secondary && styles.actionTextSecondary, danger && styles.actionTextDanger]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.action, secondary && styles.actionSecondary, danger && styles.actionDanger, disabled && styles.actionDisabled, pressed && { opacity: 0.78 }]}
    >
      {iconKey ? <MaterialIcons name={getMobileIconName(iconKey)} size={20} style={contentStyle} /> : null}
      <Text style={contentStyle}>{label}</Text>
    </Pressable>
  )
}

function Choice({ disabled = false, iconKey = '', label, onPress, selected, styles }) {
  const contentStyle = [styles.chipText, selected && styles.chipTextSelected]
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress} style={[styles.chip, selected && styles.chipSelected, disabled && styles.actionDisabled]}>{iconKey ? <MaterialIcons name={getMobileIconName(iconKey)} size={19} style={contentStyle} /> : null}<Text style={contentStyle}>{label}</Text></Pressable>
}


class FormationPlayerMarker extends Component {
  state = { dragging: false, livePosition: null }
  gestureActive = false
  movedBeforeHold = false
  holdTimer = null
  clearHold = () => {
    clearTimeout(this.holdTimer)
    this.holdTimer = null
  }

  prepareGesture = () => {
    this.clearHold()
    this.movedBeforeHold = false
    if (this.props.canMove) this.holdTimer = setTimeout(() => {
      if (this.movedBeforeHold || !this.props.canMove) return
      this.beginGesture()
      this.setState({ dragging: true })
      Vibration.vibrate(20)
    }, 350)
  }

  clamp = (value) => Math.max(0.04, Math.min(0.96, value))

  beginGesture = () => {
    if (this.gestureActive) return
    this.gestureActive = true
    this.props.onGestureStart?.()
  }

  endGesture = () => {
    this.clearHold()
    if (!this.gestureActive) return
    this.gestureActive = false
    this.props.onGestureEnd?.()
  }

  componentWillUnmount() {
    this.endGesture()
  }

  panResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => this.props.canEdit,
    onMoveShouldSetPanResponder: () => false,
    onPanResponderGrant: this.prepareGesture,
    onPanResponderMove: (_, gesture) => {
      if (!this.gestureActive) {
        if (Math.hypot(gesture.dx, gesture.dy) > 8 || gesture.numberActiveTouches > 1) {
          this.movedBeforeHold = true
          this.clearHold()
        }
        return
      }
      const { canMove, layout, player } = this.props
      if (!canMove || !layout.width || !layout.height) return
      if (Math.abs(gesture.dx) <= 4 && Math.abs(gesture.dy) <= 4) return
      const playerX = getMobileFormationPitchRatio(player.x)
      const playerY = getMobileFormationPitchRatio(player.y)
      this.setState({
        dragging: true,
        livePosition: {
          x: this.clamp(playerX + (gesture.dx / layout.width)),
          y: this.clamp(playerY + (gesture.dy / layout.height)),
        },
      })
    },
    onPanResponderRelease: (_, gesture) => {
      const { canEdit, canMove, layout, onMove, player } = this.props
      const playerX = getMobileFormationPitchRatio(player.x)
      const playerY = getMobileFormationPitchRatio(player.y)
      const moved = this.gestureActive && canMove && layout.width && layout.height && (Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4)
      if (moved) onMove({
        x: this.clamp(playerX + (gesture.dx / layout.width)),
        y: this.clamp(playerY + (gesture.dy / layout.height)),
      })
      else if (canEdit && isFormationMarkerTap(gesture, { dragging: this.gestureActive, movedBeforeHold: this.movedBeforeHold })) this.props.onPress?.()
      this.endGesture()
      this.setState({ dragging: false, livePosition: null })
    },
    onPanResponderTerminate: () => {
      this.endGesture()
      this.setState({ dragging: false, livePosition: null })
    },
    onPanResponderTerminationRequest: () => !this.gestureActive,
    onShouldBlockNativeResponder: () => this.gestureActive,
  })

  render() {
    const { canEdit, canMove, layout, player, removal, selected, styles } = this.props
    const playerX = getMobileFormationPitchRatio(player.x)
    const playerY = getMobileFormationPitchRatio(player.y)
    const position = this.state.livePosition || { x: playerX, y: playerY }
    const visualPosition = getCoachFormationMarkerVisualPosition(position, layout, { markerWidth: 64, markerHeight: 70, anchorY: 25 })
    const goalkeeper = player.positionGroup === 'goalkeeper' || player.slotId === 'gk'
    if (this.props.empty) return (
      <View
        {...this.panResponder.panHandlers}
        accessibilityHint={canEdit ? 'Tap to choose a Player. Hold briefly, then drag to move this custom position.' : 'This position is read-only.'}
        accessibilityLabel={`Add Player at ${getMobileFormationSlotLabel(player)}`}
        accessibilityRole={canEdit ? 'button' : 'image'}
        accessibilityState={{ disabled: !canEdit }}
        onAccessibilityTap={() => { if (canEdit) { this.props.onPress?.() } }}
        style={[styles.emptySlot, !canEdit && styles.actionDisabled, this.state.dragging && { opacity: 0.78 }, { left: `${position.x * 100}%`, top: `${position.y * 100}%` }]}
      >
        <MaterialIcons color="rgb(255,255,255)" name="add" size={24} />
        <Text adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1} style={styles.emptySlotLabel}>{getMobileFormationSlotShortLabel(player)}</Text>
      </View>
    )
    return (
      <View
        {...this.panResponder.panHandlers}
        accessibilityHint={canEdit ? canMove ? 'Tap to change this Player. Hold briefly, then drag to move the Player.' : 'Tap to select this Player.' : 'This player position is read-only.'}
        onAccessibilityTap={() => { if (canEdit) { this.props.onPress() } }}
        accessibilityLabel={`${player.displayName}${player.shirtNumber ? `, shirt ${player.shirtNumber}` : ''}`}
        accessibilityRole={canEdit ? 'button' : 'image'}
        accessibilityState={{ disabled: !canEdit, selected: Boolean(selected || removal) }}
        style={[styles.marker, this.state.dragging && styles.markerDragging, { left: `${visualPosition.x * 100}%`, top: `${visualPosition.y * 100}%` }]}
      >
        <FormationPlayerArtwork name={player.displayName} number={player.shirtNumber} goalkeeper={goalkeeper} shirtKit={this.props.shirtKit} imageUri={this.props.shirtImageUri} styles={styles}>
          {selected || removal || this.state.dragging ? <View pointerEvents="none" style={styles.markerSelection} /> : null}
        </FormationPlayerArtwork>
      </View>
    )
  }
}

function ScrollSafePressable({ onPress, ...props }) {
  const touch = useRef(null)
  const trackMovement = (event) => {
    if (!touch.current) return
    const { pageX, pageY, touches } = event.nativeEvent
    if (Math.hypot(pageX - touch.current.x, pageY - touch.current.y) > 8 || touches?.length > 1) touch.current.cancelled = true
  }
  return <Pressable {...props}
    onTouchStart={(event) => { const { pageX, pageY } = event.nativeEvent; touch.current = { x: pageX, y: pageY, cancelled: false } }}
    onTouchMove={trackMovement}
    onTouchEnd={trackMovement}
    onTouchCancel={() => { if (touch.current) touch.current.cancelled = true }}
    onPress={(event) => { if (!touch.current?.cancelled) onPress?.(event) }}
  />
}


export function CoachFormationBoard({ context, hasScopedRoster = false, initialBoardId = '', localMatchDraft = false, match = null, matches = [], onBack, onBoardSaved, onMarkerGestureEnd, onMarkerGestureStart, onRefreshTeam, palette, players, refreshingTeam = false, registerBackHandler, stale = false, startNew = false, user }) {
  const matchId = normalize(match?.id)
  const saveInFlight = useRef(false)
  const [saveStage, setSaveStage] = useState('')
  const inWorkspace = useContext(CoachFormationWorkspaceContext)
  const fullScreen = Boolean(inWorkspace)
  const styles = useMemo(() => createStyles(palette, fullScreen), [palette, fullScreen])
  const clubId = context?.clubId || user?.clubId
  const [loadedClubKits, setLoadedClubKits] = useState(() => ({ clubId, kits: peekMobileClubKits(clubId) || {} }))
  const clubKits = loadedClubKits.clubId === clubId ? loadedClubKits.kits : peekMobileClubKits(clubId) || {}
  useEffect(() => {
    let active = true
    const updateKits = kits => {
      if (active) setLoadedClubKits({ clubId, kits })
    }
    if (clubId) void loadMobileClubKits(clubId, updateKits).then(updateKits).catch(() => {})
    return () => { active = false }
  }, [clubId])
  const [board, setBoard] = useState(null)
  const [boards, setBoards] = useState([])
  const [busy, setBusy] = useState(false)
  const [draft, setDraftState] = useState(() => createMobileFormationDraft())
  const [error, setError] = useState('')
  const [errorRetry, setErrorRetry] = useState('load')
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState('')
  const [undoMove, setUndoMove] = useState(null)
  const [refreshPending, setRefreshPending] = useState(false)
  const [localMatchDraftReady, setLocalMatchDraftReady] = useState(false)
  const [showCustomSizes, setShowCustomSizes] = useState(false)
  const [presets, setPresets] = useState([])
  const [matchPublications, setMatchPublications] = useState([])
  const [pitchLayout, setPitchLayout] = useState({ height: 475, width: 320 })
  const [serverBoardUnavailable, setServerBoardUnavailable] = useState(false)
  const [offlineViewing, setOfflineViewing] = useState(false)
  const [removalMode, setRemovalMode] = useState(false)
  const [removalIds, setRemovalIds] = useState([])
  const [shared, setShared] = useState(false)
  const [submitStartingSquad, setSubmitStartingSquad] = useState(false)
  const shareScrollRef = useRef(null)
  const titleInputTop = useRef(0)
  const titleInputFocused = useRef(false)
  const revealTitleInput = () => {
    if (titleInputFocused.current) shareScrollRef.current?.scrollTo({ y: Math.max(0, titleInputTop.current - 32), animated: true })
  }
  const [selectedPlayerId, setSelectedPlayerId] = useState('')
  const [activeSlotId, setActiveSlotId] = useState('')
  const [slotSearch, setSlotSearch] = useState('')
  const [showBoards, setShowBoards] = useState(false)
  const [title, setTitleState] = useState(match?.id ? `${match.teamName} v ${match.opponent}` : 'Formation Board')
  const [activeSheet, setActiveSheet] = useState('')
  const [benchExpanded, setBenchExpanded] = useState(true)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [footerHeight, setFooterHeight] = useState(120)
  const [savedContentKey, setSavedContentKey] = useState('')
  const [draftScope, setDraftScope] = useState('')
  const routeScope = getCoachFormationRouteScope(user, context, match?.id)
  const [localState, setLocalState] = useState('idle')
  const [queuedRetryPending, setQueuedRetryPending] = useState(false)
  const [queuedSaveAcknowledged, setQueuedSaveAcknowledged] = useState(false)
  const [restoredDraftKey, setRestoredDraftKey] = useState('')
  const draftWriteSequence = useRef(0)
  const lastDraftWrite = useRef(null)
  const queuedRetryInFlight = useRef(false)
  const editorSnapshotRef = useRef({ draft, title, shared })
  const saveOfflineFormationRef = useRef(null)
  const persistBoardRef = useRef(null)
  editorSnapshotRef.current = { draft, title, shared }
  const editorRevision = useRef(0)
  const loadSequence = useRef(0)
  const pendingSummaries = useRef(null)
  const propsRef = useRef({ context, match, user })
  useEffect(() => {
    propsRef.current = { context, match, user }
  }, [context, match, user])
  const setDraft = useCallback((value) => {
    ++editorRevision.current
    setUndoMove(null)
    setDraftState(value)
  }, [])
  const commitPlayerMove = (nextDraft) => {
    if (nextDraft === draft) return
    setDraft(nextDraft)
    setUndoMove({ before: draft, after: nextDraft })
  }
  useEffect(() => {
    if (!undoMove) return undefined
    const timer = setTimeout(() => setUndoMove(null), 8000)
    return () => clearTimeout(timer)
  }, [undoMove])
  const setTitle = useCallback((value) => {
    ++editorRevision.current
    setTitleState(value)
  }, [])
  const preferenceKey = useMemo(() => createMobileFormationPreferenceKey({ clubId: context.clubId, teamId: context.teamId, userId: user.id }), [context.clubId, context.teamId, user.id])

  const resolvePublications = useCallback(async (nextBoard, actingUser) => ({
    matchItems: nextBoard?.linkedMatchDayId ? await getCoachFormationPublications(actingUser, nextBoard.id) : [],
  }), [])

  const applyBoard = useCallback(async (nextBoard, nextPresets = presets) => {
    const { context: currentContext, user: currentUser } = propsRef.current
    const request = ++loadSequence.current
    const saved = await readCoachOfflineResources(currentUser.id, currentContext, ['formation', 'formations', 'formationPresets', 'formationPublications'], { draftKey: formationDraftKey(nextBoard.id) }).catch(() => null)
    if (!offlineViewing && !nextBoard.currentVersion) {
      try { nextBoard = await getCoachFormationBoard(currentUser, nextBoard.id) }
      catch (error) { if (request !== loadSequence.current) return; throw error }
      if (request !== loadSequence.current) return
      if (!nextBoard) { setError('The saved Formation Board is no longer available.'); return }
      if (nextBoard.linkedMatchDayId !== normalize(propsRef.current.match?.id)) throw new Error('This saved Formation Board belongs to another match.')
    }
    if (request !== loadSequence.current) return
    const localEntry = findFormationLocalDraft(saved?.resources?.formation, '', nextBoard.id)
    const local = nextBoard?.isLocked ? null : localEntry?.[1]
    const nextDraft = local?.draft || createMobileFormationDraft({ board: nextBoard })
    const baseBoard = reconcileCoachFormationDraftAuthority(local?.board || nextBoard, nextBoard)
    const offlineView = offlineViewing ? getCoachOfflineFormationView(saved?.resources, currentContext) : null
    const nextPublications = offlineView
      ? { matchItems: offlineView.publications.filter(item => item.board_id === nextBoard.id) }
      : await resolvePublications(nextBoard, currentUser)
    if (request !== loadSequence.current) return
    setBoard(baseBoard)
    setDraft(nextDraft)
    setTitle(local?.title || nextBoard?.title || 'Formation Board')
    setSavedContentKey(formationContentKey(createMobileFormationDraft({ board: baseBoard }), baseBoard.title))
    setRestoredDraftKey(localEntry?.[0] || '')
    setLocalState(local ? 'saved' : 'idle')
    setMatchPublications(nextPublications.matchItems)
    setShared(local?.shared ?? Boolean(getActiveFormationPublication(nextPublications.matchItems, nextBoard.linkedMatchDayId)))
    setSubmitStartingSquad(local?.submitStartingSquad === true)
    setPresets(nextPresets)
    setSelectedPlayerId('')
    setShowBoards(false)
    setActiveSheet('')
    setRefreshPending(false)
    setServerBoardUnavailable(false)
    setNotice(local ? 'Your unsent changes are restored. Review them before saving to the match.' : '')
    if (!offlineViewing) void saveOfflineFormationRef.current?.({ nextBoard, nextBoards: boards, nextDraft, nextPresets, nextPublications: nextPublications.matchItems }).catch(() => {})
  }, [boards, offlineViewing, presets, resolvePublications, setDraft, setTitle])

  const load = useCallback(async () => {
    const { context: currentContext, match: currentMatch, user: currentUser } = propsRef.current
    const request = ++loadSequence.current
    const isCurrent = () => request === loadSequence.current
    let refreshRevision = editorRevision.current
    let showedCachedBoard = false
    setLoading(true)
    setDraftScope(routeScope)
    setTitle(currentMatch?.id ? `${currentMatch.teamName} v ${currentMatch.opponent}` : 'Formation Board')
    setBoards([])
    setPresets([])
    setSelectedPlayerId('')
    setActiveSlotId('')
    setShowBoards(false)
    setNotice('')
    setRefreshPending(false)
    setLocalMatchDraftReady(false)
    setServerBoardUnavailable(false)
    setOfflineViewing(false)
    setBoard(null)
    setDraft(createMobileFormationDraft())
    setSavedContentKey('')
    setMatchPublications([])
    setShared(false)
    setSubmitStartingSquad(false)
    setQueuedRetryPending(false)
    setQueuedSaveAcknowledged(false)
    setError('')
    const summaries = currentUser.isOfflineProfile ? null : withMobileAsyncTimeout(() => getCoachFormationBoardSummaries(currentUser, currentMatch?.id || ''))
    void summaries?.catch(() => {})
    const explicitBoard = !currentUser.isOfflineProfile && initialBoardId ? getCoachFormationBoard(currentUser, initialBoardId) : null
    void explicitBoard?.catch(() => {})
    const deferSummaries = Boolean(initialBoardId || startNew)
    pendingSummaries.current = summaries && deferSummaries ? { request, promise: summaries } : null
    const remote = currentUser.isOfflineProfile ? null : Promise.all([
      getCoachFormationPresets(currentUser),
      deferSummaries ? Promise.resolve([]) : summaries,
    ])
    void remote?.catch(() => {})
    const newDraftKey = startNew && !initialBoardId ? formationDraftKey('', currentMatch?.id) : ''
    const draftKey = initialBoardId ? formationDraftKey(initialBoardId) : newDraftKey
    const [savedPreference, savedOffline] = await Promise.all([
      AsyncStorage.getItem(preferenceKey).catch(() => null),
      readCoachOfflineResources(currentUser.id, currentContext,
        newDraftKey ? ['formation', 'formationPresets'] : ['formation', 'formations', 'formationPresets', 'formationPublications'],
        draftKey ? { draftKey, blankMatchId: newDraftKey ? currentMatch?.id : undefined } : undefined)
        .catch(() => localMatchDraft ? false : null),
    ])
    if (!isCurrent()) return
    if (savedOffline === false) {
      setServerBoardUnavailable(true)
      setErrorRetry('load')
      setError('Your saved draft could not be read from this phone. Try again before editing.')
      setLoading(false)
      return
    }
    const savedFormation = savedOffline?.resources?.formation
    const newDraft = newDraftKey ? savedFormation?.localDrafts?.[newDraftKey] : null
    const localEntry = newDraftKey ? (newDraft ? [newDraftKey, { ...newDraft, board: null }] : null)
      : findFormationLocalDraft(savedFormation, currentMatch?.id || '', initialBoardId)
    const localDraft = localEntry?.[1]
    const cacheMatchesRoute = !newDraftKey && String(savedFormation?.matchDayId || '') === String(currentMatch?.id || '')
      && (!initialBoardId || savedFormation?.board?.id === initialBoardId)
    const restoredBoardId = initialBoardId || localDraft?.board?.id || (cacheMatchesRoute ? savedFormation?.board?.id : '') || ''
    const currentPendingKey = `${currentMatch?.id || ''}:${restoredBoardId || 'new'}`
    const legacyPending = savedFormation?.pendingSave
    const pendingSaves = savedFormation?.pendingSaves || {}
    const newBoardQueueKey = `${currentMatch?.id || ''}:new`
    const pendingNewBoard = !initialBoardId && !localDraft?.board?.id
      ? pendingSaves[newBoardQueueKey] || Object.values(pendingSaves).find(item => item.queueKey === newBoardQueueKey)
      : null
    const pendingSave = pendingNewBoard || pendingSaves[currentPendingKey]
      || (legacyPending?.matchDayId === normalize(currentMatch?.id) && String(legacyPending.boardId || '') === restoredBoardId ? legacyPending : null)
    setQueuedRetryPending(Boolean(pendingSave))
    setQueuedSaveAcknowledged(Boolean(pendingSave?.acknowledged))
    const restored = localDraft || (pendingSave ? { board: pendingSave.board || null, draft: pendingSave.draft, title: pendingSave.title, shared: pendingSave.shared, submitStartingSquad: pendingSave.submitStartingSquad } : null)
    const preference = parseMobileFormationPreferences(savedPreference) || { gameFormat: '11v11', presetKey: '11v11-4-4-2' }
    const savedPresets = savedFormation?.presets?.length ? savedFormation.presets : savedOffline?.resources?.formationPresets || []
    const gameFormat = restored?.draft?.gameFormat || preference.gameFormat
    const requestedPreset = restored?.draft?.presetKey || preference.presetKey
    const cachedPreset = savedPresets.find(preset => preset.key === requestedPreset)
    const customPreset = { displayName: 'Custom', gameFormat, key: `${gameFormat}-custom` }
    const canStartLocalMatchDraft = Boolean(localMatchDraft && currentMatch?.id && newDraftKey && savedOffline && !pendingSave
      && (!restored?.draft || cachedPreset || requestedPreset === customPreset.key))
    if (canStartLocalMatchDraft) {
      const draftTitle = `${currentMatch.teamName} v ${currentMatch.opponent}`
      const localPreset = cachedPreset || customPreset
      const localPresets = cachedPreset ? savedPresets : [...savedPresets.filter(preset => preset.key !== customPreset.key), customPreset]
      const blankDraft = createMobileFormationDraft({ gameFormat, presetKey: localPreset.key })
      setDraftScope(routeScope)
      setPresets(localPresets)
      setDraft(restored?.draft || blankDraft)
      setTitle(restored?.title || draftTitle)
      setSavedContentKey(formationContentKey(blankDraft, draftTitle))
      setRestoredDraftKey(localEntry?.[0] || '')
      setLocalState(restored ? 'saved' : 'idle')
      setShared(restored?.shared === true)
      setSubmitStartingSquad(restored?.submitStartingSquad === true)
      setActiveSheet('')
      setLocalMatchDraftReady(true)
      setRefreshPending(true)
      showedCachedBoard = true
      setLoading(false)
    } else if (restored?.draft || (cacheMatchesRoute && savedFormation?.draft)) {
      const cachedBoard = restored ? restored.board || null : savedFormation.board || null
      const cachedDraft = restored?.draft || savedFormation.draft
      const cachedTitle = restored?.title || cachedBoard?.title || 'Formation Board'
      setDraftScope(routeScope)
      setBoard(cachedBoard)
      setBoards(Array.isArray(savedFormation.boards) ? savedFormation.boards : [])
      setDraft(cachedDraft)
      setSavedContentKey(cachedBoard ? formationContentKey(createMobileFormationDraft({ board: cachedBoard }), cachedBoard.title) : formationContentKey(createMobileFormationDraft({ gameFormat: cachedDraft.gameFormat, presetKey: cachedDraft.presetKey }), currentMatch?.id ? `${currentMatch.teamName} v ${currentMatch.opponent}` : 'Formation Board'))
      setRestoredDraftKey(localEntry?.[0] || '')
      setLocalState(restored ? 'saved' : 'idle')
      setPresets(Array.isArray(savedFormation.presets) ? savedFormation.presets : [])
      setMatchPublications(Array.isArray(savedFormation.matchPublications) ? savedFormation.matchPublications : [])
      setShared(restored?.shared ?? Boolean(getActiveFormationPublication(savedFormation.matchPublications || [], currentMatch?.id)))
      setSubmitStartingSquad(restored?.submitStartingSquad === true)
      setTitle(cachedTitle)
      setActiveSheet('')
      setRefreshPending(true)
      showedCachedBoard = true
      refreshRevision = editorRevision.current
      setLoading(false)
    }
    try {
      if (currentUser.isOfflineProfile) throw new Error('offline')
      const [nextPresets, nextBoards] = await remote
      if (!isCurrent()) return
      const matchingPreset = nextPresets.find((preset) => preset.key === preference.presetKey)
        || nextPresets.find((preset) => preset.key === '11v11-4-4-2')
        || nextPresets.find((preset) => preset.gameFormat === '11v11')
        || nextPresets[0]
      const cachedBoardId = cacheMatchesRoute ? normalize(savedFormation?.board?.id) : ''
      const routeMatchId = normalize(currentMatch?.id)
      const selectedId = initialBoardId || restored?.board?.id || pendingSave?.boardId || cachedBoardId || (routeMatchId && !newDraftKey ? nextBoards[0]?.id : '')
      const selectedBoard = selectedId ? await (initialBoardId ? explicitBoard : getCoachFormationBoard(currentUser, selectedId)) : null
      if (!isCurrent()) return
      const validSelected = selectedBoard?.linkedMatchDayId === routeMatchId ? selectedBoard : null
      if (deferSummaries && validSelected) nextBoards.push(validSelected)
      const refreshedCachedBoard = cachedBoardId === validSelected?.id ? validSelected : null
      const linkedBoard = validSelected
      const attemptedDraft = pendingSave || (restored?.board ? { boardId: restored.board.id, draft: restored.draft, title: restored.title } : null)
      const pendingTime = pendingSave?.startedAt ? Date.parse(pendingSave.startedAt) : NaN
      const pendingThreshold = Number.isFinite(pendingTime) ? new Date(pendingTime - (2 * 60 * 1000)).toISOString() : null
      const candidates = attemptedDraft && !attemptedDraft.boardId && pendingThreshold
        ? await getCoachFormationRecoveryCandidates(currentUser, routeMatchId, pendingThreshold)
        : validSelected ? [validSelected] : []
      if (!isCurrent()) return
      const attemptedCreatorId = normalize(attemptedDraft?.createdByProfileId) || currentUser.id
      const recoveredBoard = attemptedDraft ? candidates.find(candidate => (
        candidate.linkedMatchDayId === routeMatchId
        && (attemptedDraft.boardId ? candidate.id === attemptedDraft.boardId : candidate.createdByProfileId === attemptedCreatorId)
        && formationMatchesBoard(attemptedDraft.draft, attemptedDraft.title, candidate)
      )) || null : null
      // Keep the restored base version so a concurrent coach edit still conflicts.
      const canonicalRestoredBoard = restored?.board?.id === validSelected?.id ? validSelected : null
      let nextBoard = recoveredBoard || (canonicalRestoredBoard?.isLocked ? canonicalRestoredBoard : restored ? reconcileCoachFormationDraftAuthority(restored.board || null, canonicalRestoredBoard) : linkedBoard)
      const upgradedLockedBoard = Boolean(nextBoard?.isLocked && canonicalRestoredBoard && !canonicalRestoredBoard.isLocked)
      if (upgradedLockedBoard) nextBoard = canonicalRestoredBoard
      if (initialBoardId && !restored && !pendingSave) nextBoard = linkedBoard
      let nextDraft = (nextBoard?.isLocked || upgradedLockedBoard ? createMobileFormationDraft({ board: nextBoard }) : restored?.draft || pendingSave?.draft)
        || createMobileFormationDraft({ board: nextBoard, gameFormat: matchingPreset?.gameFormat || preference.gameFormat, presetKey: matchingPreset?.key || preference.presetKey })
      let nextPublications = await resolvePublications(nextBoard, currentUser)
      if (!isCurrent()) return
      const recoveredPublication = getActiveFormationPublication(nextPublications.matchItems, currentMatch?.id)
      const recoveredAudienceMatches = pendingSave?.shared
        ? Boolean(recoveredPublication && (recoveredPublication.board_version_id ?? recoveredPublication.boardVersionId) === recoveredBoard?.currentVersionId)
        : !recoveredPublication
      const recoveredSave = recoveredBoard && recoveredAudienceMatches
      const unresolvedPendingSave = recoveredSave
        ? pendingSave?.submitStartingSquad && !pendingSave.startingSquadSubmitted
          ? { ...pendingSave, acknowledged: true, board: recoveredBoard, boardId: recoveredBoard.id }
          : null
        : pendingSave
      if (unresolvedPendingSave && !pendingSave.boardId && nextBoard?.isLocked && !recoveredAudienceMatches) {
        nextBoard = null
        nextDraft = pendingSave.draft
        nextPublications = { matchItems: [] }
      }
      setQueuedRetryPending(Boolean(unresolvedPendingSave))
      setQueuedSaveAcknowledged(Boolean(unresolvedPendingSave?.acknowledged))
      const keepEditor = canStartLocalMatchDraft || (showedCachedBoard && editorRevision.current !== refreshRevision)
      const cachedBoardUnavailable = (showedCachedBoard && cachedBoardId && !restored && !refreshedCachedBoard)
        || Boolean(restored?.board?.id && !canonicalRestoredBoard)
        || (initialBoardId && !linkedBoard)
      setDraftScope(routeScope)
      setBoards(nextBoards)
      setPresets(previous => canStartLocalMatchDraft
        ? [...nextPresets, ...previous.filter(preset => !nextPresets.some(next => next.key === preset.key))]
        : nextPresets)
      setMatchPublications(nextPublications.matchItems)
      if (!keepEditor) {
        setBoard(nextBoard)
        setShared(restored?.shared ?? pendingSave?.shared ?? Boolean(getActiveFormationPublication(nextPublications.matchItems, currentMatch?.id)))
        setSubmitStartingSquad(restored?.submitStartingSquad ?? pendingSave?.submitStartingSquad ?? false)
        setDraft(nextDraft)
        const nextTitle = (nextBoard?.isLocked ? nextBoard.title : restored?.title || pendingSave?.title) || nextBoard?.title || (currentMatch?.id ? `${currentMatch.teamName} v ${currentMatch.opponent}` : 'Formation Board')
        setSavedContentKey(nextBoard ? formationContentKey(createMobileFormationDraft({ board: nextBoard }), nextBoard.title) : formationContentKey(createMobileFormationDraft({ gameFormat: nextDraft.gameFormat, presetKey: nextDraft.presetKey }), currentMatch?.id ? `${currentMatch.teamName} v ${currentMatch.opponent}` : 'Formation Board'))
        setRestoredDraftKey(localEntry?.[0] || '')
        setLocalState(restored ? 'saved' : 'idle')
        setTitle(nextTitle)
        setNotice(recoveredBoard
          ? 'The previous server save was found. Your Formation Board is ready.'
          : restored || unresolvedPendingSave
            ? 'Your unsent Formation Board is restored from this device. Review the lineup, then save it to the match.'
            : cachedBoardUnavailable
              ? 'The cached Formation Board is no longer available to this account. It was not restored or sent.'
            : '')
      }
      setRefreshPending(false)
      setServerBoardUnavailable(Boolean(cachedBoardUnavailable))
      setLoading(false)
      if (deferSummaries && summaries) void summaries.then(items => {
        if (isCurrent()) setBoards(previous => [...previous.filter(item => !items.some(candidate => candidate.id === item.id)), ...items])
      }).catch(() => {})
      if (!keepEditor) {
        const pendingForWrite = pendingSave ? unresolvedPendingSave : undefined
        await saveOfflineFormationRef.current?.({ nextBoard, nextBoards, nextDraft, nextPresets, nextPublications: nextPublications.matchItems, pendingSave: pendingForWrite, pendingQueueKey: pendingSave?.queueKey }).catch(() => {})
      }
    } catch (loadError) {
      if (!isCurrent()) return
      const offlineView = !newDraftKey && isRetryableFormationSaveError(loadError)
        ? getCoachOfflineFormationView(savedOffline?.resources, currentContext, { matchId: currentMatch?.id || '', boardId: initialBoardId }) : null
      if (offlineView && !restored?.draft && !(cacheMatchesRoute && savedFormation?.draft)) {
        const nextBoard = offlineView.board
        const nextDraft = createMobileFormationDraft({ board: nextBoard })
        setBoards(offlineView.boards)
        setPresets(offlineView.presets)
        setBoard(nextBoard)
        setDraft(nextDraft)
        setTitle(nextBoard?.title || 'Saved Formation Boards')
        setMatchPublications(offlineView.publications.filter(item => item.board_id === nextBoard?.id))
        setSavedContentKey(nextBoard ? formationContentKey(nextDraft, nextBoard.title) : '')
        setOfflineViewing(true)
        setRefreshPending(false)
        setServerBoardUnavailable(false)
        setNotice('Viewing saved Formation Boards. Connect to refresh or make changes.')
        setError('')
        return
      }
      const denied = loadError?.code === '42501' || loadError?.status === 403 || loadError?.statusCode === 403 || /permission denied|row.level security|not authori[sz]ed/i.test(String(loadError?.message || ''))
      if (canStartLocalMatchDraft) {
        setRefreshPending(false)
        if (denied) {
          setServerBoardUnavailable(true)
          setNotice('Team access could not be confirmed. Any edits already saved on this phone remain in your draft.')
        }
        return
      }
      if (denied) setServerBoardUnavailable(true)
      if (restored?.draft || (cacheMatchesRoute && savedFormation?.draft)) {
        if (pendingSave) setNotice('Your unsent Formation Board is saved on this device. Connect when you are ready to finish saving it.')
        setQueuedRetryPending(Boolean(pendingSave))
        setQueuedSaveAcknowledged(Boolean(pendingSave?.acknowledged))
        setRefreshPending(false)
        setErrorRetry('load')
        setError(getCoachFriendlyError(loadError, 'The Formation Board could not be refreshed. Try again when connected.'))
      } else {
        setErrorRetry('load')
        setError(getCoachFriendlyError(loadError, 'The Formation Board could not be loaded.'))
      }
    } finally { if (isCurrent()) setLoading(false) }
  }, [initialBoardId, localMatchDraft, preferenceKey, resolvePublications, routeScope, setDraft, setTitle, startNew])

  useEffect(() => {
    const requests = loadSequence
    const writes = draftWriteSequence
    void load()
    return () => { ++requests.current; ++writes.current }
  }, [load])

  const selectedIds = useMemo(() => getMobileFormationSelectedPlayerIds(draft), [draft])
  const currentPreset = presets.find((preset) => preset.key === draft.presetKey)
    || presets.find((preset) => preset.gameFormat === draft.gameFormat)
    || null
  const currentPresetSlots = useMemo(() => getMobileFormationDraftSlots(draft, currentPreset), [currentPreset, draft])
  const activeSlot = currentPresetSlots.find((slot) => slot.id === activeSlotId) || null
  const activeSlotPlayer = draft.placements.find((player) => player.slotId === activeSlotId) || null
  const selectedBenchPlayer = draft.bench.find((player) => player.playerId === selectedPlayerId) || null
  const displayedBench = sortFormationBench(draft.bench)
  const filteredSlotPlayers = players.filter((player) => player.playerName.toLowerCase().includes(slotSearch.trim().toLowerCase()))
  const linkedMatchId = board?.linkedMatchDayId || ''
  const linkedMatch = (match?.id === linkedMatchId ? match : null) || matches.find((candidate) => candidate.id === linkedMatchId) || null
  const availabilityMatch = linkedMatch || match || null
  const displayedShirtKit = getFormationBoardShirtKit(draft.shirtKit, clubKits, availabilityMatch?.shirtChoice)
  const savedKitVersionId = board?.currentVersion?.id || board?.currentVersionId || ''
  const savedKitPath = board?.currentVersion?.shirtKit?.imagePath || ''
  const kitPath = displayedShirtKit?.imagePath === savedKitPath ? savedKitPath : ''
  const kitScope = JSON.stringify([user?.id, context?.id, context?.authorityId, context?.authoritySource, context?.role, savedKitVersionId, kitPath])
  const [savedKitImage, setSavedKitImage] = useState({ scope: '', uri: '' })
  useEffect(() => {
    let active = true
    if (savedKitVersionId && kitPath) void resolveCoachSavedKit(user, context, savedKitVersionId, kitPath)
      .then(uri => { if (active) setSavedKitImage({ scope: kitScope, uri }) }).catch(() => {})
    return () => { active = false }
  }, [user, context, savedKitVersionId, kitPath, kitScope])
  const savedKitImageUri = savedKitImage.scope === kitScope ? savedKitImage.uri : ''

  const availabilityRows = availabilityMatch?.playerAvailability || []
  const activePublication = getActiveFormationPublication(matchPublications, linkedMatchId)
  const hasEditAuthority = !offlineViewing && !user.isOfflineProfile && !stale && canEditCoachFormationBoard(user)
  const canEditLocalMatchDraft = localMatchDraftReady && hasScopedRoster && draftScope === routeScope
    && !board && !serverBoardUnavailable && canEditCoachFormationBoard(user)
  const boardAllowsEditing = !serverBoardUnavailable && !board?.isLocked && board?.canEdit !== false
  const canFinishConfirmedSave = hasEditAuthority && !refreshPending && !serverBoardUnavailable && !(localMatchDraft && refreshingTeam)
  const canSaveOnline = canFinishConfirmedSave && boardAllowsEditing
  const canEdit = canSaveOnline || canEditLocalMatchDraft
  const onlineAuthority = useRef(null)
  onlineAuthority.current = { routeScope, canSaveOnline, canFinishConfirmedSave }
  const capacity = getMobileFormationCapacity(draft.gameFormat)
  const availablePlayers = getMobileAvailableFormationPlayers(players, availabilityRows)
  const contentKey = formationContentKey(draft, title)
  const hasUnsavedChanges = Boolean(savedContentKey && (contentKey !== savedContentKey || shared !== Boolean(activePublication)))
  const matchBoards = boards.filter((item) => item.linkedMatchDayId === matchId)
  const currentDraftKey = restoredDraftKey || formationDraftKey(board?.id, match?.id)
  const saveLabel = getFormationSaveLabel({ board, dirty: hasUnsavedChanges, localState, publication: activePublication })

  const writeCurrentDraft = useCallback(() => {
    const { context: currentContext, match: currentMatch, user: currentUser } = propsRef.current
    const entry = hasUnsavedChanges ? {
      board, draft, title, shared, submitStartingSquad, workflowStep: 'lineup', matchDayId: currentMatch?.id || '', savedAt: new Date().toISOString(),
    } : null
    const fields = [loadSequence.current, routeScope, currentDraftKey, board, draft, title, shared, submitStartingSquad, hasUnsavedChanges]
    const previous = lastDraftWrite.current
    if (previous && fields.every((field, index) => Object.is(field, previous.fields[index]))) return previous.promise
    const promise = saveCoachFormationLocalDraft(currentUser.id, currentContext, currentDraftKey, entry)
    lastDraftWrite.current = { fields, promise }
    void promise.catch(() => {
      if (lastDraftWrite.current?.promise === promise) lastDraftWrite.current = null
    })
    return promise
  }, [board, currentDraftKey, draft, hasUnsavedChanges, routeScope, shared, submitStartingSquad, title])

  const handleBack = useCallback(async () => {
    if (!onBack || saveInFlight.current || queuedRetryInFlight.current) return
    if (!hasUnsavedChanges || draftScope !== routeScope) {
      onBack()
      return
    }
    const sequence = ++draftWriteSequence.current
    setBusy(true)
    setError('')
    setLocalState('saving')
    try {
      await writeCurrentDraft()
      if (sequence !== draftWriteSequence.current) return
      setLocalState('saved')
      onBack()
    } catch {
      if (sequence !== draftWriteSequence.current) return
      setLocalState('failed')
      setErrorRetry('back')
      setError('These changes could not be protected on this device. Retry before leaving the Formation Board.')
    } finally {
      if (sequence === draftWriteSequence.current) setBusy(false)
    }
  }, [draftScope, hasUnsavedChanges, onBack, routeScope, writeCurrentDraft])

  useEffect(() => {
    registerBackHandler?.(handleBack)
    return () => registerBackHandler?.(null)
  }, [handleBack, registerBackHandler])

  useEffect(() => {
    if (!canEdit || loading || busy || !savedContentKey || draftScope !== routeScope) return
    if (localMatchDraftReady && !hasUnsavedChanges && !restoredDraftKey && lastDraftWrite.current?.fields[0] !== loadSequence.current) return
    const sequence = ++draftWriteSequence.current
    if (hasUnsavedChanges) setLocalState('saving')
    void writeCurrentDraft().then(() => {
      if (sequence === draftWriteSequence.current) setLocalState(hasUnsavedChanges ? 'saved' : 'idle')
    }).catch(() => {
      if (sequence === draftWriteSequence.current) setLocalState('failed')
    })
  }, [busy, canEdit, draftScope, hasUnsavedChanges, loading, localMatchDraftReady, restoredDraftKey, routeScope, savedContentKey, writeCurrentDraft])

  const confirmDraftReplacement = (action) => {
    if (!hasUnsavedChanges || !canEdit) { void action(); return }
    Alert.alert('Discard these changes?', 'These edits have not been saved to the match. Keep editing to save them first.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard changes', style: 'destructive', onPress: async () => {
        try {
          ++draftWriteSequence.current
          lastDraftWrite.current = null
          await saveCoachFormationLocalDraft(user.id, context, currentDraftKey, null)
          await action()
        } catch { setError('The board could not be switched safely. Your changes are still open.') }
      } },
    ])
  }
  const rememberPreset = (nextDraft) => {
    if (!canEdit) return
    setDraft(nextDraft)
    setSelectedPlayerId('')
    void AsyncStorage.setItem(preferenceKey, serializeMobileFormationPreferences(nextDraft)).catch(() => {})
  }

  const chooseFormat = (gameFormat, custom = false) => {
    if (!canEdit) return
    setShowCustomSizes(custom)
    const key = `${gameFormat}-custom`
    const preset = custom
      ? presets.find(candidate => candidate.key === key)
      : presets.find(candidate => candidate.key === `${gameFormat}-4-4-2`) || presets.find(candidate => candidate.gameFormat === gameFormat)
    const next = preset || { displayName: 'Custom', gameFormat, key }
    if (!preset) setPresets(previous => [...previous, next])
    if (next.key !== draft.presetKey) rememberPreset(applyMobileFormationPreset(draft, next))
  }

  const startNewBoard = () => {
    if (!hasEditAuthority || refreshPending) return
    const preset = presets.find((candidate) => candidate.key === draft.presetKey) || presets[0]
    const nextDraft = createMobileFormationDraft({ gameFormat: preset?.gameFormat || '11v11', presetKey: preset?.key || '11v11-4-4-2' })
    setBoard(null)
    setDraft(nextDraft)
    const nextTitle = matchId ? `Lineup ${matchBoards.length + 1}` : `Formation Board ${matchBoards.length + 1}`
    setTitle(nextTitle)
    setSavedContentKey(formationContentKey(nextDraft, nextTitle))
    setRestoredDraftKey('')
    setLocalState('idle')
    setMatchPublications([])
    setShared(false)
    setSubmitStartingSquad(false)
    setSelectedPlayerId('')
    setShowBoards(false)
    setActiveSheet('')
    setServerBoardUnavailable(false)
    setNotice('New Formation Board ready. Tap any pitch position to choose a Player.')
  }

  const saveOfflineFormation = async ({ nextBoard = board, nextBoards = boards, nextDraft = draft, nextPresets = presets, nextPublications = matchPublications, pendingSave, pendingQueueKey, clearDraftKey, clearDraftContent } = {}) => {
    const existing = await readCoachOfflineResources(user.id, context, ['formation', 'formations'], { skipDrafts: true }).catch(() => null)
    const snapshots = new Map()
    for (const item of [...(existing?.resources?.formations || []), ...(existing?.resources?.formation?.boards || [])]) {
      if (item?.id && item.currentVersion) snapshots.set(item.id, item)
    }
    for (const item of nextBoards) if (item?.id && item.currentVersion) snapshots.set(item.id, item)
    if (nextBoard?.id && nextBoard.currentVersion) snapshots.set(nextBoard.id, nextBoard)
    const cachedBoards = [...nextBoards.map(item => snapshots.get(item.id) || item), ...[...snapshots.values()].filter(item => !nextBoards.some(candidate => candidate.id === item.id))]
    const pendingKey = `${match?.id || ''}:${pendingSave?.boardId || nextBoard?.id || board?.id || 'new'}`
    const pendingSaveChanges = pendingSave === undefined ? undefined : {
      ...((pendingSave?.queueKey || pendingQueueKey) ? { [pendingSave?.queueKey || pendingQueueKey]: null } : {}),
      [pendingKey]: pendingSave,
    }
    await saveCoachOfflineResources(user.id, context, {
      formation: {
        board: nextBoard,
        boards: cachedBoards,
        clearDraftKey,
        clearDraftContent,
        draft: nextDraft,
        matchDayId: match?.id || '',
        matchPublications: nextPublications,
        pendingSave: pendingSave === undefined ? undefined : pendingSave,
        pendingSaveChanges,
        presets: nextPresets,
      },
    })
  }
  saveOfflineFormationRef.current = saveOfflineFormation

  const reconcilePendingBoard = async (pendingSave) => {
    if (!pendingSave) return null
    if (!pendingSave.startedAt || !normalize(pendingSave.title)) throw new Error('The earlier save cannot be checked safely. Your changes remain on this phone for review.')
    const threshold = new Date(pendingSave.startedAt).getTime() - (2 * 60 * 1000)
    if (!Number.isFinite(threshold)) throw new Error('The earlier save cannot be checked safely. Your changes remain on this phone for review.')
    const createdByProfileId = normalize(pendingSave.createdByProfileId) || user.id
    const items = await getCoachFormationRecoveryCandidates(user, matchId, new Date(threshold).toISOString())
    const candidate = items.find((candidate) => (
      candidate.linkedMatchDayId === matchId
      && candidate.createdByProfileId === createdByProfileId
      && new Date(candidate.createdAt || 0).getTime() >= threshold
      && formationMatchesBoard(pendingSave.draft, pendingSave.title, candidate)
    )) || null
    if (!candidate) return null
    if (!matchId) return { board: candidate, boards: [candidate, ...boards.filter(item => item.id !== candidate.id)], publications: [] }
    const publications = await resolvePublications(candidate, user)
    const publication = getActiveFormationPublication(publications.matchItems, matchId)
    const audienceMatches = pendingSave.shared
      ? Boolean(publication && (publication.board_version_id ?? publication.boardVersionId) === candidate.currentVersionId)
      : !publication
    return audienceMatches ? { board: candidate, boards: [candidate, ...boards.filter(item => item.id !== candidate.id)], publications: publications.matchItems } : null
  }

  const persistBoard = async ({ queuedSave = null, queuedEditorRevision = null } = {}) => {
    if (!canSaveOnline && !(queuedSave?.acknowledged && canFinishConfirmedSave)) throw new Error(board?.isLocked ? 'Saved boards cannot be edited. Create a new board for a different lineup.' : 'Team access must be checked before saving this lineup online.')
    const saveBoard = queuedSave ? queuedSave.board || null : board
    const saveDraft = queuedSave?.draft || (displayedShirtKit === draft.shirtKit ? draft : { ...draft, shirtKit: displayedShirtKit })
    const requestedTitle = normalize(queuedSave?.requestedTitle || queuedSave?.title || title) || 'Formation Board'
    const saveShared = Boolean(matchId && (queuedSave ? queuedSave.shared === true : shared))
    const saveStartingSquad = Boolean(matchId && (queuedSave ? queuedSave.submitStartingSquad === true : submitStartingSquad))
    if (saveBoard?.linkedMatchDayId && saveBoard.linkedMatchDayId !== matchId) throw new Error('This board belongs to another match.')
    const operation = loadSequence.current
    const requireActiveBoard = () => {
      if (operation === loadSequence.current) return
      const changed = new Error('The active Formation Board changed.')
      changed.code = 'formation_navigation_changed'
      throw changed
    }
    const requireOnlineAuthority = async ({ confirmed = false } = {}) => {
      if (user.waitForCoachAuthority) await withMobileAsyncTimeout(() => user.waitForCoachAuthority())
      requireActiveBoard()
      const authority = onlineAuthority.current
      if (authority.routeScope !== routeScope || !(confirmed ? authority.canFinishConfirmedSave : authority.canSaveOnline)) {
        throw new Error('Team access must be checked before saving this lineup online.')
      }
    }
    if (localMatchDraftReady && !saveBoard && !queuedSave) await writeCurrentDraft()
    const cachedBeforeSave = !saveBoard && !queuedSave ? await readCoachOfflineResources(user.id, context, ['formation']).catch(() => null) : null
    requireActiveBoard()
    const cachedFormation = cachedBeforeSave?.resources?.formation
    const cachedPending = cachedFormation?.pendingSaves?.[`${matchId}:${saveBoard?.id || 'new'}`] || cachedFormation?.pendingSave
    const previousPendingSave = queuedSave || (String(cachedPending?.matchDayId || '') === matchId
      && String(cachedPending?.boardId || '') === String(saveBoard?.id || '')
      && cachedPending?.draft
      && [saveDraft, draft].some(candidate => formationContentKey(cachedPending.draft, cachedPending.requestedTitle || cachedPending.title) === formationContentKey(candidate, requestedTitle))
      && cachedPending.submitStartingSquad === saveStartingSquad
      ? cachedPending : null)
    let competingBoards = matchBoards
    const summaries = pendingSummaries.current
    const pendingNames = summaries?.request === operation ? summaries.promise : null
    const nameChanged = normalize(saveBoard?.title).toLowerCase() !== requestedTitle.toLowerCase()
    if (!previousPendingSave && nameChanged && (pendingNames || (localMatchDraft && !saveBoard))) {
      setSaveStage('Checking saved board names')
      void writeCurrentDraft().catch(() => {})
      const fetchNames = () => getCoachFormationBoardSummaries(user, matchId)
      const latest = await withMobileAsyncTimeout(
        () => pendingNames ? pendingNames.catch(fetchNames) : fetchNames(),
        { timeoutMs: 4000, timeoutMessage: 'Saved board names are still loading. Try saving again in a moment.' },
      )
      requireActiveBoard()
      competingBoards = [...latest, ...matchBoards]
      setSaveStage('Saving draft on this device')
    }
    competingBoards = competingBoards.filter(candidate => candidate.id !== saveBoard?.id)
    const saveTitle = previousPendingSave?.title || (!nameChanged
      ? requestedTitle : getDistinctFormationTitle(requestedTitle, competingBoards))
    const pendingSave = queuedSave || {
      board: saveBoard || null,
      boardId: saveBoard?.id || '',
      createdByProfileId: normalize(previousPendingSave?.createdByProfileId) || normalize(saveBoard?.createdByProfileId) || user.id,
      draft: saveDraft,
      expectedVersionNumber: saveBoard?.currentVersionNumber ?? null,
      matchDayId: matchId,
      queueKey: `${matchId}:${saveBoard?.id || 'new'}`,
      shared: saveShared,
      submitStartingSquad: saveStartingSquad,
      startedAt: !saveBoard && previousPendingSave?.startedAt ? previousPendingSave.startedAt : new Date().toISOString(),
      requestedTitle,
      title: saveTitle,
    }
    let nextBoard = saveBoard
    let recovered = null
    let serverAcknowledged = Boolean(queuedSave?.acknowledged)
    let acknowledgedPendingSave = queuedSave?.acknowledged ? queuedSave : null
    let savedLocally = false
    if (!queuedSave) {
      const startedAt = coachTimingClock()
      await saveOfflineFormation({ pendingSave }).then(() => { savedLocally = true }).catch(() => {})
      recordCoachPerformanceSample({ name: 'formation.cache', durationMs: coachTimingClock() - startedAt, status: savedLocally ? 'success' : 'error' })
    }
    setSaveStage('Saving board')
    try {
      requireActiveBoard()
      if (!queuedSave?.acknowledged && !nextBoard) {
        recovered = await reconcilePendingBoard(queuedSave || previousPendingSave)
        if (recovered) {
          nextBoard = recovered.board
          serverAcknowledged = true
        }
      }
      requireActiveBoard()
      if (!queuedSave?.acknowledged) {
        if (!serverAcknowledged) {
          await requireOnlineAuthority()
          const startedAt = coachTimingClock()
          let saved = false
          try {
            if (matchId) nextBoard = await saveCoachMatchFormationBoard(user, match, nextBoard, saveDraft, saveTitle, saveShared)
            else if (nextBoard) nextBoard = await saveCoachFormationBoard(user, nextBoard, saveDraft, saveTitle)
            else nextBoard = await createCoachFormationBoard(user, null, saveDraft, saveTitle)
            saved = true
          } finally {
            recordCoachPerformanceSample({ name: 'formation.board', durationMs: coachTimingClock() - startedAt, status: saved ? 'success' : 'error' })
          }
        }
        serverAcknowledged = true
        requireActiveBoard()
        acknowledgedPendingSave = {
          ...pendingSave,
          acknowledged: true,
          board: nextBoard,
          boardId: nextBoard.id,
          expectedVersionNumber: nextBoard.currentVersionNumber,
          shared: recovered ? (queuedSave || previousPendingSave).shared === true : saveShared,
        }
        if (saveStartingSquad) await saveOfflineFormation({ nextBoard, pendingSave: acknowledgedPendingSave }).catch(() => {})
      }
      if (saveStartingSquad && !queuedSave?.startingSquadSubmitted) {
        await requireOnlineAuthority({ confirmed: true })
        setSaveStage('Submitting starting squad')
        const startedAt = coachTimingClock()
        let submitted = false
        try {
          await submitCoachMatchStartingSquad(user, match, nextBoard)
          submitted = true
        } catch (submitError) {
          if (isRetryableFormationSaveError(submitError)) throw submitError
          const failure = new Error(`Formation Board saved to this match, but the starting squad was not submitted. ${submitError.message}`)
          failure.code = 'starting_squad_submit_failed'
          throw failure
        } finally {
          recordCoachPerformanceSample({ name: 'formation.squad', durationMs: coachTimingClock() - startedAt, status: submitted ? 'success' : 'error' })
        }
        acknowledgedPendingSave = { ...acknowledgedPendingSave, startingSquadSubmitted: true }
        await saveOfflineFormation({ nextBoard, pendingSave: acknowledgedPendingSave }).catch(() => {})
      }
      // Retain a confirmed server identity even if refresh or local storage fails.
      setBoard(nextBoard)
      setActiveSheet((sheet) => sheet === 'share' ? '' : sheet)
      // The match save commits the board and its audience together. Only a resumed
      // acknowledgement needs to check whether that earlier save is still current.
      let nextBoards = recovered?.boards || [nextBoard, ...boards.filter((candidate) => candidate.id !== nextBoard.id)]
      let nextPublications = recovered?.publications || (saveShared ? [{ match_day_id: matchId, board_version_id: nextBoard.currentVersionId }] : [])
      if (queuedSave?.acknowledged) {
        const [latestBoards, publications] = await Promise.all([
          getCoachFormationBoardSummaries(user, matchId),
          resolvePublications(nextBoard, user),
        ])
        if (!latestBoards.some((candidate) => candidate.id === nextBoard.id)) throw new Error('The saved Formation Board is no longer available to this account.')
        if (queuedSave.shared && !getActiveFormationPublication(publications.matchItems, matchId)) throw new Error('The saved Formation Board visibility could not be confirmed. It remains queued for review.')
        nextBoards = latestBoards
        nextPublications = publications.matchItems
      }
      requireActiveBoard()
      const currentEditor = editorSnapshotRef.current
      const currentDraftForComparison = saveDraft.shirtKit && !currentEditor.draft.shirtKit
        ? { ...currentEditor.draft, shirtKit: getFormationBoardShirtKit(null, clubKits, availabilityMatch?.shirtChoice) }
        : currentEditor.draft
      const preserveCurrentDraft = queuedSave && (
        queuedEditorRevision !== editorRevision.current
        || ![requestedTitle, saveTitle].some(name => formationContentKey(currentDraftForComparison, currentEditor.title) === formationContentKey(saveDraft, name))
        || currentEditor.shared !== saveShared
      )
      const savedDraft = createMobileFormationDraft({ board: nextBoard })
      const editorBoard = preserveCurrentDraft && nextBoard.isLocked ? null : nextBoard
      const savedShared = Boolean(getActiveFormationPublication(nextPublications, matchId))
      setBoard(editorBoard)
      setBoards(nextBoards)
      if (!preserveCurrentDraft) {
        setDraft(savedDraft)
        setTitle(nextBoard.title)
      }
      setSavedContentKey(formationContentKey(savedDraft, nextBoard.title))
      setMatchPublications(nextPublications)
      try {
        await saveOfflineFormation({
          nextBoard: editorBoard,
          nextBoards,
          nextDraft: preserveCurrentDraft ? currentEditor.draft : savedDraft,
          nextPublications,
          pendingSave: null,
          pendingQueueKey: pendingSave.queueKey,
          clearDraftKey: preserveCurrentDraft || savedShared !== saveShared ? undefined : currentDraftKey,
          clearDraftContent: {
            contentKey: queuedSave ? formationContentKey(currentEditor.draft, currentEditor.title) : formationContentKey(draft, title),
            shared: saveShared,
            submitStartingSquad: saveStartingSquad,
          },
        })
      } catch {
        // Preserve the server identity if local cleanup fails after a confirmed save.
        if (acknowledgedPendingSave) await saveOfflineFormation({ nextBoard, pendingSave: acknowledgedPendingSave }).catch(() => {})
      }
      requireActiveBoard()
      if (onBoardSaved) {
        const createdByName = nextBoard.createdByName || boards.find(item => item.id === nextBoard.id)?.createdByName
        onBoardSaved(nextBoards.map(item => item.id === nextBoard.id ? { ...item, createdByName } : item))
      }
      setQueuedRetryPending(false)
      setQueuedSaveAcknowledged(false)
      if (!preserveCurrentDraft) {
        setRestoredDraftKey(savedShared !== saveShared ? currentDraftKey : '')
        setLocalState('idle')
      } else setLocalState('saved')
      return { nextBoard, savedShared }
    } catch (saveError) {
      if (saveError.code === 'formation_navigation_changed') throw saveError
      if (serverAcknowledged && nextBoard) setBoard(nextBoard)
      const retryable = isRetryableFormationSaveError(saveError)
      const hasQueuedSnapshot = savedLocally || Boolean(queuedSave)
      if (!retryable) {
        await saveOfflineFormation({ nextBoard, pendingSave: null, pendingQueueKey: pendingSave.queueKey }).catch(() => {})
      }
      setQueuedRetryPending(retryable && hasQueuedSnapshot)
      setQueuedSaveAcknowledged(serverAcknowledged)
      requireActiveBoard()
      if (String(saveError?.message || '').includes('formation_board_version_conflict')) {
        const conflict = new Error('Another coach has saved a newer version. Your changes remain on this device. Reload the latest version to continue, or keep this screen open to review your changes first.')
        conflict.code = 'formation_conflict'
        throw conflict
      }
      if (retryable && hasQueuedSnapshot) {
        const queuedError = new Error('Saved on this phone. It will retry when the connection returns.')
        queuedError.code = 'formation_save_queued'
        throw queuedError
      }
      if (serverAcknowledged && saveError.code !== 'starting_squad_submit_failed') throw new Error(`Saved to this match, but the latest lineup could not be refreshed. ${saveError.message}`)
      if (retryable) throw new Error('Your Formation Board could not be saved on this device or confirmed online. Keep this screen open and retry when connected.')
      throw saveError
    }
  }

  persistBoardRef.current = persistBoard

  const save = async () => {
    if (busy || saveInFlight.current || queuedRetryInFlight.current) return
    saveInFlight.current = true
    setSaveStage('Saving draft on this device')
    setBusy(true); setError(''); setNotice('')
    try {
      const { nextBoard, savedShared } = await persistBoard()
      if (nextBoard.isLocked) setActiveSheet('')
      setNotice(matchId ? `${nextBoard.title} saved to this match. ${submitStartingSquad ? 'Starting squad submitted. ' : ''}${savedShared ? 'Visible to players.' : 'Coaches only.'}${savedShared !== shared ? ' Save again to apply your new sharing choice.' : ''}` : `${nextBoard.title} saved to Saved formation boards.`)
    } catch (saveError) {
      if (saveError.code === 'formation_navigation_changed' || saveError.code === 'formation_save_queued') return
      setErrorRetry(saveError.code === 'formation_conflict' ? 'conflict' : saveError.code === 'starting_squad_submit_failed' ? 'load' : 'save')
      setError(saveError.message)
    }
    finally { saveInFlight.current = false; setSaveStage(''); setBusy(false) }
  }

  const retryQueuedSave = useCallback(async () => {
    if (saveInFlight.current || queuedRetryInFlight.current || !queuedRetryPending || busy || loading || refreshPending || serverBoardUnavailable || (!canSaveOnline && !(queuedSaveAcknowledged && canFinishConfirmedSave))) return
    queuedRetryInFlight.current = true
    try {
      const currentRoute = getCoachFormationRouteScope(user, context, matchId)
      if (currentRoute !== routeScope) return
      const saved = await readCoachOfflineResources(user.id, context, ['formation']).catch(() => null)
      const currentProps = propsRef.current
      if (normalize(currentProps.match?.id) !== matchId || currentProps.user?.id !== user.id || currentProps.context?.id !== context.id) return
      const formation = saved?.resources?.formation
      const pendingKey = `${matchId}:${board?.id || 'new'}`
      const pendingSave = formation?.pendingSaves?.[pendingKey]
        || (String(formation?.pendingSave?.matchDayId || '') === String(matchId) && (!formation.pendingSave.boardId || formation.pendingSave.boardId === board?.id) ? formation.pendingSave : null)
      if (!pendingSave || String(pendingSave.matchDayId || '') !== String(matchId)) return
      if (pendingSave.boardId && !pendingSave.board) return
      const queuedEditorRevision = editorRevision.current
      setBusy(true)
      setError('')
      const { nextBoard, savedShared } = await persistBoardRef.current({ queuedEditorRevision, queuedSave: pendingSave })
      if (nextBoard.isLocked) setActiveSheet('')
      setNotice(matchId ? `${nextBoard.title} saved to this match. ${pendingSave.submitStartingSquad ? 'Starting squad submitted. ' : ''}${savedShared ? 'Visible to players.' : 'Coaches only.'}` : `${nextBoard.title} saved to Saved formation boards.`)
    } catch (retryError) {
      if (retryError.code === 'formation_navigation_changed' || retryError.code === 'formation_save_queued' || isRetryableFormationSaveError(retryError)) return
      setErrorRetry(retryError.code === 'formation_conflict' ? 'conflict' : 'save')
      setError(retryError.message)
    } finally {
      queuedRetryInFlight.current = false
      setSaveStage('')
      setBusy(false)
    }
  }, [board?.id, busy, canFinishConfirmedSave, canSaveOnline, context, loading, matchId, queuedRetryPending, queuedSaveAcknowledged, refreshPending, routeScope, serverBoardUnavailable, user])

  useEffect(() => {
    const retry = (state) => { if (state === 'active') void retryQueuedSave() }
    const subscription = AppState.addEventListener('change', retry)
    return () => subscription.remove()
  }, [retryQueuedSave])

  useEffect(() => {
    if (!queuedRetryPending || AppState.currentState !== 'active') return undefined
    const timer = setInterval(() => void retryQueuedSave(), 30_000)
    return () => clearInterval(timer)
  }, [queuedRetryPending, retryQueuedSave])

  const reloadLatestBoard = () => confirmDraftReplacement(async () => {
    setBusy(true)
    try {
      const [latest, latestBoards] = await Promise.all([getCoachFormationBoard(user, board?.id), getCoachFormationBoardSummaries(user, matchId)])
      if (!latest) throw new Error('This board is no longer available. Your open lineup has been kept.')
      await applyBoard(latest)
      setBoards(latestBoards)
      setError('')
    } catch (reloadError) { setError(reloadError.message) }
    finally { setBusy(false) }
  })

  const moveBenchPlayerToPitch = (playerId) => {
    if (!canEdit) return
    if (!currentPreset) return
    const nextDraft = placeMobileFormationPlayerInNextSlot(draft, currentPreset, playerId)
    if (nextDraft === draft) setNotice('The pitch is full. Move a starter to the Bench or swap the two Players.')
    else {
      commitPlayerMove(nextDraft)
      setSelectedPlayerId('')
      setNotice('Player moved from the Bench to the next empty pitch position.')
    }
  }

  const openSlotPicker = (slotId) => {
    if (!canEdit) return
    setSelectedPlayerId('')
    setActiveSlotId(slotId)
    setSlotSearch('')
  }

  const chooseSlotPlayer = (player) => {
    if (!canEdit || !activeSlot) return
    commitPlayerMove(assignMobileFormationPlayerToSlot(draft, player, activeSlot))
    setActiveSlotId('')
    setSlotSearch('')
  }

  const selectPlayer = (playerId, location) => {
    if (!canEdit) return
    if (removalMode) {
      if (location !== 'pitch') return
      setRemovalIds((current) => current.includes(playerId) ? current.filter((id) => id !== playerId) : [...current, playerId])
      return
    }
    if (!selectedPlayerId || selectedPlayerId === playerId) {
      setSelectedPlayerId(selectedPlayerId === playerId ? '' : playerId)
      return
    }
    commitPlayerMove(swapMobileFormationPlayers(draft, selectedPlayerId, playerId))
    setSelectedPlayerId('')
  }

  if (loading || draftScope !== routeScope) return (
    <View style={[styles.workspace, fullScreen && styles.canvas, fullScreen && { height: '100%' }]}>
      {!registerBackHandler && onBack ? <Pressable accessibilityLabel="Back from Formation Board" accessibilityRole="button" onPress={() => void handleBack()} style={styles.topIcon}><Text style={styles.label}>Back</Text></Pressable> : null}
      <View accessibilityLiveRegion="polite" style={styles.loadingNotice}><BrandLoader /><Text style={[styles.body, fullScreen && styles.canvasText]}>Loading Formation Board...</Text></View>
    </View>
  )

  const closeSheet = () => {
    setActiveSheet('')
    setShowBoards(false)
  }

  return (
    <View pointerEvents={busy ? 'none' : 'auto'} style={[styles.workspace, fullScreen && styles.canvas]}>
      {!registerBackHandler && onBack ? <Pressable accessibilityLabel="Back from Formation Board" accessibilityRole="button" onPress={() => void handleBack()} style={styles.topIcon}><Text style={styles.label}>Back</Text></Pressable> : null}
      <View style={fullScreen ? [styles.field, { bottom: footerHeight }] : null}>
      <View accessibilityLabel="Formation pitch" onLayout={(event) => setPitchLayout(event.nativeEvent.layout)} style={[styles.pitch, fullScreen && styles.pitchCanvas]}>
        <FormationPitchLines styles={styles} />
        {currentPresetSlots.filter((slot) => !board?.isLocked && !draft.placements.some((candidate) => candidate.slotId === slot.id)).map((slot) => (
          <FormationPlayerMarker
            canEdit={canEdit}
            canMove={canEdit && !removalMode && String(currentPreset?.key || '').endsWith('-custom')}
            empty
            key={slot.id}
            layout={pitchLayout}
            onGestureEnd={onMarkerGestureEnd}
            onGestureStart={onMarkerGestureStart}
            onMove={(coordinates) => commitPlayerMove(moveMobileFormationSlot(draft, currentPreset, slot.id, coordinates))}
            onPress={() => openSlotPicker(slot.id)}
            player={{ ...slot, displayName: getMobileFormationSlotLabel(slot), slotId: slot.id }}
            styles={styles}
          />
        ))}
        {draft.placements.map((player) => (
          <FormationPlayerMarker
            canEdit={canEdit}
            canMove={canEdit && !removalMode}
            key={player.playerId}
            shirtKit={displayedShirtKit}
            shirtImageUri={savedKitImageUri}
            layout={pitchLayout}
            onGestureEnd={onMarkerGestureEnd}
            onGestureStart={onMarkerGestureStart}
            onMove={(coordinates) => {
              const nextDraft = isCustomMobileFormationPreset(currentPreset)
                ? moveMobileFormationSlot(draft, currentPreset, player.slotId, coordinates)
                : moveMobileFormationPlayer(draft, player.playerId, coordinates)
              commitPlayerMove(nextDraft)
              setSelectedPlayerId('')
            }}
            onPress={() => {
              if (removalMode) selectPlayer(player.playerId, 'pitch')
              else if (selectedPlayerId) selectPlayer(player.playerId, 'pitch')
              else if (player.slotId) openSlotPicker(player.slotId)
              else selectPlayer(player.playerId, 'pitch')
            }}
            player={player}
            removal={removalIds.includes(player.playerId)}
            selected={selectedPlayerId === player.playerId}
            styles={styles}
          />
        ))}
      </View>

      </View>

      {undoMove && canEdit && undoMove.after === draft ? <View style={[styles.rowBetween, fullScreen && styles.canvasUndo]} accessibilityLiveRegion="polite"><Text style={[styles.body, fullScreen && styles.canvasText]}>Lineup changed</Text><Pressable accessibilityRole="button" accessibilityLabel="Undo last player move" onPress={() => { setDraft(undoMove.before); setSelectedPlayerId(''); setNotice(''); }} style={styles.topIcon}><Text style={[styles.count, fullScreen && styles.canvasText]}>Undo</Text></Pressable></View> : null}
      <View onLayout={fullScreen ? (event) => setFooterHeight(event.nativeEvent.layout.height) : undefined} style={fullScreen ? styles.canvasFooter : null}>
      <View style={styles.bench}>
        <Pressable accessibilityLabel={`${benchExpanded ? 'Collapse' : 'Expand'} substitutes, ${draft.bench.length} Players`} accessibilityRole="button" onPress={() => setBenchExpanded((current) => !current)} style={styles.benchHeader}>
          <Text style={[styles.heading, fullScreen && { color: 'white', fontSize: 16, paddingHorizontal: 12 }]}>Subs ({draft.bench.length})</Text>
          <MaterialIcons color={fullScreen ? 'white' : palette.textPrimary} name={benchExpanded ? 'expand-less' : 'expand-more'} size={28} />
        </Pressable>
        {benchExpanded ? draft.bench.length ? <ScrollView contentContainerStyle={styles.benchContent} horizontal showsHorizontalScrollIndicator={false}>{displayedBench.map((player) => { const selected = selectedPlayerId === player.playerId; return <ScrollSafePressable accessibilityHint={canEdit ? draft.placements.length >= capacity ? 'Select this substitute for a swap from the pitch.' : 'Moves this substitute into the next empty pitch position.' : 'This substitute is read-only.'} accessibilityLabel={`${player.displayName}${player.shirtNumber ? `, shirt ${player.shirtNumber}` : ''}, substitute`} accessibilityRole="button" accessibilityState={{ disabled: !canEdit, selected }} disabled={!canEdit} key={player.playerId} onPress={() => draft.placements.length < capacity ? moveBenchPlayerToPitch(player.playerId) : selectPlayer(player.playerId, 'bench')} style={[styles.benchPlayerButton, selected && styles.benchPlayerButtonSelected]}><FormationSubArtwork name={player.displayName} number={player.shirtNumber} shirtKit={displayedShirtKit} imageUri={savedKitImageUri} styles={styles} /></ScrollSafePressable> })}</ScrollView> : <Text style={[styles.body, fullScreen && styles.canvasText]}>No substitutes selected.</Text> : null}
        {benchExpanded && selectedBenchPlayer ? <Text accessibilityLiveRegion="polite" style={[styles.body, fullScreen && styles.canvasText]}>{selectedBenchPlayer.displayName} selected. Tap a starter to swap.</Text> : null}
      </View>

      <View accessibilityLabel="Formation shirt" style={[styles.row, fullScreen && { paddingHorizontal: 12 }]}>
        <Text style={[styles.label, fullScreen && styles.canvasText]}>Shirt</Text>
        {['home', 'away'].map(type => {
          const savedShirt = board?.currentVersion?.shirtKit
          const kit = savedShirt?.type === type ? savedShirt : clubKits[type] && { ...clubKits[type], type }
          return <Choice key={type} label={type === 'home' ? 'Home' : 'Away'} disabled={!canEdit || !kit}
            selected={displayedShirtKit?.type === type} onPress={() => setDraft({ ...draft, shirtKit: kit })} styles={styles} />
        })}
        {!displayedShirtKit ? <Text style={[styles.body, fullScreen && styles.canvasText]}>No club shirts loaded</Text> : null}
      </View>

      <ScrollView style={fullScreen ? styles.canvasAlert : null}>
      {canEditLocalMatchDraft && !canSaveOnline ? <View accessibilityLiveRegion="polite" style={styles.rowBetween}><Text style={[styles.body, { flex: 1 }]}>Editing on this phone. Team access must be checked before saving online.</Text>{!refreshingTeam && stale && onRefreshTeam ? <Pressable accessibilityRole="button" onPress={onRefreshTeam} style={styles.topIcon}><Text style={styles.count}>Refresh team data</Text></Pressable> : null}</View> : null}
      {!canEditLocalMatchDraft && (refreshPending || (stale && refreshingTeam)) ? <View accessibilityLiveRegion="polite" style={styles.warning}><Text style={styles.label}>Refreshing Formation Board</Text><Text style={styles.body}>Your saved board is shown while the latest information loads. Editing and saving are temporarily unavailable.</Text></View> : null}
      {!canEditLocalMatchDraft && !hasEditAuthority && !(stale && refreshingTeam) ? <View style={styles.warning}><Text style={styles.label}>Viewing only</Text><Text style={styles.body}>{offlineViewing ? 'Viewing saved Formation Boards. Connect to refresh or make changes.' : stale ? 'Refresh the Team data before editing, saving or sharing this Formation Board.' : 'Coach or manager plan access is required to edit, save or share this Formation Board.'}</Text>{stale && onRefreshTeam ? <Pressable accessibilityRole="button" onPress={onRefreshTeam} style={styles.topIcon}><Text style={styles.count}>Refresh team data</Text></Pressable> : null}</View> : null}
      {hasEditAuthority && !refreshPending && board?.isLocked ? <View style={styles.warning}><Text style={styles.label}>Saved lineup</Text><Text style={styles.body}>This saved board is a snapshot. Open Options and choose New board to create another lineup.</Text></View> : null}
      {localState === 'failed' ? <Text accessibilityRole="alert" style={styles.body}>Changes could not be protected on this device. Keep this screen open and save to the match when connected.</Text> : null}
      {serverBoardUnavailable ? <View style={styles.warning}><Text style={styles.heading}>Board unavailable</Text><Text style={styles.body}>The saved board is no longer available to this account. Cached content cannot be edited or sent.</Text></View> : null}
      {notice.startsWith(`${title} saved`) ? <Text accessibilityLiveRegion="polite" style={[styles.body, fullScreen && styles.canvasText]}>{notice}</Text> : null}
      {error ? <View style={styles.warning}><Text style={styles.body}>{error}</Text><Action disabled={busy || (!canSaveOnline && errorRetry === 'save')} label={errorRetry === 'conflict' ? 'Reload latest version' : errorRetry === 'save' ? 'Retry save' : errorRetry === 'back' ? 'Retry Back' : 'Try again'} onPress={errorRetry === 'conflict' ? reloadLatestBoard : errorRetry === 'save' ? save : errorRetry === 'back' ? handleBack : load} secondary styles={styles} /></View> : null}
      {removalMode && canEdit ? <View style={styles.selectedPanel}><Text style={styles.body}>Tap starters to select them, then move the selection to the Bench.</Text><View style={styles.row}><Action disabled={!removalIds.length} label={`Move ${removalIds.length || ''} selected to Bench`.replace('  ', ' ')} onPress={() => { commitPlayerMove(moveMobileFormationPlayersToBench(draft, removalIds)); setRemovalIds([]); setRemovalMode(false) }} styles={styles} /><Action label="Cancel" onPress={() => { setRemovalIds([]); setRemovalMode(false) }} secondary styles={styles} /></View></View> : null}

      </ScrollView>
      </View>
      {fullScreen ? <>
        {toolsOpen ? <Pressable accessibilityRole="button" accessibilityLabel="Dismiss formation menu" onPress={() => setToolsOpen(false)} style={styles.menuDismiss} /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Formation menu" accessibilityState={{ expanded: toolsOpen }} onPress={() => setToolsOpen(current => !current)} style={styles.menuToggle}><MaterialIcons color="white" name={toolsOpen ? 'expand-less' : 'expand-more'} size={30} /></Pressable>
      </> : null}
      {!fullScreen || toolsOpen ? <View accessibilityLabel="Formation Board tools" style={[styles.dock, fullScreen && styles.toolsMenu]}>
        <Pressable accessibilityRole="button" accessibilityLabel={matchBoards.length ? `Saved lineups (${matchBoards.length})` : 'Formation Board options'} onPress={() => { setToolsOpen(false); setShowBoards(matchBoards.length > 0); setActiveSheet('details') }} style={[styles.dockItem, fullScreen && styles.menuItem]}><MaterialIcons color={fullScreen ? 'white' : palette.textPrimary} name="more-horiz" size={24} /><Text style={styles.dockLabel}>{matchBoards.length ? `Saved (${matchBoards.length})` : 'Options'}</Text></Pressable>
        {BOARD_TABS.map((tab) => { const active = activeSheet === tab.value; const share = tab.value === 'share'; const disabled = !share && !canEdit && (!hasEditAuthority || refreshPending || serverBoardUnavailable); return <Pressable accessibilityRole="button" accessibilityState={{ disabled, selected: active }} disabled={disabled} key={tab.value} onPress={() => { setToolsOpen(false); setActiveSheet(tab.value) }} style={[styles.dockItem, active && styles.dockItemActive, share && styles.dockItemShare, disabled && styles.dockItemDisabled, fullScreen && styles.menuItem]}><MaterialIcons color={share ? 'rgb(104,242,162)' : active ? palette.selectedForeground : fullScreen ? 'white' : palette.textSecondary} name={tab.icon} size={28} /><Text style={[styles.dockLabel, active && styles.dockLabelActive, share && styles.dockLabelShare]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{tab.label}</Text></Pressable> })}
      </View> : null}

      <Modal accessibilityViewIsModal animationType="slide" onRequestClose={closeSheet} transparent visible={Boolean(activeSheet)}>
        <SafeAreaProvider>
        <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={styles.modalBackdrop}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalKeyboardArea}>
          <View accessibilityLabel={`${activeSheet || 'Formation Board'} options`} role="dialog" style={styles.modalPanel}>
            <View style={styles.sheetHandle} />
            <View style={styles.rowBetween}>
              <Text style={styles.heading}>{activeSheet === 'formation' ? 'Formation' : activeSheet === 'players' ? 'Players' : activeSheet === 'share' ? matchId ? 'Save to match' : 'Save formation board' : 'Board options'}</Text>
              <Pressable accessibilityLabel="Close options" accessibilityRole="button" onPress={closeSheet} style={styles.topIcon}><MaterialIcons color={palette.textPrimary} name="close" size={25} /></Pressable>
            </View>

            {board?.isLocked && activeSheet !== 'details' ? <View style={styles.stack}>
              <Text style={styles.body}>This is a saved lineup. Create a new board to change the formation or players and save another lineup.</Text>
              <Action disabled={!hasEditAuthority || refreshPending || busy || serverBoardUnavailable} label="New board" onPress={() => { closeSheet(); confirmDraftReplacement(startNewBoard) }} secondary styles={styles} />
            </View> : null}

            {activeSheet === 'formation' ? <ScrollView contentContainerStyle={styles.stack}>
              <Text style={styles.body}>Change the shape at any time. Your goalkeeper stays in goal, and outfield players keep their positions as closely as the new shape allows.</Text>
              <Text style={styles.label}>Game format</Text>
              <View style={styles.row}>
                {MOBILE_FORMATION_GAME_FORMATS.map(format => <Choice disabled={!canEdit} key={format.value} label={format.label} onPress={() => chooseFormat(format.value)} selected={draft.gameFormat === format.value && !showCustomSizes} styles={styles} />)}
                <Choice disabled={!canEdit} label="Custom" onPress={() => setShowCustomSizes(true)} selected={showCustomSizes || !MOBILE_FORMATION_GAME_FORMATS.some(format => format.value === draft.gameFormat)} styles={styles} />
              </View>
              {showCustomSizes || !MOBILE_FORMATION_GAME_FORMATS.some(format => format.value === draft.gameFormat) ? <>
                <Text style={styles.label}>Players per side, including goalkeeper</Text>
                <View style={styles.row}>{MOBILE_CUSTOM_FORMATS.map(format => <Choice disabled={!canEdit} key={format.value} label={String(format.playerCount)} onPress={() => chooseFormat(format.value, true)} selected={draft.gameFormat === format.value && draft.presetKey === `${format.value}-custom`} styles={styles} />)}</View>
              </> : null}
              <Text style={styles.label}>Formation</Text>
              <View style={styles.row}>{presets.filter((preset) => preset.gameFormat === draft.gameFormat).map((preset) => <Choice disabled={!canEdit} iconKey="formation.formation" key={preset.key} label={preset.displayName || preset.key.replace(`${draft.gameFormat}-`, '')} onPress={() => { rememberPreset(applyMobileFormationPreset(draft, preset)); setNotice('Formation changed. Your selected Players have been kept.'); closeSheet() }} selected={draft.presetKey === preset.key} styles={styles} />)}</View>
            </ScrollView> : null}

            {activeSheet === 'players' ? <ScrollView contentContainerStyle={styles.stack} keyboardShouldPersistTaps="handled">
              <View style={styles.rowBetween}><Text style={styles.body}>{selectedIds.size} selected | {draft.placements.length}/{capacity} on pitch</Text><Text style={styles.count}>{draft.bench.length} Subs</Text></View>
              <Action disabled={!canEdit || !availablePlayers.length} label={`Select available (${availablePlayers.length})`} onPress={() => setDraft(setMobileFormationSquad(draft, availablePlayers))} styles={styles} />
              <View style={styles.row}><Action disabled={!canEdit} label="Select full squad" onPress={() => setDraft(setMobileFormationSquad(draft, players))} secondary styles={styles} /><Action disabled={!canEdit} label="Clear squad" onPress={() => setDraft(setMobileFormationSquad(draft, []))} secondary styles={styles} /></View>
              <Action disabled={!canEdit || !currentPreset || !draft.bench.length || draft.placements.length >= capacity} label="Fill empty positions" onPress={() => { setDraft(placeMobileFormationLineup(draft, currentPreset)); setNotice('Empty pitch positions filled from the selected substitutes.'); closeSheet() }} secondary styles={styles} />
              <Text style={styles.body}>Tap a Player to add or remove them from this plan. Tap a shirt on the pitch to replace or swap that position directly.</Text>
              {players.map((player) => { const selected = selectedIds.has(player.id); const availability = getMobileFormationPlayerAvailability(player.id, availabilityRows); const placement = draft.placements.find((item) => item.playerId === player.id); return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: selected, disabled: !canEdit }} disabled={!canEdit} key={player.id} onPress={() => setDraft(toggleMobileFormationSquadPlayer(draft, player))} style={[styles.modalPlayer, !canEdit && styles.actionDisabled]}><View><Text style={styles.label}>{`${player.shirtNumber ? `#${player.shirtNumber} ` : ''}${player.playerName}`}</Text><Text style={styles.body}>{availability.label}{placement ? ' | On pitch' : selected ? ' | Substitute' : ''}</Text></View><MaterialIcons color={selected ? palette.accentText : palette.textSecondary} name={selected ? 'check-circle' : 'radio-button-unchecked'} size={24} /></Pressable> })}
            </ScrollView> : null}

            {activeSheet === 'share' ? <ScrollView contentContainerStyle={styles.stack} keyboardShouldPersistTaps="handled" onLayout={revealTitleInput} ref={shareScrollRef}>
              <Text style={styles.body}>{match ? `${match.teamName} v ${match.opponent}` : 'This board will be saved without a match.'}</Text>
              <Text style={styles.body}>{match ? 'Find saved lineups in Match Day. Open this match, choose Formation, then tap Saved in the board menu.' : 'Find this board in More, Formation Boards, then Saved formation boards after it syncs.'}</Text>
              <Text style={styles.label}>{matchId ? 'Lineup name' : 'Board name'}</Text>
              <TextInput editable={canEdit && !busy} accessibilityLabel="Formation plan title" maxLength={120} onBlur={() => { titleInputFocused.current = false }} onFocus={() => { titleInputFocused.current = true; revealTitleInput() }} onLayout={(event) => { titleInputTop.current = event.nativeEvent.layout.y }} onChangeText={setTitle} style={styles.input} value={title} />
              {matchId ? <>
              <Text style={styles.label}>Who can see this lineup?</Text>
              {[{ label: 'Coaches only', value: false }, { label: 'Players', value: true }].map(({ label, value }) => <Pressable aria-checked={shared === value} accessibilityLabel={label} accessibilityRole="radio" accessibilityState={{ checked: shared === value, disabled: !canSaveOnline || busy }} disabled={!canSaveOnline || busy} key={label} onPress={() => setShared(value)} style={[styles.modalPlayer, (!canSaveOnline || busy) && styles.actionDisabled]}><Text style={styles.label}>{label}</Text><MaterialIcons color={shared === value ? palette.accentText : palette.textSecondary} name={shared === value ? 'radio-button-checked' : 'radio-button-unchecked'} size={24} /></Pressable>)}
              <Text style={styles.body}>To share with parents, export a PDF from the web app.</Text>
              <Pressable accessibilityLabel="Submit as starting squad" accessibilityRole="switch" accessibilityState={{ checked: submitStartingSquad, disabled: !canSaveOnline || busy }} disabled={!canSaveOnline || busy} onPress={() => setSubmitStartingSquad((value) => !value)} style={[{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: palette.border }, (!canEdit || busy) && styles.actionDisabled]}><View style={{ flex: 1 }}><Text style={styles.label}>Submit as starting squad</Text><Text style={styles.body}>Optional. Players on the pitch will start the playing-time record when this match begins.</Text></View><MaterialIcons color={submitStartingSquad ? palette.accentText : palette.textSecondary} name={submitStartingSquad ? 'check-circle' : 'radio-button-unchecked'} size={24} /></Pressable>
              </> : <Text style={styles.body}>Visible to authorised coaches.</Text>}
              {error ? <Text accessibilityRole="alert" style={styles.body}>{error}</Text> : null}
              {queuedRetryPending ? <Text accessibilityLiveRegion="polite" style={styles.body}>{queuedSaveAcknowledged ? matchId ? 'Saved to this match. Refreshing the saved lineup is pending. Keep this board open to retry the refresh automatically.' : 'Saved online. Refreshing the board is pending. Keep this board open to retry the refresh automatically.' : matchId ? 'Saved on this phone. Saving to the match has not been confirmed. Keep this board open to retry automatically, or tap Save to match to retry now.' : 'Saved on this phone. The server has not confirmed the save. Keep this board open to retry automatically, or tap Save board to retry now.'}</Text> : null}
              {busy && saveStage ? <Text accessibilityLiveRegion="polite" style={styles.body}>{saveStage}...</Text> : null}
              {canEditLocalMatchDraft && !canSaveOnline ? <Text style={styles.body}>Your draft is kept on this phone. Save to match becomes available after Team access is checked.</Text> : null}
              <Action disabled={!canSaveOnline || busy || !title.trim() || (Boolean(matchId) && !selectedIds.size)} label={busy ? 'Saving...' : matchId ? 'Save to match' : 'Save board'} onPress={() => void save()} styles={styles} />
            </ScrollView> : null}

            {activeSheet === 'details' ? <ScrollView contentContainerStyle={styles.stack} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>{board?.isLocked ? 'Saved snapshot' : 'Plan name'}</Text>
              <TextInput editable={canEdit && !busy} accessibilityLabel="Formation plan title" onChangeText={setTitle} style={[styles.input, !canEdit && styles.actionDisabled]} value={title} />
              <Text style={styles.body}>{saveLabel} | {draft.placements.length} on pitch | {draft.bench.length} Subs</Text>
              {draft.placements.length ? <Action disabled={!canEdit} label={removalMode ? 'Cancel taking Players off' : 'Take Players off'} onPress={() => { setRemovalMode((current) => !current); setRemovalIds([]); setSelectedPlayerId(''); closeSheet() }} secondary styles={styles} /> : null}
              <Action disabled={!hasEditAuthority || refreshPending || busy} iconKey="action.new-board" label={serverBoardUnavailable ? 'Start replacement board' : 'New board'} onPress={() => { closeSheet(); confirmDraftReplacement(startNewBoard) }} secondary styles={styles} />
              {matchBoards.length ? <Pressable accessibilityRole="button" onPress={() => setShowBoards((current) => !current)}><Text style={styles.count}>{showBoards ? 'Hide saved boards' : `Open saved boards (${matchBoards.length})`}</Text></Pressable> : null}
              {showBoards ? matchBoards.map((item) => <Pressable accessibilityRole="button" key={item.id} onPress={() => { closeSheet(); confirmDraftReplacement(() => { const pending = applyBoard(item); const request = loadSequence.current; return pending.catch(error => { if (request === loadSequence.current) setError(error.message || 'The saved Formation Board could not be loaded.') }) }) }} style={styles.savedBoard}><Text style={styles.label}>{item.title}</Text><Text style={styles.body}>{matchId ? 'Saved to this match' : 'Standalone'} | Version {item.currentVersionNumber}</Text></Pressable>) : null}
            </ScrollView> : null}
          </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
        </SafeAreaProvider>
      </Modal>

      <Modal accessibilityViewIsModal animationType="slide" onRequestClose={() => setActiveSlotId('')} transparent visible={Boolean(activeSlot)}>
        <SafeAreaProvider>
        <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={styles.modalBackdrop}>
          <View accessibilityLabel="Choose Player" role="dialog" style={styles.modalPanel}>
            <View style={styles.sheetHandle} />
            <View style={styles.rowBetween}>
              <View><Text style={styles.eyebrow}>Choose Player</Text><Text style={styles.heading}>{getMobileFormationSlotLabel(activeSlot)}</Text></View>
              <Pressable accessibilityLabel="Close Player picker" accessibilityRole="button" onPress={() => setActiveSlotId('')} style={styles.topIcon}><MaterialIcons color={palette.textPrimary} name="close" size={25} /></Pressable>
            </View>
            {activeSlotPlayer ? <View style={styles.selectedPanel}><Text style={styles.label}>Currently {activeSlotPlayer.displayName}</Text><Action disabled={!canEdit} label="Move to Bench" onPress={() => { commitPlayerMove(moveMobileFormationPlayersToBench(draft, [activeSlotPlayer.playerId])); setActiveSlotId(''); setNotice(`${activeSlotPlayer.displayName} moved to the Bench.`) }} secondary styles={styles} /></View> : <Text style={styles.body}>This position is empty. Choose any Player from the team.</Text>}
            <TextInput accessibilityLabel="Search squad" onChangeText={setSlotSearch} placeholder="Search Players" placeholderTextColor={palette.textSecondary} style={styles.input} value={slotSearch} />
            <ScrollView contentContainerStyle={styles.stack} keyboardShouldPersistTaps="handled">
              {filteredSlotPlayers.map((player) => {
                const placement = draft.placements.find((item) => item.playerId === player.id)
                const onBench = draft.bench.some((item) => item.playerId === player.id)
                const current = placement?.slotId === activeSlotId
                const location = placement ? getMobileFormationSlotLabel(currentPresetSlots.find((slot) => slot.id === placement.slotId)) : onBench ? 'Substitute' : 'Not selected yet'
                return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !canEdit || current }} disabled={!canEdit || current} key={player.id} onPress={() => chooseSlotPlayer(player)} style={[styles.modalPlayer, (!canEdit || current) && styles.actionDisabled]}><View><Text style={styles.label}>{`${player.shirtNumber ? `#${player.shirtNumber} ` : ''}${player.playerName}`}</Text><Text style={styles.body}>{current ? 'Already in this position' : location}</Text></View><Text style={styles.count}>{current ? 'Current' : activeSlotPlayer ? 'Choose' : 'Add'}</Text></Pressable>
              })}
              {!filteredSlotPlayers.length ? <Text style={styles.body}>No Players match that search.</Text> : null}
            </ScrollView>
          </View>
        </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </View>
  )
}
