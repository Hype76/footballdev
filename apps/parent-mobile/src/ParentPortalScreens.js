import { ClubFeatureWave } from '../../mobile-core/src/ClubFeatureWave.js'
import { MobileSwitch as Switch } from '../../mobile-core/src/MobileSwitch.js'
import { LiveMatchFollowAction } from '../../mobile-core/src/LiveMatchFollowAction'
import { MatchTeamsLine } from '../../mobile-core/src/MatchTeamsLine'
import { createPdfVisitTracker } from '../../mobile-core/src/pdfVisit.js'
import { getParentDevelopmentProgression } from '../../mobile-core/src/parentDevelopmentProgression.js'
import { ParentDevelopmentProgressionChart } from './ParentDevelopmentProgressionChart.js'
import { getParentStatusColours, PARENT_SCORER_ICON_COLOURS } from '../../mobile-core/src/parentStatusColours'
import { FormationPitchLines, FormationPlayerArtwork, FormationSubArtwork, formationVisualStyles } from '../../mobile-core/src/FormationBoardVisuals'
import { getFormationMarkerVisualPosition } from '../../mobile-core/src/formationVisualCore'
import { PartnersBanner } from './PartnersScreen'
import { TutorialMenu } from '../../mobile-core/src/TutorialMenu'
import { useAttendanceUiGuard } from '../../mobile-core/src/useAttendanceOutbox'
import { canChangeParentMatchAvailability, getParentMatchAttendanceInvitation, getParentMatchAvailability, getParentMatchSquadStatus, getParentMatchVolunteerInvitations } from './parentMatchAvailability'
import { ClubKitDisplay } from '../../mobile-core/src/ClubKitDisplay'
import { groupCoachResources } from '../../mobile-core/src/coachResourceBrowseCore'
import { getResourceDisplayTitle, getResourceTitleDate } from '../../../src/lib/resource-date-presentation.js'
import { VenueMapPreview } from '../../mobile-core/src/VenueMapPreview'
import { PinnedEventNotes, PostedText } from '../../mobile-core/src/PinnedEventNotes'
import * as Crypto from 'expo-crypto'
import { getGoalScorerSide, oppositeMatchSide } from '../../../src/lib/matchday-goal-credit.js'
import { SCORER_EVENT_LABELS, validateScorerMatchEvent } from '../../../src/lib/matchday-scorer-event.js'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { BrandLoader } from '../../mobile-core/src/BrandLoader'
import { MobileLoadingStatus } from '../../mobile-core/src/MobileHeaderActivity'
import { MobileFailureNotice } from '../../mobile-core/src/MobileFailureNotice'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { activateKeepAwakeAsync, deactivateKeepAwake, isAvailableAsync } from 'expo-keep-awake'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AppState, BackHandler, FlatList, Image, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native'
import { buildCompletedMatchEventPresentation, buildCompletedMatchGoalScorerLines, buildCompletedShootoutKickPresentation, buildFinalMatchReportSummary, resolveCompletedMatchPlayerName } from '../../../src/lib/matchday-final-report.js'
import { getParentCalendarAttendanceInvitation, getParentCalendarMarkerTone, getParentCalendarMonthGrid, getParentCalendarWindow, groupParentCalendarEvents, isParentCalendarEventCancelled } from '../../mobile-core/src/parentCalendarCore'
import { getNamedParentFormationPlayers, getParentFormationPitchPercent } from '../../mobile-core/src/parentFormationBoardCore'
import {
  formatParentProductDateTime,
  formatParentProductTime,
} from '../../mobile-core/src/parentDateTimeCore'
import { DEFAULT_PARENT_MOBILE_THEME, resolveParentMobileBranding } from '../../mobile-core/src/parentThemeCore'
import { getCoachMatchDayPresentation } from '../../mobile-core/src/coachMatchDayCore'
import { createMatchDayGoalCorrectionDraft, getMatchDaySubstitutionPlayers } from '../../mobile-core/src/matchDayParticipantRoster.js'
import { canCorrectMatchDayScore, canRecordParentScorerEvent, getMatchDayLifecycleState, getParentScorerTimerActions } from '../../../src/lib/matchday-lifecycle.js'
import { getMatchDayShirtChoiceLabel, isContinuousMatchClock, normalizeMatchDurationMinutes } from '../../../src/lib/matchday-model.js'
import { PitchTypeIcon } from './PitchTypeIcon'
import { MatchTypeIcon } from './MatchTypeIcon'
import { HomeAwayIcon } from './HomeAwayIcon'
import { getMatchDayDisplayName, getMatchDayDisplayScore, getMatchDayShootoutScore } from '../../../src/lib/matchday-display.js'
import { useConfirmedConnectionMessage } from '../../mobile-core/src/useConfirmedConnectionIssue'
import ParentIcon from './ParentIcon'
import { formatMatchAddedTimeClock, getMatchEventTime } from '../../../src/lib/matchday-event-time.js'
import { captureParentScorerAction, getParentMatchTimeline, getParentScorerActionLabel, getParentScorerMatches, isParentScorerGuideMatch } from './parentScorerCore'
import { ScorerGuidePulse } from './ParentScorerGuide'
import { canArchiveExpiredParentScorerActions, canRestoreRejectedShootout, canReviewParentScorerActions, describeSavedScorerAction } from './parentScorerOutboxCore.js'
import { getParentEventDateTimeLabel, getParentEventKey, getParentEventPresentation } from './parentEventPresentation'
import {
  getParentScorerInterestInvitation,
  getParentCalendarDirectionsUrl,
  getParentMatchDirectionsUrl,
  getParentMatchGroups,
  getParentMatchStatusLabel,
} from './parentExperience'
import { getParentChatRoomContext, getParentChatRoomTypeLabel, getParentInvitationCounts, getParentInvitationEventKey, getParentInvitationLockReason, getParentInvitationSections, groupParentInvitationsByEvent, isParentInvitationOptionSelected, prepareParentChatMessages, prepareParentChatRooms } from './parentPresentationCore'
import {
  getInvitationResponseOptions,
  getParentVolunteerRoleLabel,
  isParentInvitationActionable,
} from './parentPortalData'

const PARENT_CALENDAR_VIEW_KEY = 'football-player-parent-calendar-view-v1'
const VOLUNTEER_ROLE_STATUS_LABEL = 'Volunteer role status'
const EMPTY_RESOURCE_ITEMS = Object.freeze([])
const MATCHDAY_STADIUM = require('../../mobile-core/assets/matchday-stadium.png')

function normalizeText(value) {
  return String(value ?? '').trim()
}

function labelize(value) {
  const text = normalizeText(value).replaceAll('_', ' ')
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : ''
}

function formatDate(value, fallback = 'Date to be confirmed') {
  return formatParentProductDateTime(value, { fallback, year: 'numeric' })
}

function formatDateOnly(value, fallback = 'Date to be confirmed') {
  return formatParentProductDateTime(value, { fallback, includeTime: false, year: 'numeric' })
}

function formatCalendarDay(value) {
  return formatParentProductDateTime(value, {
    fallback: normalizeText(value) || 'Date to be confirmed',
    includeTime: false,
    month: 'long',
    weekday: 'long',
    year: 'numeric',
  })
}

function colorsFor(themeTokens) {
  const tokens = themeTokens || DEFAULT_PARENT_MOBILE_THEME.tokens
  return {
    accent: tokens.buttonPrimary,
    accentForeground: tokens.accentForeground,
    accentSoft: tokens.accentSoft,
    accentText: tokens.accentText,
    background: tokens.portalBackground,
    border: tokens.border,
    card: tokens.portalSurface,
    danger: tokens.danger,
    dangerForeground: tokens.dangerForeground,
    event: tokens.accentText,
    match: tokens.accentText,
    muted: tokens.textSecondary,
    pitch: tokens.pitch,
    pitchLine: tokens.pitchLine,
    success: tokens.success,
    ...getParentStatusColours(tokens),
    text: tokens.textPrimary,
    warning: tokens.warning,
  }
}

function usePortalStyles(themeTokens) {
  return useMemo(() => {
    const colors = colorsFor(themeTokens)
    const surface = { backgroundColor: colors.card, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth,
      borderRadius: 15, shadowColor: colors.accentText, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.1, shadowRadius: 7, elevation: 2 }
    return { colors, styles: StyleSheet.create({
      action: { alignItems: 'center', backgroundColor: colors.accent, borderColor: colors.accentText, borderWidth: 1, borderRadius: 12, minHeight: 46, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 10 },
      actionDanger: { backgroundColor: colors.danger },
      actionDisabled: { opacity: 0.45 },
      actionOutline: { backgroundColor: 'transparent', borderColor: colors.border, borderWidth: 1 },
      actionSelected: { backgroundColor: colors.accentSoft, borderColor: colors.accentText, borderWidth: 2 },
      actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
      actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
      featureHeading: { alignItems: 'center', flexDirection: 'row', gap: 12 },
      featureCopy: { flex: 1, gap: 4, minWidth: 0 },
      featureIcon: { alignItems: 'center', backgroundColor: colors.accentSoft, borderRadius: 12, height: 42, justifyContent: 'center', width: 42 },
      featureCard: { ...surface, gap: 8, padding: 12 },
      featureTile: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 14, borderWidth: 1, flexBasis: '47%', flexGrow: 1, gap: 5, minHeight: 72, padding: 11 },
      featureTileSelected: { backgroundColor: colors.accentSoft, borderColor: colors.accentText },
      featureLink: { alignItems: 'center', backgroundColor: colors.accentSoft, borderColor: colors.border, borderRadius: 13, borderWidth: 1, flexDirection: 'row', gap: 9, minHeight: 46, paddingHorizontal: 11, paddingVertical: 7 },
      featureLinkText: { color: colors.accentText, flex: 1, fontSize: 14, fontWeight: '800' },
      fixtureMeta: { alignItems: 'center', flexDirection: 'row', gap: 8 },
      fixtureMetaText: { color: colors.text, flex: 1, fontSize: 13, lineHeight: 18 },
      fixtureResponseRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
      fixtureResponseColumns: { alignItems: 'flex-start', borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 8, paddingTop: 8 },
      fixtureResponseColumn: { flex: 1, gap: 4, minWidth: 0 },
      fixtureResponseSquad: { borderLeftColor: colors.border, borderLeftWidth: StyleSheet.hairlineWidth, paddingLeft: 8 },
      fixtureBanner: { backgroundColor: '#092637', marginHorizontal: -12, marginTop: -12, minHeight: 94, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 14 },
      fixtureStadium: { ...StyleSheet.absoluteFillObject, height: '100%', width: '100%' },
      fixtureTeam: { color: '#ffffff', fontSize: 13, fontWeight: '900', textShadowColor: '#07151f', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
      listSurface: { ...surface, gap: 7, paddingHorizontal: 11, paddingVertical: 9 },
      fixtureBadges: { alignItems: 'flex-start', flexDirection: 'row', gap: 6 },
      fixtureBoundedBadge: { flexShrink: 1, maxWidth: '100%', minWidth: 0 },
      fixtureBadgeText: { flexShrink: 1, minWidth: 0 },
      fixtureCompactBadgeText: { fontSize: 11, lineHeight: 16 },
      fixtureListFooter: { alignItems: 'center', borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', flexWrap: 'wrap', gap: 9, paddingTop: 6 },
      fixtureFooterItem: { alignItems: 'center', flexDirection: 'row', gap: 5 },
      fixtureStatus: { alignItems: 'center', backgroundColor: colors.accentSoft, borderRadius: 20, flexDirection: 'row', gap: 5, paddingHorizontal: 7, paddingVertical: 3 },
      fixtureStatusText: { color: colors.accentText, fontSize: 11, fontWeight: '800' },
      fixtureFilterRow: { flexDirection: 'row', gap: 8 },
      fixtureFilter: { flex: 1, minHeight: 44, paddingHorizontal: 6, paddingVertical: 6 },
      fixtureFilterText: { fontSize: 13, textAlign: 'center' },
      actionGridItem: { flexBasis: '47%', flexGrow: 1 },
      actionText: { color: colors.accentForeground, fontSize: 14, fontWeight: '800' },
      actionTextDanger: { color: colors.dangerForeground },
      actionTextOutline: { color: colors.text },
      actionTextSelected: { color: colors.accentText },
      body: { color: colors.text, fontSize: 15, lineHeight: 22 },
      card: { backgroundColor: 'transparent', borderBottomColor: colors.border, borderBottomWidth: 1, gap: 8, paddingHorizontal: 0, paddingVertical: 12 },
      controllerCard: { backgroundColor: 'transparent', borderBottomColor: colors.accentText, borderBottomWidth: 2, gap: 12, paddingHorizontal: 0, paddingVertical: 14 },
      scorerBoard: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, paddingBottom: 14, paddingTop: 6, gap: 4 },
      scorerClock: { color: colors.text, fontSize: 86, lineHeight: 100, fontVariant: ['tabular-nums'], fontWeight: '900', textAlign: 'center', width: '100%' },
      scorerPhase: { color: colors.muted, fontSize: 16, fontWeight: '700', textAlign: 'center' },
      scorerScore: { color: colors.text, fontSize: 76, lineHeight: 90, fontVariant: ['tabular-nums'], fontWeight: '900', textAlign: 'center', width: '100%' },
      scorerAction: { alignItems: 'center', flexDirection: 'row', gap: 9, minHeight: 58, paddingHorizontal: 10 },
      scorerActionText: { flexShrink: 1, fontSize: 15, textAlign: 'center' },
      scorerSecondary: { borderTopColor: colors.border, borderTopWidth: 1, gap: 12, paddingTop: 14 },
      capturedPill: { alignSelf: 'flex-start', backgroundColor: colors.accentSoft, borderColor: colors.accentText, borderRadius: 999, borderWidth: 1, color: colors.accentText, fontSize: 12, fontWeight: '900', overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 6 },
      developmentScoreCard: { borderBottomColor: colors.border, borderBottomWidth: 1, gap: 8, paddingVertical: 12 },
      developmentScoreNumber: { color: colors.accentText, fontSize: 22, fontWeight: '900' },
      developmentScoreTrack: { backgroundColor: colors.accentSoft, borderRadius: 999, height: 7, overflow: 'hidden' },
      developmentScoreTrackFill: { backgroundColor: colors.accentText, borderRadius: 999, height: '100%' },
      volunteerCard: { borderBottomColor: colors.warning },
      volunteerRole: { color: colors.warning, fontSize: 22, fontWeight: '900' },
      formationEmpty: { alignSelf: 'center', backgroundColor: colors.card, borderRadius: 12, color: colors.text, fontSize: 13, fontWeight: '700', marginHorizontal: 18, marginTop: '55%', padding: 12, textAlign: 'center' },
      formationSubs: { borderTopColor: colors.border, borderTopWidth: 1, gap: 7, paddingTop: 10 },
      formationSubsHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 40 },
      formationSubsScroll: { flexDirection: 'row', gap: 14, paddingBottom: 4, paddingHorizontal: 2 },
      formationSub: { alignItems: 'center', minWidth: 74 },
      formationSubsEmpty: { color: colors.muted, fontSize: 13, paddingVertical: 8 },
      formationPlanContent: { gap: 12, paddingTop: 10 },
      formationPlans: { gap: 8, paddingVertical: 12 },
      formationPlanToggle: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', gap: 10, minHeight: 48 },
      cardTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
      cardLink: { color: colors.accentText, fontSize: 13, fontWeight: '900' },
      eventDetailCard: { borderBottomColor: colors.border, borderBottomWidth: 1, paddingBottom: 16, gap: 14 },
      calendarEventCard: { backgroundColor: 'transparent', borderBottomColor: colors.border, borderBottomWidth: 1, gap: 0, marginBottom: 8, paddingHorizontal: 0, paddingVertical: 12 },
      eventLabel: { fontSize: 12, fontWeight: '800' },
      carpoolChoice: { alignItems: 'center', flexDirection: 'row', gap: 9 },
      carpoolIcon: { alignItems: 'center', borderRadius: 999, height: 38, justifyContent: 'center', width: 38 },
      compactCopy: { flex: 1, gap: 3, minWidth: 0 },
      compactRow: { alignItems: 'center', flexDirection: 'row', gap: 11, minHeight: 58 },
      compactAction: { alignItems: 'center', borderBottomColor: 'transparent', borderBottomWidth: 2, flexDirection: 'row', gap: 6, minHeight: 44, paddingHorizontal: 4 },
      compactActionSelected: { borderBottomColor: colors.accentText },
      compactActionText: { color: colors.accentText, flexShrink: 1, fontSize: 13, fontWeight: '800' },
      resourceFilter: { alignItems: 'center', borderRadius: 10, flexGrow: 1, gap: 3, justifyContent: 'center', minHeight: 52, minWidth: 54, paddingHorizontal: 6, paddingVertical: 4 },
      resourceFilterRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 4 },
      resourceFilterSelected: { backgroundColor: colors.accent },
      resourceFilterText: { color: colors.muted, fontSize: 12, fontWeight: '800' },
      resourceFilterTextSelected: { color: colors.accentForeground },
      resourceLinkRow: { ...surface, marginBottom: 5, paddingHorizontal: 10, paddingVertical: 5 },
      resourceGroup: { gap: 2 },
      gameDayHero: { gap: 12, overflow: 'hidden' },
      gameDayHeroLive: { borderColor: colors.accentText },
      gameDayScore: { color: colors.text, fontSize: 42, fontVariant: ['tabular-nums'], fontWeight: '900', textAlign: 'center' },
      gameDayStat: { borderLeftColor: colors.border, borderLeftWidth: 1, flex: 1, gap: 4, minWidth: 88, paddingHorizontal: 10, paddingVertical: 4 },
      gameDayStatLabel: { color: colors.muted, fontSize: 10, fontWeight: '900', letterSpacing: 0.7, textTransform: 'uppercase' },
      gameDayStatValue: { color: colors.text, fontSize: 18, fontVariant: ['tabular-nums'], fontWeight: '900' },
      gameDayStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
      liveSync: { alignSelf: 'flex-start', backgroundColor: colors.card, borderColor: colors.accentText, borderRadius: 9, borderWidth: 1, color: colors.accentText, fontSize: 12, fontWeight: '900', overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 7 },
      timelineItem: { borderTopColor: colors.border, borderTopWidth: 1, gap: 3, paddingTop: 10 },
      timelineMinute: { color: colors.accentText, fontSize: 13, fontWeight: '900' },
      empty: { color: colors.muted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
      error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
      field: { backgroundColor: colors.background, borderColor: colors.border, borderRadius: 12, borderWidth: 1, color: colors.text, fontSize: 16, minHeight: 46, paddingHorizontal: 12, paddingVertical: 10 },
      fieldLabel: { color: colors.muted, fontSize: 12, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
      header: { color: colors.text, fontSize: 28, fontWeight: '900' },
      helper: { color: colors.muted, fontSize: 13, lineHeight: 19 },
      iconAction: { alignItems: 'center', justifyContent: 'center', minHeight: 38, minWidth: 38 },
      iconChoice: { alignItems: 'center', borderBottomWidth: 2, borderColor: 'transparent', borderRadius: 8, gap: 2, justifyContent: 'center', minHeight: 48, minWidth: 48, paddingHorizontal: 3, paddingVertical: 3 },
      iconChoiceDisabled: { opacity: 0.42 },
      iconChoiceLabel: { color: colors.muted, fontSize: 11, fontWeight: '900', textAlign: 'center' },
      iconChoiceRow: { alignItems: 'center', flexDirection: 'row', flexShrink: 1, gap: 2, justifyContent: 'flex-end' },
      inviteGroup: { backgroundColor: 'transparent', borderBottomColor: colors.border, borderBottomWidth: 2, gap: 0, marginBottom: 16, paddingHorizontal: 0, paddingVertical: 12 },
      inviteHeader: { alignItems: 'center', flexDirection: 'row', gap: 9, paddingBottom: 7 },
      inviteHeaderCopy: { flex: 1, gap: 3 },
      inviteMetadata: { alignItems: 'center', borderTopColor: colors.border, borderTopWidth: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingVertical: 7 },
      inviteMetadataItem: { alignItems: 'center', flexDirection: 'row', gap: 5 },
      inviteResponseLabel: { alignItems: 'center', flexDirection: 'row', flex: 1, gap: 7, minWidth: 96 },
      inviteResponseRow: { alignItems: 'stretch', borderTopColor: colors.border, borderTopWidth: 1, gap: 6, minHeight: 52, paddingVertical: 8 },
      inviteResponseActions: { position: 'relative' },
      inviteResponseChange: { alignItems: 'center', bottom: 0, justifyContent: 'center', minWidth: 64, position: 'absolute', right: 0, top: 0 },
      inviteSection: { borderTopColor: colors.border, borderTopWidth: 1, gap: 5, paddingVertical: 6 },
      inviteSectionCopy: { flex: 1 },
      inviteSectionHeader: { alignItems: 'center', flexDirection: 'row', gap: 7, minHeight: 38 },
      inviteSectionTitle: { color: colors.text, fontSize: 14, fontWeight: '900' },
      inviteStatus: { alignItems: 'center', flexDirection: 'row', gap: 9, minHeight: 44 },
      inviteStatusCopy: { flex: 1, gap: 2 },
      inviteStatusLabel: { fontSize: 14, fontWeight: '900' },
      seatChoice: { alignItems: 'center', justifyContent: 'center', minHeight: 40, minWidth: 40 },
      seatChoiceText: { color: colors.muted, fontSize: 13, fontWeight: '900' },
      meta: { color: colors.muted, fontSize: 13, lineHeight: 18 },
      fixtureDate: { flexShrink: 1, marginLeft: 'auto', textAlign: 'right' },
      moreGrid: { ...surface, borderBottomColor: colors.border, borderBottomWidth: 1, borderTopColor: colors.border, borderTopWidth: 1, flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 5 },
      moreIconBadge: { alignItems: 'center', backgroundColor: colors.danger, borderColor: colors.card, borderRadius: 999, borderWidth: 2, justifyContent: 'center', minHeight: 19, minWidth: 19, paddingHorizontal: 4, position: 'absolute', right: 0, top: -4 },
      moreIconBadgeText: { color: colors.dangerForeground, fontSize: 10, fontWeight: '900', lineHeight: 13 },
      moreIconWrap: { alignItems: 'center', backgroundColor: colors.accentSoft, borderRadius: 12, height: 39, justifyContent: 'center', position: 'relative', width: 48 },
      moreItem: { alignItems: 'center', gap: 3, justifyContent: 'flex-start', minHeight: 94, paddingHorizontal: 5, paddingVertical: 7, width: '33.333%' },
      moreItemCopy: { color: colors.muted, fontSize: 10, lineHeight: 14, textAlign: 'center' },
      moreItemTitle: { color: colors.text, fontSize: 12, fontWeight: '900', lineHeight: 15, minHeight: 30, textAlign: 'center' },
      monthCell: { borderColor: colors.border, borderRadius: 10, borderWidth: 1, flex: 1, gap: 4, minHeight: 54, padding: 6 },
      monthCellActive: { borderColor: colors.accentText, borderStyle: 'solid', borderWidth: 2 },
      monthCellMuted: { backgroundColor: colors.background, borderStyle: 'dashed' },
      monthDay: { color: colors.text, fontSize: 13, fontWeight: '800' },
      monthMarker: { alignItems: 'center', height: 16, justifyContent: 'center', width: 16 },
      monthMarkerRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 0, maxWidth: '100%' },
      monthLegend: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
      monthLegendIcon: { alignItems: 'center', height: 18, justifyContent: 'center', width: 18 },
      monthLegendItem: { alignItems: 'center', flexDirection: 'row', gap: 5, minHeight: 44 },
      monthLegendText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
      monthGrid: { gap: 5 },
      monthRow: { flexDirection: 'row', gap: 5 },
      monthWeekday: { color: colors.muted, flex: 1, fontSize: 11, fontWeight: '900', textAlign: 'center' },
      modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0, 0, 0, 0.62)' },
      modalCard: { backgroundColor: colors.card, borderColor: colors.border, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, gap: 12, maxHeight: '92%', padding: 18 },
      modalContent: { gap: 12, paddingBottom: 12 },
      modalHeader: { alignItems: 'flex-start', flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
      modalScreen: { flex: 1, justifyContent: 'flex-end' },
      dateHeading: { color: colors.text, fontSize: 16, fontWeight: '900', marginTop: 4 },
      pill: { alignSelf: 'flex-start', backgroundColor: colors.accentSoft, borderRadius: 999, color: colors.accentText, fontSize: 12, fontWeight: '800', overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 5 },
      row: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
      score: { color: colors.text, fontSize: 32, fontWeight: '900', textAlign: 'center' },
      section: { gap: 12 },
      stack: { gap: 14 },
      stat: { color: colors.text, fontSize: 16, fontWeight: '700' },
      warning: { color: colors.warning, fontSize: 14, lineHeight: 20 },
      chatScreen: { flex: 1 },
      chatHeader: { borderBottomColor: colors.border, borderBottomWidth: 1, gap: 5, paddingBottom: 10 },
      chatList: { flex: 1 },
      chatListContent: { flexGrow: 1, gap: 8, paddingVertical: 12 },
      chatRoomContent: { gap: 10, paddingBottom: 16 },
      composer: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 18, borderWidth: 1, flexDirection: 'row', gap: 8, padding: 8 },
      composerField: { flex: 1, maxHeight: 110, minHeight: 46 },
      messageBubble: { alignSelf: 'flex-start', backgroundColor: colors.card, borderColor: colors.border, borderRadius: 16, gap: 4, paddingHorizontal: 12, paddingVertical: 9, width: '86%' },
      messageBubbleOwn: { alignSelf: 'flex-end', backgroundColor: colors.accentSoft, borderColor: colors.accentText },
      messageDelete: { alignSelf: 'flex-end', paddingHorizontal: 4, paddingTop: 3 },
      messageDeleteText: { color: colors.danger, fontSize: 12, fontWeight: '800' },
      messageSender: { color: colors.accentText, fontSize: 12, fontWeight: '900' },
    }) }
  }, [themeTokens])
}

