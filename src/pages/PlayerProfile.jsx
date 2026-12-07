import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { PlayerDetailsSection } from '../components/players/PlayerDetailsSection.jsx'
import { useClubPlayerTypes } from '../hooks/players/useClubPlayerTypes.js'
import { PlayerAssignedResources } from '../components/players/PlayerAssignedResources.jsx'
import { PlayerChatSection } from '../components/players/PlayerChatSection.jsx'
import { PlayerEvaluationsHistory } from '../components/players/PlayerEvaluationsHistory.jsx'
import { PlayerMergeAssessments } from '../components/players/PlayerMergeAssessments.jsx'
import { PlayerOverview } from '../components/players/PlayerOverview.jsx'
import { PlayerProfileActions } from '../components/players/PlayerProfileActions.jsx'
import { PlayerProfileModals } from '../components/players/PlayerProfileModals.jsx'
import { PlayerMatchStats } from '../components/players/PlayerMatchStats.jsx'
import { PlayerProfileWorkspaceNav } from '../components/players/PlayerProfileWorkspaceNav.jsx'
import { PlayerProgressionCharts } from '../components/players/PlayerProgressionCharts.jsx'
import { EliteDevelopmentCharts } from '../components/players/EliteDevelopmentCharts.jsx'
import { PlayerStaffActivity } from '../components/players/PlayerStaffActivity.jsx'
import { ConfirmModal } from '../components/ui/ConfirmModal.jsx'
import { NoticeBanner } from '../components/ui/NoticeBanner.jsx'
import { getPaginatedItems } from '../components/ui/pagination-utils.js'
import { PageHeader } from '../components/ui/PageHeader.jsx'
import { useToast } from '../components/ui/toast-context.js'
import { canDeletePlayer, useAuth, verifyCurrentUserPassword } from '../lib/auth.js'
import { normalizePlayerProfilePanel, normalizePlayerProfileSection } from '../lib/player-profile-workspace.js'
import {
  ASSESSMENT_EMAIL_TEMPLATE,
  DIRECT_EMAIL_TEMPLATE_SECTION,
  EMAIL_TEMPLATE_AUDIENCES,
  getEmailTemplateKey,
  mergeEmailTemplatesWithDefaults,
  normalizeEmailTemplateAudience,
} from '../lib/email-templates.js'
import {
  confirmDevelopmentSubmission,
  getAdultPlayerLinkStatus,
  resendAdultPlayerSetupInvite,
  sendAdultPlayerSetupInvite,
  sendParentEmail,
  sendParentPasswordReset,
  sendParentPortalInvite,
} from '../lib/email-builder.js'
import { getAdultPlayerSetupEmail, isAdultPlayerBirthDate } from '../lib/adult-player-setup.js'
import { sendParentMobilePushNotification } from '../lib/push-notifications.js'
import { isDemoUser } from '../lib/demo.js'
import { CAPABILITIES } from '../lib/paywall-access.js'
import { canUseUiFeature, createUiFeatureUnavailableMessage } from '../lib/paywall-ui.js'
import {
  getSavedEvaluationExportLabels,
  getSelectedEvaluationResponses,
  reorderEvaluationExportLabels,
  saveEvaluationExportLabels,
} from '../lib/evaluation-export-selection.js'
import { DEVELOPMENT_INTERNAL_TEST_OUTPUT_CONTEXT } from '../lib/development-email-output-policy.js'
import {
  isParentPortalInviteEligiblePlayer,
  getPlayerParentInviteContacts,
} from '../lib/parent-portal-invite-actions.js'
import { buildPlayerProfilePath } from '../hooks/players/playersPageUtils.js'
import { normalizePersonName } from '../lib/person-name.js'
import {
  EMAIL_SECTION_DEFAULTS,
  buildProgressionEmailSections,
  buildPlayerProgressionData,
  getEmailSectionState,
} from '../lib/player-progression.js'
import { buildEliteDevelopmentData } from '../lib/elite-development.js'
import {
  buildFieldMovement,
  buildMergeDetailFields,
  buildMergePreviewResponses,
  buildMergedEvaluationPayload,
  buildPlayerProfileCachePayload,
  buildPlayerDirectEmailPayload,
  buildPlayerProfileParentEmailPayload,
  attachActiveParentLinkIdsToContacts,
  buildReassignedEvaluationPayload,
  buildRatingTrend,
  calculateMergedAverage,
  clearEvaluationIdFromSourceMap,
  addParentContactDraft,
  addPlayerPositionDraft,
  createPlayerDraft,
  getEditableParentContacts,
  getNextEvaluationParentContactIndexes,
  getMergeFieldLabels,
  getRemainingMergeCoreSourceId,
  getExpectedPlayerProfileSection,
  getPlayerDetailsEmptyState,
  getPlayerProfileResolutionDiagnostics,
  getPlayerProfileSelectorOptions,
  getPlayerProfileTeamScope,
  getProfileContactDetails,
  getScopedProfilePlayers,
  getReassignPlayerOptions,
  isSavedPlayerProfileSource,
  canUseProfilePlayerActions,
  normalizePlayerProfileSource,
  requiresSavedPlayerTeamScope,
  keepOnlySelectedSourceIds,
  PROFILE_EVALUATION_PAGE_SIZE,
  removeEvaluationIdFromSelection,
  removeParentContactDraft,
  removePlayerPositionDraft,
  startEditingPlayerDraft,
  updateParentContactDraft,
  updatePlayerDraftValue,
} from '../hooks/players/playerProfileUtils.js'
import { isExportableResponseValue } from '../hooks/evaluations/evaluationFormUtils.js'
import { getRecorderOptions } from '../lib/session-page-utils.js'
import {
  EVALUATION_SECTIONS,
  PLAYER_CONTACT_TYPES,
  addPlayerToFutureTeamEvents,
  archivePlayer,
  createCommunicationLog,
  createPlayerStaffNote,
  createEvaluation,
  deletePlayerStaffNote,
  deleteEvaluation,
  getEvaluations,
  getDefaultFormFields,
  getFormFields,
  getPlayerCommunicationLogs,
  getPlayerStaffNotes,
  getParentEmailTemplates,
  getContactTemplateAudiences,
  getPlayers,
  normalizeParentContacts,
  normalizePlayerContactType,
  clearViewCaches,
  createParentPortalInvites,
  getParentLinksForPlayer,
  movePlayerToTrial,
  promotePlayerToSquad,
  readViewCache,
  readViewCacheValue,
  revokeParentPortalLink,
  updateEvaluation,
  updatePlayer,
  withRequestTimeout,
  writeViewCache,
} from '../lib/supabase.js'

export function PlayerProfile() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { user } = useAuth()
  const identity = JSON.stringify([user?.id, user?.clubId, user?.activeTeamId, user?.activeTeamName, id,
    params.get('source'), params.get('playerId'), params.get('teamId'), params.get('membershipId')])
  return <PlayerProfileWorkspace key={identity} />
}