function Button({ compact = false, danger = false, disabled = false, expanded, iconKey, iconColor, label, onPress, outline = false, scorerGuide = false, selected = false, styles, buttonStyle, labelStyle }) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected, ...(typeof expanded === 'boolean' ? { expanded } : {}) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [compact ? styles.compactAction : styles.action, !compact && outline && styles.actionOutline, !compact && selected && styles.actionSelected, compact && selected && styles.compactActionSelected, danger && styles.actionDanger, disabled && styles.actionDisabled, buttonStyle, pressed && { opacity: 0.78 }]}
    >
      {compact && iconKey ? <ParentIcon color={iconColor || styles.compactActionText.color} iconKey={iconKey} size={18} /> : null}
      <Text style={[compact ? styles.compactActionText : styles.actionText, !compact && outline && styles.actionTextOutline, !compact && selected && styles.actionTextSelected, danger && styles.actionTextDanger, labelStyle]}>{label}</Text>
      {scorerGuide && !disabled ? <ScorerGuidePulse color={styles.actionText.color} rounded /> : null}
    </Pressable>
  )
}

function invitationResponsePresentation(invitation = {}) {
  const state = normalizeText(invitation.responseState).toLowerCase()
  if (['accepted', 'available', 'attending', 'yes'].includes(state)) return { iconKey: 'attendance.available', label: invitation.invitationType === 'match_role' ? 'Yes' : 'Attending', tone: 'success' }
  if (state === 'maybe') return { iconKey: 'attendance.maybe', label: 'Maybe', tone: 'warning' }
  if (['declined', 'no', 'not_attending', 'unavailable'].includes(state)) return { iconKey: 'attendance.unavailable', label: invitation.invitationType === 'match_role' ? 'No' : 'Not attending', tone: 'danger' }
  return { iconKey: 'attendance.maybe', label: 'Not answered', tone: 'muted' }
}

function invitationToneColor(colors, tone) {
  return ({ danger: colors.danger, success: colors.success, warning: colors.warning })[tone] || colors.muted
}

function volunteerIconKey(invitation = {}) {
  const role = normalizeText(invitation.roleType).toLowerCase().replace(/^volunteer_/, '')
  return ['linesman', 'referee', 'scorer'].includes(role) ? `role.${role}` : 'invite'
}

function IconAction({ accessibilityLabel, colors, disabled = false, iconKey, onPress, styles }) {
  return (
    <Pressable accessibilityLabel={accessibilityLabel} accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.iconAction, disabled && styles.actionDisabled, pressed && { opacity: 0.72 }]}>
      <ParentIcon color={colors.accentText} iconKey={iconKey} size={22} />
    </Pressable>
  )
}

function IconChoice({ accessibilityLabel, busy = false, colors, disabled = false, iconKey, label, onPress, selected = false, styles, tone = 'muted' }) {
  const color = selected ? invitationToneColor(colors, tone) : colors.muted
  return (
    <Pressable accessibilityLabel={accessibilityLabel || label} accessibilityRole="radio" accessibilityState={{ busy, checked: selected, disabled }} aria-checked={selected} aria-disabled={disabled} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.iconChoice, selected && { backgroundColor: colors.accentSoft, borderBottomColor: color }, disabled && !selected && styles.iconChoiceDisabled, pressed && { opacity: 0.72 }]}>
      <ParentIcon color={color} iconKey={iconKey} size={26} />
      <Text style={[styles.iconChoiceLabel, selected && { color }]}>{label}</Text>
    </Pressable>
  )
}

function InvitationResponseControl({ activeActionId, colors, invitation, isOffline, isLocked = false, label, onRespond, showChoicesInitially = false, styles }) {
  const scope = JSON.stringify([invitation.adultPlayerLinkId ? 'adult_player' : 'parent', invitation.adultPlayerLinkId || invitation.parentLinkId, invitation.childId, invitation.invitationId])
  const captureView = useAttendanceUiGuard(scope)
  const inFlight = useRef(null)
  const [submission, setSubmission] = useState(null)
  const [changingScope, setChangingScope] = useState(showChoicesInitially ? scope : '')
  const local = submission?.scope === scope ? submission : null
  const response = invitationResponsePresentation(invitation)
  const actionable = isParentInvitationActionable(invitation)
  const busy = Boolean(local?.pending || activeActionId === `invite:${invitation.invitationId}` || invitation.attendancePending)
  const offlineBlocked = isOffline && !invitation.attendancePreparation
  const isVolunteer = invitation.invitationType === 'match_role'
  const sectionIcon = isVolunteer ? volunteerIconKey(invitation) : getParentEventPresentation(invitation).iconKey
  const options = getInvitationResponseOptions(invitation)
  const lockReason = getParentInvitationLockReason(invitation)
  const error = local?.error || invitation.attendancePendingError
  const responseValue = normalizeText(local?.pending ? local.response : invitation.responseState).toLowerCase()
  const accepted = ['accepted', 'available', 'attending', 'yes'].includes(responseValue)
  const declined = ['declined', 'no', 'not_attending', 'unavailable'].includes(responseValue)
  const choiceStatus = isVolunteer
    ? accepted ? `Volunteered as ${label.toLowerCase()}` : declined ? `${label} declined` : ''
    : accepted ? 'Attending' : declined ? 'Not attending' : responseValue === 'maybe' ? 'Maybe' : ''
  const savingLocally = local?.pending || invitation.attendancePendingStatus === 'persisting'
  const showConfirmation = accepted && !savingLocally && !error && changingScope !== scope && options.length > 0
  const hasSelectionState = Boolean(invitation.selectionState && invitation.selectionState !== 'not_applicable')
  const selection = hasSelectionState ? labelize(invitation.selectionState) : ''
  const syncStatus = isOffline ? 'Saved on this phone. Waiting to sync.' : 'Saved on this phone. Syncing.'
  const detail = isVolunteer ? "You volunteered for this role." : invitation.adultPlayerLinkId ? "You've confirmed your own attendance." : "You've confirmed you are attending."
  const status = error || (savingLocally ? 'Saving' : invitation.attendancePending ? syncStatus
    : showConfirmation ? detail
      : local?.saved || invitation.attendanceSaved ? (isVolunteer ? choiceStatus : `${choiceStatus || 'Response'} confirmed`) : '')
  const respond = async (value) => {
    if (busy || isLocked || offlineBlocked || !actionable || inFlight.current?.scope === scope) return
    const current = captureView()
    const request = { scope }
    inFlight.current = request
    setSubmission({ scope, response: value, pending: true })
    try {
      const receipt = await onRespond(invitation, value, { inlineFeedback: true })
      if (!current()) return
      setSubmission({ scope, response: value, pending: false, saved: Boolean(receipt?.saved), error: receipt?.error || '' })
      if ((receipt?.saved || receipt?.durable) && !receipt?.error) setChangingScope('')
    } catch (failure) {
      if (current()) setSubmission({ scope, pending: false, error: failure?.message || 'Your response could not be saved. Try again.' })
    } finally {
      if (inFlight.current === request) inFlight.current = null
    }
  }

  return (
    <View style={styles.inviteResponseRow} testID="invite-response-row">
      <View style={styles.inviteResponseLabel}>
        <ParentIcon color={showConfirmation ? colors.success : invitationToneColor(colors, response.tone)} iconKey={showConfirmation ? 'attendance.available' : sectionIcon} size={21} />
        <View style={styles.inviteSectionCopy}>
          <Text numberOfLines={1} style={[styles.inviteSectionTitle, showConfirmation && { color: colors.success }]}>{showConfirmation ? choiceStatus : label}</Text>
          {options.length > 0 || hasSelectionState ? <Text accessibilityLabel={selection ? `${isVolunteer ? VOLUNTEER_ROLE_STATUS_LABEL : 'Squad status'}: ${selection}` : undefined} numberOfLines={1} style={styles.meta}>{selection ? `${isVolunteer ? 'Role' : 'Squad'}: ${selection}` : '\u00a0'}</Text> : null}
          {!options.length ? <Text style={[styles.meta, { color: invitationToneColor(colors, response.tone) }]}>{response.label}</Text> : null}
          {options.length ? <Text accessibilityLabel={status || undefined} accessibilityLiveRegion="polite" accessibilityRole={error ? 'alert' : undefined} numberOfLines={1} style={[styles.meta, error && { color: colors.danger }]}>{status || '\u00a0'}</Text> : null}
          {lockReason ? <Text style={styles.warning}>{lockReason}</Text> : null}
        </View>
      </View>
      {options.length ? (
        <View style={styles.inviteResponseActions}>
          <View accessibilityLabel={`${label} choices`} accessibilityRole="radiogroup" accessibilityElementsHidden={showConfirmation} importantForAccessibility={showConfirmation ? 'no-hide-descendants' : 'auto'} aria-hidden={showConfirmation} style={[styles.iconChoiceRow, showConfirmation && { opacity: 0 }]}>
            {options.map((option) => {
              const selected = local?.pending ? local.response === option.value : isParentInvitationOptionSelected(invitation, option.value)
              const tone = ['available', 'yes'].includes(option.value) ? 'success' : option.value === 'maybe' ? 'warning' : 'danger'
              const iconKey = ['available', 'yes'].includes(option.value) ? 'attendance.available' : option.value === 'maybe' ? 'attendance.maybe' : 'attendance.unavailable'
              const optionLabel = isVolunteer ? option.value === 'yes' ? 'Yes' : 'No' : option.value === 'available' ? 'Attending' : option.value === 'unavailable' ? 'Not attending' : option.label
              return <IconChoice accessibilityLabel={`${label}, ${optionLabel}${local?.pending && selected ? ', saving' : invitation.attendancePending && selected ? ', awaiting server confirmation' : ''}`} busy={busy && selected} colors={colors} disabled={showConfirmation || isLocked || offlineBlocked || busy || !actionable} iconKey={iconKey} key={option.value} label={optionLabel} onPress={() => respond(option.value)} selected={selected} styles={styles} tone={tone} />
            })}
          </View>
          {showConfirmation && actionable ? <Pressable accessibilityLabel={`Change ${label.toLowerCase()} response`} accessibilityRole="button" accessibilityState={{ disabled: busy || isLocked || offlineBlocked }} disabled={busy || isLocked || offlineBlocked} onPress={() => setChangingScope(scope)} style={styles.inviteResponseChange}><Text style={[styles.body, { color: busy || isLocked || offlineBlocked ? colors.muted : colors.accentText, fontWeight: '700' }]}>Change</Text></Pressable> : null}
        </View>
      ) : null}
    </View>
  )
}

function ResourceState({ emptyCopy, error, items, loading, styles }) {
  if (loading && items.length === 0) return <MobileLoadingStatus message="Loading" />
  if (error && items.length === 0) return <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
  if (!loading && items.length === 0) return <Text style={styles.empty}>{emptyCopy}</Text>
  return error ? <MobileFailureNotice message={`${error} Your last saved information remains visible. Pull down to retry.`} /> : null
}

function ParentCarpoolControl({ activeActionId, colors, invitation, isOffline, onTransport, styles }) {
  const [open, setOpen] = useState(false)
  const busy = activeActionId === `transport:${invitation?.invitationId}`
  const needsLift = Boolean(invitation?.transportNeedsLift)
  const offeringLift = Boolean(invitation?.transportCanOfferLift)
  const status = needsLift ? 'Needs a lift' : offeringLift ? 'Offering a lift' : invitation?.transportRespondedAt ? 'Not needed' : 'Optional'
  if (invitation?.carpoolEnabled !== true || typeof onTransport !== 'function') return null
  return (
    <View style={styles.inviteSection}>
      <Pressable accessibilityLabel={`Carpool, ${status}`} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((current) => !current)} style={styles.inviteSectionHeader}><ParentIcon color={needsLift ? colors.danger : offeringLift ? colors.success : colors.muted} iconKey="carpool.offer" size={23} /><View style={styles.inviteSectionCopy}><Text style={styles.cardTitle}>Carpool</Text><Text style={styles.meta}>{status}</Text></View><ParentIcon color={colors.accentText} iconKey={open ? 'keyboard-arrow-up' : 'keyboard-arrow-down'} size={22} /></Pressable>
      {open ? <View style={styles.iconChoiceRow}>
        <IconChoice colors={colors} disabled={isOffline || busy} iconKey="carpool.need" label="Need a lift" onPress={() => onTransport?.(invitation, 'needs_lift', 0)} selected={needsLift} styles={styles} tone="danger" />
        <IconChoice colors={colors} disabled={isOffline || busy} iconKey="carpool.offer" label="Offer a lift" onPress={() => onTransport?.(invitation, 'offering_lift', 0)} selected={offeringLift} styles={styles} tone="success" />
        <IconChoice colors={colors} disabled={isOffline || busy} iconKey="carpool.none" label="Not needed" onPress={() => onTransport?.(invitation, 'none', 0)} selected={!needsLift && !offeringLift && Boolean(invitation?.transportRespondedAt)} styles={styles} />
      </View> : null}
    </View>
  )
}

export function CalendarEventDetail({ activeActionId, backLabel = 'Back to Calendar', event, invitations = [], isOffline, onBack, onOpenLink, onOpenResource, onRespond, themeTokens }) {
  const { colors, styles } = usePortalStyles(themeTokens)
  const invitation = getParentCalendarAttendanceInvitation(event, invitations)
  const captureResponseView = useAttendanceUiGuard(JSON.stringify([event.id, event.occurrenceDate, invitation?.invitationId, invitation?.adultPlayerLinkId || invitation?.parentLinkId]))
  const presentation = getParentEventPresentation(event)
  const directionsUrl = getParentCalendarDirectionsUrl(event, Platform.OS)
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true })
    return () => subscription.remove()
  }, [onBack])
  return <View style={styles.stack}>
    <Button label={backLabel} onPress={onBack} outline styles={styles} />
    <View style={styles.eventDetailCard}>
      <Text accessibilityRole="header" style={styles.header}>{event.title}</Text>
      {isParentCalendarEventCancelled(event) && event.cancellationReason ? <Text style={styles.body}>Reason: {event.cancellationReason}</Text> : null}
      <PinnedEventNotes notes={event.notes} pinned={event.notesPinned} styles={styles} colors={colors} />
      <Text style={styles.meta}>{[getParentEventDateTimeLabel(event), presentation.label, event.teamName, labelize(event.status)].filter(Boolean).join(' | ')}</Text>
      {event.endsAt ? <Text style={styles.body}>Ends {formatParentProductDateTime(event.endsAt)}</Text> : null}
      {event.arrivalTime ? <Text style={styles.body}>Arrive {formatParentProductTime(event.arrivalTime)}</Text> : null}
      {Array.isArray(event.selectedPlayerNames) ? <View style={styles.section}>
        <Text style={styles.cardTitle}>Selected squad ({event.selectedPlayerNames.length})</Text>
        {event.selectedPlayerNames.length ? event.selectedPlayerNames.map((name, index) => <View key={`${name}-${index}`} style={styles.compactRow}><ParentIcon iconKey="child" color={colors.accentText} size={22} /><Text style={styles.body}>{name}</Text></View>) : <Text style={styles.helper}>No players selected yet.</Text>}
      </View> : null}
      {invitation && onRespond ? <View style={styles.section}>
        <InvitationResponseControl activeActionId={activeActionId} colors={colors} invitation={invitation} isOffline={isOffline} isLocked={isParentCalendarEventCancelled(event)} label="Attendance" onRespond={async (item, value) => { const current = captureResponseView(); const receipt = await onRespond(item, value); if (current() && receipt?.durable) onBack() }} styles={styles} />
        {isOffline ? <Text style={styles.helper}>Connect to change attendance.</Text> : null}
      </View> : null}
      {event.location ? <View style={styles.section}><Text style={styles.cardTitle}>Location</Text><Text selectable style={styles.body}>{event.location}</Text><VenueMapPreview key={event.location} location={event.location} offline={isOffline} colors={colors} styles={styles} />{directionsUrl ? <Button label="Get directions" onPress={() => onOpenLink?.(directionsUrl, 'directions')} outline styles={styles} /> : null}</View> : null}
      {event.description && (!event.notesPinned || event.description !== event.notes) ? <PostedText style={styles.body}>{event.description}</PostedText> : null}
      {!event.notesPinned && event.notes && event.notes !== event.description ? <View style={styles.section}><Text style={styles.cardTitle}>Shared notes</Text><PostedText style={styles.body}>{event.notes}</PostedText></View> : null}
      {event.resources?.length ? <View style={styles.section}><Text style={styles.cardTitle}>Attachments</Text>{event.resources.map(resource => <Button disabled={isOffline || Boolean(activeActionId)} key={resource.id} label={`Open ${getResourceDisplayTitle(resource)}`} onPress={() => onOpenResource?.(event, resource)} outline styles={styles} />)}</View> : null}
    </View>
  </View>
}

function CalendarEventCard({ activeActionId, colors, event, invitation, isOffline, onAddToCalendar, onOpenEvent, onOpenLink, onOpenResource, onRespond, onTransport, styles }) {
  const presentation = getParentEventPresentation(event)
  const eventColor = colors[presentation.tone]
  const actionable = invitation && isParentInvitationActionable(invitation)
  const busy = invitation && activeActionId === `invite:${invitation.invitationId}`
  const directionsUrl = getParentCalendarDirectionsUrl(event, Platform.OS)
  const isMatch = event.eventType === 'match_day' || ['match_attendance', 'match_role'].includes(invitation?.invitationType)
  const arrivalTime = event.arrivalTime || invitation?.arrivalTime || ''
  const kickoffTime = event.calendarTime || invitation?.kickoffTime || invitation?.eventStart || ''
  return (
    <View style={[styles.calendarEventCard, styles.listSurface]}>
      <Pressable
        accessibilityHint="Opens event details"
        accessibilityLabel={`${event.title}${actionable ? ', response needed' : ''}`}
        accessibilityRole="button"
        onPress={() => onOpenEvent(event)}
        style={styles.compactRow}
      >
        <ParentIcon color={eventColor} iconKey={presentation.iconKey} size={32} />
        <View style={styles.compactCopy}>
          <View style={styles.row}><Text style={[styles.eventLabel, { color: eventColor }]}>{presentation.label}</Text><Text style={styles.meta}>{isMatch ? event.kickoffTimeTbc ? 'Time TBC' : formatParentProductTime(kickoffTime) : event.calendarTime || 'All day'}</Text></View>
          <Text style={styles.cardTitle}>{event.title}</Text>
          <Text numberOfLines={1} style={styles.meta}>{[event.teamName, isMatch && arrivalTime ? `Arrive ${formatParentProductTime(arrivalTime)}` : '', event.responseState ? labelize(event.responseState) : ''].filter(Boolean).join(' | ')}</Text>
        </View>
        <ParentIcon color={colors.accentText} iconKey="action.open" size={22} />
      </Pressable>
      {actionable ? (
        <View style={[styles.inviteSection, styles.iconChoiceRow]}>
          {getInvitationResponseOptions(invitation).map((option) => {
            const selected = isParentInvitationOptionSelected(invitation, option.value)
            const tone = ['available', 'yes'].includes(option.value) ? 'success' : option.value === 'maybe' ? 'warning' : 'danger'
            const iconKey = ['available', 'yes'].includes(option.value) ? 'attendance.available' : option.value === 'maybe' ? 'attendance.maybe' : 'attendance.unavailable'
            const label = invitation.invitationType === 'match_role' ? option.value === 'yes' ? 'Yes' : 'No' : option.value === 'available' ? 'Attending' : option.value === 'unavailable' ? 'Not attending' : option.label
            return <IconChoice colors={colors} disabled={isOffline || busy} iconKey={iconKey} key={option.value} label={busy ? 'Saving' : label} onPress={() => onRespond(invitation, option.value)} selected={selected} styles={styles} tone={tone} />
          })}
        </View>
      ) : null}
      {Array.isArray(event.resources) && event.resources.length > 0 ? <View style={styles.inviteSection}>{event.resources.map((resource) => <Pressable accessibilityLabel={`Open ${getResourceDisplayTitle(resource)}`} accessibilityRole="button" disabled={isOffline || Boolean(activeActionId)} key={resource.id} onPress={() => onOpenResource?.(event, resource)} style={styles.inviteSectionHeader}><ParentIcon color={colors.accentText} iconKey="resource" size={22} /><Text style={[styles.body, styles.inviteSectionCopy]}>{getResourceDisplayTitle(resource)}</Text><ParentIcon color={colors.accentText} iconKey="action.open" size={21} /></Pressable>)}</View> : null}
      <View style={styles.inviteSection}>
        <View style={styles.row}>
          {event.location ? <View style={[styles.inviteMetadataItem, styles.inviteSectionCopy]}><ParentIcon color={colors.warning} iconKey="location" size={21} /><Text numberOfLines={1} style={styles.meta}>{event.location}</Text></View> : <View />}
          <View style={styles.actionRow}>{event.calendarDate || event.eventDate || event.startsAt || event.eventStart ? <IconAction accessibilityLabel="Add to Google Calendar" colors={colors} disabled={Boolean(activeActionId)} iconKey="action.calendar" onPress={() => onAddToCalendar?.(event)} styles={styles} /> : null}{directionsUrl ? <IconAction accessibilityLabel="Get directions" colors={colors} iconKey="parent.directions" onPress={() => onOpenLink?.(directionsUrl, 'directions')} styles={styles} /> : null}</View>
        </View>
      </View>
      {isMatch && invitation?.invitationType === 'match_attendance' ? <ParentCarpoolControl activeActionId={activeActionId} colors={colors} invitation={invitation} isOffline={isOffline} onTransport={onTransport} styles={styles} /> : null}
    </View>
  )
}

export function CalendarScreen({ activeActionId, invitations = [], isOffline, link, onAddToCalendar, onDateSelected, onOpenInvitation, onOpenLink, onOpenMatch, onOpenResource, onRespond, onTransport, resource, targetEventId = '', targetOccurrenceDate = '', targetRequestId = 0, themeTokens, onOpenEventDetails, upcomingOnly = false }) {
  const { colors, styles } = usePortalStyles(themeTokens)
  const [selectedEventKey, setSelectedEventKey] = useState('')
  const [detailPlayerId, setDetailPlayerId] = useState(link?.id)
  if (detailPlayerId !== link?.id) { setDetailPlayerId(link?.id); setSelectedEventKey('') }
  const [viewMode, setViewMode] = useState('agenda')
  const [windowKey, setWindowKey] = useState(upcomingOnly ? 'upcoming' : 'needs-response')
  const [monthCursor, setMonthCursor] = useState(() => new Date())
  const [selectedDate, setSelectedDate] = useState('')
  const [markerTones, setMarkerTones] = useState(['match', 'training', 'response', 'event'])
  useEffect(() => {
    void AsyncStorage.getItem(PARENT_CALENDAR_VIEW_KEY).then((saved) => {
      if (['agenda', 'month'].includes(saved)) setViewMode(saved)
    }).catch(() => {})
  }, [])
  const chooseView = (nextView) => {
    setViewMode(nextView)
    void AsyncStorage.setItem(PARENT_CALENDAR_VIEW_KEY, nextView).catch(() => {})
  }
  const activeEvents = useMemo(
    () => resource.items.filter((event) => !isParentCalendarEventCancelled(event)),
    [resource.items],
  )
  useEffect(() => {
    if (!targetEventId) return
    const matchingEvents = activeEvents.filter((event) => [event.id, event.sourceId].some((id) => String(id || '') === String(targetEventId)))
    const target = matchingEvents.find((event) => (event.occurrenceDate || event.calendarDate) === targetOccurrenceDate) || matchingEvents[0]
    if (!target) return
    const frame = requestAnimationFrame(() => setSelectedEventKey(getParentEventKey(target)))
    return () => cancelAnimationFrame(frame)
  }, [activeEvents, targetEventId, targetOccurrenceDate, targetRequestId])
  const filteredEvents = useMemo(
    () => activeEvents.filter((event) => markerTones.includes(getParentCalendarMarkerTone(event))),
    [activeEvents, markerTones],
  )
  const invitationById = useMemo(
    () => new Map(invitations.map((invitation) => [invitation.invitationId, invitation])),
    [invitations],
  )
  const visibleEvents = useMemo(
    () => viewMode === 'agenda' ? getParentCalendarWindow(filteredEvents, windowKey) : [],
    [filteredEvents, viewMode, windowKey],
  )
  const groups = useMemo(() => groupParentCalendarEvents(visibleEvents), [visibleEvents])
  const monthDays = useMemo(
    () => viewMode === 'month' ? getParentCalendarMonthGrid(filteredEvents, monthCursor) : [],
    [filteredEvents, monthCursor, viewMode],
  )
  const selectedDayEvents = useMemo(
    () => viewMode === 'month' && selectedDate ? filteredEvents.filter((event) => event.calendarDate === selectedDate) : [],
    [filteredEvents, selectedDate, viewMode],
  )
  const monthLabel = useMemo(
    () => viewMode === 'month' ? new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(monthCursor) : '',
    [monthCursor, viewMode],
  )
  const moveMonth = (offset) => setMonthCursor((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1, 12))
  const markerPresentation = (tone) => ({
    cancelled: { color: colors.danger, iconKey: 'attendance.unavailable' },
    event: { color: colors.event, iconKey: 'event' },
    match: { color: colors.match, iconKey: 'football' },
    response: { color: colors.warning, iconKey: 'attendance.maybe' },
    training: { color: colors.success, iconKey: 'parent.training' },
  })[tone] || { color: colors.muted, iconKey: 'event' }
  const selectDate = (date) => {
    setSelectedDate(date)
    onDateSelected?.(date)
  }
  const toggleMarkerTone = (tone) => {
    setMarkerTones((current) => current.includes(tone)
      ? current.filter((item) => item !== tone)
      : [...current, tone])
  }
  const openEvent = (event) => {
    if (event.sourceType === 'match_day' && onOpenMatch?.(event.sourceId)) return
    setSelectedEventKey(getParentEventKey(event))
    onOpenEventDetails?.()
  }
  const selectedEvent = resource.items.find(event => getParentEventKey(event) === selectedEventKey)
  if (selectedEvent) return <CalendarEventDetail activeActionId={activeActionId} event={selectedEvent} invitations={invitations} isOffline={isOffline} onBack={() => setSelectedEventKey('')} onOpenLink={onOpenLink} onOpenResource={onOpenResource} onRespond={onRespond} themeTokens={themeTokens} />
  return (
    <View style={styles.stack}>
      <View style={styles.featureHeading}><View style={styles.featureIcon}><ParentIcon color={colors.accentText} iconKey="parent.calendar" size={25} /></View><View style={styles.featureCopy}><Text accessibilityRole="header" style={styles.header}>Calendar</Text><Text style={styles.helper}>Training, matches and club events for {link?.playerName || 'your player'}.</Text></View></View>
      <View accessibilityLabel="Calendar view" style={styles.actionRow}>
        <Button compact iconColor={colors.accentText} iconKey="event" label="Agenda" onPress={() => chooseView('agenda')} selected={viewMode === 'agenda'} styles={styles} />
        <Button compact iconColor={colors.accentText} iconKey="action.calendar" label="Month" onPress={() => chooseView('month')} selected={viewMode === 'month'} styles={styles} />
      </View>
      {viewMode === 'agenda' ? <View accessibilityLabel="Calendar date filter" style={styles.actionRow}>
        {[
          { key: 'needs-response', label: 'Needs response' },
          { key: 'next-30', label: 'Next 30 days' },
          { key: 'previous-30', label: 'Previous 30 days' },
          { key: 'upcoming', label: 'All upcoming' },
          { key: 'history', label: 'History' },
          { key: 'date-tbc', label: 'Date TBC' },
        ].filter((option) => !upcomingOnly || ['next-30', 'upcoming'].includes(option.key)).map((option) => (
          <Button key={option.key} label={option.label} onPress={() => setWindowKey(option.key)} outline={windowKey !== option.key} styles={styles} />
        ))}
      </View> : null}
      <ResourceState emptyCopy="There are no shared calendar events for this player." {...resource} items={activeEvents} styles={styles} />
      {viewMode === 'month' ? <View style={styles.stack}>
        <View style={styles.row}><Button compact iconColor={colors.accentText} iconKey="action.back" label="Previous" onPress={() => moveMonth(-1)} styles={styles} /><Text style={styles.cardTitle}>{monthLabel}</Text><Button compact iconColor={colors.accentText} iconKey="action.open" label="Next" onPress={() => moveMonth(1)} styles={styles} /></View>
        <Button compact iconColor={colors.accentText} iconKey="action.calendar" label="Today" onPress={() => { setMonthCursor(new Date()); setSelectedDate('') }} styles={styles} />
        <View style={styles.monthGrid}>
          <View style={styles.monthRow}>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <Text key={day} style={styles.monthWeekday}>{day}</Text>)}</View>
          {Array.from({ length: 6 }, (_unused, rowIndex) => <View key={rowIndex} style={styles.monthRow}>{monthDays.slice(rowIndex * 7, rowIndex * 7 + 7).map((day) => <Pressable accessibilityLabel={`${day.date}, ${day.events.length} events`} accessibilityRole="button" key={day.date} onPress={() => selectDate(day.date)} style={[styles.monthCell, !day.inMonth && styles.monthCellMuted, (day.isToday || day.date === selectedDate) && styles.monthCellActive]}><Text style={styles.monthDay}>{day.day}</Text><View style={styles.monthMarkerRow}>{day.events.slice(0, 3).map((event) => { const marker = markerPresentation(getParentCalendarMarkerTone(event)); return <View accessibilityLabel={`${getParentCalendarMarkerTone(event)} calendar marker`} key={event.id} style={styles.monthMarker}><ParentIcon color={marker.color} iconKey={marker.iconKey} size={18} /></View> })}</View></Pressable>)}</View>)}
        </View>
        <View accessibilityLabel="Calendar filters" style={styles.monthLegend}>
          {[['match', 'Match'], ['training', 'Training'], ['response', 'Needs response'], ['event', 'Other']].map(([tone, label]) => {
            const selected = markerTones.includes(tone)
            const marker = markerPresentation(tone)
            return <Pressable accessibilityLabel={`${label} calendar filter`} accessibilityRole="button" accessibilityState={{ selected }} key={tone} onPress={() => toggleMarkerTone(tone)} style={styles.monthLegendItem}><View style={[styles.monthLegendIcon, !selected && { opacity: 0.42 }]}><ParentIcon color={marker.color} iconKey={marker.iconKey} size={18} /></View><Text style={styles.monthLegendText}>{label}</Text></Pressable>
          })}
        </View>
        {selectedDate ? <View style={styles.section}><Text style={styles.dateHeading}>{formatCalendarDay(selectedDate)}</Text>{selectedDayEvents.length ? selectedDayEvents.map((event) => <CalendarEventCard onOpenEvent={openEvent} activeActionId={activeActionId} colors={colors} event={event} invitation={invitationById.get(event.invitationId)} isOffline={isOffline} key={event.id} onAddToCalendar={onAddToCalendar} onOpenInvitation={onOpenInvitation} onOpenLink={onOpenLink} onOpenResource={onOpenResource} onRespond={onRespond} onTransport={onTransport} styles={styles} />) : <Text style={styles.empty}>No events on this date.</Text>}</View> : <Text style={styles.helper}>Tap a date to see its events.</Text>}
      </View> : null}
      {viewMode === 'agenda' && !resource.loading && activeEvents.length > 0 && visibleEvents.length === 0 ? <Text style={styles.empty}>No Calendar items match this date filter.</Text> : null}
      {viewMode === 'agenda' ? groups.map((group) => (
        <View key={group.date} style={styles.section}>
          <Text accessibilityRole="header" style={styles.dateHeading}>{group.date === 'date-tbc' ? 'Date to be confirmed' : formatCalendarDay(group.date)}</Text>
          {group.events.map((event) => <CalendarEventCard onOpenEvent={openEvent} activeActionId={activeActionId} colors={colors} event={event} invitation={invitationById.get(event.invitationId)} isOffline={isOffline} key={event.id} onAddToCalendar={onAddToCalendar} onOpenInvitation={onOpenInvitation} onOpenLink={onOpenLink} onOpenResource={onOpenResource} onRespond={onRespond} onTransport={onTransport} styles={styles} />)}
        </View>
      )) : null}
    </View>
  )
}

function PortalFeatureHeading({ colors, icon, title, description, styles }) {
  return <View style={[styles.featureHeading, { minHeight: 55 }]}>
    <ClubFeatureWave color={colors.accent} />
    <View style={styles.featureIcon}><MaterialIcons color={colors.accentText} name={icon} size={25} /></View>
    <View style={styles.featureCopy}>
      <Text accessibilityRole="header" style={styles.header}>{title}</Text>
      {description ? <Text style={styles.helper}>{description}</Text> : null}
    </View>
  </View>
}

function PortalFeatureLink({ colors, expanded, icon, label, onPress, styles, accessibilityLabel = label }) {
  return <Pressable accessibilityLabel={accessibilityLabel} accessibilityRole="button" accessibilityState={expanded === undefined ? undefined : { expanded }} aria-expanded={expanded} onPress={onPress} style={styles.featureLink}>
    <MaterialIcons color={colors.accentText} name={icon} size={23} />
    <Text style={styles.featureLinkText}>{label}</Text>
    <ParentIcon color={colors.accentText} iconKey={expanded ? 'section.collapse' : 'action.open'} size={22} />
  </Pressable>
}

export function InvitationsScreen({ activeActionId, isOffline, link, onAddToCalendar, onBackTarget, onOpenResource, onRespond, onTransport, resource, targetInvitationId = '', themeTokens }) {
  const { colors, styles } = usePortalStyles(themeTokens)
  const sections = useMemo(() => getParentInvitationSections(resource.items), [resource.items])
  const counts = useMemo(() => getParentInvitationCounts(resource.items), [resource.items])
  const defaultSection = sections.needsResponse.length ? 'needsResponse' : 'upcoming'
  const [visit, setVisit] = useState(null)
  const [volunteerHelpOpen, setVolunteerHelpOpen] = useState(false)
  const currentVisit = visit?.linkId === link?.id ? visit : null
  const activeSectionKey = currentVisit?.sectionKey || defaultSection
  const targetedInvitation = targetInvitationId
    ? resource.items.find((invitation) => invitation.invitationId === targetInvitationId) || null
    : null
  const uniqueInvitations = useMemo(() => [
    ...sections.needsResponse,
    ...sections.upcoming,
    ...sections.responded,
    ...sections.history,
  ], [sections])
  const groupedInvitations = useMemo(() => groupParentInvitationsByEvent(uniqueInvitations), [uniqueInvitations])
  const volunteerSection = activeSectionKey === 'volunteer' && !targetedInvitation
  const volunteerInvitations = [...sections.upcoming, ...sections.responded].filter(invitation => invitation.invitationType === 'match_role')
  const sectionInvitations = targetedInvitation ? [targetedInvitation] : volunteerSection ? volunteerInvitations : sections[activeSectionKey] || []
  const activeVolunteerIds = new Set(volunteerInvitations.map(invitation => invitation.invitationId))
  const selectSection = sectionKey => setVisit({ linkId: link?.id, sectionKey, retainedEventKeys: new Set() })
  const visibleEventKeys = new Set(sectionInvitations.map(getParentInvitationEventKey))
  if (!targetedInvitation) currentVisit?.retainedEventKeys.forEach(key => visibleEventKeys.add(key))
  const visibleGroups = groupedInvitations.filter((group) => visibleEventKeys.has(group.eventKey))
  const respond = (invitation, responseState, options) => {
    if (!targetedInvitation) {
      const eventKey = getParentInvitationEventKey(invitation)
      setVisit(previous => ({
        linkId: link?.id,
        sectionKey: activeSectionKey,
        retainedEventKeys: new Set([...(previous?.linkId === link?.id && previous?.sectionKey === activeSectionKey ? previous.retainedEventKeys : []), eventKey]),
      }))
    }
    return onRespond(invitation, responseState, { ...options, independent: true })
  }
  return (
    <View style={styles.stack}>
      {targetedInvitation && onBackTarget ? <Button label="Back to all requests" onPress={onBackTarget} outline styles={styles} /> : null}
      <PortalFeatureHeading colors={colors} icon="mail" title={targetedInvitation ? 'Respond to request' : 'Invites'}
        description={targetedInvitation ? 'Choose the icons that match your answer.' : `Attendance and volunteer responses for ${link?.playerName || 'your player'}.`} styles={styles} />
      {isOffline ? <Text style={styles.warning}>Prepared attendance choices can be saved on this phone and sync when connected. Other responses need a connection.</Text> : null}
      {!targetedInvitation ? <>
        <View style={styles.actionGrid}>{[
          ['needsResponse', 'Needs response', 'schedule'],
          ['upcoming', 'Coming up', 'event'],
          ['responded', 'Responded', 'check-circle-outline'],
          ['history', 'History', 'history'],
        ].map(([key, label, icon]) => {
          const text = `${label}${counts[key] ? ` (${counts[key]})` : ''}`
          return <Pressable key={key} accessibilityLabel={text} accessibilityRole="button" accessibilityState={{ selected: activeSectionKey === key }} onPress={() => selectSection(key)}
            style={[styles.featureTile, activeSectionKey === key && styles.featureTileSelected]}>
            <View style={styles.row}><MaterialIcons color={colors.accentText} name={icon} size={22} /><ParentIcon color={colors.accentText} iconKey="action.open" size={20} /></View>
            <Text style={styles.cardTitle}>{text}</Text>
          </Pressable>
        })}</View>
        {link?.linkType === 'parent' ? <PortalFeatureLink colors={colors} icon="groups" label="Volunteer invites" expanded={volunteerSection} onPress={() => selectSection(volunteerSection ? defaultSection : 'volunteer')} styles={styles} /> : null}
      </> : null}
      <ResourceState emptyCopy="There are no invitations for this player." {...resource} styles={styles} />
      {!resource.loading && resource.items.length > 0 && visibleGroups.length === 0 ? <Text style={styles.empty}>Nothing is in this section.</Text> : null}
      {visibleGroups.map((group) => {
        const matchAttendance = volunteerSection ? null : group.invitations.find((invitation) => invitation.invitationType === 'match_attendance') || null
        const volunteerOffers = group.invitations.filter((invitation) => invitation.invitationType === 'match_role' && (!volunteerSection || activeVolunteerIds.has(invitation.invitationId)))
        const otherInvitations = volunteerSection ? [] : group.invitations.filter((invitation) => !['match_attendance', 'match_role'].includes(invitation.invitationType))
        const primary = matchAttendance || volunteerOffers[0] || otherInvitations[0]
        if (!primary) return null
        const isMatch = Boolean(matchAttendance || volunteerOffers.length)
        const presentation = getParentEventPresentation(primary)
        const kickoffTime = primary?.kickoffTime || primary?.eventStart || ''
        const resources = group.invitations.flatMap((invitation) => Array.isArray(invitation.resources) ? invitation.resources.map((resourceItem) => ({ invitation, resourceItem })) : [])
        return (
          <View key={group.eventKey} style={[styles.inviteGroup, styles.featureCard]}>
            <View style={styles.row}><Text style={[styles.eventLabel, { color: colors[presentation.tone] }]}>{volunteerSection ? 'Volunteer invite' : volunteerOffers.length ? 'Match & volunteer invite' : isMatch ? 'Match invite' : `${presentation.label} invite`}</Text><Text style={styles.meta}>{formatDateOnly(primary?.eventStart || primary?.eventDate)}</Text></View>
            <View style={styles.inviteHeader}>
              <ParentIcon color={colors[presentation.tone]} iconKey={presentation.iconKey} size={34} />
              <View style={styles.inviteHeaderCopy}><Text style={styles.cardTitle}>{group.eventTitle}</Text>{primary?.teamName ? <Text style={styles.meta}>{primary.teamName}</Text> : null}</View>
            </View>
            <View style={styles.inviteMetadata}>
              {isMatch ? <View style={styles.inviteMetadataItem}><ParentIcon color={colors.accentText} iconKey="shirt" size={20} /><Text style={styles.meta}>{getMatchDayShirtChoiceLabel(primary?.shirtChoice)}</Text></View> : null}
              {isMatch && primary?.arrivalTime ? <View style={styles.inviteMetadataItem}><ParentIcon color={colors.danger} iconKey="time.arrival" size={20} /><Text style={styles.meta}>Arrive {formatParentProductTime(primary.arrivalTime)}</Text></View> : null}
              {isMatch ? <View style={styles.inviteMetadataItem}><ParentIcon color={colors.success} iconKey="time.kickoff" size={20} /><Text style={styles.meta}>Kick-off {primary?.kickoffTimeTbc ? 'Time TBC' : formatParentProductTime(kickoffTime)}</Text></View> : primary?.eventStart ? <View style={styles.inviteMetadataItem}><ParentIcon color={colors.accentText} iconKey="time.arrival" size={20} /><Text style={styles.meta}>{formatParentProductTime(primary.eventStart)}</Text></View> : null}
            </View>
            {matchAttendance ? <InvitationResponseControl activeActionId={activeActionId} colors={colors} invitation={matchAttendance} isOffline={isOffline} label="Attendance" onRespond={respond} styles={styles} /> : null}
            {volunteerOffers.length ? <View style={styles.inviteSectionHeader}><ParentIcon color={colors.warning} iconKey="invite" size={20} /><Text style={[styles.inviteSectionTitle, styles.inviteSectionCopy]}>Volunteer roles (optional)</Text><IconAction accessibilityLabel="About Volunteer offers" colors={colors} iconKey="info-outline" onPress={() => setVolunteerHelpOpen((open) => !open)} styles={styles} /></View> : null}
            {volunteerHelpOpen ? <Text style={styles.helper}>This is a Parent or guardian volunteer role. You can answer attendance without choosing one and offer to help later. This does not select your player for the squad.</Text> : null}
            {volunteerOffers.map((invitation) => <InvitationResponseControl activeActionId={activeActionId} colors={colors} invitation={invitation} isOffline={isOffline} key={invitation.invitationId} label={getParentVolunteerRoleLabel(invitation)} onRespond={respond} styles={styles} />)}
            {otherInvitations.map((invitation) => <InvitationResponseControl activeActionId={activeActionId} colors={colors} invitation={invitation} isOffline={isOffline} key={invitation.invitationId} label={invitation.invitationType === 'training_attendance' ? 'Training attendance' : 'Attendance'} onRespond={respond} styles={styles} />)}
            {resources.length ? (
              <View style={styles.inviteSection}>
                {resources.map(({ invitation, resourceItem }) => <Pressable accessibilityLabel={`Open ${getResourceDisplayTitle(resourceItem)}`} accessibilityRole="button" disabled={isOffline || Boolean(activeActionId)} key={`${resourceItem.id}:${resourceItem.occurrenceDate}:${invitation.invitationId}`} onPress={() => onOpenResource?.(invitation, resourceItem)} style={styles.inviteSectionHeader}><ParentIcon color={colors.accentText} iconKey="resource" size={22} /><Text style={[styles.body, styles.inviteSectionCopy]}>{getResourceDisplayTitle(resourceItem)}</Text><ParentIcon color={colors.accentText} iconKey="action.open" size={21} /></Pressable>)}
              </View>
            ) : null}
            {primary?.eventLocation ? <View style={styles.inviteSection}><View style={styles.inviteSectionHeader}><ParentIcon color={colors.warning} iconKey="location" size={21} /><Text numberOfLines={2} style={[styles.meta, styles.inviteSectionCopy]}>{primary.eventLocation}</Text>{(primary.eventDate || primary.eventStart) ? <IconAction accessibilityLabel="Add invite to Google Calendar" colors={colors} disabled={Boolean(activeActionId)} iconKey="action.calendar" onPress={() => onAddToCalendar?.(primary)} styles={styles} /> : null}</View></View> : (primary?.eventDate || primary?.eventStart) ? <View style={styles.inviteSection}><View style={styles.row}><Text style={styles.meta}>Add this event to Google Calendar</Text><IconAction accessibilityLabel="Add invite to Google Calendar" colors={colors} disabled={Boolean(activeActionId)} iconKey="action.calendar" onPress={() => onAddToCalendar?.(primary)} styles={styles} /></View></View> : null}
            {matchAttendance ? <ParentCarpoolControl activeActionId={activeActionId} colors={colors} invitation={matchAttendance} isOffline={isOffline} onTransport={onTransport} styles={styles} /> : null}
          </View>
        )
      })}
    </View>
  )
}