function PlayerProfileWorkspace() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth()
  const playerTypes = useClubPlayerTypes(user?.clubId)
  const canMovePlayersToTrial = canUseUiFeature(user, CAPABILITIES.trialPlayers)
  const canViewDevelopment = canUseUiFeature(user, CAPABILITIES.basicDevelopmentRecords)
  const isDemoAccount = isDemoUser(user)
  const { showToast } = useToast()
  const routePlayerName = decodeURIComponent(id)
  const displayPlayerName = normalizePersonName(routePlayerName) || routePlayerName
  const profileSource = normalizePlayerProfileSource(searchParams.get('source'))
  const routePlayerId = String(searchParams.get('playerId') ?? '').trim()
  const routeTeamId = String(searchParams.get('teamId') ?? '').trim()
  const activeProfileSection = normalizePlayerProfileSection(searchParams.get('view'))
  const activeProfilePanel = normalizePlayerProfilePanel(activeProfileSection, searchParams.get('panel'))
  const scopedRouteTeamId = getPlayerProfileTeamScope({ routeTeamId, user })
  const canViewMatchStats = !isDemoAccount && canUseUiFeature(user, CAPABILITIES.matchDay, {
    teamId: scopedRouteTeamId || user?.activeTeamId,
  })
  const isSavedPlayerProfileRoute = isSavedPlayerProfileSource(profileSource)
  const shouldLoadSavedPlayerById = Boolean(routePlayerId && isSavedPlayerProfileRoute)
  useEffect(() => {
    if ((activeProfileSection !== 'development' || canViewDevelopment) && (activeProfileSection !== 'stats' || canViewMatchStats)) return
    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete('view')
    nextParams.delete('panel')
    setSearchParams(nextParams, { replace: true })
  }, [activeProfileSection, canViewDevelopment, canViewMatchStats, searchParams, setSearchParams])
  const activeTeamScope = user?.activeTeamId || user?.activeTeamName || 'all'
  const expectedProfileSection = getExpectedPlayerProfileSection(profileSource)
  const cacheKey = user
    ? `player:${user.id}:${user.clubId || 'platform'}:${activeTeamScope}:${routePlayerName}:${profileSource || 'name'}:${routePlayerId || 'no-id'}:${scopedRouteTeamId || 'no-team'}`
    : ''
  const fieldsCacheKey = user ? `assessment-fields:${user.id}:${user.clubId || 'platform'}:${activeTeamScope}` : ''
  const cachedFields = readViewCache(fieldsCacheKey)
  const hasCachedFieldConfig = Boolean(cachedFields?.dynamicFields)
  const [evaluations, setEvaluations] = useState(() => {
    const cachedEvaluations = readViewCacheValue(cacheKey, 'evaluations', [])
    return Array.isArray(cachedEvaluations) ? cachedEvaluations : []
  })
  const [players, setPlayers] = useState(() => {
    const cachedPlayers = readViewCacheValue(cacheKey, 'players', [])
    return Array.isArray(cachedPlayers) ? cachedPlayers : []
  })
  const [allPlayers, setAllPlayers] = useState(() => {
    const cachedPlayers = readViewCacheValue(cacheKey, 'allPlayers', [])
    return Array.isArray(cachedPlayers) ? cachedPlayers : []
  })
  const [staffNotes, setStaffNotes] = useState([])
  const [dynamicFields, setDynamicFields] = useState(() => {
    const nextCachedFields = Array.isArray(cachedFields?.dynamicFields) ? cachedFields.dynamicFields : []
    return nextCachedFields
  })
  const [activityLogs, setActivityLogs] = useState([])
  const [noteDraft, setNoteDraft] = useState('')
  const [editingPlayerId, setEditingPlayerId] = useState('')
  const [playerDrafts, setPlayerDrafts] = useState({})
  const playerSaveLock = useRef(false)
  const [isLoading, setIsLoading] = useState(() => evaluations.length === 0 || (shouldLoadSavedPlayerById && players.length === 0))
  const [isSavingPlayer, setIsSavingPlayer] = useState(false)
  const [isSavingNote, setIsSavingNote] = useState(false)
  const [isSavingVoiceNote, setIsSavingVoiceNote] = useState(false)
  const [isRecordingVoiceNote, setIsRecordingVoiceNote] = useState(false)
  const [deletingStaffNoteId, setDeletingStaffNoteId] = useState('')
  const [isPromotingId, setIsPromotingId] = useState('')
  const [isReassigningId, setIsReassigningId] = useState('')
  const [isDeleting, setIsDeleting] = useState(false)
  const [isDeletingEvaluationId, setIsDeletingEvaluationId] = useState('')
  const [isMergingEvaluations, setIsMergingEvaluations] = useState(false)
  const [emailSendingId, setEmailSendingId] = useState('')
  const [selectedReassignTargets, setSelectedReassignTargets] = useState({})
  const [mergeSelectedIds, setMergeSelectedIds] = useState([])
  const [mergeCoreSourceId, setMergeCoreSourceId] = useState('')
  const [mergeDetailSources, setMergeDetailSources] = useState({})
  const [mergeFieldSources, setMergeFieldSources] = useState({})
  const [selectedEmailTemplates, setSelectedEmailTemplates] = useState({})
  const [selectedDirectInviteDates, setSelectedDirectInviteDates] = useState({})
  const [emailTemplates, setEmailTemplates] = useState([])
  const [selectedParentContacts, setSelectedParentContacts] = useState({})
  const [selectedInviteDates, setSelectedInviteDates] = useState({})
  const [selectedExportLabels, setSelectedExportLabels] = useState(() =>
    getSavedEvaluationExportLabels({
      clubId: user?.clubId,
      playerName: routePlayerName,
    }),
  )
  const [selectedEmailSections, setSelectedEmailSections] = useState({})
  const [evaluationPage, setEvaluationPage] = useState(1)
  const [playerDeleteTarget, setPlayerDeleteTarget] = useState(null)
  const [noPlaceArchiveTarget, setNoPlaceArchiveTarget] = useState(null)
  const [evaluationDeleteTarget, setEvaluationDeleteTarget] = useState(null)
  const [staffNoteDeleteTarget, setStaffNoteDeleteTarget] = useState(null)
  const [promoteConfirmTarget, setPromoteConfirmTarget] = useState(null)
  const [sendParentPortalLinkOnPromote, setSendParentPortalLinkOnPromote] = useState(true)
  const [addFutureEventsOnPromote, setAddFutureEventsOnPromote] = useState(false)
  const [sendEventInvitationsOnPromote, setSendEventInvitationsOnPromote] = useState(true)
  const [parentInviteRetryTarget, setParentInviteRetryTarget] = useState(null)
  const [parentInviteSendingLinkId, setParentInviteSendingLinkId] = useState('')
  const parentInviteRetryLock = useRef(false)
  const parentInviteScopeRef = useRef(null)
  const [parentPortalLinksByPlayerId, setParentPortalLinksByPlayerId] = useState({})
  const [adultLinkStatuses, setAdultLinkStatuses] = useState({})
  const [adultStatusRefresh, setAdultStatusRefresh] = useState(0)
  const [adultInviteTarget, setAdultInviteTarget] = useState(null)
  const [parentPortalRevokeTarget, setParentPortalRevokeTarget] = useState(null)
  const [parentPortalRevokingLinkId, setParentPortalRevokingLinkId] = useState('')
  const [parentPortalRevokeError, setParentPortalRevokeError] = useState('')
  const [parentPasswordResetTarget, setParentPasswordResetTarget] = useState(null)
  const [parentPasswordResetSendingLinkId, setParentPasswordResetSendingLinkId] = useState('')
  const [parentPasswordResetError, setParentPasswordResetError] = useState('')
  const canUseParentEmail = canUseUiFeature(user, CAPABILITIES.parentEmails)
  const mediaRecorderRef = useRef(null)
  const recordingChunksRef = useRef([])
  const recordingStartedAtRef = useRef(0)
  const [emailConfirmTarget, setEmailConfirmTarget] = useState(null)
  const [isPdfAttachmentApproved, setIsPdfAttachmentApproved] = useState(false)
  const [isAssessmentFieldsApproved, setIsAssessmentFieldsApproved] = useState(true)
  const [emailSendMode, setEmailSendMode] = useState('now')
  const [scheduledEmailDateTime, setScheduledEmailDateTime] = useState('')
  const [reassignConfirmTarget, setReassignConfirmTarget] = useState(null)
  const [isMergeConfirmOpen, setIsMergeConfirmOpen] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const userScopeKey = user ? `${user.id}:${user.clubId || 'platform'}:${user.role}:${user.roleRank}` : ''
  const parentInviteScope = JSON.stringify([userScopeKey, activeTeamScope, routePlayerId, routePlayerName, scopedRouteTeamId])
  if (parentInviteScopeRef.current?.key !== parentInviteScope) parentInviteScopeRef.current = { key: parentInviteScope }
  useEffect(() => {
    const scope = parentInviteScopeRef.current || { key: parentInviteScope }
    parentInviteScopeRef.current = scope
    return () => { if (parentInviteScopeRef.current === scope) parentInviteScopeRef.current = null }
  }, [parentInviteScope])

  useEffect(() => {
    setSelectedExportLabels(
      getSavedEvaluationExportLabels({
        clubId: user?.clubId,
        playerName: routePlayerName,
      }),
    )
  }, [routePlayerName, user?.clubId])

  useEffect(() => {
    let isMounted = true
    const cachedValue = readViewCache(cacheKey)

    const loadEvaluations = async () => {
      setErrorMessage('')

      try {
        const [evaluationsResult, playersResult, allPlayersResult] = await Promise.allSettled([
          withRequestTimeout(
            () =>
              getEvaluations({
                user,
                playerName: routePlayerName,
              }),
            'Could not load player history. No data entered yet, or the request took too long.',
          ),
          isSavedPlayerProfileRoute && !shouldLoadSavedPlayerById
            ? Promise.resolve([])
            : withRequestTimeout(
                () =>
                  getPlayers({
                    user,
                    section: shouldLoadSavedPlayerById ? expectedProfileSection : undefined,
                    playerId: shouldLoadSavedPlayerById ? routePlayerId : undefined,
                    playerName: isSavedPlayerProfileRoute ? undefined : routePlayerName,
                    teamId: shouldLoadSavedPlayerById ? scopedRouteTeamId : undefined,
                  }),
                'Could not load player details.',
              ),
          withRequestTimeout(() => getPlayers({ user }), 'Could not load player reassignment options.'),
        ])

        if (!isMounted) {
          return
        }

        const nextEvaluations = evaluationsResult.status === 'fulfilled' ? evaluationsResult.value : []
        const nextPlayers = playersResult.status === 'fulfilled' ? playersResult.value : []
        const nextAllPlayers = allPlayersResult.status === 'fulfilled' ? allPlayersResult.value : cachedValue?.allPlayers || []
        const nextPrimaryPlayer = nextPlayers[0]
        const [notesResult, activityResult] = nextPrimaryPlayer?.id
          ? await Promise.allSettled([
              withRequestTimeout(
                () => getPlayerStaffNotes({ user, playerId: nextPrimaryPlayer.id }),
                'Could not load Coach notes.',
              ),
              withRequestTimeout(
                () => getPlayerCommunicationLogs({ user, playerId: nextPrimaryPlayer.id }),
                'Could not load player activity.',
              ),
            ])
          : [{ status: 'fulfilled', value: [] }, { status: 'fulfilled', value: [] }]

        if (evaluationsResult.status === 'rejected') {
          console.error(evaluationsResult.reason)
        }

        if (playersResult.status === 'rejected') {
          console.error(playersResult.reason)
        }

        if (allPlayersResult.status === 'rejected') {
          console.error(allPlayersResult.reason)
        }

        setEvaluations(nextEvaluations)
        setPlayers(nextPlayers)
        setAllPlayers(nextAllPlayers)
        setStaffNotes(notesResult.status === 'fulfilled' ? notesResult.value : [])
        setActivityLogs(activityResult.status === 'fulfilled' ? activityResult.value : [])
        setPlayerDrafts(Object.fromEntries(nextPlayers.map((player) => [player.id, createPlayerDraft(player)])))
        writeViewCache(cacheKey, {
          evaluations: nextEvaluations,
          players: nextPlayers,
          allPlayers: nextAllPlayers,
          staffNotes: notesResult.status === 'fulfilled' ? notesResult.value : [],
          activityLogs: activityResult.status === 'fulfilled' ? activityResult.value : [],
        })
      } catch (error) {
        console.error(error)

        if (isMounted) {
          if (!cachedValue?.evaluations) {
            setEvaluations([])
          }
          if (!cachedValue?.players) {
            setPlayers([])
          }
          if (!cachedValue?.allPlayers) {
            setAllPlayers([])
          }
          setErrorMessage('Could not load player history.')
        }
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    if (user) {
      void loadEvaluations()
    }

    return () => {
      isMounted = false
    }
  }, [cacheKey, expectedProfileSection, isSavedPlayerProfileRoute, routePlayerId, routePlayerName, scopedRouteTeamId, shouldLoadSavedPlayerById, user, userScopeKey])

  useEffect(() => {
    let isMounted = true

    const loadFields = async () => {
      if (!user) {
        setDynamicFields([])
        return
      }

      try {
        const { fields } = await withRequestTimeout(
          () => getFormFields({ user }),
          'Could not load form fields for progression chart settings.',
        )

        if (!isMounted) {
          return
        }

        setDynamicFields(fields)
        writeViewCache(fieldsCacheKey, {
          dynamicFields: fields,
        })
      } catch (error) {
        console.error(error)

        if (isMounted && !hasCachedFieldConfig) {
          setDynamicFields(getDefaultFormFields())
        }
      }
    }

    void loadFields()

    return () => {
      isMounted = false
    }
  }, [fieldsCacheKey, hasCachedFieldConfig, user, userScopeKey])

  const loadEmailTemplates = useCallback(async () => {
    if (!user?.clubId || !canUseParentEmail) {
      setEmailTemplates([])
      return
    }

    try {
      const nextTemplates = mergeEmailTemplatesWithDefaults(
        await getParentEmailTemplates({ user, audience: 'all' }),
        'all',
      )
      setEmailTemplates(nextTemplates)
    } catch (error) {
      console.error(error)
      setEmailTemplates(mergeEmailTemplatesWithDefaults([], 'all'))
    }
  }, [canUseParentEmail, user])

  useEffect(() => {
    let isMounted = true

    const loadMountedEmailTemplates = async () => {
      if (!isMounted) {
        return
      }

      await loadEmailTemplates()
    }

    void loadMountedEmailTemplates()

    return () => {
      isMounted = false
    }
  }, [loadEmailTemplates, userScopeKey])

  const scoredEvaluations = useMemo(
    () => evaluations.filter((evaluation) => evaluation.averageScore !== null),
    [evaluations],
  )
  const paginatedEvaluations = useMemo(
    () => getPaginatedItems(evaluations, evaluationPage, PROFILE_EVALUATION_PAGE_SIZE),
    [evaluationPage, evaluations],
  )
  const ratingTrend = useMemo(() => buildRatingTrend(evaluations), [evaluations])
  const fieldMovement = useMemo(() => buildFieldMovement(evaluations, dynamicFields), [dynamicFields, evaluations])
  const progressionData = useMemo(
    () => buildPlayerProgressionData({ evaluations, staffNotes, fields: dynamicFields }),
    [dynamicFields, evaluations, staffNotes],
  )
  const eliteDevelopmentData = useMemo(
    () => buildEliteDevelopmentData(evaluations),
    [evaluations],
  )
  const ratingTrendMax = ratingTrend.some((evaluation) => Number(evaluation.averageScore) > 5) ? 10 : 5
  const overallAverage =
    scoredEvaluations.length > 0
      ? scoredEvaluations.reduce((sum, evaluation) => sum + evaluation.averageScore, 0) / scoredEvaluations.length
      : null

  const isTeamScopeMissing = useMemo(
    () =>
      requiresSavedPlayerTeamScope({
        players,
        profileSource,
        routePlayerId: shouldLoadSavedPlayerById ? routePlayerId : '',
        routeTeamId,
        user,
      }),
    [players, profileSource, routePlayerId, routeTeamId, shouldLoadSavedPlayerById, user],
  )
  const profilePlayers = useMemo(
    () =>
      getScopedProfilePlayers(players, {
        profileSource,
        routePlayerId: shouldLoadSavedPlayerById ? routePlayerId : '',
        routeTeamId,
        user,
      }),
    [players, profileSource, routePlayerId, routeTeamId, shouldLoadSavedPlayerById, user],
  )
  const isScopeMismatch = shouldLoadSavedPlayerById && !isLoading && !isTeamScopeMissing && Boolean(scopedRouteTeamId) && profilePlayers.length === 0
  const playerDetailsEmptyState = useMemo(
    () =>
      getPlayerDetailsEmptyState({
        profileSource,
        routePlayerId,
        isScopeMismatch,
        isTeamScopeMissing,
      }),
    [isScopeMismatch, isTeamScopeMissing, profileSource, routePlayerId],
  )
  const playerProfileResolutionDiagnostics = useMemo(
    () =>
      getPlayerProfileResolutionDiagnostics({
        isLoading,
        players,
        profilePlayers,
        profileSource,
        routePlayerId,
        routePlayerName,
        routeTeamId,
        user,
        shouldLoadSavedPlayerById,
      }),
    [isLoading, players, profilePlayers, profileSource, routePlayerId, routePlayerName, routeTeamId, shouldLoadSavedPlayerById, user],
  )
  const isLoadingPlayerDetails = playerProfileResolutionDiagnostics.missingStateBranch === 'saved-player-id-loading'
  const canUseSavedPlayerActions = useMemo(
    () => canUseProfilePlayerActions({ players, profilePlayers, routePlayerId: shouldLoadSavedPlayerById ? routePlayerId : '' }),
    [players, profilePlayers, routePlayerId, shouldLoadSavedPlayerById],
  )
  useEffect(() => {
    let isMounted = true
    const eligiblePlayers = profilePlayers.filter(isParentPortalInviteEligiblePlayer)

    const loadParentPortalLinks = async () => {
      if (eligiblePlayers.length === 0) {
        setParentPortalLinksByPlayerId({})
        return
      }

      const results = await Promise.allSettled(
        eligiblePlayers.map(async (player) => [
          player.id,
          await getParentLinksForPlayer({
            clubId: player.clubId || user?.clubId,
            playerId: player.id,
            teamId: player.teamId,
          }),
        ]),
      )

      if (!isMounted) {
        return
      }

      setParentPortalLinksByPlayerId(
        Object.fromEntries(
          results
            .filter((result) => result.status === 'fulfilled')
            .map((result) => result.value),
        ),
      )

      results
        .filter((result) => result.status === 'rejected')
        .forEach((result) => console.error(result.reason))
    }

    void loadParentPortalLinks()

    return () => {
      isMounted = false
    }
  }, [profilePlayers, user?.clubId, userScopeKey])

  useEffect(() => {
    let current = true
    const adults = profilePlayers.filter(player => ['self', 'both'].includes(player.contactType))
    setAdultLinkStatuses(Object.fromEntries(adults.map(player => [player.id, 'loading'])))
    void Promise.all(adults.map(async player => {
      try { return [player.id, (await getAdultPlayerLinkStatus(player.id)).state] }
      catch { return [player.id, 'unavailable'] }
    })).then(entries => { if (current) setAdultLinkStatuses(Object.fromEntries(entries)) })
    return () => { current = false }
  }, [profilePlayers, userScopeKey, adultStatusRefresh])

  const lastSection = profilePlayers[0]?.section || evaluations[0]?.section || 'Trial'
  const lastTeam = profilePlayers[0]?.team || evaluations[0]?.team || ''
  const primaryPlayer = profilePlayers[0]
  const adultInvitePlayer = adultInviteTarget?.scope === userScopeKey
    ? profilePlayers.find(player => player.id === adultInviteTarget.playerId)
    : null
  useEffect(() => { setAdultInviteTarget(null) }, [userScopeKey])
  const {
    profileContactType,
    profileParentContacts,
    profileParentEmail,
    profileParentName,
  } = useMemo(
    () => getProfileContactDetails({ primaryPlayer, evaluations }),
    [evaluations, primaryPlayer],
  )
  const reassignPlayerOptions = useMemo(
    () => getReassignPlayerOptions(allPlayers, routePlayerName),
    [allPlayers, routePlayerName],
  )
  const canMergeEvaluations = Boolean(user?.clubId) && Number(user?.roleRank ?? 0) >= 50 && evaluations.length > 1
  const canDeleteEvaluations = Boolean(user?.id) && (user.role === 'super_admin' || Number(user?.roleRank ?? 0) >= 50)
  const mergeSelectedEvaluations = useMemo(
    () => evaluations.filter((evaluation) => mergeSelectedIds.includes(evaluation.id)),
    [evaluations, mergeSelectedIds],
  )
  const mergeFieldLabels = useMemo(
    () => getMergeFieldLabels(mergeSelectedEvaluations),
    [mergeSelectedEvaluations],
  )
  const mergeCoreSource = mergeSelectedEvaluations.find((evaluation) => evaluation.id === mergeCoreSourceId) ?? mergeSelectedEvaluations[0]
  const getMergeSourceById = (sourceId) =>
    mergeSelectedEvaluations.find((evaluation) => evaluation.id === sourceId) ?? mergeCoreSource ?? mergeSelectedEvaluations[0]
  const getMergeDetailSource = (fieldName) => getMergeSourceById(mergeDetailSources[fieldName] || mergeCoreSource?.id)
  const mergeDetailFields = useMemo(
    () => buildMergeDetailFields(routePlayerName),
    [routePlayerName],
  )
  const mergePreviewResponses = useMemo(
    () => buildMergePreviewResponses({
      mergeCoreSource,
      mergeFieldLabels,
      mergeFieldSources,
      mergeSelectedEvaluations,
    }),
    [mergeCoreSource, mergeFieldLabels, mergeFieldSources, mergeSelectedEvaluations],
  )
  const mergePreviewAverage = useMemo(
    () => calculateMergedAverage(mergePreviewResponses),
    [mergePreviewResponses],
  )

  const activeEmailTemplates = emailTemplates.filter((template) => template.isEnabled !== false)
  const getEvaluationContactType = (evaluation) => normalizePlayerContactType(evaluation.contactType || profileContactType)
  const getEmailPreviewAudience = (evaluation) =>
    getEvaluationContactType(evaluation) === PLAYER_CONTACT_TYPES.self ? EMAIL_TEMPLATE_AUDIENCES.player : EMAIL_TEMPLATE_AUDIENCES.parent
  const getAvailableEmailTemplates = (evaluation, audience = getEmailPreviewAudience(evaluation)) =>
    activeEmailTemplates.filter((template) => {
      if (normalizeEmailTemplateAudience(template.audience) !== audience) {
        return false
      }

      const sectionAvailability = Array.isArray(template.sectionAvailability)
        ? template.sectionAvailability
        : EVALUATION_SECTIONS

      return template.key === ASSESSMENT_EMAIL_TEMPLATE.key || sectionAvailability.includes(evaluation.section || lastSection)
    })
  const getDirectEmailTemplateOptions = (player) => {
    const contactType = normalizePlayerContactType(player?.contactType || profileContactType)
    const audiences = getContactTemplateAudiences(contactType)

    return activeEmailTemplates
      .filter((template) => {
        if (!audiences.includes(normalizeEmailTemplateAudience(template.audience))) {
          return false
        }

        const sectionAvailability = Array.isArray(template.sectionAvailability)
          ? template.sectionAvailability
          : [DIRECT_EMAIL_TEMPLATE_SECTION]

        return sectionAvailability.includes(DIRECT_EMAIL_TEMPLATE_SECTION)
      })
      .map((template) => ({
        ...template,
        optionKey: `${normalizeEmailTemplateAudience(template.audience)}:${template.key}`,
      }))
  }
  const getSelectedDirectEmailTemplateOption = (player) => {
    const options = getDirectEmailTemplateOptions(player)
    const selectedKey = selectedEmailTemplates[`direct:${player.id}`] || options[0]?.optionKey || ''

    return options.find((template) => template.optionKey === selectedKey) ?? options[0] ?? null
  }
  const getSelectedEmailTemplate = (evaluation, audience = getEmailPreviewAudience(evaluation)) => {
    const availableTemplates = getAvailableEmailTemplates(evaluation, audience)
    const selectedKey = selectedEmailTemplates[evaluation.id] || getEmailTemplateKey(evaluation.decision)
    return availableTemplates.find((template) => template.key === selectedKey) ?? availableTemplates[0] ?? null
  }
  const getSelectedEmailTemplateKey = (evaluation) => getSelectedEmailTemplate(evaluation)?.key || ''
  const getSelectedInviteDate = (evaluation) => selectedInviteDates[evaluation.id] || ''
  const getEvaluationParentContacts = (evaluation) => {
    const contacts = normalizeParentContacts(evaluation.parentContacts?.length ? evaluation.parentContacts : profileParentContacts, {
      parentName: evaluation.parentName || profileParentName,
      parentEmail: evaluation.parentEmail || profileParentEmail,
      contactType: getEvaluationContactType(evaluation),
    })
    const parentLinks = parentPortalLinksByPlayerId[evaluation.playerId || primaryPlayer?.id] || []

    return attachActiveParentLinkIdsToContacts(contacts, parentLinks)
  }
  const getSelectedEvaluationParentContacts = (evaluation) => {
    const contacts = getEvaluationParentContacts(evaluation)
    const selectedIndexes = selectedParentContacts[evaluation.id] ?? contacts.map((_, index) => index)
    const nextContacts = contacts.filter((_, index) => selectedIndexes.includes(index))

    return nextContacts.length > 0 ? nextContacts : contacts.slice(0, 1)
  }

  const getExportResponseItems = (evaluation) =>
    Object.entries(evaluation.formResponses ?? {})
      .filter(([, value]) => isExportableResponseValue(value))
      .map(([label, value]) => ({
        label,
        value,
      }))

  const getSelectedExportResponseItems = (evaluation) =>
    getSelectedEvaluationResponses(getExportResponseItems(evaluation), selectedExportLabels)

  const getSelectedEmailSections = (evaluation) =>
    getEmailSectionState(
      selectedEmailSections[evaluation.id] || EMAIL_SECTION_DEFAULTS,
      progressionData,
    )

  const getLatestEvaluationWithResponses = (player) => {
    const playerId = String(player?.id ?? '').trim()
    const playerName = String(player?.playerName || routePlayerName || '').trim().toLowerCase()

    return evaluations.find((evaluation) => {
      const evaluationPlayerId = String(evaluation.playerId ?? '').trim()
      const evaluationPlayerName = String(evaluation.playerName || routePlayerName || '').trim().toLowerCase()
      const matchesPlayer = playerId
        ? evaluationPlayerId === playerId || evaluationPlayerName === playerName
        : evaluationPlayerName === playerName

      return matchesPlayer && getSelectedExportResponseItems(evaluation).length > 0
    }) ?? evaluations.find((evaluation) => getSelectedExportResponseItems(evaluation).length > 0) ?? null
  }

  const buildParentEmailPayload = (evaluation) => {
    return buildPlayerProfileParentEmailPayload({
      evaluation,
      getContactTemplateAudiences,
      getEmailTemplateKey,
      getEvaluationContactType,
      getSelectedEmailTemplate,
      getSelectedEvaluationParentContacts,
      getSelectedExportResponseItems,
      getSelectedInviteDate,
      progressionData,
      profileParentName,
      routePlayerName,
      selectedEmailSections: getSelectedEmailSections(evaluation).sections,
      selectedEmailTemplates,
      user,
    })
  }

  const buildDirectEmailPayload = (player) => {
    const selectedTemplate = getSelectedDirectEmailTemplateOption(player)
    const contacts = normalizeParentContacts(player.parentContacts, {
      parentName: player.parentName,
      parentEmail: player.parentEmail,
      contactType: normalizePlayerContactType(player.contactType || profileContactType),
    })
    const sourceEvaluation = getLatestEvaluationWithResponses(player)

    return buildPlayerDirectEmailPayload({
      audience: normalizeEmailTemplateAudience(selectedTemplate?.audience),
      contacts,
      inviteDate: selectedDirectInviteDates[player.id] || '',
      player,
      progressionData,
      responses: sourceEvaluation ? getSelectedExportResponseItems(sourceEvaluation) : [],
      routePlayerName,
      selectedEmailSections: sourceEvaluation ? getSelectedEmailSections(sourceEvaluation).sections : EMAIL_SECTION_DEFAULTS,
      selectedTemplate,
      sourceEvaluation,
      user,
    })
  }

  const handleToggleExportField = (label, responseItems) => {
    const allLabels = responseItems.map((item) => item.label)
    const currentLabels = Array.isArray(selectedExportLabels) ? selectedExportLabels : allLabels
    const nextLabels = currentLabels.includes(label)
      ? currentLabels.filter((item) => item !== label)
      : [...currentLabels, label]

    setSelectedExportLabels(nextLabels)
    saveEvaluationExportLabels({
      clubId: user?.clubId,
      playerName: routePlayerName,
      labels: nextLabels,
    })
  }

  const handleReorderExportField = (sourceLabel, targetLabel, responseItems) => {
    const nextLabels = reorderEvaluationExportLabels({
      sourceLabel,
      targetLabel,
      responseItems,
      selectedLabels: selectedExportLabels,
    })

    setSelectedExportLabels(nextLabels)
    saveEvaluationExportLabels({
      clubId: user?.clubId,
      playerName: routePlayerName,
      labels: nextLabels,
    })
  }

  const handleSetAllExportFields = (responseItems) => {
    const nextLabels = responseItems.map((item) => item.label)

    setSelectedExportLabels(nextLabels)
    saveEvaluationExportLabels({
      clubId: user?.clubId,
      playerName: routePlayerName,
      labels: nextLabels,
    })
  }

  const handleClearExportFields = () => {
    setSelectedExportLabels([])
    saveEvaluationExportLabels({
      clubId: user?.clubId,
      playerName: routePlayerName,
      labels: [],
    })
  }

  const handlePlayerDraftChange = (playerId, fieldName, value) => {
    setErrorMessage('')
    setPlayerDrafts((current) => updatePlayerDraftValue(current, playerId, fieldName, value))
  }

  const handleSendParentEmail = (evaluation) => {
    if (emailSendingId) {
      return
    }

    setErrorMessage('')

    try {
      if (!canUseParentEmail) {
        setErrorMessage(createUiFeatureUnavailableMessage(user, CAPABILITIES.parentEmails))
        return
      }

      const emailDetails = buildParentEmailPayload(evaluation)

      if (!emailDetails.recipientEmails) {
        setErrorMessage('Add an email contact before sending.')
        return
      }

      const emailAttemptId =
        globalThis.crypto?.randomUUID?.() ||
        `${Date.now()}-${Math.random().toString(16).slice(2)}`
      const retrySafeEmailDetails = {
        ...emailDetails,
        payloads: emailDetails.payloads.map((item, index) => ({
          ...item,
          payload: {
            ...item.payload,
            idempotencyKey: `direct-parent-email:${emailAttemptId}:${index}`,
          },
        })),
      }

      setIsPdfAttachmentApproved(false)
      setIsAssessmentFieldsApproved(emailDetails.responses.length > 0)
      setEmailSendMode('now')
      setScheduledEmailDateTime('')
      setEmailConfirmTarget(retrySafeEmailDetails)
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'Could not prepare the parent email.')
    }
  }

  const handleSendTestEmail = async (evaluation) => {
    if (emailSendingId) {
      return
    }

    setErrorMessage('')

    try {
      if (!canUseParentEmail) {
        setErrorMessage(createUiFeatureUnavailableMessage(user, CAPABILITIES.parentEmails))
        return
      }

      if (!user?.email) {
        setErrorMessage('Your account email is not available, so the test email cannot be sent.')
        return
      }

      const responses = getSelectedExportResponseItems(evaluation)
      const emailSections = buildProgressionEmailSections({
        progressionData,
        sections: getSelectedEmailSections(evaluation).sections,
      })
      const recipientName = user.displayName || user.username || user.name || user.email
      const teamName = user.emailTeamName || evaluation.team
      const clubName = user.emailClubName || user.clubName

      setEmailSendingId(`test:${evaluation.id}`)
      await sendParentEmail({
        clubId: user.clubId,
        userId: user.id,
        parentEmail: user.email,
        parentName: recipientName,
        senderEmail: user.email,
        displayName: recipientName,
        team: teamName,
        club: clubName,
        section: evaluation.section,
        session: evaluation.session,
        planKey: user.planKey,
        logoUrl: user.clubLogoUrl || null,
        replyToEmail: user.replyToEmail || user.clubContactEmail,
        clubContactEmail: user.clubContactEmail,
        playerName: routePlayerName,
        responses,
        emailSections,
        subject: `Test development record copy for ${routePlayerName}`,
        emailBody: `This is a test copy of the saved development record for ${routePlayerName}. It was sent only to your signed-in account.`,
        evaluationId: evaluation.id,
        playerId: evaluation.playerId || primaryPlayer?.id || '',
        outputContext: DEVELOPMENT_INTERNAL_TEST_OUTPUT_CONTEXT,
      })

      showToast({ title: 'Test email sent', message: `Sent to ${user.email}.` })

      const playerId = evaluation.playerId || primaryPlayer?.id
      await createCommunicationLog({
        user,
        playerId,
        evaluationId: evaluation.id,
        channel: 'email',
        action: 'test_email_sent',
        recipientEmail: user.email,
      })

      if (playerId) {
        const nextActivity = await getPlayerCommunicationLogs({ user, playerId })
        setActivityLogs(nextActivity)
      }
    } catch (error) {
      console.error(error)
      showToast({
        title: 'Test email not sent',
        message: error.message || 'The test email could not be sent right now. Try again in a moment.',
        tone: 'error',
      })
    } finally {
      setEmailSendingId('')
    }
  }

  const handleSendDirectEmail = (player) => {
    if (emailSendingId) {
      return
    }

    setErrorMessage('')

    try {
      if (!canUseParentEmail) {
        setErrorMessage(createUiFeatureUnavailableMessage(user, CAPABILITIES.parentEmails))
        return
      }

      const emailDetails = buildDirectEmailPayload(player)

      if (!emailDetails.recipientEmails) {
        setErrorMessage('Add an email contact before sending.')
        return
      }

      setIsPdfAttachmentApproved(false)
      setIsAssessmentFieldsApproved(emailDetails.responses.length > 0)
      setEmailSendMode('now')
      setScheduledEmailDateTime('')
      setEmailConfirmTarget(emailDetails)
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'Could not prepare this email.')
    }
  }

  const confirmSendParentEmail = async () => {
    if (!emailConfirmTarget?.evaluation || emailSendingId) {
      return
    }

    const { evaluation, payloads, recipientEmails } = emailConfirmTarget
    setEmailSendingId(evaluation.id)
    setErrorMessage('')

    try {
      const attachPdf = Boolean(evaluation.isDirectEmail && isPdfAttachmentApproved)
      const attachAssessmentFields = isAssessmentFieldsApproved && emailConfirmTarget.responses.length > 0
      const isScheduledSend = emailSendMode === 'scheduled'

      if (isScheduledSend && (!scheduledEmailDateTime || Number.isNaN(new Date(scheduledEmailDateTime).getTime()))) {
        throw new Error('Choose a valid scheduled send date and time.')
      }

      const scheduledAt = isScheduledSend ? new Date(scheduledEmailDateTime).toISOString() : ''
      const selectedParentLinkIds = [
        ...new Set(
          payloads.flatMap((item) => item.payload?.selectedParentLinkIds || []),
        ),
      ]
      const submissionOperationId = evaluation.isDirectEmail ? '' : evaluation.id

      if (!evaluation.isDirectEmail) {
        await confirmDevelopmentSubmission({
          operationId: submissionOperationId,
          evaluationId: evaluation.id,
          clubId: user?.clubId,
          teamId: user?.activeTeamId || evaluation.teamId || '',
          playerId: evaluation.playerId || primaryPlayer?.id || '',
          outputContext: payloads[0]?.payload?.outputContext || '',
          sendMode: isScheduledSend ? 'scheduled' : 'now',
          scheduledAt,
          attachPdf: false,
          includeAttendance: payloads.some((item) =>
            (item.payload?.emailSections || []).some((section) => section.key === 'attendanceSummary'),
          ),
          selectedParentLinkIds,
          selectedResponseCount: attachAssessmentFields ? emailConfirmTarget.responses.length : 0,
          reminderDate: '',
        })
      }

      const emailResults = await Promise.all(payloads.map((item) => sendParentEmail({
        ...item.payload,
        responses: attachAssessmentFields ? item.payload.responses : [],
        attachPdf,
        teamId: user?.activeTeamId || '',
        playerId: evaluation.playerId || primaryPlayer?.id || '',
        scheduledAt,
        submissionOperationId,
        includeAttendance: (item.payload?.emailSections || [])
          .some((section) => section.key === 'attendanceSummary'),
        communicationLog: {
          clubId: user?.clubId || '',
          playerId: evaluation.playerId || primaryPlayer?.id || null,
          evaluationId: evaluation.isDirectEmail ? null : evaluation.id,
          userId: user?.id || '',
          userName: user?.displayName || user?.username || user?.name || user?.email || '',
          userEmail: user?.email || '',
          recipientEmail: item.recipientEmails || recipientEmails,
          metadata: {
            subject: item.payload?.subject || '',
            body: item.payload?.emailBody || '',
            templateName: emailConfirmTarget.templateName || '',
            team: item.payload?.team || '',
            club: item.payload?.club || '',
            playerName: routePlayerName,
            hasAttachment: attachPdf,
            hasAssessmentFields: attachAssessmentFields,
            emailSections: item.payload?.emailSections || [],
            scheduledAt,
            assessmentFields: attachAssessmentFields ? emailConfirmTarget.responses || [] : [],
            submissionOperationId,
          },
        },
      })))
      showToast({ title: isScheduledSend ? 'Email scheduled' : 'Email sent successfully' })

      const playerId = evaluation.playerId || primaryPlayer?.id
      const clientLogItems = payloads.filter((_, index) =>
        !emailResults[index]?.communicationLogId &&
        emailResults[index]?.duplicate !== true,
      )
      const communicationLog = clientLogItems.length > 0
        ? await createCommunicationLog({
            user,
            playerId,
            evaluationId: evaluation.isDirectEmail ? null : evaluation.id,
            channel: 'email',
            action: isScheduledSend ? 'parent_email_scheduled' : 'parent_email_sent',
            recipientEmail: clientLogItems.map((item) => item.recipientEmails).filter(Boolean).join(','),
            metadata: {
              subject: clientLogItems[0]?.payload?.subject || '',
              body: clientLogItems[0]?.payload?.emailBody || '',
              templateName: emailConfirmTarget.templateName || '',
              team: clientLogItems[0]?.payload?.team || '',
              club: clientLogItems[0]?.payload?.club || '',
              playerName: routePlayerName,
              hasAttachment: attachPdf,
              hasAssessmentFields: attachAssessmentFields,
              emailSections: clientLogItems[0]?.payload?.emailSections || [],
              scheduledAt,
              assessmentFields: attachAssessmentFields ? emailConfirmTarget.responses || [] : [],
              submissionOperationId,
            },
          })
        : null

      if (!isScheduledSend) {
        const communicationLogIds = [
          communicationLog?.id,
          ...emailResults
            .filter((result) => result?.communicationLogDuplicate !== true)
            .map((result) => result?.communicationLogId),
        ].filter(Boolean)

        await Promise.all(communicationLogIds.map((id) =>
          sendParentMobilePushNotification({
            id,
            type: 'parent_message',
          }),
        ))
      }

      if (playerId) {
        const nextActivity = await getPlayerCommunicationLogs({ user, playerId })
        setActivityLogs(nextActivity)
      }

      if (!evaluation.isDirectEmail && emailConfirmTarget.templateKey === 'decline' && canDeletePlayer(user) && canUseSavedPlayerActions) {
        setNoPlaceArchiveTarget({
          playerName: routePlayerName,
          playerCount: profilePlayers.length,
          evaluationCount: evaluations.length,
        })
      }
    } catch (error) {
      console.error(error)
      showToast({
        title: 'Email not sent',
        message: error.message || 'This email could not be sent right now. Try again in a moment.',
        tone: 'error',
      })
    } finally {
      setEmailSendingId('')
      setEmailConfirmTarget(null)
      setIsPdfAttachmentApproved(false)
      setIsAssessmentFieldsApproved(true)
      setEmailSendMode('now')
      setScheduledEmailDateTime('')
    }
  }

  const handleToggleEmailSection = (evaluationId, sectionKey) => {
    setSelectedEmailSections((current) => {
      const currentSections = current[evaluationId] || EMAIL_SECTION_DEFAULTS
      return {
        ...current,
        [evaluationId]: {
          ...currentSections,
          [sectionKey]: !currentSections[sectionKey],
        },
      }
    })
  }

  const handleSaveStaffNote = async () => {
    if (!primaryPlayer?.id) {
      setErrorMessage('Player details are not available yet.')
      return
    }

    setIsSavingNote(true)
    setErrorMessage('')

    try {
      const nextNote = await createPlayerStaffNote({
        user,
        playerId: primaryPlayer.id,
        note: noteDraft,
      })
      const nextActivity = await getPlayerCommunicationLogs({ user, playerId: primaryPlayer.id })
      setStaffNotes((current) => [nextNote, ...current])
      setActivityLogs(nextActivity)
      setNoteDraft('')
      showToast({ title: 'Note saved', message: 'The Coach note has been saved.' })
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'Could not save Coach note.')
    } finally {
      setIsSavingNote(false)
    }
  }

  const handleStartProfileVoiceNote = async () => {
    if (!primaryPlayer?.id) {
      setErrorMessage('Player details are not available yet.')
      return
    }

    if (!globalThis.MediaRecorder || !navigator.mediaDevices?.getUserMedia) {
      setErrorMessage('Voice recording is not supported in this browser.')
      showToast({ title: 'Voice note not started', message: 'Voice recording is not supported in this browser.', tone: 'error' })
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new globalThis.MediaRecorder(stream, getRecorderOptions())
      recordingChunksRef.current = []
      recordingStartedAtRef.current = Date.now()
      setIsRecordingVoiceNote(true)
      setErrorMessage('')

      recorder.ondataavailable = (event) => {
        if (event.data?.size > 0) {
          recordingChunksRef.current.push(event.data)
        }
      }

      recorder.onstop = async () => {
        const chunks = recordingChunksRef.current
        const durationSeconds = Math.max(1, Math.round((Date.now() - recordingStartedAtRef.current) / 1000))
        stream.getTracks().forEach((track) => track.stop())
        mediaRecorderRef.current = null
        recordingChunksRef.current = []

        if (chunks.length === 0) {
          setIsRecordingVoiceNote(false)
          setErrorMessage('No audio was captured. Try recording again.')
          return
        }

        const audioBlob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
        setIsSavingVoiceNote(true)

        try {
          const nextNote = await createPlayerStaffNote({
            user,
            playerId: primaryPlayer.id,
            note: noteDraft.trim() || `Voice note for ${primaryPlayer.playerName || routePlayerName}`,
            audioBlob,
            audioDurationSeconds: durationSeconds,
          })
          const nextActivity = await getPlayerCommunicationLogs({ user, playerId: primaryPlayer.id })
          setStaffNotes((current) => [nextNote, ...current])
          setActivityLogs(nextActivity)
          setNoteDraft('')
          showToast({ title: 'Voice note saved', message: 'Saved to this player profile.' })
        } catch (error) {
          console.error(error)
          setErrorMessage(error.message || 'Could not save the voice note.')
          showToast({ title: 'Voice note not saved', message: error.message || 'Could not save the voice note.', tone: 'error' })
        } finally {
          setIsRecordingVoiceNote(false)
          setIsSavingVoiceNote(false)
        }
      }

      mediaRecorderRef.current = recorder
      recorder.start()
    } catch (error) {
      console.error(error)
      setIsRecordingVoiceNote(false)
      setErrorMessage('Microphone access was not allowed.')
      showToast({ title: 'Voice note not started', message: 'Microphone access was not allowed.', tone: 'error' })
    }
  }

  const handleStopProfileVoiceNote = () => {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop()
    }
  }

  const confirmDeleteStaffNote = async () => {
    if (!staffNoteDeleteTarget?.id) {
      return
    }

    setDeletingStaffNoteId(staffNoteDeleteTarget.id)
    setErrorMessage('')

    try {
      await deletePlayerStaffNote({ noteId: staffNoteDeleteTarget.id })
      setStaffNotes((currentNotes) => currentNotes.filter((note) => note.id !== staffNoteDeleteTarget.id))
      showToast({ title: 'Voice note deleted', message: 'The voice note has been removed.' })
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'Voice note could not be deleted.')
      showToast({ title: 'Voice note not deleted', message: error.message || 'Voice note could not be deleted.', tone: 'error' })
    } finally {
      setDeletingStaffNoteId('')
      setStaffNoteDeleteTarget(null)
    }
  }

  const handleStartEditingPlayer = (player) => {
    setErrorMessage('')
    setPlayerDrafts((current) => startEditingPlayerDraft(current, player))
    setEditingPlayerId(player.id)
  }

  const handleParentContactDraftChange = (playerId, index, fieldName, value) => {
    setErrorMessage('')
    setPlayerDrafts((current) => updateParentContactDraft(current, playerId, index, fieldName, value))
  }

  const handleAddParentContact = (playerId) => {
    setErrorMessage('')
    setPlayerDrafts((current) => addParentContactDraft(current, playerId))
  }

  const handleRemoveParentContact = (playerId, index) => {
    setErrorMessage('')
    setPlayerDrafts((current) => removeParentContactDraft(current, playerId, index))
  }

  const handleToggleEvaluationParentContact = (evaluationId, index, contacts) => {
    setSelectedParentContacts((current) => {
      const currentIndexes = current[evaluationId] ?? contacts.map((_, contactIndex) => contactIndex)
      return {
        ...current,
        [evaluationId]: getNextEvaluationParentContactIndexes({ contacts, currentIndexes, index }),
      }
    })
  }

  const handleReassignTargetChange = (evaluationId, playerId) => {
    setErrorMessage('')
    setSelectedReassignTargets((currentTargets) => ({
      ...currentTargets,
      [evaluationId]: playerId,
    }))
  }

  const handleReassignEvaluation = async (evaluation) => {
    const targetPlayerId = selectedReassignTargets[evaluation.id]
    const targetPlayer = reassignPlayerOptions.find((player) => player.id === targetPlayerId)

    if (!targetPlayer) {
      setErrorMessage('Choose the correct player before moving this report.')
      return
    }

    setReassignConfirmTarget({
      evaluation,
      targetPlayer,
    })
  }

  const confirmReassignEvaluation = async () => {
    if (!reassignConfirmTarget) {
      return
    }

    const { evaluation, targetPlayer } = reassignConfirmTarget
    setIsReassigningId(evaluation.id)
    setErrorMessage('')

    try {
      const targetParentContacts = normalizeParentContacts(targetPlayer.parentContacts, {
        parentName: targetPlayer.parentName,
        parentEmail: targetPlayer.parentEmail,
      })
      const updatedEvaluation = await updateEvaluation(
        evaluation.id,
        buildReassignedEvaluationPayload({ evaluation, targetPlayer, targetParentContacts, user }),
        user?.clubId,
      )
      const nextEvaluations = evaluations.filter((item) => item.id !== updatedEvaluation.id)

      setEvaluations(nextEvaluations)
      setSelectedReassignTargets((currentTargets) => {
        const nextTargets = { ...currentTargets }
        delete nextTargets[evaluation.id]
        return nextTargets
      })
      clearViewCaches()
      writeViewCache(cacheKey, buildPlayerProfileCachePayload({ evaluations: nextEvaluations, players, allPlayers }))
      showToast({ title: 'Development record moved', message: 'The report has been moved to the selected player.' })
    } catch (error) {
      console.error(error)
      setErrorMessage('Could not move this report to the selected player.')
    } finally {
      setIsReassigningId('')
      setReassignConfirmTarget(null)
    }
  }

  const handleToggleMergeEvaluation = (evaluationId, checked) => {
    setErrorMessage('')
    setMergeSelectedIds((currentIds) => {
      const nextIds = checked
        ? [...new Set([...currentIds, evaluationId])]
        : currentIds.filter((id) => id !== evaluationId)

      if (nextIds.length === 0) {
        setMergeCoreSourceId('')
        setMergeDetailSources({})
        setMergeFieldSources({})
        return []
      }

      setMergeCoreSourceId((currentSourceId) => (nextIds.includes(currentSourceId) ? currentSourceId : nextIds[0]))
      setMergeFieldSources((currentSources) =>
        keepOnlySelectedSourceIds(currentSources, nextIds),
      )
      setMergeDetailSources((currentSources) =>
        keepOnlySelectedSourceIds(currentSources, nextIds),
      )

      return nextIds
    })
  }

  const handleMergeFieldSourceChange = (label, sourceId) => {
    setErrorMessage('')
    setMergeFieldSources((currentSources) => ({
      ...currentSources,
      [label]: sourceId,
    }))
  }

  const handleMergeDetailSourceChange = (fieldName, sourceId) => {
    setErrorMessage('')
    setMergeDetailSources((currentSources) => ({
      ...currentSources,
      [fieldName]: sourceId,
    }))
  }

  const handleCreateMergedEvaluation = async () => {
    if (!canMergeEvaluations) {
      setErrorMessage('Only managers and above can merge development records.')
      return
    }

    if (mergeSelectedEvaluations.length < 2) {
      setErrorMessage('Select at least two development records to merge.')
      return
    }

    if (!mergeCoreSource) {
      setErrorMessage('Choose a source development record for the main details.')
      return
    }

    setIsMergeConfirmOpen(true)
  }

  const confirmCreateMergedEvaluation = async () => {
    setIsMergeConfirmOpen(false)

    setIsMergingEvaluations(true)
    setErrorMessage('')

    try {
      const mergedEvaluation = await createEvaluation(
        buildMergedEvaluationPayload({
          getMergeDetailSource,
          mergeCoreSource,
          mergePreviewAverage,
          mergePreviewResponses,
          mergeSelectedEvaluations,
          primaryPlayer,
          routePlayerName,
          user,
        }),
      )
      const nextEvaluations = [mergedEvaluation, ...evaluations]

      setEvaluations(nextEvaluations)
      setMergeSelectedIds([])
      setMergeCoreSourceId('')
      setMergeDetailSources({})
      setMergeFieldSources({})
      clearViewCaches()
      writeViewCache(cacheKey, buildPlayerProfileCachePayload({ evaluations: nextEvaluations, players, allPlayers }))
      showToast({ title: 'Merged development record saved', message: 'The selected records have been merged.' })
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'Could not create the merged development record.')
    } finally {
      setIsMergingEvaluations(false)
    }
  }

  const handleDeleteEvaluation = async (evaluation) => {
    if (!canDeleteEvaluations) {
      setErrorMessage('Only managers and above can delete old development records.')
      return
    }

    setEvaluationDeleteTarget(evaluation)
  }

  const confirmDeleteEvaluation = async (password) => {
    if (!evaluationDeleteTarget) {
      return
    }

    setIsDeletingEvaluationId(evaluationDeleteTarget.id)
    setErrorMessage('')

    try {
      await verifyCurrentUserPassword(user.email, password)
      await deleteEvaluation({ user, evaluationId: evaluationDeleteTarget.id })
      const nextEvaluations = evaluations.filter((item) => item.id !== evaluationDeleteTarget.id)

      setEvaluations(nextEvaluations)
      setMergeSelectedIds((currentIds) => removeEvaluationIdFromSelection(currentIds, evaluationDeleteTarget.id))
      setMergeCoreSourceId((currentSourceId) => getRemainingMergeCoreSourceId(currentSourceId, evaluationDeleteTarget.id))
      setMergeFieldSources((currentSources) =>
        clearEvaluationIdFromSourceMap(currentSources, evaluationDeleteTarget.id),
      )
      setMergeDetailSources((currentSources) =>
        clearEvaluationIdFromSourceMap(currentSources, evaluationDeleteTarget.id),
      )
      clearViewCaches()
      writeViewCache(cacheKey, buildPlayerProfileCachePayload({ evaluations: nextEvaluations, players, allPlayers }))
      showToast({ title: 'Development record deleted', message: 'The development record has been removed.' })
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'Could not delete this development record.')
    } finally {
      setIsDeletingEvaluationId('')
      setEvaluationDeleteTarget(null)
    }
  }

  const handleAddPlayerPosition = (playerId) => {
    const draft = playerDrafts[playerId]
    const nextPosition = String(draft?.positionDraft ?? '').trim()

    if (!nextPosition) {
      return
    }

    setErrorMessage('')
    setPlayerDrafts((current) => addPlayerPositionDraft(current, playerId, nextPosition))
  }

  const handleRemovePlayerPosition = (playerId, positionToRemove) => {
    setErrorMessage('')
    setPlayerDrafts((current) => removePlayerPositionDraft(current, playerId, positionToRemove))
  }

  const handleSavePlayer = async (playerId) => {
    const draft = playerDrafts[playerId]

    if (!draft || playerSaveLock.current) return
    playerSaveLock.current = true
    setIsSavingPlayer(true)
    setErrorMessage('')

    try {
      if (draft.contactType === 'self' && draft.dateOfBirth && !isAdultPlayerBirthDate(draft.dateOfBirth)) {
        throw new Error('Enter a date of birth confirming the player is 18 or over.')
      }
      const savedPlayer = await updatePlayer({
        user,
        playerId,
        player: { ...draft, parentContacts: getEditableParentContacts(draft) },
      })
      const nextPlayers = players.map((player) => (player.id === playerId ? savedPlayer : player))
      setPlayers(nextPlayers)
      setPlayerDrafts(Object.fromEntries(nextPlayers.map((player) => [player.id, createPlayerDraft(player)])))
      writeViewCache(cacheKey, {
        evaluations,
        players: nextPlayers,
      })
      const adultReady = Boolean(getAdultPlayerSetupEmail(savedPlayer)) && isAdultPlayerBirthDate(savedPlayer.dateOfBirth)
      const [parents, adult] = await Promise.allSettled([
        canUseUiFeature(user, CAPABILITIES.parentInvitations, { teamId: savedPlayer.teamId })
          ? sendParentPortalInvitesForPlayer(savedPlayer, { automatic: true }) : [],
        adultReady ? sendAdultPlayerSetupInvite(savedPlayer.id) : null,
      ])
      if (adultReady) setAdultStatusRefresh(value => value + 1)
      if (getPlayerParentInviteContacts(savedPlayer).length > 0) {
        await refreshParentPortalLinksForPlayer(playerId).catch(() => {})
      }
      const failure = [parents, adult].find(result => result.status === 'rejected')
      if (failure && savedPlayer.playerName === routePlayerName) {
        setErrorMessage(`Player saved. ${failure.reason?.message || 'An invitation could not be sent.'} Select Save to try again.`)
        return
      }
      setEditingPlayerId('')

      if (savedPlayer.playerName !== routePlayerName) {
        navigate(buildPlayerProfilePath(savedPlayer))
      }
      const message = failure ? 'An invitation could not be sent. Edit the player and save again to retry.'
        : adult.value?.state === 'sent' ? 'Player login invitation sent.'
        : adult.value?.state === 'delivery_unknown' ? 'A previous Player invitation exists, but delivery cannot be confirmed.'
        : parents.value.length ? 'Parent app invitation sent.'
          : ['self', 'both'].includes(savedPlayer.contactType) && !adultReady
            ? 'Player login requires one Player email and a date of birth confirming they are 18 or over.'
            : `${savedPlayer.playerName} details have been updated.`
      showToast({ title: 'Player saved', message, ...(failure ? { tone: 'error' } : {}) })
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'Could not save player details.')
    } finally {
      playerSaveLock.current = false
      setIsSavingPlayer(false)
    }
  }

  const handlePromotePlayer = (playerId) => {
    const targetPlayer = players.find((player) => String(player.id) === String(playerId))

    if (!targetPlayer) {
      setErrorMessage('Player details could not be found.')
      return
    }

    setPromoteConfirmTarget(targetPlayer)
    setSendParentPortalLinkOnPromote(getPlayerParentInviteContacts(targetPlayer).length > 0)
    setAddFutureEventsOnPromote(false)
    setSendEventInvitationsOnPromote(true)
  }

  const sendParentPortalInvitesForPlayer = async (player, { automatic = false } = {}) => {
    const contacts = getPlayerParentInviteContacts(player)

    if (contacts.length === 0) {
      return []
    }

    const invites = await createParentPortalInvites({
      user,
      player,
      contacts,
      automatic,
    })

    const results = await Promise.allSettled(invites.map(invite =>
      sendParentPortalInvite({ inviteLinkId: invite.id, senderEmail: user.email, automatic }),
    ))
    if (results.some(result => result.status === 'rejected')) throw new Error('A Parent app invitation could not be sent.')

    return invites.filter((_, index) => results[index].status === 'fulfilled' && !results[index].value.skipped)
  }

  const refreshParentPortalLinksForPlayer = async (playerId) => {
    if (!playerId) {
      return
    }

    const scopedPlayer = profilePlayers.find((player) => String(player.id) === String(playerId))
    const nextLinks = await getParentLinksForPlayer({
      clubId: scopedPlayer?.clubId || user?.clubId,
      playerId,
      teamId: scopedPlayer?.teamId,
    })
    setParentPortalLinksByPlayerId((current) => ({
      ...current,
      [playerId]: nextLinks,
    }))
  }

  const scopedParentInviteRetry = parentInviteRetryTarget?.scope === parentInviteScopeRef.current ? parentInviteRetryTarget : null

  const confirmRetryParentInvite = async () => {
    const target = scopedParentInviteRetry
    const player = target && profilePlayers.find((candidate) => candidate.id === target.playerId)
    if (!target || !player || !canUseSavedPlayerActions || !canUseUiFeature(user, CAPABILITIES.parentInvitations, { teamId: player.teamId })) {
      throw new Error('Choose an available Parent invitation for this player.')
    }
    if (parentInviteRetryLock.current) return
    const contact = getPlayerParentInviteContacts(player).find(candidate => candidate.email === target.email)
    if (!contact) throw new Error('That contact is no longer listed for this player.')

    parentInviteRetryLock.current = true
    setParentInviteSendingLinkId(target.linkId)
    try {
      const invites = await createParentPortalInvites({
        user, player, contacts: [contact], automatic: true, retryPendingLinkId: target.linkId,
      })
      if (parentInviteScopeRef.current !== target.scope) return
      if (invites.length !== 1 || invites[0].id !== target.linkId) {
        throw new Error('This invitation changed. Refresh the player details and check its current status.')
      }
      const result = await sendParentPortalInvite({
        inviteLinkId: target.linkId, senderEmail: user.email, automatic: true, retryActorId: user.id,
        retryPendingEmail: contact.email, retryPendingExpiresAt: invites[0].expiresAt,
      })
      if (parentInviteScopeRef.current !== target.scope) return
      if (!result.success || result.duplicate || result.skipped || !result.sentAt) {
        throw new Error('A new send was not confirmed. Check this invitation’s current status before retrying.')
      }
      setParentPortalLinksByPlayerId(current => ({
        ...current,
        [player.id]: (current[player.id] || []).map(link => link.id === target.linkId
          ? { ...invites[0], inviteSentAt: result.sentAt }
          : link),
      }))
      setParentInviteRetryTarget(null)
      showToast({ title: 'Parent invitation sent', message: 'The Parent has been sent a link for this player.' })
    } catch (error) {
      if (parentInviteScopeRef.current === target.scope) {
        await refreshParentPortalLinksForPlayer(player.id).catch(() => {})
        if (parentInviteScopeRef.current === target.scope) throw error
      }
    } finally {
      parentInviteRetryLock.current = false
      setParentInviteSendingLinkId('')
    }
  }

  const confirmRemoveParentPortalAccess = async () => {
    if (!parentPortalRevokeTarget?.id || !parentPortalRevokeTarget?.playerId) {
      throw new Error('Choose a Parent link before removing access.')
    }

    const revokeTarget = parentPortalRevokeTarget
    setParentPortalRevokingLinkId(revokeTarget.id)
    setParentPortalRevokeError('')
    setErrorMessage('')

    try {
      await revokeParentPortalLink({
        linkId: revokeTarget.id,
        playerId: revokeTarget.playerId,
      })
      setParentPortalLinksByPlayerId((current) => ({
        ...current,
        [revokeTarget.playerId]: (current[revokeTarget.playerId] || [])
          .filter((link) => String(link?.id) !== String(revokeTarget.id)),
      }))
      setAdultStatusRefresh(value => value + 1)
      setParentPortalRevokeTarget(null)
      showToast({
        title: 'Parent access removed',
        message: `${revokeTarget.email || 'Parent'} can no longer access ${revokeTarget.playerName || 'this player'} in the family portal.`,
      })

      try {
        await refreshParentPortalLinksForPlayer(revokeTarget.playerId)
      } catch (refreshError) {
        console.error(refreshError)
        showToast({
          title: 'Parent access removed',
          message: 'Access was removed, but the latest Parent link list could not be refreshed. Reload the player details to update the screen.',
        })
      }
    } catch (error) {
      console.error(error)
      const message = error.message || 'Parent access could not be removed.'
      setParentPortalRevokeError(message)
      setErrorMessage(message)
      throw error
    } finally {
      setParentPortalRevokingLinkId('')
    }
  }

  const confirmSendParentPasswordReset = async () => {
    if (!parentPasswordResetTarget?.id) {
      throw new Error('Choose an active Parent link before sending a password reset.')
    }

    const resetTarget = parentPasswordResetTarget
    setParentPasswordResetSendingLinkId(resetTarget.id)
    setParentPasswordResetError('')
    setErrorMessage('')

    try {
      await sendParentPasswordReset(resetTarget.id)
      setParentPasswordResetTarget(null)
      showToast({
        title: 'Password reset sent',
        message: `A secure password reset email was sent to ${resetTarget.email || 'the Parent account'}.`,
      })
    } catch (error) {
      console.error(error)
      const message = error.message || 'Parent password reset email could not be sent.'
      setParentPasswordResetError(message)
      setErrorMessage(message)
      throw error
    } finally {
      setParentPasswordResetSendingLinkId('')
    }
  }

  const confirmPromotePlayer = async () => {
    if (!promoteConfirmTarget?.id) {
      return
    }

    const playerId = promoteConfirmTarget.id
    setIsPromotingId(playerId)
    setErrorMessage('')

    try {
      const promotedPlayer = await promotePlayerToSquad({ user, playerId })
      const nextPlayers = players.map((player) => (player.id === playerId ? promotedPlayer : player))
      setPlayers(nextPlayers)
      setPlayerDrafts(Object.fromEntries(nextPlayers.map((player) => [player.id, createPlayerDraft(player)])))
      writeViewCache(cacheKey, {
        evaluations,
        players: nextPlayers,
      })

      let inviteCount = 0
      let eventResult = null
      const followUpErrors = []
      if (sendParentPortalLinkOnPromote) {
        try {
          const invites = await sendParentPortalInvitesForPlayer(promotedPlayer)
          inviteCount = invites.length
        } catch (error) {
          console.error(error)
          followUpErrors.push(error.message || 'The Parent app invite could not be sent.')
        }
      }

      if (addFutureEventsOnPromote) {
        try {
          eventResult = await addPlayerToFutureTeamEvents({
            player: promotedPlayer,
            sendInvitations: sendEventInvitationsOnPromote,
            user,
          })
        } catch (error) {
          console.error(error)
          followUpErrors.push(error.message || 'Future events could not all be updated.')
        }
      }

      navigate(buildPlayerProfilePath(promotedPlayer), { replace: true })
      showToast({
        title: 'Player promoted',
        message: [
          `${promotedPlayer.playerName} has been moved to Squad.`,
          sendParentPortalLinkOnPromote
            ? `${inviteCount} Parent app invite${inviteCount === 1 ? '' : 's'} sent.`
            : '',
          addFutureEventsOnPromote && eventResult
            ? `${eventResult.addedCount} future event${eventResult.addedCount === 1 ? '' : 's'} added.`
            : '',
        ].filter(Boolean).join(' '),
      })

      if (followUpErrors.length > 0) {
        setErrorMessage(`The player was promoted safely. ${followUpErrors.join(' ')}`)
      }
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'Could not promote this player to Squad.')
    } finally {
      setIsPromotingId('')
      setPromoteConfirmTarget(null)
    }
  }

  const handleDeletePlayer = async () => {
    if (!canUseSavedPlayerActions) {
      setErrorMessage('Open a resolved saved player record before deleting.')
      return
    }

    setPlayerDeleteTarget({
      playerName: routePlayerName,
      playerCount: profilePlayers.length,
      evaluationCount: evaluations.length,
    })
  }

  const handleMovePlayerToTrial = async (playerId) => {
    if (!canMovePlayersToTrial) {
      setErrorMessage(createUiFeatureUnavailableMessage(user, CAPABILITIES.trialPlayers))
      return
    }
    setIsPromotingId(playerId)
    setErrorMessage('')

    try {
      const movedPlayer = await movePlayerToTrial({ user, playerId })
      const nextPlayers = players.map((player) => (player.id === playerId ? movedPlayer : player))
      setPlayers(nextPlayers)
      setPlayerDrafts(Object.fromEntries(nextPlayers.map((player) => [player.id, createPlayerDraft(player)])))
      writeViewCache(cacheKey, {
        evaluations,
        players: nextPlayers,
      })
      navigate(buildPlayerProfilePath(movedPlayer), { replace: true })
      showToast({ title: 'Player moved', message: `${movedPlayer.playerName} has been moved to Trial players.` })
    } catch (error) {
      console.error(error)
      setErrorMessage(error.message || 'Could not move this player to Trial.')
    } finally {
      setIsPromotingId('')
    }
  }

  const confirmDeletePlayer = async (password, reason) => {
    if (!playerDeleteTarget) {
      return
    }

    const archiveReason = String(reason ?? '').trim()

    if (!archiveReason) {
      setErrorMessage('Add a reason before archiving this player.')
      return
    }

    setIsDeleting(true)
    setErrorMessage('')

    try {
      await verifyCurrentUserPassword(user.email, password)
      await Promise.all(
        profilePlayers.map((player) =>
          archivePlayer({
            user,
            playerId: player.id,
            reason: archiveReason,
          }),
        ),
      )
      clearViewCaches()
      navigate('/players', { replace: true })
    } catch (error) {
      console.error(error)
      setErrorMessage('Could not archive this player.')
    } finally {
      setIsDeleting(false)
      setPlayerDeleteTarget(null)
    }
  }

  const confirmArchiveAfterNoPlaceEmail = async (_password, reason) => {
    if (!noPlaceArchiveTarget) {
      return
    }

    if (!canUseSavedPlayerActions) {
      setErrorMessage('Open a resolved saved player record before archiving.')
      setNoPlaceArchiveTarget(null)
      return
    }

    const archiveReason = String(reason ?? '').trim()

    if (!archiveReason) {
      setErrorMessage('Add a reason before archiving this player.')
      return
    }

    setIsDeleting(true)
    setErrorMessage('')

    try {
      await Promise.all(
        profilePlayers.map((player) =>
          archivePlayer({
            user,
            playerId: player.id,
            reason: archiveReason,
          }),
        ),
      )
      clearViewCaches()
      showToast({ title: 'Player archived' })
      navigate('/players', { replace: true })
    } catch (error) {
      console.error(error)
      setErrorMessage('Could not archive this player.')
    } finally {
      setIsDeleting(false)
      setNoPlaceArchiveTarget(null)
    }
  }

  const handleProfileSectionChange = (section) => {
    const nextSection = normalizePlayerProfileSection(section)
    const nextParams = new URLSearchParams(searchParams)

    if (nextSection === 'overview') {
      nextParams.delete('view')
    } else {
      nextParams.set('view', nextSection)
    }
    nextParams.delete('panel')
    setSearchParams(nextParams)
  }

  const handleProfilePanelChange = (panel) => {
    const nextPanel = normalizePlayerProfilePanel(activeProfileSection, panel)
    const nextParams = new URLSearchParams(searchParams)

    if (nextPanel) {
      nextParams.set('panel', nextPanel)
    } else {
      nextParams.delete('panel')
    }
    setSearchParams(nextParams)
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        eyebrow="Player Profile"
        title={displayPlayerName}
        description="Review the development history for this player with club-scoped visibility."
        action={<label className="block w-full sm:min-w-56">
          <span className="mb-2 block text-sm font-black text-[#101828]">Select player</span>
          <select
            aria-label="Select player"
            className="min-h-11 w-full rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-3 py-2 text-sm font-semibold text-[#101828]"
            value={routePlayerId || primaryPlayer?.id || ''}
            disabled={isLoading || isSavingPlayer || Boolean(editingPlayerId) || isRecordingVoiceNote || isSavingNote || isSavingVoiceNote || isDeleting || isMergingEvaluations || Boolean(emailSendingId || isPromotingId || isReassigningId)}
            onChange={event => {
              const selected = getPlayerProfileSelectorOptions(allPlayers, user).find(player => String(player.id) === event.target.value)
              if (!selected) return
              const path = buildPlayerProfilePath(selected)
              const [pathname, query] = path.split('?')
              const params = new URLSearchParams(query)
              if (activeProfileSection !== 'overview') params.set('view', activeProfileSection)
              navigate(pathname + '?' + params.toString())
            }}
          >
            <option value="">Choose player</option>
            {getPlayerProfileSelectorOptions(allPlayers, user).map(player =>
              <option key={player.id} value={player.id}>{player.playerName}{player.shirtNumber ? ' #' + player.shirtNumber : ''}{!user?.activeTeamId && (player.teamName || player.team) ? ' | ' + (player.teamName || player.team) : ''}</option>
            )}
          </select>
        </label>}
      />

      {errorMessage ? (
        <NoticeBanner
          title="Player action not completed"
          message={errorMessage}
        />
      ) : null}

      <PlayerProfileWorkspaceNav
        activePanel={activeProfilePanel}
        activeSection={activeProfileSection}
        canViewDevelopment={canViewDevelopment}
        canViewMatchStats={canViewMatchStats}
        onPanelChange={handleProfilePanelChange}
        onSectionChange={handleProfileSectionChange}
      />

      {canViewMatchStats && activeProfileSection === 'stats' ? (
        <PlayerMatchStats
          key={JSON.stringify([user.clubId, primaryPlayer?.teamId, primaryPlayer?.id])}
          clubId={user.clubId}
          playerId={primaryPlayer?.id}
          teamId={primaryPlayer?.teamId}
        />
      ) : null}

      {activeProfileSection === 'overview' ? (
        <PlayerOverview
          evaluationCount={evaluations.length}
          fieldMovement={fieldMovement}
          isRecordingVoiceNote={isRecordingVoiceNote}
          isSavingVoiceNote={isSavingVoiceNote}
          lastSection={lastSection}
          onStartVoiceNote={() => void handleStartProfileVoiceNote()}
          onStopVoiceNote={handleStopProfileVoiceNote}
          overallAverage={overallAverage}
          playerName={routePlayerName}
          primaryPlayer={primaryPlayer}
          ratingTrend={ratingTrend}
          ratingTrendMax={ratingTrendMax}
        />
      ) : null}

      {canViewDevelopment && activeProfileSection === 'development' && activeProfilePanel === 'progression' ? (
        <PlayerProgressionCharts
          playerName={routePlayerName}
          progressionData={progressionData}
        />
      ) : null}

      {canViewDevelopment && activeProfileSection === 'development' && activeProfilePanel === 'elite' ? (
        <EliteDevelopmentCharts data={eliteDevelopmentData} />
      ) : null}

      {activeProfileSection === 'details' ? (
        <PlayerDetailsSection
        playerTypes={playerTypes}
        directEmailSendingId={emailSendingId}
        editingPlayerId={editingPlayerId}
        getDirectEmailTemplateOptions={getDirectEmailTemplateOptions}
        getSelectedDirectEmailTemplateOption={getSelectedDirectEmailTemplateOption}
        isPromotingId={isPromotingId}
        isLoadingPlayerDetails={isLoadingPlayerDetails}
        isSavingPlayer={isSavingPlayer}
        onAddParentContact={handleAddParentContact}
        onAddPlayerPosition={handleAddPlayerPosition}
        onCancelEditing={() => setEditingPlayerId('')}
        onMovePlayerToTrial={(playerId) => void handleMovePlayerToTrial(playerId)}
        canMovePlayersToTrial={canMovePlayersToTrial}
        onParentContactDraftChange={handleParentContactDraftChange}
        onPlayerDraftChange={handlePlayerDraftChange}
        onPromotePlayer={(playerId) => void handlePromotePlayer(playerId)}
        onRemoveParentContact={handleRemoveParentContact}
        onRemoveParentPortalAccess={(player, link) => {
          setParentPortalRevokeError('')
          setParentPortalRevokeTarget({
            ...link,
            playerId: player.id,
            playerName: player.playerName,
          })
        }}
        onSendParentPasswordReset={(player, link) => {
          setParentPasswordResetError('')
          setParentPasswordResetTarget({
            ...link,
            playerId: player.id,
            playerName: player.playerName,
            teamName: player.team,
          })
        }}
        onRemovePlayerPosition={handleRemovePlayerPosition}
        onSavePlayer={(playerId) => void handleSavePlayer(playerId)}
        onRefreshEmailTemplates={() => void loadEmailTemplates()}
        onSelectedDirectInviteDateChange={(playerId, value) =>
          setSelectedDirectInviteDates((currentDates) => ({
            ...currentDates,
            [playerId]: value,
          }))
        }
        onSelectedDirectEmailTemplateChange={(playerId, value) =>
          setSelectedEmailTemplates((currentTemplates) => ({
            ...currentTemplates,
            [`direct:${playerId}`]: value,
          }))
        }
        onSendDirectEmail={(player) => void handleSendDirectEmail(player)}
        onStartEditingPlayer={handleStartEditingPlayer}
        parentPasswordResetSendingLinkId={parentPasswordResetSendingLinkId}
        parentPortalRevokingLinkId={parentPortalRevokingLinkId}
        parentPortalLinksByPlayerId={parentPortalLinksByPlayerId}
        adultLinkStatuses={adultLinkStatuses}
        onRefreshAdultLinkStatus={() => setAdultStatusRefresh(value => value + 1)}
        parentInviteSendingLinkId={parentInviteSendingLinkId}
        onRetryParentInvite={canUseSavedPlayerActions && primaryPlayer && canUseUiFeature(user, CAPABILITIES.parentInvitations, { teamId: primaryPlayer.teamId }) ? (player, linkId, contact) => {
          if (!canUseUiFeature(user, CAPABILITIES.parentInvitations, { teamId: player.teamId })) return
          setParentInviteRetryTarget({
            scope: parentInviteScopeRef.current, playerId: player.id, playerName: player.playerName,
            email: String(contact.email || '').trim().toLowerCase(), linkId,
          })
        } : undefined}
        onResendAdultLink={(player) => setAdultInviteTarget({ playerId: player.id, actorId: user.id, scope: userScopeKey })}
        playerDetailsEmptyState={playerDetailsEmptyState}
        playerDrafts={playerDrafts}
        profilePlayers={profilePlayers}
        selectedDirectInviteDates={selectedDirectInviteDates}
        />
      ) : null}

      {activeProfileSection === 'details' ? (
        <PlayerProfileActions
          canUseSavedPlayerActions={canUseSavedPlayerActions}
          isDeleting={isDeleting}
          lastSection={lastSection}
          lastTeam={lastTeam}
          onDeletePlayer={handleDeletePlayer}
          playerName={routePlayerName}
          user={user}
        />
      ) : null}

      {activeProfileSection === 'communication' && activeProfilePanel === 'resources' ? (
        <PlayerAssignedResources
          primaryPlayer={primaryPlayer}
          user={user}
        />
      ) : null}

      {activeProfileSection === 'communication' && activeProfilePanel === 'chat' ? (
        <PlayerChatSection
          player={primaryPlayer}
          user={user}
        />
      ) : null}

      {activeProfileSection === 'records' && activeProfilePanel === 'merge' && canMergeEvaluations ? (
        <PlayerMergeAssessments
          evaluations={evaluations}
          isMergingEvaluations={isMergingEvaluations}
          mergeCoreSource={mergeCoreSource}
          mergeDetailFields={mergeDetailFields}
          mergeDetailSources={mergeDetailSources}
          mergeFieldLabels={mergeFieldLabels}
          mergeFieldSources={mergeFieldSources}
          mergePreviewAverage={mergePreviewAverage}
          mergePreviewResponses={mergePreviewResponses}
          mergeSelectedEvaluations={mergeSelectedEvaluations}
          mergeSelectedIds={mergeSelectedIds}
          onCreateMergedEvaluation={() => void handleCreateMergedEvaluation()}
          onMergeDetailSourceChange={handleMergeDetailSourceChange}
          onMergeFieldSourceChange={handleMergeFieldSourceChange}
          onMergeSelectionChange={handleToggleMergeEvaluation}
          onMergeSourceChange={setMergeCoreSourceId}
        />
      ) : null}

      {canUseUiFeature(user, CAPABILITIES.playerNotes) && activeProfileSection === 'records' && activeProfilePanel === 'activity' ? (
        <PlayerStaffActivity
        activityLogs={activityLogs}
        deletingNoteId={deletingStaffNoteId}
        isRecordingVoiceNote={isRecordingVoiceNote}
        isSavingNote={isSavingNote}
        isSavingVoiceNote={isSavingVoiceNote}
        noteDraft={noteDraft}
        onDeleteNote={setStaffNoteDeleteTarget}
        onNoteChange={setNoteDraft}
        onSaveNote={() => void handleSaveStaffNote()}
        onStartVoiceNote={() => void handleStartProfileVoiceNote()}
        onStopVoiceNote={handleStopProfileVoiceNote}
        primaryPlayer={primaryPlayer}
        staffNotes={staffNotes}
        />
      ) : null}

      <ConfirmModal
        isOpen={Boolean(parentPasswordResetTarget)}
        isBusy={Boolean(parentPasswordResetSendingLinkId)}
        errorMessage={parentPasswordResetError}
        title="Send Parent password reset"
        message="This sends a secure, club-branded reset link. The current password stays unchanged unless the Parent opens the link and chooses a new password."
        items={[
          `Parent: ${parentPasswordResetTarget?.email || 'Selected Parent'}`,
          `Player: ${parentPasswordResetTarget?.playerName || 'Selected player'}`,
          `Team: ${parentPasswordResetTarget?.teamName || 'Selected team'}`,
        ]}
        confirmLabel="Send reset email"
        onCancel={() => {
          setParentPasswordResetError('')
          setParentPasswordResetTarget(null)
        }}
        onConfirm={confirmSendParentPasswordReset}
      />

      <ConfirmModal
        isOpen={Boolean(scopedParentInviteRetry)}
        isBusy={Boolean(parentInviteSendingLinkId)}
        title="Send Parent invitation"
        itemsTitle="Invitation details"
        message="Send a Parent app invitation for this player. An expired link will be replaced."
        items={[
          `Parent: ${scopedParentInviteRetry?.email || 'Selected Parent'}`,
          `Player: ${scopedParentInviteRetry?.playerName || 'Selected player'}`,
        ]}
        confirmLabel="Send invite"
        onCancel={() => setParentInviteRetryTarget(null)}
        onConfirm={confirmRetryParentInvite}
      />

      <ConfirmModal
        isOpen={Boolean(parentPortalRevokeTarget)}
        isBusy={Boolean(parentPortalRevokingLinkId)}
        errorMessage={parentPortalRevokeError}
        title="Remove Parent access"
        message="This removes access to this player only. It does not delete the Parent account or affect access to any other players."
        items={[
          `Parent: ${parentPortalRevokeTarget?.email || 'Selected Parent'}`,
          `Player: ${parentPortalRevokeTarget?.playerName || 'Selected player'}`,
        ]}
        confirmLabel="Remove access"
        onCancel={() => {
          setParentPortalRevokeError('')
          setParentPortalRevokeTarget(null)
        }}
        onConfirm={confirmRemoveParentPortalAccess}
      />

      <ConfirmModal
        isOpen={Boolean(promoteConfirmTarget)}
        isBusy={Boolean(isPromotingId)}
        title="Move player to Squad"
        message="This moves the player from Trial to Squad and updates their player record."
        items={[
          `Player: ${promoteConfirmTarget?.playerName || 'Selected player'}`,
          `Team: ${promoteConfirmTarget?.team || 'No team entered'}`,
        ]}
        confirmLabel="Move to Squad"
        onCancel={() => setPromoteConfirmTarget(null)}
        onConfirm={() => void confirmPromotePlayer()}
      >
        <label className="flex items-start gap-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-4 py-3 text-sm font-black text-[#101828] shadow-sm shadow-[#047857]/10">
          <input
            type="checkbox"
            checked={sendParentPortalLinkOnPromote}
            disabled={getPlayerParentInviteContacts(promoteConfirmTarget).length === 0}
            onChange={(event) => setSendParentPortalLinkOnPromote(event.target.checked)}
            className="mt-1 h-4 w-4 accent-[#047857] disabled:cursor-not-allowed"
          />
          <span>
            <span className="block font-black">Send Parent app invite</span>
            <span className="mt-1 block text-xs font-semibold leading-5 text-[#4b5f55]">
              {getPlayerParentInviteContacts(promoteConfirmTarget).length > 0
                ? 'Parent contacts saved on this player will receive secure Parent app access.'
                : 'Add a parent email before sending Parent app access.'}
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-4 py-3 text-sm font-black text-[#101828] shadow-sm shadow-[#047857]/10">
          <input
            type="checkbox"
            checked={addFutureEventsOnPromote}
            onChange={(event) => setAddFutureEventsOnPromote(event.target.checked)}
            className="mt-1 h-4 w-4 accent-[#047857]"
          />
          <span>
            <span className="block font-black">Add to all future team events</span>
            <span className="mt-1 block text-xs font-semibold leading-5 text-[#4b5f55]">
              Add this player to future fixtures and team calendar events without changing past events.
            </span>
          </span>
        </label>
        {addFutureEventsOnPromote ? (
          <label className="flex items-start gap-3 rounded-lg border border-[#d7e5dc] bg-white px-4 py-3 text-sm font-black text-[#101828] shadow-sm shadow-[#047857]/10">
            <input
              type="checkbox"
              checked={sendEventInvitationsOnPromote}
              onChange={(event) => setSendEventInvitationsOnPromote(event.target.checked)}
              className="mt-1 h-4 w-4 accent-[#047857]"
            />
            <span>
              <span className="block font-black">Send event invitations now</span>
              <span className="mt-1 block text-xs font-semibold leading-5 text-[#4b5f55]">
                Existing invitations are not resent and duplicate messages are blocked.
              </span>
            </span>
          </label>
        ) : null}
      </ConfirmModal>

      <ConfirmModal
        isOpen={Boolean(staffNoteDeleteTarget)}
        isBusy={Boolean(deletingStaffNoteId)}
        title="Delete voice note"
        message="This removes the voice note and its audio file from this player profile."
        items={[
          `Voice note: ${staffNoteDeleteTarget?.note || 'Selected voice note'}`,
          `Created by: ${staffNoteDeleteTarget?.userName || staffNoteDeleteTarget?.userEmail || 'Coach'}`,
        ]}
        confirmLabel="Delete Voice Note"
        onCancel={() => setStaffNoteDeleteTarget(null)}
        onConfirm={() => void confirmDeleteStaffNote()}
      />

      {activeProfileSection === 'records' && activeProfilePanel === 'history' ? (
        <PlayerEvaluationsHistory
        availablePlayers={reassignPlayerOptions}
        canDeleteEvaluations={canDeleteEvaluations}
        emailSendingId={emailSendingId}
        evaluations={evaluations}
        getAvailableEmailTemplates={getAvailableEmailTemplates}
        getEvaluationParentContacts={getEvaluationParentContacts}
        getExportResponseItems={getExportResponseItems}
        getSelectedEmailTemplateKey={getSelectedEmailTemplateKey}
        getSelectedInviteDate={getSelectedInviteDate}
        isDeleting={isDeleting}
        isDeletingEvaluationId={isDeletingEvaluationId}
        isDemoAccount={isDemoAccount}
        isLoading={isLoading}
        isReassigningId={isReassigningId}
        onClearExportFields={handleClearExportFields}
        onDeleteEvaluation={(evaluation) => void handleDeleteEvaluation(evaluation)}
        onEditEvaluation={(evaluation) =>
          navigate(
            `/assess-player/new?evaluationId=${encodeURIComponent(evaluation.id)}&player=${encodeURIComponent(routePlayerName)}&team=${encodeURIComponent(evaluation.team || '')}&section=${encodeURIComponent(evaluation.section || 'Trial')}&session=${encodeURIComponent(evaluation.session || '')}`,
          )
        }
        onInviteDateChange={(evaluationId, value) =>
          setSelectedInviteDates((currentDates) => ({
            ...currentDates,
            [evaluationId]: value,
          }))
        }
        onPageChange={setEvaluationPage}
        onReassignEvaluation={(evaluation) => void handleReassignEvaluation(evaluation)}
        onReassignTargetChange={handleReassignTargetChange}
        onRemovePlayer={handleDeletePlayer}
        onReorderExportField={handleReorderExportField}
        onSelectAllExportFields={handleSetAllExportFields}
        onSelectedEmailTemplateChange={(evaluationId, value) =>
          setSelectedEmailTemplates((currentTemplates) => ({
            ...currentTemplates,
            [evaluationId]: value,
          }))
        }
        onSendParentEmail={(evaluation) => void handleSendParentEmail(evaluation)}
        onSendTestEmail={(evaluation) => void handleSendTestEmail(evaluation)}
        onToggleEmailSection={handleToggleEmailSection}
        onToggleEvaluationParentContact={handleToggleEvaluationParentContact}
        onToggleExportField={handleToggleExportField}
        page={evaluationPage}
        paginatedEvaluations={paginatedEvaluations}
        playerName={routePlayerName}
        selectedExportLabels={selectedExportLabels}
        getSelectedEmailSections={getSelectedEmailSections}
        selectedParentContacts={selectedParentContacts}
        selectedReassignTargets={selectedReassignTargets}
        user={user}
        />
      ) : null}
      <ConfirmModal
        isOpen={Boolean(adultInvitePlayer)}
        title="Send Player invitation"
        message={`Send a setup email to ${adultInvitePlayer?.playerName || 'this player'} at the address saved on their profile? Any previous setup link will be replaced when a new link is issued.`}
        confirmLabel="Send invitation"
        onCancel={() => setAdultInviteTarget(null)}
        onConfirm={async () => {
          if (!adultInvitePlayer) return
          const result = await resendAdultPlayerSetupInvite(adultInvitePlayer.id, adultInvitePlayer.teamId, { actorId: adultInviteTarget.actorId })
          setAdultInviteTarget(null)
          setAdultStatusRefresh(value => value + 1)
          showToast({
            title: result.state === 'sent' ? 'Player invitation sent' : 'Player invitation skipped',
            message: result.state === 'linked' ? 'The Player account is already linked.'
              : result.state === 'recently_sent' ? 'An invitation was sent in the last five minutes.'
                : result.state === 'previous_invite_used' ? 'The previous invitation was already used.' : undefined,
          })
        }}
      />

      <PlayerProfileModals
        emailConfirmTarget={emailConfirmTarget}
        emailSendingId={emailSendingId}
        evaluationDeleteTarget={evaluationDeleteTarget}
        evaluations={evaluations}
        isDeleting={isDeleting}
        isDeletingEvaluationId={isDeletingEvaluationId}
        isMergeConfirmOpen={isMergeConfirmOpen}
        isMergingEvaluations={isMergingEvaluations}
        isAssessmentFieldsApproved={isAssessmentFieldsApproved}
        isPdfAttachmentApproved={isPdfAttachmentApproved}
        isReassigningId={isReassigningId}
        mergeSelectedEvaluations={mergeSelectedEvaluations}
        noPlaceArchiveTarget={noPlaceArchiveTarget}
        onArchiveAfterNoPlaceEmail={(password, reason) => void confirmArchiveAfterNoPlaceEmail(password, reason)}
        onCancelArchiveAfterNoPlaceEmail={() => setNoPlaceArchiveTarget(null)}
        onCancelDeleteEvaluation={() => setEvaluationDeleteTarget(null)}
        onCancelDeletePlayer={() => setPlayerDeleteTarget(null)}
        onCancelEmail={() => {
          setEmailConfirmTarget(null)
          setIsPdfAttachmentApproved(false)
          setIsAssessmentFieldsApproved(true)
          setEmailSendMode('now')
          setScheduledEmailDateTime('')
        }}
        onCancelMerge={() => setIsMergeConfirmOpen(false)}
        onCancelReassign={() => setReassignConfirmTarget(null)}
        onConfirmDeleteEvaluation={(password) => void confirmDeleteEvaluation(password)}
        onConfirmDeletePlayer={(password, reason) => void confirmDeletePlayer(password, reason)}
        onConfirmEmail={() => void confirmSendParentEmail()}
        onAssessmentFieldsApprovedChange={setIsAssessmentFieldsApproved}
        onEmailSendModeChange={setEmailSendMode}
        onConfirmMerge={() => void confirmCreateMergedEvaluation()}
        onConfirmReassign={() => void confirmReassignEvaluation()}
        onPdfAttachmentApprovedChange={setIsPdfAttachmentApproved}
        onScheduledEmailDateTimeChange={setScheduledEmailDateTime}
        playerDeleteTarget={playerDeleteTarget}
        players={players}
        reassignConfirmTarget={reassignConfirmTarget}
        routePlayerName={routePlayerName}
        emailSendMode={emailSendMode}
        scheduledEmailDateTime={scheduledEmailDateTime}
      />

    </div>
  )
}