function scoreVisible(match) {
  return ['extra_time', 'full_time', 'half_time', 'live', 'penalties', 'second_half'].includes(match.status)
}

function MatchStatusBadge({ colors, status, prefix, styles, compact = false }) {
  const tone = status.label === 'Selected' && status.tone === 'accent' ? 'selected' : status.tone
  const badge = tone === 'success'
    ? { backgroundColor: colors.statusSuccessSurface, color: colors.statusSuccess }
    : tone === 'warning'
      ? { backgroundColor: colors.statusWarningSurface, color: colors.statusWarning }
      : tone === 'danger'
        ? { backgroundColor: colors.statusDangerSurface, color: colors.statusDanger }
        : tone === 'selected'
          ? { backgroundColor: colors.statusSelectedSurface, color: colors.statusSelected }
          : { backgroundColor: colors.statusMutedSurface, color: colors.statusMuted }
  return <View accessibilityLabel={`${prefix}: ${status.label}`} style={[styles.fixtureBoundedBadge, { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: compact ? 4 : 5, borderRadius: 999, paddingHorizontal: compact ? 6 : 11, paddingVertical: compact ? 5 : 7, backgroundColor: badge.backgroundColor }]}><ParentIcon color={badge.color} iconKey={status.icon} size={compact ? 14 : 18} /><Text style={[styles.meta, styles.fixtureBadgeText, { color: badge.color, fontWeight: '700' }, compact && styles.fixtureCompactBadgeText]}>{status.label}</Text></View>
}

function MatchCard({ colors, invitations, link, match, onOpen, scorerGuide, styles, viewerClockNow }) {
  const invitation = getParentMatchAttendanceInvitation(match, invitations, link)
  const isCompleted = match.status === 'full_time'
  return (
    <View style={styles.listSurface}>
      {(!match.isFanView || match.isPlayerView) && !isCompleted ? <View style={styles.fixtureBadges}><MatchStatusBadge compact colors={colors} status={getParentMatchAvailability(match, invitation, link)} prefix="Availability" styles={styles} />{!match.isFanView ? <MatchStatusBadge compact colors={colors} status={getParentMatchSquadStatus(match)} prefix="Match squad" styles={styles} /> : null}</View> : null}
      <Pressable accessibilityLabel={viewerClockNow ? `Open ${getMatchDayDisplayName(match)}` : undefined} accessibilityHint={scorerGuide ? 'Opens the scoring controls' : 'Opens Match Day'} accessibilityRole="button" onPress={() => onOpen(match)} style={{ minHeight: 48, gap: 5, paddingVertical: 3 }}>
        <View style={styles.row}>
          <View style={styles.fixtureStatus}><MaterialIcons accessible={false} color={colors.accentText} name="event" size={14} /><Text style={styles.fixtureStatusText}>{getParentMatchStatusLabel(match)}</Text></View>
          <Text style={[styles.meta, styles.fixtureDate]}>{formatDateOnly(match.matchDate, 'Date TBC')}</Text>
          <ParentIcon color={colors.accentText} iconKey="action.open" size={22} />
        </View>
        <MatchTeamsLine match={match} clubLogoUrl={resolveParentMobileBranding(link).clubLogoUrl} compact singleLine textStyle={styles.cardTitle} />
        <View style={styles.fixtureListFooter}>
          <View style={styles.fixtureFooterItem}><MaterialIcons accessible={false} color={colors.accentText} name="schedule" size={14} /><Text style={styles.meta}>{match.kickoffTimeTbc ? 'Time TBC' : formatParentProductTime(match.kickoffTime) || 'Time TBC'}</Text></View>
          <View style={styles.fixtureFooterItem}><MaterialIcons accessible={false} color={colors.accentText} name="checkroom" size={14} /><Text style={styles.meta}>{getMatchDayShirtChoiceLabel(match.shirtChoice)}</Text></View>
          {scoreVisible(match) ? <View><Text style={styles.score}>{match.homeScore} - {match.awayScore}</Text>{getMatchDayShootoutScore(match) ? <Text style={styles.meta}>({getMatchDayShootoutScore(match)} pens)</Text> : null}</View> : null}
        </View>
        {viewerClockNow && scoreVisible(match) && !['full_time', 'penalties'].includes(match.status) ? <Text accessibilityLabel="Match timer" style={styles.meta}>Match timer {formatMatchAddedTimeClock(match, viewerClockNow)}</Text> : null}
        {scorerGuide ? <ScorerGuidePulse color={colors.accentText} /> : null}
      </Pressable>
      {match.arrivalTime ? <Text style={styles.meta}>Arrive {formatParentProductTime(match.arrivalTime)}</Text> : null}
    </View>
  )
}

function GoalPlayerPicker({ allowClear = false, disabled, flat = false, label, onSelect, onSelectOther, otherSelected = false, players, styles, value, selectedId }) {
  const [open, setOpen] = useState(false)
  const selected = players.find((player) => selectedId !== undefined ? player.id === selectedId : player.playerName === value) || null
  return (
    <View style={styles.stack}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Button
        disabled={disabled}
        expanded={open}
        label={otherSelected ? (value || 'Other assist') : selected ? `${selected.playerName}${selected.shirtNumber ? ` | Shirt ${selected.shirtNumber}` : ''}${selected.isTrial ? ' | Trial player' : ''}` : `Choose ${label.toLowerCase()}`}
        onPress={() => setOpen((current) => !current)}
        outline
        styles={styles}
      />
      {open ? (
        <View style={flat ? styles.stack : styles.card}>
          {allowClear ? <Button label="No assist" onPress={() => { onSelect(null); setOpen(false) }} outline styles={styles} /> : null}
          {onSelectOther ? <Button label="Other assist" onPress={() => { onSelectOther(); setOpen(false) }} outline={!otherSelected} selected={otherSelected} styles={styles} /> : null}
          {players.map((player) => (
            <Button
              key={player.id || `${player.playerName}:${player.shirtNumber}`}
              label={`${player.playerName}${player.shirtNumber ? ` | Shirt ${player.shirtNumber}` : ''}${player.isTrial ? ' | Trial player' : ''}`}
              onPress={() => { onSelect(player); setOpen(false) }}
              selected={!otherSelected && selected?.id === player.id}
              styles={styles}
            />
          ))}
          {players.length === 0 ? <Text style={styles.helper}>No players are available in this match roster.</Text> : null}
        </View>
      ) : null}
    </View>
  )
}

function getGoalDetailsError(side, scorerName, minute, isOwnGoal = false, stoppageMinute = '') {
  if ((isOwnGoal ? side === 'opponent' : side === 'club') && !normalizeText(scorerName).replace(/^Other:\s*/i, '').trim()) return 'Choose a scorer or type their name.'
  if (!normalizeText(minute)) return 'Enter the goal minute before recording the goal.'
  if (normalizeText(minute) && (!Number.isInteger(Number(minute)) || Number(minute) < 0)) return 'Enter a whole match minute of 0 or more.'
  if (normalizeText(stoppageMinute) && (!Number.isInteger(Number(stoppageMinute)) || Number(stoppageMinute) < 0 || Number(stoppageMinute) > 30)) return 'Enter added time from 0 to 30 minutes.'
  return ''
}

function duplicateGoalKey(side, scorerName, minute, stoppageMinute) {
  return `${side}:${normalizeText(scorerName).replace(/^Other:\s*/i, '').toLowerCase()}:${minute}:${stoppageMinute ?? ''}`
}

function GoalForm({ disabled, events = [], initialMinute = '', initialStoppageMinute = '', onAdd, placeholderColor, players = [], styles }) {
  const [side, setSide] = useState('club')
  const [scorerParticipantType, setScorerParticipantType] = useState('player')
  const [scorerName, setScorerName] = useState('')
  const [scorerPlayerId, setScorerPlayerId] = useState('')
  const [assistPlayerId, setAssistPlayerId] = useState('')
  const [scorerShirtNumber, setScorerShirtNumber] = useState('')
  const [assistName, setAssistName] = useState('')
  const [assistShirtNumber, setAssistShirtNumber] = useState('')
  const [assistParticipantType, setAssistParticipantType] = useState('player')
  const [isPenaltyGoal, setIsPenaltyGoal] = useState(false)
  const [isOwnGoal, setIsOwnGoal] = useState(false)
  const [stoppageMinute, setStoppageMinute] = useState(String(initialStoppageMinute ?? ''))
  const [notes, setNotes] = useState('')
  const [minute, setMinute] = useState(String(initialMinute ?? ''))
  const [validationError, setValidationError] = useState('')
  const [confirmedDuplicateKey, setConfirmedDuplicateKey] = useState('')
  function selectSide(nextSide) {
    if (side === nextSide) return
    setSide(nextSide)
    setScorerParticipantType('player')
    setScorerName(''); setScorerPlayerId(''); setAssistPlayerId('')
    setScorerShirtNumber('')
    setAssistParticipantType('player')
    setAssistName('')
    setAssistShirtNumber('')
    setValidationError('')
  }
  function recordGoal() {
    const error = getGoalDetailsError(side, scorerName, minute, isOwnGoal, stoppageMinute)
      || (!isOwnGoal && side === 'club' && assistParticipantType === 'other' && !normalizeText(assistName) ? 'Enter the assist name, or choose No assist.' : '')
    setValidationError(error)
    if (error) return
    const duplicateKey = duplicateGoalKey(side, scorerName, minute, stoppageMinute)
    if (normalizeText(scorerName) && events.some((event) => event.eventType === 'goal' && !event.voidedAt
      && duplicateGoalKey(event.teamSide, event.scorerName, String(event.minute ?? ''), String(event.stoppageMinute ?? '')) === duplicateKey)
      && confirmedDuplicateKey !== duplicateKey) {
      setConfirmedDuplicateKey(duplicateKey)
      return
    }
    onAdd({ participantRosterVersion: 1, scorerPlayerId: scorerParticipantType === 'player' ? scorerPlayerId : '', assistPlayerId: isOwnGoal || assistParticipantType === 'other' ? '' : assistPlayerId, assistName: isOwnGoal ? '' : assistParticipantType === 'other' ? `Other: ${normalizeText(assistName)}` : normalizeText(assistName), assistShirtNumber: isOwnGoal ? '' : assistShirtNumber, isOwnGoal, isPenaltyGoal, minute, stoppageMinute, notes, scorerName: scorerParticipantType === 'other' ? `Other: ${normalizeText(scorerName)}` : normalizeText(scorerName), scorerShirtNumber: scorerParticipantType === 'player' ? scorerShirtNumber : '', teamSide: side })
  }
  return (
    <View style={styles.section}>
      <Text style={styles.fieldLabel}>Goal awarded to</Text>
      <View style={styles.actionRow}>
        <Button disabled={disabled} label="Our team" onPress={() => selectSide('club')} outline={side !== 'club'} styles={styles} />
        <Button disabled={disabled} label="Opponent" onPress={() => selectSide('opponent')} outline={side !== 'opponent'} styles={styles} />
      </View>
      <View style={styles.row}><Text style={styles.cardTitle}>Own goal</Text><Switch accessibilityLabel="Own goal" disabled={disabled} onValueChange={(value) => { if (value !== isOwnGoal) setSide(oppositeMatchSide(side)); setIsOwnGoal(value); setIsPenaltyGoal(false); setAssistPlayerId(''); setAssistName(''); setAssistShirtNumber(''); setValidationError('') }} value={isOwnGoal} /></View>
      {isOwnGoal ? <Text style={styles.helper}>{side === 'club' ? 'An opponent scored into their own goal. The goal counts for our team.' : 'One of our players scored into our goal. The goal counts for the opponent.'}</Text> : null}
      {(isOwnGoal ? side === 'opponent' : side === 'club') ? <>
        <GoalPlayerPicker disabled={disabled} label="Scorer" selectedId={scorerPlayerId} onSelect={(player) => { setScorerParticipantType('player'); setScorerPlayerId(player?.id || ''); setScorerName(player?.playerName || ''); setScorerShirtNumber(player?.shirtNumber || ''); setValidationError('') }} players={players} styles={styles} value={scorerParticipantType === 'player' ? scorerName : ''} />
        <Text style={styles.fieldLabel}>Or type the scorer's name</Text>
        <TextInput accessibilityLabel="Scorer name" editable={!disabled} onChangeText={(value) => { setScorerParticipantType('other'); setScorerPlayerId(''); setScorerName(value); setScorerShirtNumber(''); setValidationError('') }} placeholder="Type scorer name" placeholderTextColor={placeholderColor} style={styles.field} value={scorerName} />
        {!isOwnGoal ? <GoalPlayerPicker allowClear disabled={disabled} label="Assist" selectedId={assistPlayerId} onSelect={(player) => { setAssistParticipantType('player'); setAssistPlayerId(player?.id || ''); setAssistName(player?.playerName || ''); setAssistShirtNumber(player?.shirtNumber || '') }} onSelectOther={() => { if (assistParticipantType === 'other') return; setAssistParticipantType('other'); setAssistPlayerId(''); setAssistName(''); setAssistShirtNumber('') }} otherSelected={assistParticipantType === 'other'} players={players.filter((player) => player.id !== scorerPlayerId)} styles={styles} value={assistName} /> : null}
        {!isOwnGoal && assistParticipantType === 'other' ? <TextInput accessibilityLabel="Other assist name" editable={!disabled} onChangeText={setAssistName} placeholder="Other assist name" placeholderTextColor={placeholderColor} style={styles.field} value={assistName} /> : null}
      </> : <>
        <TextInput accessibilityLabel="Opponent goal scorer name" editable={!disabled} onChangeText={setScorerName} placeholder="Opponent scorer, optional" placeholderTextColor={placeholderColor} style={styles.field} value={scorerName} />
        {!isOwnGoal ? <TextInput accessibilityLabel="Opponent assist name" editable={!disabled} onChangeText={setAssistName} placeholder="Opponent assist, optional" placeholderTextColor={placeholderColor} style={styles.field} value={assistName} /> : null}
      </>}
      <TextInput accessibilityLabel="Goal minute" editable={!disabled} keyboardType="number-pad" onChangeText={setMinute} placeholder="Match minute" placeholderTextColor={placeholderColor} style={styles.field} value={minute} />
      <Text style={styles.fieldLabel}>Added time, optional</Text><TextInput accessibilityLabel="Goal added time" editable={!disabled} keyboardType="number-pad" onChangeText={setStoppageMinute} placeholder="Added minutes" placeholderTextColor={placeholderColor} style={styles.field} value={stoppageMinute} />
      <View style={styles.row}><Text style={styles.cardTitle}>Penalty</Text><Switch accessibilityLabel="Penalty goal" disabled={disabled || isOwnGoal} onValueChange={setIsPenaltyGoal} value={isPenaltyGoal} /></View>
      <TextInput accessibilityLabel="Goal notes" editable={!disabled} multiline onChangeText={setNotes} placeholder="Notes, optional" placeholderTextColor={placeholderColor} style={[styles.field, { minHeight: 88, textAlignVertical: 'top' }]} value={notes} />
      {validationError ? <Text accessibilityRole="alert" style={styles.error}>{validationError}</Text> : null}
      {confirmedDuplicateKey === duplicateGoalKey(side, scorerName, minute, stoppageMinute) ? <Text accessibilityRole="alert" style={styles.warning}>A goal for this scorer at this minute already exists. Check the details before recording another.</Text> : null}
      <Button disabled={disabled} label={disabled ? 'Saving...' : confirmedDuplicateKey === duplicateGoalKey(side, scorerName, minute, stoppageMinute) ? 'Record another goal' : 'Record goal'} onPress={recordGoal} styles={styles} />
    </View>
  )
}

function ScorerEventForm({ disabled, capture, onAdd, players, styles, placeholderColor }) {
  const [draft, setDraft] = useState(() => ({ eventType: capture.kind, teamSide: 'club', minute: String(capture.capturedMinute ?? 0), stoppageMinute: String(capture.capturedStoppageMinute ?? ''), playerName: '', playerShirtNumber: '', playerOnName: '', playerOnShirtNumber: '', notes: '', requestId: Crypto.randomUUID() }))
  const [error, setError] = useState('')
  const update = (change) => { setDraft((prior) => ({ ...prior, ...change })); setError('') }
  const participant = (prefix, label) => draft.teamSide === 'club'
    ? <GoalPlayerPicker disabled={disabled} label={label} onSelect={(player) => update({ [`${prefix}PlayerId`]: player?.id || '', [`${prefix}Name`]: player?.playerName || '', [`${prefix}ShirtNumber`]: player?.shirtNumber || '' })} players={prefix === 'playerOn' ? players.filter((player) => player.id !== draft.playerPlayerId) : players} styles={styles} selectedId={draft[`${prefix}PlayerId`]} value={draft[`${prefix}Name`]} />
    : <TextInput accessibilityLabel={label} editable={!disabled} maxLength={80} onChangeText={(value) => update({ [`${prefix}Name`]: value })} placeholder={`${label}, optional`} placeholderTextColor={placeholderColor} style={styles.field} value={draft[`${prefix}Name`]} />
  return <View style={styles.section}>
    <Text style={styles.helper}>The match time was captured when you pressed the action.</Text>
    <View style={styles.actionRow}>{[['club', 'Our team'], ['opponent', 'Opponent']].map(([side, label]) => <Button key={side} disabled={disabled} label={label} selected={draft.teamSide === side} outline={draft.teamSide !== side} styles={styles} onPress={() => { if (side !== draft.teamSide) update({ teamSide: side, playerPlayerId: '', playerOnPlayerId: '', playerName: '', playerShirtNumber: '', playerOnName: '', playerOnShirtNumber: '' }) }} />)}</View>
    {participant('player', draft.eventType === 'substitution' ? 'Player off' : 'Player')}
    {draft.eventType === 'substitution' ? participant('playerOn', 'Player on') : null}
    <TextInput accessibilityLabel="Event minute" editable={!disabled} keyboardType="number-pad" onChangeText={(minute) => update({ minute })} placeholder="Match minute" placeholderTextColor={placeholderColor} style={styles.field} value={draft.minute} />
    <TextInput accessibilityLabel="Event added minutes" editable={!disabled} keyboardType="number-pad" onChangeText={(stoppageMinute) => update({ stoppageMinute })} placeholder="Added minutes, optional" placeholderTextColor={placeholderColor} style={styles.field} value={draft.stoppageMinute} />
    <TextInput accessibilityLabel="Event notes" editable={!disabled} maxLength={500} multiline onChangeText={(notes) => update({ notes })} placeholder="Notes, optional" placeholderTextColor={placeholderColor} style={styles.field} value={draft.notes} />
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <Button disabled={disabled} label={`Record ${SCORER_EVENT_LABELS[draft.eventType].toLowerCase()}`} onPress={() => { try { onAdd({ ...validateScorerMatchEvent(draft), playerId: draft.playerPlayerId || '', playerOnId: draft.playerOnPlayerId || '', participantRosterVersion: 1 }) } catch (failure) { setError(failure.message) } }} styles={styles} />
  </View>
}

function GoalCorrectionForm({ disabled, events, match, onCorrect, onVoid, placeholderColor, players = [], styles }) {
  const activeGoals = (events || []).filter((event) => event.eventType === 'goal' && !event.voidedAt && event.eventStatus !== 'voided')
  const [eventId, setEventId] = useState('')
  const selected = activeGoals.find((event) => event.id === eventId) || null
  const [side, setSide] = useState('club')
  const [scorerName, setScorerName] = useState('')
  const [scorerPlayerId, setScorerPlayerId] = useState('')
  const [scorerShirtNumber, setScorerShirtNumber] = useState('')
  const [assistName, setAssistName] = useState('')
  const [assistPlayerId, setAssistPlayerId] = useState('')
  const [assistShirtNumber, setAssistShirtNumber] = useState('')
  const [minute, setMinute] = useState('')
  const [reason, setReason] = useState('')
  const [isOwnGoal, setIsOwnGoal] = useState(false)
  const [stoppageMinute, setStoppageMinute] = useState('')
  const [validationError, setValidationError] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)
  function correctGoal() {
    const error = getGoalDetailsError(side, scorerName, minute, isOwnGoal, stoppageMinute)
    setValidationError(error)
    if (error) return
    onCorrect({ event: selected, goal: { minute, stoppageMinute, isOwnGoal, scorerName: normalizeText(scorerName), scorerPlayerId, scorerShirtNumber, assistName: isOwnGoal ? '' : normalizeText(assistName), assistPlayerId: isOwnGoal ? '' : assistPlayerId, assistShirtNumber, teamSide: side }, reason: normalizeText(reason) || 'Goal details corrected by parent scorer' })
  }
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Correct a goal</Text>
      <Text style={styles.helper}>Choose a goal to correct or remove. Removing a goal reduces the score by one and keeps an audit record.</Text>
      {activeGoals.length === 0 ? <Text style={styles.helper}>No active goal events are available.</Text> : null}
      <View style={styles.actionRow}>
        {activeGoals.map((event, index) => <Button disabled={disabled} key={event.id} label={`${event.minute == null ? '' : `${event.minute}' `}${event.scorerName || labelize(event.teamSide) || 'Goal'} (goal ${index + 1})`} onPress={() => { if (eventId === event.id) return; setEventId(event.id); setConfirmRemove(false); setSide(event.teamSide); const draft = createMatchDayGoalCorrectionDraft(event, players); setScorerName(draft.scorerName || ''); setScorerPlayerId(draft.scorerPlayerId); setScorerShirtNumber(draft.scorerShirtNumber || ''); setAssistName(draft.assistName || ''); setAssistPlayerId(draft.assistPlayerId); setAssistShirtNumber(draft.assistShirtNumber || ''); const time = getMatchEventTime(match, event.minute, event.matchPhase, event.stoppageMinute); setMinute(time.minute == null ? '' : String(time.minute)); setStoppageMinute(time.stoppageMinute == null ? '' : String(time.stoppageMinute)); setIsOwnGoal(event.isOwnGoal === true); setReason(''); setValidationError('') }} outline={eventId !== event.id} styles={styles} />)}
      </View>
      {selected ? (
        <>
          <Text style={styles.fieldLabel}>Goal awarded to</Text><View style={styles.actionRow}><Button disabled={disabled} label="Our team" onPress={() => { setSide('club'); setScorerPlayerId(''); setAssistPlayerId('') }} outline={side !== 'club'} selected={side === 'club'} styles={styles} /><Button disabled={disabled} label="Opponent" onPress={() => { setSide('opponent'); setScorerPlayerId(''); setAssistPlayerId('') }} outline={side !== 'opponent'} selected={side === 'opponent'} styles={styles} /></View>
          <Text style={styles.fieldLabel}>Scorer name</Text>
          <Text style={styles.helper}>Select a player to link statistics. Editing a name clears its link; unlinked names receive no player statistics.</Text>{getGoalScorerSide({ teamSide: side, isOwnGoal }) === 'club' ? <GoalPlayerPicker flat disabled={disabled} label="Corrected scorer" players={players} selectedId={scorerPlayerId} value={scorerName} styles={styles} onSelect={(player) => { setScorerName(player.playerName); setScorerShirtNumber(player.shirtNumber || ''); setScorerPlayerId(player.id) }} /> : null}
          <TextInput accessibilityLabel="Corrected scorer name" editable={!disabled} onChangeText={(value) => { setScorerName(value); setScorerPlayerId(''); setScorerShirtNumber('') }} placeholder="Scorer name" placeholderTextColor={placeholderColor} style={styles.field} value={scorerName} />
          <Button disabled={disabled} label="Clear scorer link" outline styles={styles} onPress={() => setScorerPlayerId('')} />
          {!isOwnGoal ? <><GoalPlayerPicker flat allowClear disabled={disabled} label="Corrected assist" players={side === 'club' ? players : []} selectedId={assistPlayerId} value={assistName} styles={styles} onSelect={(player) => { setAssistName(player?.playerName || ''); setAssistShirtNumber(player?.shirtNumber || ''); setAssistPlayerId(player?.id || '') }} /><TextInput accessibilityLabel="Corrected assist name" editable={!disabled} onChangeText={(value) => { setAssistName(value); setAssistPlayerId(''); setAssistShirtNumber('') }} placeholder="Assist name" placeholderTextColor={placeholderColor} style={styles.field} value={assistName} /><Button disabled={disabled} label="Clear assist link" outline styles={styles} onPress={() => setAssistPlayerId('')} /></> : null}
          <Text style={styles.fieldLabel}>Match minute</Text>
          <TextInput accessibilityLabel="Corrected goal minute" editable={!disabled} keyboardType="number-pad" onChangeText={setMinute} placeholder="Minute" placeholderTextColor={placeholderColor} style={styles.field} value={minute} />
          <View style={styles.row}><Text style={styles.cardTitle}>Own goal</Text><Switch accessibilityLabel="Corrected goal is an own goal" disabled={disabled} onValueChange={(value) => { if (value !== isOwnGoal) setSide(oppositeMatchSide(side)); setIsOwnGoal(value); setAssistPlayerId(''); setAssistName(''); setAssistShirtNumber('') }} value={isOwnGoal} /></View>
          <TextInput accessibilityLabel="Corrected goal added time" editable={!disabled} keyboardType="number-pad" onChangeText={setStoppageMinute} placeholder="Added time, optional" placeholderTextColor={placeholderColor} style={styles.field} value={stoppageMinute} />
          <TextInput accessibilityLabel="Goal correction reason" editable={!disabled} onChangeText={setReason} placeholder="Reason, optional" placeholderTextColor={placeholderColor} style={styles.field} value={reason} />
          {validationError ? <Text accessibilityRole="alert" style={styles.error}>{validationError}</Text> : null}
          <View style={styles.actionRow}>
            <Button disabled={disabled} label="Save goal correction" onPress={correctGoal} styles={styles} />
            {!confirmRemove ? <Button disabled={disabled} label="Remove goal" onPress={() => setConfirmRemove(true)} outline styles={styles} /> : null}
          </View>
          {confirmRemove ? <View style={styles.section}><Text style={styles.helper}>Remove this goal and reduce the score by one?</Text><View style={styles.actionRow}><Button disabled={disabled} label="Confirm removal" onPress={() => onVoid({ event: selected, reason: normalizeText(reason) || 'Goal added by mistake' })} styles={styles} /><Button disabled={disabled} label="Keep goal" onPress={() => setConfirmRemove(false)} outline styles={styles} /></View></View> : null}
        </>
      ) : null}
    </View>
  )
}

function ShootoutControls({ disabled, match, onRecord, onVoid, placeholderColor, players = [], styles }) {
  const [teamSide, setTeamSide] = useState('club')
  const [outcome, setOutcome] = useState('scored')
  const [playerName, setPlayerName] = useState('')
  const [playerId, setPlayerId] = useState('')
  const [saving, setSaving] = useState(false)
  const saveLock = useRef(false)
  const controlsDisabled = disabled || saving
  const selectSide = (side) => { setTeamSide(side); setPlayerName(''); setPlayerId('') }
  const record = async () => {
    if (controlsDisabled || saveLock.current) return
    saveLock.current = true
    setSaving(true)
    try {
      if (await onRecord({ outcome, playerName, teamSide }) !== false) {
        setPlayerName('')
        setPlayerId('')
      }
    } finally {
      saveLock.current = false
      setSaving(false)
    }
  }
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Penalty shootout</Text>
      <Text style={styles.meta}>Shootout: {match.homeShootoutScore || 0} - {match.awayShootoutScore || 0}</Text>
      <View style={styles.actionRow}>
        <Button disabled={controlsDisabled} label="Our team" onPress={() => selectSide('club')} outline={teamSide !== 'club'} styles={styles} />
        <Button disabled={controlsDisabled} label="Opponent" onPress={() => selectSide('opponent')} outline={teamSide !== 'opponent'} styles={styles} />
        <Button disabled={controlsDisabled} label="Scored" onPress={() => setOutcome('scored')} outline={outcome !== 'scored'} styles={styles} />
        <Button disabled={controlsDisabled} label="Missed" onPress={() => setOutcome('missed')} outline={outcome !== 'missed'} styles={styles} />
      </View>
      {teamSide === 'club' ? <GoalPlayerPicker disabled={controlsDisabled} flat label="Penalty taker" players={players} selectedId={playerId} onSelect={player => { setPlayerId(player.id); setPlayerName(player.playerName) }} styles={styles} value={playerName} /> : null}
      <TextInput accessibilityLabel="Shootout player name" editable={!controlsDisabled} onChangeText={value => { setPlayerName(value); setPlayerId('') }} placeholder="Player name, optional" placeholderTextColor={placeholderColor} style={styles.field} value={playerName} />
      <Button disabled={controlsDisabled} label={saving ? 'Saving kick...' : 'Record shootout kick'} onPress={record} styles={styles} />
      {(match.shootoutEvents || []).filter((kick) => !kick.voidedAt && kick.eventStatus !== 'voided').map((kick) => (
        <View key={kick.id} style={styles.row}><Text style={styles.body}>{labelize(kick.teamSide)}: {labelize(kick.outcome)} {kick.playerName}</Text><Button danger disabled={controlsDisabled} label="Void kick" onPress={() => onVoid({ kickId: kick.id, reason: 'Corrected shootout kick' })} outline styles={styles} /></View>
      ))}
    </View>
  )
}

function ParentMatchDayActionSheet({ busy, capturedClock, children, onClose, styles, title }) {
  return <Modal animationType="slide" onRequestClose={() => { if (!busy) onClose() }} transparent visible>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalScreen}>
      <Pressable accessibilityLabel={`Close ${title}`} disabled={busy} onPress={onClose} style={styles.modalBackdrop} />
      <View accessibilityViewIsModal style={styles.modalCard}>
        <View style={styles.modalHeader}>
          <View style={{ flex: 1, gap: 7 }}><Text style={styles.pill}>Game mode</Text><Text accessibilityRole="header" style={styles.header}>{title}</Text>{capturedClock ? <Text style={styles.capturedPill}>Time captured at {capturedClock}</Text> : null}</View>
          <Button disabled={busy} label="Close" onPress={onClose} outline styles={styles} />
        </View>
        <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ flexShrink: 1 }}>{children}</ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>
}

function ScorerActionButton({ danger = false, disabled, icon, iconColor, label, onPress, primary = false, scorerGuide = false, styles }) {
  const textStyle = danger ? styles.actionTextDanger : primary ? styles.actionText : styles.actionTextOutline
  return <View style={styles.actionGridItem}><Pressable accessibilityLabel={label} accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={onPress} style={[styles.action, !primary && !danger && styles.actionOutline, danger && styles.actionDanger, styles.scorerAction, disabled && styles.actionDisabled]}>
    <MaterialIcons accessible={false} color={iconColor || StyleSheet.flatten(textStyle).color} name={icon} size={29} />
    <Text style={[styles.actionText, textStyle, styles.scorerActionText]}>{label}</Text>
    {scorerGuide && !disabled ? <ScorerGuidePulse color={styles.actionTextOutline.color} rounded /> : null}
  </Pressable></View>
}

function getScorerPeriodLabel(match) {
  const phase = getCoachMatchDayPresentation(match).phaseLabel
  if (isContinuousMatchClock(match)) return `${phase} (continuous clock)`
  const minutes = String(match.currentMatchPhase || '').startsWith('extra_time')
    ? Number(match.extraTimeHalfMinutes || 15)
    : normalizeMatchDurationMinutes(match.matchDurationMinutes) / 2
  const seconds = Math.round(minutes * 60)
  return `${phase} (${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')})`
}

function ScorerControls({ activeActionId, isOffline, match, onAction, onRestore, onReview, placeholderColor, players = [], scorerGuide, scorerSync, styles }) {
  const busy = activeActionId.startsWith(`scorer:${match.id}:`)
  const [homeScore, setHomeScore] = useState(String(match.homeScore || 0))
  const [awayScore, setAwayScore] = useState(String(match.awayScore || 0))
  const [scoreReason, setScoreReason] = useState('')
  const [actionSheet, setActionSheet] = useState(null)
  const [actionError, setActionError] = useState('')
  const [keepAwake, setKeepAwake] = useState(false)
  const [keepAwakeAvailable, setKeepAwakeAvailable] = useState(true)
  const handedOver = Boolean(match.scorerReviewRequestedAt || match.concludedAt)
  const disabled = busy || handedOver || match.pendingReview
  const timerActions = getParentScorerTimerActions(match).filter((item) => item.action !== 'conclude')
  const isShootout = match.currentMatchPhase === 'penalties'
  const canRecordEvents = !isShootout && canRecordParentScorerEvent(match, 'goal')
  const canCorrectScore = canCorrectMatchDayScore(match)
  const activeGoals = (match.events || []).filter((event) => event.eventType === 'goal' && !event.voidedAt && event.eventStatus !== 'voided')
  useEffect(() => {
    let mounted = true
    void isAvailableAsync().then((available) => mounted && setKeepAwakeAvailable(available)).catch(() => mounted && setKeepAwakeAvailable(false))
    return () => {
      mounted = false
      void deactivateKeepAwake('football-player-parent-game-day').catch(() => {})
    }
  }, [])
  const openAction = (kind, title) => {
    if (disabled) return
    setActionError('')
    if (kind === 'score') {
      setScoreReason('')
      setHomeScore(String(match.homeScore || 0))
      setAwayScore(String(match.awayScore || 0))
    }
    const capture = captureParentScorerAction(match, kind, Date.now())
    setActionSheet({ ...capture, kind, title })
  }
  const runTimerAction = (action) => {
    if (action === 'start') return onAction('start')
    if (['complete_extra_time', 'extra_time_half_time', 'normal_time_complete', 'start_extra_time', 'start_extra_time_second_half', 'start_penalties'].includes(action)) return onAction('extended', action)
    return onAction('timer', action)
  }
  const chooseTimerAction = (action) => {
    if (['start', 'full_time', 'normal_time_complete', 'complete_extra_time'].includes(action)) {
      setActionError('')
      setActionSheet({ kind: 'confirm-timer', action, title: action === 'start' ? 'Start this match?' : action === 'full_time' ? 'Finish this match?' : 'Finish this period of play?' })
      return
    }
    void runTimerAction(action)
  }
  const confirmTimerAction = async () => {
    const result = await runTimerAction(actionSheet.action)
    if (result !== false && result?.saved !== false) setActionSheet(null)
    else setActionError(result?.message || 'This change was not saved. Please try again.')
  }
  const submitAndClose = async (action, value) => {
    const saved = await onAction(action, value)
    if (saved !== false && saved?.saved !== false) {
      setActionError('')
      setActionSheet(null)
    } else {
      setActionError(saved?.message || 'This change was not saved. Please try again.')
    }
  }
  const submitShootout = async (action, value) => {
    try {
      const saved = await onAction(action, value)
      if (saved !== false && saved?.saved !== false) {
        setActionError('')
        return true
      }
      setActionError(saved?.message || 'This kick change was not saved. Please try again.')
    } catch (error) {
      setActionError(error.message || 'This kick change was not saved. Please try again.')
    }
    return false
  }
  const toggleKeepAwake = async (enabled) => {
    try {
      if (enabled) await activateKeepAwakeAsync('football-player-parent-game-day')
      else await deactivateKeepAwake('football-player-parent-game-day')
      setKeepAwake(enabled)
    } catch {
      setKeepAwake(false)
      setKeepAwakeAvailable(false)
    }
  }
  const awakeControl = <View style={styles.row}><Text style={[styles.body, { flex: 1 }]}>{keepAwake ? 'Screen kept awake' : keepAwakeAvailable ? 'Keep screen awake' : 'Keep screen awake unavailable'}</Text><Switch accessibilityLabel="Keep screen awake" disabled={!keepAwakeAvailable} onValueChange={toggleKeepAwake} value={keepAwake} /></View>
  if (handedOver) return <View style={styles.card}><Text accessibilityLiveRegion="polite" style={styles.body}>Sent to Coach to conclude. Your scoring access has ended.</Text></View>
  return (
    <View style={styles.stack}>
      <View accessibilityLabel="Match scoring" style={styles.stack}>
        <View style={styles.scorerBoard}>
          {!['full_time', 'penalties'].includes(match.status) ? <Text accessibilityLabel={`Match timer ${formatMatchAddedTimeClock(match)}`} adjustsFontSizeToFit minimumFontScale={0.6} numberOfLines={1} style={styles.scorerClock} testID="scorer-clock">{formatMatchAddedTimeClock(match)}</Text> : null}
          <Text style={styles.scorerPhase}>{getScorerPeriodLabel(match)}</Text>
          <Text accessibilityLabel={`Score ${match.homeScore || 0} to ${match.awayScore || 0}${getMatchDayShootoutScore(match) ? `, penalties ${getMatchDayShootoutScore(match)}` : ''}`} accessibilityLiveRegion="polite" adjustsFontSizeToFit minimumFontScale={0.6} numberOfLines={1} style={styles.scorerScore} testID="scorer-score">{getMatchDayDisplayScore(match)}</Text>
        </View>
        {isOffline ? <Text style={styles.warning}>Offline. Game Day actions save on this phone and sync when connected.</Text> : null}
        {scorerSync?.pending?.length ? <Text accessibilityLiveRegion="polite" style={styles.helper}>{scorerSync.pending.length} saved action{scorerSync.pending.length === 1 ? '' : 's'} waiting to sync.</Text> : null}
        {scorerSync?.error ? <Text accessibilityRole="alert" style={styles.warning}>{scorerSync.error}</Text> : null}
        {canReviewParentScorerActions(scorerSync) ? <>
          <Text style={styles.helper}>Saved actions to review:</Text>
          {scorerSync.pending.map((command, index) => <Text key={command.id} style={styles.body}>{index + 1}. {describeSavedScorerAction(command)}</Text>)}
          <Button disabled={busy || isOffline} label="Review saved actions" onPress={onReview} outline styles={styles} />
        </> : null}
        {canRestoreRejectedShootout(scorerSync) ? <Button disabled={busy} label="Restore shootout controls" onPress={onRestore} outline styles={styles} /> : null}
        {match.currentMatchPhase === 'penalties' && timerActions.some(item => item.action === 'full_time' && item.disabled) ? <Text style={styles.helper}>Keep recording kicks until one team has a clear winner.</Text> : null}
        {match.pendingReview ? <Text accessibilityLiveRegion="polite" style={styles.helper}>Coach handover saved on this phone and waiting to sync.</Text> : null}
        {!keepAwake ? awakeControl : null}
        <View style={styles.actionGrid} testID="scorer-primary-actions">
          {isShootout ? <ScorerActionButton disabled={disabled} icon="sports-soccer" label="Penalty shootout" onPress={() => openAction('shootout', 'Penalty shootout')} primary styles={styles} /> : null}
          {canRecordEvents ? <ScorerActionButton disabled={disabled} icon="sports-soccer" label="Goal" onPress={() => openAction('goal', 'Add goal')} primary styles={styles} /> : null}
          {Object.entries(SCORER_EVENT_LABELS).filter(([kind]) => canRecordParentScorerEvent(match, kind)).map(([kind, label]) => <ScorerActionButton disabled={disabled} icon={kind === 'substitution' ? 'swap-horiz' : 'style'} iconColor={kind === 'yellow_card' ? PARENT_SCORER_ICON_COLOURS.yellow : kind === 'red_card' ? PARENT_SCORER_ICON_COLOURS.red : PARENT_SCORER_ICON_COLOURS.substitution} key={kind} label={label} onPress={() => openAction(kind, label)} styles={styles} />)}
          {timerActions.filter((item) => item.action !== 'hydration').map((item) => <ScorerActionButton danger={item.action === 'full_time'} disabled={disabled || item.disabled} icon={item.action === 'pause' ? 'pause' : item.action === 'full_time' ? 'stop' : item.action.includes('half_time') ? 'timer' : 'play-arrow'} key={item.action} label={item.label} onPress={() => chooseTimerAction(item.action)} scorerGuide={scorerGuide && !actionSheet && item.action === 'start'} styles={styles} />)}
          {match.status === 'full_time' && !match.concludedAt ? <View style={styles.actionGridItem}><Button disabled={disabled} label="Send to Coach to conclude" onPress={() => onAction('request-review')} styles={styles} /></View> : null}
          <ScorerActionButton disabled={disabled || !canCorrectScore} icon="track-changes" label="Correct score" onPress={() => openAction('score', 'Correct score')} styles={styles} />
        </View>
        {busy ? <Text accessibilityLiveRegion="polite" style={styles.helper}>Saving Game Day change...</Text> : null}
        <View style={styles.scorerSecondary} testID="scorer-secondary-actions">
          <View style={styles.actionGrid}>
            {timerActions.some((item) => item.action === 'hydration') ? <ScorerActionButton disabled={disabled} icon="water-drop" label="Hydration break" onPress={() => chooseTimerAction('hydration')} styles={styles} /> : null}
            {activeGoals.length ? <ScorerActionButton disabled={disabled} icon="edit" label="Correct goal" onPress={() => openAction('correct-goal', 'Correct or remove a goal')} styles={styles} /> : null}
          </View>
          {keepAwake ? awakeControl : null}
        </View>
      </View>
      {actionSheet?.kind === 'confirm-timer' ? <ParentMatchDayActionSheet busy={busy} onClose={() => setActionSheet(null)} styles={styles} title={actionSheet.title}>
        <Text style={styles.body}>{actionSheet.action === 'start' ? 'Start the match clock and publish the live match?' : 'Confirm the score before stopping play. At full time, the Coach can review and conclude the match.'}</Text>
        <Text style={styles.cardTitle}>{getMatchDayDisplayScore(match)}</Text>
        {actionError ? <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text> : null}
        <Button disabled={disabled} label={actionSheet.action === 'start' ? 'Confirm start' : 'Confirm finish'} onPress={() => { void confirmTimerAction() }} scorerGuide={scorerGuide && actionSheet.action === 'start'} styles={styles} />
        <Button disabled={busy} label="Cancel" onPress={() => setActionSheet(null)} outline styles={styles} />
      </ParentMatchDayActionSheet> : null}
      {actionSheet?.kind === 'goal' ? <ParentMatchDayActionSheet busy={busy} capturedClock={actionSheet.capturedClock} onClose={() => setActionSheet(null)} styles={styles} title="Add goal"><Text style={styles.body}>The match time was captured when you pressed Goal. Add the details without rushing.</Text>{actionError ? <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text> : null}<GoalForm disabled={disabled} events={match.events} initialMinute={actionSheet.capturedMinute} initialStoppageMinute={actionSheet.capturedStoppageMinute} onAdd={(goal) => submitAndClose('goal', goal)} placeholderColor={placeholderColor} players={players} styles={styles} /></ParentMatchDayActionSheet> : null}
      {actionSheet && SCORER_EVENT_LABELS[actionSheet.kind] ? <ParentMatchDayActionSheet busy={busy} capturedClock={actionSheet.capturedClock} onClose={() => setActionSheet(null)} styles={styles} title={actionSheet.title}>{actionError ? <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text> : null}<ScorerEventForm disabled={disabled} capture={actionSheet} onAdd={(event) => submitAndClose('event', event)} players={['substitution', 'yellow_card', 'red_card'].includes(actionSheet.kind) ? getMatchDaySubstitutionPlayers(match, players) : players} styles={styles} placeholderColor={placeholderColor} /></ParentMatchDayActionSheet> : null}
      {actionSheet?.kind === 'score' ? <ParentMatchDayActionSheet busy={busy} capturedClock={actionSheet.capturedClock} onClose={() => setActionSheet(null)} styles={styles} title="Correct score"><Text style={styles.body}>Use this only when the displayed score is wrong. The correction remains in the Match Day history.</Text><View style={styles.actionRow}><TextInput accessibilityLabel="Home score" editable={!disabled} keyboardType="number-pad" onChangeText={setHomeScore} style={[styles.field, { flex: 1, minWidth: 96 }]} value={homeScore} /><TextInput accessibilityLabel="Away score" editable={!disabled} keyboardType="number-pad" onChangeText={setAwayScore} style={[styles.field, { flex: 1, minWidth: 96 }]} value={awayScore} /></View><Text style={styles.fieldLabel}>Reason, optional</Text><TextInput accessibilityLabel="Score correction reason" editable={!disabled} maxLength={240} multiline onChangeText={setScoreReason} placeholder="Why are you correcting the score?" placeholderTextColor={placeholderColor} style={[styles.field, { minHeight: 88, textAlignVertical: 'top' }]} value={scoreReason} /><Button disabled={disabled} label={busy ? 'Saving...' : 'Save score correction'} onPress={() => submitAndClose('score', { awayScore, homeScore, reason: scoreReason })} styles={styles} /></ParentMatchDayActionSheet> : null}
      {actionSheet?.kind === 'correct-goal' ? <ParentMatchDayActionSheet busy={busy} capturedClock={actionSheet.capturedClock} onClose={() => setActionSheet(null)} styles={styles} title="Correct a goal">{actionError ? <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text> : null}<GoalCorrectionForm disabled={disabled} events={match.events} match={match} players={players} onCorrect={(value) => submitAndClose('correct-goal', value)} onVoid={(value) => submitAndClose('void-goal', value)} placeholderColor={placeholderColor} styles={styles} /></ParentMatchDayActionSheet> : null}
      {actionSheet?.kind === 'shootout' ? <ParentMatchDayActionSheet busy={busy} capturedClock={actionSheet.capturedClock} onClose={() => setActionSheet(null)} styles={styles} title="Penalty shootout">{actionError ? <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text> : null}<ShootoutControls disabled={disabled} match={match} onRecord={(value) => submitShootout('shootout', value)} onVoid={(value) => submitShootout('void-shootout', value)} placeholderColor={placeholderColor} players={players} styles={styles} /></ParentMatchDayActionSheet> : null}
    </View>
  )
}

function MatchdayAction({ accessibilityLabel, label, iconKey, onPress, colors, styles, expanded, back = false }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={expanded === undefined ? undefined : { expanded }} aria-expanded={expanded} onPress={onPress}
    style={({ pressed }) => [{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 8, flexDirection: back ? 'row' : 'column', ...(back ? { alignSelf: 'flex-start' } : { flex: 1 }) }, pressed && { opacity: 0.7 }]}>
    <ParentIcon iconKey={iconKey} color={colors.accentText} size={back ? 22 : 28} />
    <Text style={[styles.body, { color: colors.accentText, fontSize: back ? 14 : 12, textAlign: 'center' }]}>{label}</Text>
  </Pressable>
}

function isConfirmedGoalkeeperPlacement(player = {}) {
  const positionGroup = normalizeText(player.positionGroup || player.position_group || player.role).toLowerCase()
  const slotId = normalizeText(player.slotId || player.slot_id).toLowerCase()
  return positionGroup === 'goalkeeper' || positionGroup === 'goalie' || slotId === 'gk' || slotId.includes('goalkeeper')
}

function formationShirtNumber(player = {}) {
  return normalizeText(player.shirtNumber || player.shirt_number || player.displayedShirtNumber)
}

function FormationSubsStrip({ bench = [], colors, shirtKit, styles }) {
  const [expanded, setExpanded] = useState(true)
  return (
    <View style={styles.formationSubs}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${expanded ? 'Hide' : 'Show'} Subs (${bench.length})`} accessibilityState={{ expanded }} onPress={() => setExpanded((current) => !current)} style={styles.formationSubsHeader}>
        <Text style={styles.cardTitle}>Subs ({bench.length})</Text>
        <ParentIcon color={colors.text} iconKey={expanded ? 'keyboard-arrow-up' : 'keyboard-arrow-down'} size={24} />
      </Pressable>
      {expanded ? (bench.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.formationSubsScroll} accessibilityLabel="Substitutes">
        {bench.map((player, index) => {
          const number = formationShirtNumber(player)
          return <View key={`${player.playerId || player.parentDisplayName}:bench:${index}`} accessibilityLabel={`${player.parentDisplayName}${number ? `, shirt ${number}` : ''}`} style={styles.formationSub}>
            <FormationSubArtwork name={player.parentDisplayName} number={number} shirtKit={shirtKit} />
          </View>
        })}
      </ScrollView> : <Text style={styles.formationSubsEmpty}>No named substitutes have been published.</Text>) : null}
    </View>
  )
}

function FormationPresentation({ bench = [], colors, emptyCopy, onFocusBoard, placements = [], shirtKit, styles, title, viewportHeight = 0 }) {
  const [pitchLayout, setPitchLayout] = useState({ width: 0, height: 0 })
  const pitchRef = useRef(null)
  const focusedRef = useRef(false)
  const pitchHeight = viewportHeight > 0 ? Math.max(1, viewportHeight - 12) : 0
  const compactMarkers = pitchHeight > 0 && pitchHeight < 550
  const markerPresentation = compactMarkers
    ? {
        anchorY: 20,
        height: 46,
        styles: {
          ...formationVisualStyles,
          marker: { ...formationVisualStyles.marker, height: 46, transform: [{ translateX: -32 }, { translateY: -20 }] },
          markerImage: { ...formationVisualStyles.markerImage, height: 32, width: 36 },
          markerName: { ...formationVisualStyles.markerName, fontSize: 11, lineHeight: 13, marginTop: -6, paddingVertical: 1 },
          markerNumber: { ...formationVisualStyles.markerNumber, fontSize: 13, top: 10 },
        },
        width: 64,
      }
    : { anchorY: 25, height: 70, styles: formationVisualStyles, width: 64 }
  return <View style={styles.formationPlanContent}>
    <View ref={pitchRef} collapsable={false} accessibilityLabel={`${title || 'Published formation'} pitch`} onLayout={event => {
      setPitchLayout(event.nativeEvent.layout)
      if (!focusedRef.current && onFocusBoard) {
        focusedRef.current = true
        onFocusBoard(pitchRef.current)
      }
    }} style={[formationVisualStyles.pitch, pitchHeight ? { aspectRatio: undefined, height: pitchHeight } : null]}>
      <FormationPitchLines styles={formationVisualStyles} />
      {placements.map((player, index) => {
        const number = formationShirtNumber(player)
        const isGoalkeeper = isConfirmedGoalkeeperPlacement(player)
        const position = getFormationMarkerVisualPosition({ x: getParentFormationPitchPercent(player.x) / 100, y: getParentFormationPitchPercent(player.y) / 100 }, pitchLayout, { markerWidth: markerPresentation.width, markerHeight: markerPresentation.height, anchorY: markerPresentation.anchorY })
        return <View key={`${player.playerId || player.parentDisplayName}:${index}`} accessibilityLabel={`${player.parentDisplayName}${number ? `, shirt ${number}` : ''}${isGoalkeeper ? ', goalkeeper' : ''}`} style={[markerPresentation.styles.marker, { left: `${position.x * 100}%`, top: `${position.y * 100}%` }]}>
          <FormationPlayerArtwork name={player.parentDisplayName} number={number} goalkeeper={isGoalkeeper} shirtKit={shirtKit} styles={markerPresentation.styles} />
        </View>
      })}
      {!placements.length ? <Text style={styles.formationEmpty}>{emptyCopy || 'No named lineup has been published.'}</Text> : null}
    </View>
    <FormationSubsStrip bench={bench} colors={colors} shirtKit={shirtKit} styles={styles} />
  </View>
}

function ParentMatchFormationPlan({ error = '', onFocusBoard, plan = null, plans = [], styles, colors, viewportHeight = 0 }) {
  const availablePlans = plans.length ? plans : (plan ? [plan] : [])
  const [expandedId, setExpandedId] = useState(() => availablePlans[0]?.id || availablePlans[0]?.boardId || '0')
  if (error) return <View style={styles.card}><Text style={styles.cardTitle}>Match plan unavailable</Text><Text style={styles.warning}>{error}</Text></View>
  if (!availablePlans.length) return null
  return (
    <View style={styles.formationPlans}>
      <Text style={styles.cardTitle}>Match plans</Text>
      {availablePlans.map((currentPlan, index) => {
        const placements = getNamedParentFormationPlayers(currentPlan.placements)
        const bench = getNamedParentFormationPlayers(currentPlan.bench)
        const title = [currentPlan.title || `Match plan ${index + 1}`, currentPlan.gameFormat, currentPlan.formation].filter(Boolean).join(' | ')
        const planKey = currentPlan.id || currentPlan.boardId || String(index)
        const expanded = expandedId === planKey
        return <View key={planKey}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpandedId(expanded ? '' : planKey)} style={styles.formationPlanToggle}>
            <View style={styles.compactCopy}><Text style={styles.cardTitle}>{currentPlan.title || `Match plan ${index + 1}`}</Text><Text style={styles.meta}>{[currentPlan.gameFormat, currentPlan.formation].filter(Boolean).join(' | ')}</Text></View>
            <Text style={styles.cardLink}>{expanded ? 'Hide' : 'Show'}</Text>
          </Pressable>
          {expanded ? <FormationPresentation bench={bench} colors={colors} emptyCopy="No named lineup has been published with this plan." onFocusBoard={onFocusBoard} placements={placements} shirtKit={currentPlan.shirtKit} styles={styles} title={title} viewportHeight={viewportHeight} /> : null}
        </View>
      })}
    </View>
  )
}

export function MatchdayScreen({ suppressParentFormation = false, activeActionId, clubKits, formationViewportHeight = 0, invitations = [], isOffline, link, onAddToCalendar, onBack, onDismiss, onFocusFormation, onLiveRefresh, onOpen, onOpenLink, onRespond, onRestoreScorer, onReviewScorer, onTransport, onScorerAction, onVolunteer, players = [], resource, scorerGuideDate, scorerSync, selectedMatch, themeTokens, viewerGroups, viewerKind }) {
  const { colors, styles } = usePortalStyles(themeTokens)
  const [matchSection, setMatchSection] = useState('upcoming')
  const [squadOpenMatchId, setSquadOpenMatchId] = useState('')
  const [formationOpenKey, setFormationOpenKey] = useState('')
  const [availabilityOpenKey, setAvailabilityOpenKey] = useState('')
  const [volunteerOpenKey, setVolunteerOpenKey] = useState('')
  const [shareError, setShareError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const squadFocusRef = useRef(null)
  const focusedSquadKeyRef = useRef('')
  const matchGroups = useMemo(() => viewerGroups || getParentMatchGroups(resource.items), [resource.items, viewerGroups])
  const sectionLabels = viewerKind === 'fan' ? ['Live matches', 'Results'] : ['Coming up', 'History']
  const visibleMatches = matchGroups[matchSection] || []
  const viewerHasLiveMatch = Boolean(viewerKind && matchGroups.upcoming.some((match) => scoreVisible(match) && match.status !== 'full_time'))
  const selectedMatchIsLive = Boolean(selectedMatch && ['extra_time', 'half_time', 'live', 'penalties', 'second_half'].includes(selectedMatch.status))
  const presentation = useMemo(
    () => selectedMatch ? getCoachMatchDayPresentation(selectedMatch, now) : null,
    [now, selectedMatch],
  )
  useEffect(() => {
    if (!selectedMatch && !viewerHasLiveMatch) return undefined
    const clockId = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(clockId)
  }, [selectedMatch, viewerHasLiveMatch])
  useEffect(() => {
    if (!selectedMatchIsLive || isOffline || !onLiveRefresh) return undefined
    const refreshId = setInterval(() => onLiveRefresh(), 15000)
    return () => clearInterval(refreshId)
  }, [isOffline, onLiveRefresh, selectedMatchIsLive])
  if (selectedMatch) {
    const attendanceInvitation = getParentMatchAttendanceInvitation(selectedMatch, invitations, link)
    const canChangeAvailability = canChangeParentMatchAvailability(selectedMatch, attendanceInvitation, link, now)
    const availabilityKey = `${link?.id}:${selectedMatch.id}`
    const hasFormation = !suppressParentFormation && !selectedMatch.formationPlanError && Boolean(selectedMatch.formationPlans?.length || selectedMatch.formationPlan)
    const formationOpen = formationOpenKey === availabilityKey
    const availabilityOpen = availabilityOpenKey === availabilityKey && canChangeAvailability
    const scorerInvitation = getParentScorerInterestInvitation(selectedMatch, invitations, new Date(now))
    const timeline = getParentMatchTimeline(selectedMatch)
    const matchStarted = getMatchDayLifecycleState(selectedMatch) !== 'not_started'
    const directionsUrl = getParentMatchDirectionsUrl(selectedMatch, Platform.OS)
    const fixtureDate = formatDateOnly(selectedMatch.matchDate)
    const fixtureKickoff = selectedMatch.kickoffTimeTbc ? 'Time TBC' : formatParentProductTime(selectedMatch.kickoffTime)
    const fixtureVenue = [...new Set([selectedMatch.venueName, selectedMatch.venueAddress].filter(Boolean))].join(', ')
    const volunteerOpen = volunteerOpenKey === availabilityKey
    const volunteerInvitations = getParentMatchVolunteerInvitations(selectedMatch, invitations, link, now)
    const shareFixture = async () => {
      setShareError('')
      try {
        await Share.share({ message: [getMatchDayDisplayName(selectedMatch), fixtureDate, `Kick-off: ${fixtureKickoff}`, fixtureVenue].filter(Boolean).join('\n') })
      } catch {
        setShareError(availabilityKey)
      }
    }
    const isCompleted = selectedMatch.status === 'full_time'
    const confirmedPlayerNames = new Set(selectedMatch.confirmedTeam || [])
    const scorerPlayers = Array.isArray(selectedMatch.eventParticipants) ? selectedMatch.eventParticipants : players.filter((player) => confirmedPlayerNames.has(player.playerName))
    return (
      <View style={styles.stack}>
        {!selectedMatch.isScorer || selectedMatch.needsSavedScoringReview ? <MatchdayAction accessibilityLabel="Back to Matchday" label="Back" iconKey="action.back" onPress={onBack} colors={colors} styles={styles} back /> : null}
        {selectedMatch.scorerReviewRequestedAt && !selectedMatch.isScorer ? <View style={styles.card}><Text accessibilityLiveRegion="polite" style={styles.body}>Sent to Coach to conclude. Your scoring access has ended.</Text></View> : null}
        {selectedMatch.needsSavedScoringReview ? <View style={styles.section}>
          <Text accessibilityRole="alert" style={styles.warning}>Saved scoring is over 24 hours old. The fixture below shows the last confirmed match state.</Text>
          {scorerSync?.pending?.map(command => <Text key={command.id} style={styles.body}>{describeSavedScorerAction(command)}</Text>)}
          {canArchiveExpiredParentScorerActions(scorerSync) ? (
            <Button disabled={isOffline || Boolean(activeActionId)} label="Review expired actions" onPress={() => onReviewScorer?.(selectedMatch)} outline styles={styles} />
          ) : <Text style={styles.helper}>{isOffline ? 'Reconnect to verify these actions.' : 'These actions remain on this phone. Sync to check their status, or ask the Coach to review them.'}</Text>}
        </View> : null}
        {scorerSync?.archivedActions?.length ? <View style={styles.section}>
          <Text style={styles.cardTitle}>Archived scoring on this phone</Text>
          {scorerSync.archivedActions.map(command => <Text key={command.id} style={styles.body}>{describeSavedScorerAction(command)}</Text>)}
        </View> : null}
        {link?.linkType !== 'adult_player' && selectedMatch.isScorer && !selectedMatch.needsSavedScoringReview ? <ScorerControls activeActionId={activeActionId} isOffline={isOffline} match={selectedMatch} onAction={(action, value) => onScorerAction(selectedMatch, action, value)} onRestore={() => onRestoreScorer?.(selectedMatch)} onReview={() => onReviewScorer?.(selectedMatch)} placeholderColor={colors.muted} players={scorerPlayers} scorerGuide={isParentScorerGuideMatch(selectedMatch, scorerGuideDate)} scorerSync={scorerSync} styles={styles} /> : null}
        {link?.linkType !== 'adult_player' && selectedMatch.isScorer && !selectedMatch.needsSavedScoringReview ? <MatchdayAction accessibilityLabel="Back to Matchday" label="Back" iconKey="action.back" onPress={onBack} colors={colors} styles={styles} back /> : null}
        <View style={[styles.featureCard, styles.gameDayHero, selectedMatchIsLive && styles.gameDayHeroLive]}>
          <View style={styles.fixtureBanner}>
            <Image accessible={false} resizeMode="cover" source={MATCHDAY_STADIUM} style={styles.fixtureStadium} testID="matchday-stadium-art" />
            <MatchTeamsLine match={selectedMatch} clubLogoUrl={resolveParentMobileBranding(link).clubLogoUrl} hero textStyle={styles.fixtureTeam} />
          </View>
          {['cancelled', 'postponed'].includes(selectedMatch.status) ? <Text style={styles.pill}>{getParentMatchStatusLabel(selectedMatch)}</Text> : null}
          <View accessibilityLabel="Match information" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
            <MatchTypeIcon compact fixtureType={selectedMatch.fixtureType} textStyle={styles.body} />
            <HomeAwayIcon compact homeAway={selectedMatch.homeAway} textStyle={styles.body} />
            <ClubKitDisplay compact clubId={link?.clubId || selectedMatch.clubId} teamId={selectedMatch.teamId || selectedMatch.team_id || link?.teamId || link?.team_id} clubKits={clubKits} shirtChoice={selectedMatch.shirtChoice} textStyle={styles.body} />
            <PitchTypeIcon compact pitchType={selectedMatch.pitchType} textStyle={styles.body} />
          </View>
          {directionsUrl ? <PortalFeatureLink accessibilityLabel="Get directions" colors={colors} icon="location-on" label="Directions" onPress={() => onOpenLink?.(directionsUrl, 'directions')} styles={styles} /> : null}
          {[
            ['event', fixtureDate],
            ...(selectedMatch.arrivalTime ? [['schedule', `Arrival: ${formatParentProductTime(selectedMatch.arrivalTime)}`]] : []),
            ['sports', `Kick-off: ${fixtureKickoff}`],
            ['location-on', fixtureVenue || 'Location not shared'],
          ].map(([icon, label]) => <View key={icon} style={styles.fixtureMeta}>
            <MaterialIcons color={colors.accentText} name={icon} size={18} />
            <Text selectable={icon === 'location-on'} style={styles.fixtureMetaText}>{label}</Text>
          </View>)}
          {selectedMatchIsLive ? <Text style={styles.liveSync}>Live sync on</Text> : null}
          {matchStarted ? <View style={styles.card}>
            <Text style={styles.fieldLabel}>Score</Text>
            <Text accessibilityLiveRegion="polite" style={styles.gameDayScore}>{presentation?.displayScore || `${selectedMatch.homeScore || 0} - ${selectedMatch.awayScore || 0}`}</Text>
            <View style={styles.gameDayStats}>
              {!['full_time', 'penalties'].includes(selectedMatch.status) ? <View style={styles.gameDayStat}><Text style={styles.gameDayStatLabel}>Match timer</Text><Text accessibilityLiveRegion="polite" style={styles.gameDayStatValue}>{formatMatchAddedTimeClock(selectedMatch, now)}</Text></View> : null}
              <View style={styles.gameDayStat}><Text style={styles.gameDayStatLabel}>Period</Text><Text style={styles.gameDayStatValue}>{presentation?.phaseLabel || 'Pre-match'}</Text></View>
            </View>
          </View> : null}
          {link?.linkType !== 'adult_player' && selectedMatchIsLive && !selectedMatch.isFanView ? <LiveMatchFollowAction role="parent" matchId={selectedMatch.id} parentLinkId={link?.id} textStyle={styles.body} /> : null}
          {selectedMatchIsLive && selectedMatch.isFanView ? <LiveMatchFollowAction role="parent" matchId={selectedMatch.id} stopOnly textStyle={styles.body} /> : null}
          {!selectedMatch.isFanView && !isCompleted ? <View style={styles.section}>
            <View style={styles.fixtureResponseColumns}>
              <View style={styles.fixtureResponseColumn}>
                <Text style={styles.fieldLabel}>Availability</Text>
                <View style={styles.fixtureResponseRow}>
                  <MatchStatusBadge colors={colors} status={getParentMatchAvailability(selectedMatch, attendanceInvitation, link, now)} prefix="Availability" styles={styles} />
                  {canChangeAvailability && onRespond ? <Pressable accessibilityLabel={availabilityOpen ? 'Close availability response' : 'Change availability'} accessibilityRole="button"
                    accessibilityState={{ expanded: availabilityOpen, disabled: isOffline || Boolean(activeActionId) }}
                    disabled={isOffline || Boolean(activeActionId)} onPress={() => setAvailabilityOpenKey(availabilityOpen ? '' : availabilityKey)}
                    style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                    <Text style={styles.fixtureStatusText}>{availabilityOpen ? 'Done' : 'Change'}</Text>
                    <ParentIcon color={colors.accentText} iconKey="action.open" size={20} />
                  </Pressable> : null}
                </View>
              </View>
              <View style={[styles.fixtureResponseColumn, styles.fixtureResponseSquad]}>
                <Text style={styles.fieldLabel}>Match squad</Text>
                <MatchStatusBadge colors={colors} status={getParentMatchSquadStatus(selectedMatch)} prefix="Match squad" styles={styles} />
              </View>
            </View>
            {availabilityOpen ? <View style={styles.stack}><InvitationResponseControl label="Availability" activeActionId={activeActionId} colors={colors} invitation={attendanceInvitation} isOffline={isOffline} onRespond={onRespond} showChoicesInitially styles={styles} /><ParentCarpoolControl activeActionId={activeActionId} colors={colors} invitation={attendanceInvitation} isOffline={isOffline} onTransport={onTransport} styles={styles} /></View> : null}
          </View> : null}
          {link?.linkType !== 'adult_player' && volunteerInvitations.length ? <>
            <PortalFeatureLink colors={colors} expanded={volunteerOpen} icon="groups" label="Volunteer to help" onPress={() => setVolunteerOpenKey(volunteerOpen ? '' : availabilityKey)} styles={styles} />
            {volunteerOpen ? <View style={styles.stack}>
              <Text accessibilityRole="header" style={styles.cardTitle}>Volunteer requests for this match</Text>
              {volunteerInvitations.map(invitation => <InvitationResponseControl key={invitation.invitationId} activeActionId={activeActionId}
                colors={colors} invitation={invitation} isOffline={isOffline} label={getParentVolunteerRoleLabel(invitation)}
                onRespond={onRespond} styles={styles} />)}
            </View> : null}
          </> : null}
          {selectedMatch.notes ? <View style={styles.featureLink}>
            <MaterialIcons color={colors.accentText} name="notes" size={22} />
            <View style={styles.featureCopy}>
              <Text style={styles.cardTitle}>Match notes</Text>
              <PostedText style={styles.body}>{selectedMatch.notes}</PostedText>
            </View>
          </View> : null}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-around', gap: 8 }}>
            {(!selectedMatch.isFanView || selectedMatch.canViewSelectedSquad) ? <MatchdayAction expanded={squadOpenMatchId === selectedMatch.id} accessibilityLabel={squadOpenMatchId === selectedMatch.id ? 'Hide squad' : `See squad (${selectedMatch.confirmedTeam?.length || 0})`} label={`Squad (${selectedMatch.confirmedTeam?.length || 0})`} iconKey="match.squad" onPress={() => setSquadOpenMatchId(current => {
              const next = current === selectedMatch.id ? '' : selectedMatch.id
              if (next) focusedSquadKeyRef.current = ''
              return next
            })} colors={colors} styles={styles} /> : null}
            {hasFormation ? <MatchdayAction expanded={formationOpen} accessibilityLabel={formationOpen ? 'Hide formation' : 'Show formation'} label="Formation" iconKey="action.formation" onPress={() => setFormationOpenKey(formationOpen ? '' : availabilityKey)} colors={colors} styles={styles} /> : null}
            {selectedMatch.matchDate ? <MatchdayAction accessibilityLabel="Add to Google Calendar" label="Add to calendar" iconKey="action.calendar" onPress={() => onAddToCalendar?.(selectedMatch)} colors={colors} styles={styles} /> : null}
            {selectedMatch.matchDate ? <MatchdayAction accessibilityLabel="Share fixture details" label="Share" iconKey="fan.share" onPress={shareFixture} colors={colors} styles={styles} /> : null}
          </View>
        </View>

        {shareError === availabilityKey ? <Text accessibilityRole="alert" style={styles.warning}>Sharing is unavailable on this device.</Text> : null}

        {!suppressParentFormation && (formationOpen || selectedMatch.formationPlanError) ? <ParentMatchFormationPlan key={availabilityKey} colors={colors} error={selectedMatch.formationPlanError} onFocusBoard={onFocusFormation} plan={selectedMatch.formationPlan} plans={selectedMatch.formationPlans} styles={styles} viewportHeight={formationViewportHeight} /> : null}
        {(!selectedMatch.isFanView || selectedMatch.canViewSelectedSquad) && squadOpenMatchId === selectedMatch.id ? (
          <View ref={squadFocusRef} collapsable={false} onLayout={() => {
            if (focusedSquadKeyRef.current === availabilityKey || !onFocusFormation) return
            focusedSquadKeyRef.current = availabilityKey
            onFocusFormation(squadFocusRef.current)
          }} style={styles.card}>
            <Text style={styles.cardTitle}>Selected squad</Text>
            <Text style={styles.helper}>Players selected by the coach for this match.</Text>
            <View style={{ gap: 0 }}>
              {link?.linkType === 'parent' && selectedMatch.squadTransport?.length ? selectedMatch.squadTransport.map(player => <View key={player.playerId} style={[styles.row, { flexWrap: 'wrap', paddingVertical: 2 }]}><Text style={[styles.body, { flexBasis: '100%', flexShrink: 1 }]}>{player.playerName}</Text>{player.needsLift ? <MatchStatusBadge colors={colors} status={{ label: 'Needs a lift', tone: 'warning', icon: 'directions-car' }} prefix="Carpool" styles={styles} /> : player.canOfferLift ? <MatchStatusBadge colors={colors} status={{ label: 'Offering a lift', tone: 'success', icon: 'directions-car' }} prefix="Carpool" styles={styles} /> : null}</View>) : selectedMatch.confirmedTeam?.length
                ? selectedMatch.confirmedTeam.map((playerName, index) => <Text key={`${playerName}-${index}`} style={[styles.body, { paddingVertical: 2 }]}>{playerName}</Text>)
                : <Text style={styles.body}>No players have been selected yet.</Text>}
            </View>
          </View>
        ) : null}
        {link?.linkType !== 'adult_player' && scorerInvitation && !volunteerInvitations.some(invitation => invitation.invitationId === scorerInvitation.invitationId) ? (
          <View style={styles.card}><Text style={styles.cardTitle}>Volunteer scorer</Text><Text style={styles.body}>{selectedMatch.scorerRequestMessage || 'Coaches are looking for a Parent scorer.'}</Text><Button disabled={isOffline || Boolean(activeActionId)} label={activeActionId === `invite:${scorerInvitation.invitationId}` ? 'Saving...' : 'Register interest'} onPress={() => onVolunteer(scorerInvitation, 'yes')} styles={styles} /></View>
        ) : null}
        {timeline.length > 0 ? <View style={styles.card}>
          <Text style={styles.cardTitle}>Match Timeline</Text>
          {timeline.map((event) => {
            const eventPresentation = buildCompletedMatchEventPresentation(event, selectedMatch, { includeNotes: false })
            const recordedAssist = selectedMatch.isFanView && eventPresentation.eventType === 'goal'
              ? resolveCompletedMatchPlayerName(event, 'secondary')
              : ''
            const separateAssist = recordedAssist && recordedAssist !== 'Unknown player' ? recordedAssist : ''
            const detail = separateAssist ? resolveCompletedMatchPlayerName(event) : eventPresentation.detail
            return <View key={event.id} style={styles.timelineItem}>
              <Text style={styles.timelineMinute}>{eventPresentation.minuteLabel}</Text>
              <Text style={styles.body}>{eventPresentation.title}{detail ? ` ${detail}` : ''}</Text>
              {separateAssist ? <Text style={styles.meta}>Assist: {separateAssist}</Text> : null}
              {event.homeScore != null && event.awayScore != null ? <Text style={styles.meta}>{event.homeScore} - {event.awayScore}</Text> : null}
            </View>
          })}
        </View> : null}
      </View>
    )
  }
  return (
    <View style={styles.stack}>
      <View style={styles.section}>
        <ClubFeatureWave color={colors.accentText} />
        <View style={styles.featureHeading}><View style={styles.featureIcon}><ParentIcon color={colors.accentText} iconKey="football" size={26} /></View><Text accessibilityRole="header" style={styles.header}>Matchday</Text></View>
        <Text style={styles.helper}>{viewerKind === 'fan' ? 'Live matches and results shared for' : 'Shared fixtures and game day updates for'} {link?.playerName || 'your player'}.</Text>
      </View>
      {getParentScorerMatches(resource.items).map((match) => <View key={`scoring:${match.id}`} style={styles.section}><Text style={styles.cardTitle}>{getMatchDayDisplayName(match)}</Text><Button label={getParentScorerActionLabel(match)} onPress={() => onOpen(match)} scorerGuide={isParentScorerGuideMatch(match, scorerGuideDate)} styles={styles} /></View>)}
      <View style={styles.fixtureFilterRow}><Button buttonStyle={styles.fixtureFilter} labelStyle={styles.fixtureFilterText} label={`${sectionLabels[0]} (${matchGroups.upcoming.length})`} onPress={() => setMatchSection('upcoming')} outline={matchSection !== 'upcoming'} styles={styles} /><Button buttonStyle={styles.fixtureFilter} labelStyle={styles.fixtureFilterText} label={`${sectionLabels[1]} (${matchGroups.recent.length})`} onPress={() => setMatchSection('recent')} outline={matchSection !== 'recent'} styles={styles} /></View>
      <ResourceState emptyCopy="There are no shared matches for this player." {...resource} styles={styles} />
      {!resource.loading && resource.items.length > 0 && visibleMatches.length === 0 ? <Text style={styles.empty}>No matches are in this section.</Text> : null}
      {visibleMatches.map((match) => <MatchCard colors={colors} invitations={invitations} link={link} key={match.id} match={match} onDismiss={onDismiss} onOpen={onOpen} scorerGuide={isParentScorerGuideMatch(match, scorerGuideDate)} styles={styles} viewerClockNow={viewerKind ? now : undefined} />)}
    </View>
  )
}

export function ResultsScreen({ activeActionId = '', link, onDownloadPdf, resource, themeTokens }) {
  const { colors, styles } = usePortalStyles(themeTokens)
  const results = getParentMatchGroups(resource.items).recent.filter((match) => match.status === 'full_time')
  return (
    <View style={styles.stack}>
      <View><Text accessibilityRole="header" style={styles.header}>Results</Text><Text style={styles.helper}>Completed {link?.linkType === 'adult_player' ? 'fixtures for' : 'Parent-visible fixtures for'} {link?.playerName || 'your player'}.</Text></View>
      <ResourceState emptyCopy="There are no completed results for this player." error={resource.error} items={results} loading={resource.loading} styles={styles} />
      {results.map((match) => <ParentMatchReportCard colors={colors} isDownloading={activeActionId === `match-report:${match.id}`} key={match.id} match={match} onDownloadPdf={onDownloadPdf} styles={styles} />)}
    </View>
  )
}

function ParentMatchReportCard({ colors, isDownloading = false, match, onDownloadPdf, styles }) {
  const [expanded, setExpanded] = useState(false)
  const report = useMemo(() => buildFinalMatchReportSummary(match), [match])
  const goalScorerLines = useMemo(() => buildCompletedMatchGoalScorerLines(match, report.activeGoals), [match, report.activeGoals])
  const activeEvents = getParentMatchTimeline(match)
  return (
    <View style={styles.listSurface}>
      <Pressable accessibilityLabel={expanded ? 'Hide match report' : 'View match report'} accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded((current) => !current)} style={styles.compactRow}><ParentIcon color={colors.text} iconKey="football" size={34} /><View style={styles.compactCopy}><View style={styles.row}><Text style={styles.pill}>Full time</Text><Text style={styles.meta}>{formatDate(match.matchDate)}</Text></View><Text style={styles.cardTitle}>{getMatchDayDisplayName(match)}</Text></View><Text style={styles.score}>{report.result.finalScore}</Text><ParentIcon color={colors.accentText} iconKey={expanded ? 'keyboard-arrow-up' : 'keyboard-arrow-down'} size={22} /></Pressable>
      {goalScorerLines.length ? <View accessibilityLabel="Goal scorers" style={{ gap: 3, paddingTop: 2 }}>{goalScorerLines.map((line) => <Text key={`${line.teamName}:${line.label}`} style={styles.meta}>{line.teamLabel ? `${line.teamLabel}: ` : ''}{line.label} {line.minutes.join(', ')}</Text>)}</View> : null}
      {report.result.shootoutScore ? <Text style={styles.meta}>({report.result.shootoutScore} pens){report.result.shootoutWinner ? ` | ${report.result.shootoutWinner} won` : ''}</Text> : null}
      {onDownloadPdf ? <><Button compact iconKey="file-download" disabled={isDownloading} label={isDownloading ? 'Preparing match report...' : 'Download match report PDF'} onPress={() => onDownloadPdf(match)} secondary styles={styles} /><Text style={styles.meta}>{Platform.OS === 'ios' ? 'In the share sheet, choose Save to Files and then Save.' : 'Choose a folder to save the PDF.'}</Text></> : null}
      {expanded ? (
        <View style={styles.section}>
          <Text style={styles.cardTitle}>Match report</Text>
          <Text style={styles.stat}>Goals {report.activeGoals.length} | Cards {report.activeCards.length} | Substitutions {report.activeSubstitutions.length}</Text>
          {match.kickoffTimeTbc ? <Text style={styles.meta}>Kick-off time was not confirmed.</Text> : <Text style={styles.meta}>Kick-off {formatParentProductTime(match.kickoffTime)}</Text>}
          {match.venueName || match.venueAddress ? <Text selectable style={styles.meta}>{[match.venueName, match.venueAddress].filter(Boolean).join(', ')}</Text> : null}
          {match.notes ? <><Text style={styles.cardTitle}>Match notes</Text><PostedText style={styles.body}>{match.notes}</PostedText></> : null}
          <Text style={styles.cardTitle}>Match timeline</Text>
          {activeEvents.length === 0 ? <Text style={styles.helper}>No match events were recorded.</Text> : null}
          {activeEvents.map((event) => {
            const presentation = buildCompletedMatchEventPresentation(event, match, { includeNotes: false })
            return <View key={event.id} style={styles.section}><View style={styles.row}><Text style={styles.body}>{presentation.minuteLabel} | {presentation.title}</Text><Text style={styles.meta}>{presentation.scoreLabel}</Text></View>{!event.timelineBoundary ? <Text style={styles.meta}>{presentation.team.name}{presentation.detail ? ` | ${presentation.detail}` : ''}</Text> : null}</View>
          })}
          {report.result.shootoutEvents.some(kick => !buildCompletedShootoutKickPresentation(kick, match).voided) ? <Text style={styles.cardTitle}>Penalty shootout kicks</Text> : null}
          {report.result.shootoutEvents.map(kick => {
            const row = buildCompletedShootoutKickPresentation(kick, match)
            return row.voided ? null : <View key={kick.id} style={styles.section}><Text style={styles.body}>{row.title}</Text><Text style={styles.meta}>{row.detail}</Text></View>
          })}
        </View>
      ) : null}
    </View>
  )
}

export function DevelopmentScreen({ viewerKind, isOffline, onDismiss, onOpen, onPrepare, pendingReportIds = [], resource, themeTokens }) {
  const { colors, styles } = usePortalStyles(themeTokens)
  const [selectedReportId, setSelectedReportId] = useState('')
  const selectedReport = resource.items.find((report) => report.id === selectedReportId) || null
  const progression = getParentDevelopmentProgression(selectedReport, resource.items)
  const reportVisitRef = useRef(createPdfVisitTracker())
  useLayoutEffect(() => { reportVisitRef.current.update(selectedReportId) }, [selectedReportId])
  useEffect(() => {
    if (selectedReport?.canDownloadPdf && !isOffline) onPrepare?.(selectedReport, reportVisitRef.current.capture())
  }, [isOffline, onPrepare, selectedReport])

  if (selectedReport) {
    return (
      <View style={styles.stack}>
        <Button label="Back to Development" onPress={() => setSelectedReportId('')} outline styles={styles} />
        <View>
          <Text accessibilityRole="header" style={styles.header}>{selectedReport.form?.name || 'Development report'}</Text>
          <Text style={styles.helper}>{formatDate(selectedReport.recordDate || selectedReport.finalizedAt)} | {selectedReport.team?.name || 'Team'}{selectedReport.author?.name ? ` | ${selectedReport.author.name}` : ''}</Text>
        </View>
        {selectedReport.overallScore == null ? null : (
          <View style={styles.controllerCard}>
            <Text style={styles.fieldLabel}>Overall assessment</Text>
            <Text style={styles.score}>{selectedReport.overallScore} / {selectedReport.overallMaxScore || 10}</Text>
          </View>
        )}
        {(selectedReport.responseItems || []).map((item) => {
          const hasNumericScore = item.numericScore !== null &&
            item.numericScore !== undefined &&
            item.numericScore !== ''
          const score = Number(item.numericScore)
          const maximum = Number(item.maxScore || selectedReport.overallMaxScore || 10)
          const scorePercent = hasNumericScore && Number.isFinite(score) && Number.isFinite(maximum) && maximum > 0
            ? `${Math.max(0, Math.min(100, score / maximum * 100))}%`
            : '0%'
          const isScore = hasNumericScore && Number.isFinite(score) && Number.isFinite(maximum) && maximum > 0

          return isScore ? (
            <View key={item.fieldId || item.label} style={styles.developmentScoreCard}>
              <View style={styles.row}><Text style={styles.cardTitle}>{item.label}</Text><Text style={styles.developmentScoreNumber}>{score} / {maximum}</Text></View>
              <View style={styles.developmentScoreTrack}><View style={[styles.developmentScoreTrackFill, { width: scorePercent }]} /></View>
              {item.ratingLabel ? <Text style={styles.meta}>{item.ratingLabel}</Text> : null}
            </View>
          ) : (
            <View key={item.fieldId || item.label} style={styles.card}>
              <Text style={styles.cardTitle}>{item.label}</Text>
              <Text style={styles.body}>{item.displayValue}</Text>
            </View>
          )
        })}
        {(selectedReport.sections || []).filter(section => section.key !== 'progressionChart').map((section) => (
          <View key={section.key || section.title} style={styles.card}>
            <Text style={styles.cardTitle}>{section.title}</Text>
            {section.body ? <Text style={styles.body}>{section.body}</Text> : null}
          </View>
        ))}
        {progression ? <ParentDevelopmentProgressionChart colors={colors} key={selectedReport.id} progression={progression} styles={styles} /> : null}
        {!selectedReport.responseItems?.length && !selectedReport.sections?.length ? <Text style={styles.helper}>No detailed Development responses were shared with this report.</Text> : null}
        {onOpen ? <View style={styles.row}>{['open', 'share'].map(action => <Button compact key={action} disabled={isOffline || !selectedReport.canDownloadPdf || pendingReportIds.includes(selectedReport.id)} label={action === 'open' ? 'Open PDF' : 'Share PDF'} onPress={() => onOpen(selectedReport, action, reportVisitRef.current.capture())} styles={styles} secondary={action === 'share'} />)}</View> : null}
      </View>
    )
  }

  return (
    <View style={styles.stack}>
      <View><Text accessibilityRole="header" style={styles.header}>Development</Text><Text style={styles.helper}>Development history shared for the selected player.</Text></View>
      {isOffline ? <Text style={styles.warning}>Report details are saved for reading. Sharing a PDF needs a connection.</Text> : null}
      <ResourceState emptyCopy={viewerKind === 'player' ? "No development reports have been shared with your Player account." : "No delivered Development reports are available for this player."} {...resource} styles={styles} />
      {resource.items.map((report) => <View key={report.id} style={styles.listSurface}><Pressable accessibilityLabel="View Development report" accessibilityRole="button" onPress={() => setSelectedReportId(report.id)} style={styles.compactRow}><ParentIcon color={colors.accentText} iconKey="development" size={30} /><View style={styles.compactCopy}><View style={styles.row}><Text style={styles.pill}>{report.deliveryLabel || 'Shared'}</Text><Text style={styles.meta}>{formatDate(report.recordDate || report.finalizedAt)}</Text></View><Text style={styles.cardTitle}>{report.form?.name || 'Development report'}</Text>{report.overallScore == null ? null : <Text style={styles.meta}>Overall {report.overallScore} / {report.overallMaxScore || 10}</Text>}</View><ParentIcon color={colors.accentText} iconKey="action.open" size={22} /></Pressable><View style={styles.row}><Text style={styles.meta}>Open report</Text>{onDismiss ? <IconAction accessibilityLabel="Hide Development report" colors={colors} iconKey="action.hide" onPress={() => onDismiss(report)} styles={styles} /> : null}</View></View>)}
    </View>
  )
}

const PARENT_RESOURCE_FILTERS = [
  ['all', 'Menu', 'menu'],
  ['veo', 'Veo', 'ondemand-video'],
  ['training', 'Training', 'sports'],
  ['match_stats', 'Match stats', 'bar-chart'],
  ['general', 'General', 'folder-open'],
]

function matchesParentResourceFilter(item, filter) {
  if (filter === 'all') return true
  if (filter === 'veo') return item.category === 'veo' || /\bveo\b/i.test(item.title) || /^https:\/\/(?:[\w-]+\.)*veo\.co(?:[/:?#]|$)/i.test(item.externalUrl)
  if (filter === 'match_stats') return item.category === 'match_stats' || /\bmatch (?:stats|statistics)\b/i.test(item.title)
  return item.category === filter
}

export function ResourcesScreen({ suppressParentFormation = false, formationBoard, formationViewportHeight = 0, formationBackLabel = 'Back to Resources', isOffline, onCloseFormation, onDismiss, onOpen, resource, themeTokens }) {
  const { colors, styles } = usePortalStyles(themeTokens)
  const [resourceCategory, setResourceCategory] = useState('all')
  const [resourceScopeState, setResourceScopeState] = useState('')
  const resourceItems = Array.isArray(resource?.items) ? resource.items : EMPTY_RESOURCE_ITEMS
  const resourceScope = useMemo(() => resourceItems.map((item) => item.id).join('|'), [resourceItems])
  const normalizedResourceItems = useMemo(() => resourceItems.map((item) => ({ ...item, category: normalizeText(item.category).toLowerCase().replace(/\s+/g, '_').replace(/^shared_resource$/, 'general') || 'general' })), [resourceItems])
  const resourceGroups = useMemo(() => groupCoachResources(
    normalizedResourceItems.filter((item) => matchesParentResourceFilter(item, resourceCategory)),
  ).sort((left, right) => {
    const latestDate = (group) => getResourceTitleDate(group.resources[0]?.title || group.resources[0]?.fileName || '')
      || String(group.resources[0]?.eventDate || group.resources[0]?.matchDate || group.resources[0]?.reportDate || '').slice(0, 10)
    return latestDate(right).localeCompare(latestDate(left)) || left.label.localeCompare(right.label)
  }), [normalizedResourceItems, resourceCategory])
  if (resourceScopeState !== resourceScope) {
    setResourceScopeState(resourceScope)
    if (resourceCategory !== 'all') setResourceCategory('all')
  }
  if (formationBoard && !suppressParentFormation) {
    const placements = getNamedParentFormationPlayers(formationBoard.placements)
    const bench = getNamedParentFormationPlayers(formationBoard.bench)
    return (
      <View style={styles.stack}>
        <View><Text accessibilityRole="header" style={styles.header}>{formationBoard.title}</Text><Text style={styles.helper}>{formationBoard.gameFormat} | {formationBoard.formation}</Text></View>
        {formationBoard.description ? <Text style={styles.body}>{formationBoard.description}</Text> : null}
        <FormationPresentation bench={bench} colors={colors} emptyCopy="No named lineup has been published with this board." placements={placements} shirtKit={formationBoard.shirtKit || formationBoard.shirt_kit} styles={styles} title={formationBoard.title} viewportHeight={formationViewportHeight} />
        <Button label={formationBackLabel} onPress={onCloseFormation} outline styles={styles} />
      </View>
    )
  }
  return (
    <View style={styles.stack}>
      <PortalFeatureHeading colors={colors} icon="folder-open" title="Resources" description="Files and links shared for the selected player." styles={styles} />
      {isOffline ? <Text style={styles.warning}>Resource details are saved for reading. Opening the item needs a connection.</Text> : null}
      <ResourceState emptyCopy="No resources are shared with this player." {...resource} styles={styles} />
      <View accessibilityLabel="Resource categories" style={[styles.featureCard, styles.resourceFilterRow]}>
        {PARENT_RESOURCE_FILTERS.map(([category, label, icon]) => {
          const selected = resourceCategory === category
          return <Pressable accessibilityLabel={`${label} resource filter`} accessibilityRole="button" accessibilityState={{ selected }} key={category} onPress={() => setResourceCategory(category)}
            style={[styles.resourceFilter, selected && styles.resourceFilterSelected]}>
            <MaterialIcons color={selected ? colors.accentForeground : colors.accentText} name={icon} size={19} />
            <Text style={[styles.resourceFilterText, selected && styles.resourceFilterTextSelected]}>{label}</Text>
          </Pressable>
        })}
      </View>
      {!resource.loading && resourceItems.length > 0 && !resourceGroups.length ? <Text style={styles.empty}>No resources in this category.</Text> : null}
      {resourceGroups.map(group => <View key={group.category} style={styles.resourceGroup}>
        <Text accessibilityRole="header" style={styles.cardTitle}>{group.label}</Text>
        {group.resources.map(item => <View key={item.id} style={styles.featureCard}>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: isOffline }} disabled={isOffline} onPress={() => onOpen(item)} style={[styles.compactRow, styles.resourceLinkRow]}>
            <View style={styles.featureIcon}><ParentIcon color={colors.accentText} iconKey={item.category === 'training' ? 'parent.training' : item.category === 'match_day' ? 'football' : item.category === 'development' ? 'development' : 'resource'} size={25} /></View>
            <View style={styles.compactCopy}><Text style={styles.cardTitle}>{getResourceDisplayTitle(item)}</Text><Text style={styles.meta}>{group.label}</Text></View>
            <ParentIcon color={colors.accentText} iconKey="action.open" size={22} />
          </Pressable>
          <View style={styles.featureLink}>
            <MaterialIcons color={colors.accentText} name="link" size={19} />
            <Text numberOfLines={1} style={[styles.meta, styles.inviteSectionCopy]}>{item.description || item.shareDescription || 'Shared resource'}</Text>
            {onDismiss ? <IconAction accessibilityLabel="Hide resource" colors={colors} iconKey="action.hide" onPress={() => onDismiss(item)} styles={styles} /> : null}
          </View>
        </View>)}
      </View>)}

    </View>
  )
}

function CoachReminderAttendance({ activeActionId, colors, invitations, isOffline, message, onRespond, styles }) {
  const invitation = getParentCalendarAttendanceInvitation({ sourceId: message.calendarEventId || message.matchDayId, startsAt: message.eventStartsAt || message.occurrenceDate }, invitations)
  const eventTitle = message.eventTitle || invitation?.eventTitle || 'Team event'
  const date = message.eventDateLabel || formatParentProductDateTime(invitation?.eventStart || message.eventStartsAt || message.occurrenceDate, { fallback: 'Date to be confirmed' })
  return <View style={styles.section}>
    <Text style={styles.cardTitle}>{eventTitle}</Text>
    <Text style={styles.meta}>{date}</Text>
    {invitation && onRespond ? <InvitationResponseControl activeActionId={activeActionId} colors={colors} invitation={invitation} isOffline={isOffline} label="Attendance" onRespond={onRespond} styles={styles} /> : <Text style={styles.helper}>Attendance is no longer available for this event.</Text>}
    {isOffline ? <Text style={styles.helper}>Connect to change attendance.</Text> : null}
  </View>
}

export function ChatScreen({ activeActionId, connectionUnverified = false, invitations = [], isOffline, link, messages, onBack, onDelete, onDismissAnnouncement, onOpenRoom, onRespond, onSend, onToggleRoomNotifications, rooms, selectedRoom, themeTokens }) {
  const { colors, styles } = usePortalStyles(themeTokens)
  const [draft, setDraft] = useState('')
  const composerRef = useRef(null)
  const messageListRef = useRef(null)
  const sortedRooms = useMemo(() => prepareParentChatRooms(rooms.items), [rooms.items])
  const sortedMessages = useMemo(() => prepareParentChatMessages(messages.items), [messages.items])
  const isReminderRoom = selectedRoom?.id === 'coach-reminders'
  const renderMessage = ({ item: message }) => <View style={[styles.messageBubble, message.canDelete && styles.messageBubbleOwn]}><View style={styles.row}><Text style={styles.messageSender}>{message.senderName}</Text><Text style={styles.meta}>{formatDate(message.createdAt)}</Text></View>{message.roomId === 'coach-reminders' ? <CoachReminderAttendance activeActionId={activeActionId} colors={colors} invitations={invitations} isOffline={isOffline} message={message} onRespond={onRespond} styles={styles} /> : null}<PostedText selectable={!message.deletedAt} style={styles.body}>{message.deletedAt ? 'Message deleted' : message.body}</PostedText>{message.canDelete && !message.deletedAt ? <Pressable accessibilityLabel="Delete message" accessibilityRole="button" disabled={isOffline || activeActionId === `chat-delete:${message.id}`} onPress={() => onDelete(message)} style={styles.messageDelete}><Text style={styles.messageDeleteText}>{activeActionId === `chat-delete:${message.id}` ? 'Deleting...' : 'Delete'}</Text></Pressable> : null}{message.legacyMessageId && onDismissAnnouncement ? <Button label="Remove from this list" onPress={() => onDismissAnnouncement(message)} outline styles={styles} /> : null}</View>
  const visibleMessageError = useConfirmedConnectionMessage(messages.error)
  const displayedSelectedRoom = useMemo(() => selectedRoom ? prepareParentChatRooms([selectedRoom])[0] : null, [selectedRoom])
  useEffect(() => {
    if (!selectedRoom || isReminderRoom) return undefined
    const handle = setTimeout(() => messageListRef.current?.scrollToEnd({ animated: false }), 30)
    return () => clearTimeout(handle)
  }, [isReminderRoom, selectedRoom, sortedMessages.length])
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background') composerRef.current?.blur()
    })
    return () => subscription.remove()
  }, [])
  if (selectedRoom) {
    return (
      <View style={styles.chatScreen}>
        <View style={styles.chatHeader}><Button label="Back to Chat rooms" onPress={onBack} outline styles={styles} /><Text accessibilityRole="header" style={styles.cardTitle}>{displayedSelectedRoom.title}</Text><Text style={styles.helper}>{getParentChatRoomContext(displayedSelectedRoom, link?.linkType)}</Text></View>
        {isReminderRoom ? <ScrollView key={selectedRoom.id} style={styles.chatList} contentContainerStyle={{ gap: 12, paddingVertical: 12 }}>
          {sortedMessages.map(message => <View key={String(message.id)}>{renderMessage({ item: message })}</View>)}
          {!messages.loading && !sortedMessages.length ? <Text style={styles.empty}>No reminders in this conversation yet.</Text> : null}
        </ScrollView> : <FlatList
          contentContainerStyle={styles.chatListContent}
          data={sortedMessages}
          keyExtractor={(message) => String(message.id)}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={!messages.loading ? <Text style={styles.empty}>No messages in this conversation yet.</Text> : null}
          onContentSizeChange={() => messageListRef.current?.scrollToEnd({ animated: false })}
          ref={messageListRef}
          renderItem={renderMessage}
          style={styles.chatList}
        />}
        {messages.loading ? <View style={{ alignItems: 'center', paddingVertical: 12 }}><BrandLoader accessibilityLabel="Loading messages" /><Text style={styles.helper}>Loading messages...</Text></View> : null}
        {visibleMessageError ? <Text style={styles.error}>{visibleMessageError}</Text> : null}
        {selectedRoom.canPost ? <View style={styles.composer}><TextInput accessibilityLabel="Parent Chat message" editable={!isOffline} multiline onChangeText={setDraft} placeholder="Message" placeholderTextColor={colors.muted} ref={composerRef} style={[styles.field, styles.composerField]} value={draft} /><Button disabled={isOffline || !normalizeText(draft) || draft.length > 2000 || activeActionId === 'chat-send'} label={activeActionId === 'chat-send' ? 'Sending...' : 'Send'} onPress={() => { void onSend(draft).then(() => setDraft('')).catch(() => {}) }} styles={styles} /></View> : null}
      </View>
    )
  }
  return (
    <View style={styles.chatScreen}>
      <View style={styles.chatHeader}><View style={styles.featureHeading}><View style={styles.featureIcon}><ParentIcon color={colors.accentText} iconKey="message" size={25} /></View><View style={styles.featureCopy}><Text accessibilityRole="header" style={styles.header}>Chat</Text><Text style={styles.helper}>Conversations for {link?.playerName || 'your player'}.</Text></View></View>{isOffline ? <Text style={styles.warning}>{connectionUnverified ? 'Connection or Chat access could not be confirmed. Sending and deleting are unavailable.' : 'Saved conversations remain readable. Sending and deleting need a connection.'}</Text> : null}</View>
      <ResourceState emptyCopy="No Parent Chat rooms are available for this player." error={rooms.error} items={sortedRooms} loading={rooms.loading} styles={styles} />
      <FlatList
        contentContainerStyle={styles.chatRoomContent}
        data={sortedRooms}
        keyExtractor={(room) => String(room.id)}
        renderItem={({ item: room }) => (
          <View style={styles.listSurface}>
            <Pressable accessibilityRole="button" onPress={() => onOpenRoom(room)} style={styles.compactRow}>
              <ParentIcon color={room.unreadCount ? colors.accentText : colors.muted} iconKey="message" size={30} />
              <View style={styles.compactCopy}><View style={styles.row}><Text style={styles.pill}>{getParentChatRoomTypeLabel(room.type)}</Text>{room.unreadCount ? <Text style={styles.stat}>{room.unreadCount}</Text> : null}</View><Text style={styles.cardTitle}>{room.title}</Text>{getParentChatRoomContext(room, link?.linkType) ? <Text numberOfLines={1} style={styles.meta}>{getParentChatRoomContext(room, link?.linkType)}</Text> : null}<Text numberOfLines={1} style={styles.body}>{room.latestMessage || 'No messages yet'}</Text></View>
              <ParentIcon color={colors.accentText} iconKey="action.open" size={22} />
            </Pressable>
            {!['announcement', 'coach_reminder'].includes(room.type) ? <View style={styles.row}>
              <View><Text style={styles.body}>Do not disturb</Text><Text style={styles.meta}>{room.notificationsMuted ? 'Notifications muted for this room' : 'Notifications on for this room'}</Text></View>
              <Switch
                accessibilityLabel={`Do not disturb for ${room.title}`}
                disabled={isOffline || Boolean(activeActionId)}
                onValueChange={(value) => onToggleRoomNotifications(room, value)}
                trackColor={{ false: colors.border, true: colors.accent }}
                value={room.notificationsMuted === true}
              />
            </View> : null}
          </View>
        )}
        style={styles.chatList}
      />
    </View>
  )
}

export function MoreScreen({ conciseLabels = false, viewerKind, onOpen, themeTokens, unansweredInvites, unansweredPolls, unreadNotifications, visibleKeys }) {
  const { colors, styles } = usePortalStyles(themeTokens)
  const items = [
    ['updates', 'notifications', 'Notifications', unreadNotifications ? `${unreadNotifications} new` : viewerKind === 'player' ? 'Your invitations and Chat updates' : 'Selection, scores and club news', unreadNotifications],
    ['invites', 'invite', 'Invites', unansweredInvites ? `${unansweredInvites} to answer` : viewerKind === 'player' ? 'Your attendance' : 'Attendance and roles', unansweredInvites],
    ['results', 'result', 'Results', 'Completed fixtures', 0],
    ['stats', 'development', 'Player stats', 'Goals, assists and POM', 0],
    ['fans', 'fans', 'Fans', 'People and access', 0],
    ['development', 'development', 'Development', 'Shared reports', 0],
    ['resources', 'resource', 'Resources', 'Files and links', 0],
    ['polls', 'poll', 'Polls', unansweredPolls ? `${unansweredPolls} to answer` : viewerKind === 'player' ? 'Team polls' : 'Parent polls', unansweredPolls],
    ['feedback', 'more.feedback', 'Feedback & Suggestions', 'Share your ideas', 0],
    ['bug', 'more.bug', 'Report a Bug', 'Tell us what went wrong', 0],
    ['settings', 'settings', 'Settings', 'App and alerts', 0],
  ]
  const allowed = new Set(Array.isArray(visibleKeys) ? visibleKeys : ['partners', 'profile', ...items.map(([key]) => key)])
  return <View style={styles.stack}>
    <Text accessibilityRole="header" style={styles.header}>More</Text>
    {allowed.has('partners') ? <PartnersBanner onPress={() => onOpen('partners')} /> : null}
    {viewerKind ? <TutorialMenu key={viewerKind} role={viewerKind} accent={colors.accentText} text={colors.text} border={colors.border} /> : null}
    {allowed.has('profile') ? <Pressable accessibilityLabel="Profile, your name and account" accessibilityRole="button" onPress={() => onOpen('profile')} style={({ pressed }) => [styles.listSurface, styles.compactRow, pressed && { opacity: 0.72 }]}><ParentIcon color={colors.accentText} iconKey="settings.account" size={26} /><View style={styles.compactCopy}><Text style={styles.cardTitle}>Profile</Text><Text style={styles.helper}>Your name and account</Text></View><ParentIcon color={colors.accentText} iconKey="action.open" size={22} /></Pressable> : null}
    <View style={styles.moreGrid}>{items.filter(([key]) => allowed.has(key)).map(([key, iconKey, title, copy, count]) => <Pressable accessibilityLabel={conciseLabels ? title : `${title}, ${copy}`} accessibilityHint={conciseLabels ? copy : undefined} accessibilityRole="button" key={key} onPress={() => onOpen(key)} style={({ pressed }) => [styles.moreItem, pressed && { opacity: 0.72 }]}><View style={styles.moreIconWrap}><ParentIcon color={colors.accentText} iconKey={iconKey} size={31} />{count ? <View accessibilityLabel={`${count} new`} style={styles.moreIconBadge}><Text style={styles.moreIconBadgeText}>{count > 99 ? '99+' : count}</Text></View> : null}</View><Text style={styles.moreItemTitle}>{title}</Text><Text style={styles.moreItemCopy}>{copy}</Text></Pressable>)}</View>
  </View>
}

export async function openExternalParentUrl(url) {
  const safeUrl = normalizeText(url)
  if (!safeUrl.startsWith('https://')) throw new Error('This item did not provide a secure access link.')
  const supported = await Linking.canOpenURL(safeUrl)
  if (!supported) throw new Error('No app is available to open this item.')
  await Linking.openURL(safeUrl)
}
