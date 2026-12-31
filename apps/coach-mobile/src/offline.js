import AsyncStorage from '@react-native-async-storage/async-storage'
import { requireOptionalNativeModule } from 'expo'
import { createCoachFileStorage } from '../../mobile-core/src/coachFileStorage'
import { createCoachVersionedOfflineStore } from '../../mobile-core/src/coachVersionedOfflineStore'
import * as Crypto from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import {
  createCoachOfflineDocument,
  getCoachOfflineProfile,
  getCoachOfflineResources,
  setCoachOfflineProfile,
  setCoachOfflineResources,
  recoverCoachOfflineCacheSpace,
} from '../../mobile-core/src/coachOfflineCore'
import { withMobileAsyncTimeout } from '../../mobile-core/src/http'
import { getMobileRuntimeConfig } from '../../mobile-core/src/config'
import { APPROVED_MOBILE_PRODUCTION, APPROVED_MOBILE_TEST } from '../../mobile-core/src/environmentBoundary'
import { createEncryptedOfflineStore } from '../../mobile-core/src/offlineStorageCore'
import { mergeFormationPendingSaves } from './coachFormationSaveQueueCore'
import { createCoachFormationDraftStore } from './coachFormationDraftStore'
import { boundCoachOfflineResource, getCoachCacheByteLength, getCoachCacheFingerprint, COACH_PHASE_31F_MAX_CACHE_BYTES } from '../../mobile-core/src/coachPhase31FCore'
import { developmentDraftKey, editLocalDevelopmentDraft } from '../../mobile-core/src/developmentOfflineCore'
import { formationContentKey, updateFormationLocalDraft } from '../../mobile-core/src/coachFormationDraftCore'
import { getScopedTeamBranding } from '../../../src/lib/team-branding-display.js'
import { createCoachRecoveryNotice } from './coachRecoveryNotice'
import { observeCoachStartupPhase } from './coachPerformanceDiagnostics'
import { createCoachPageSnapshots } from './coachPageSnapshots'
import { withCoachOfflineStorageLock } from './coachOfflineStorageBudget'
import { validateCoachAccountOfflineStatus } from './coachAccountOfflinePreparation'
import { activateCoachOfflineAccount, captureCoachOfflineAccount, invalidateCoachOfflineAccount } from './coachOfflineAccountSession'
import { openCoachArchive, sealCoachArchive } from './coachArchiveCrypto'

const config = getMobileRuntimeConfig('coach')
const projectRef = config.isUsable ? new URL(config.supabaseUrl).hostname.split('.')[0] : ''
export const coachRecoveryNotice = createCoachRecoveryNotice(AsyncStorage, `fp.coach.recovery.${config.isProduction ? 'live' : 'test'}.${projectRef}`)

async function reportRecoveryFailure(operation) {
  try { return await operation() } catch (error) { coachRecoveryNotice.report(error); throw error }
}

const cryptoProvider = {
  open: openCoachArchive,
  async randomBytes(length) {
    return Crypto.getRandomBytesAsync(length)
  },
  seal: sealCoachArchive,
}

function unavailableStore() {
  return {
    activate() {},
    captureScopeGuard() { throw new Error('offline_storage_boundary_rejected') },
    async update() { throw new Error('offline_storage_boundary_rejected') },
    async clear() {},
    async inspect() { return { hasDocument: false, status: 'blocked' } },
    async read() { return { document: null, status: 'blocked' } },
    async write() { throw new Error('offline_storage_boundary_rejected') },
  }
}

const coachStorage = createCoachFileStorage({ fileSystem: requireOptionalNativeModule('ExponentFileSystem'), legacyStorage: AsyncStorage })
let mediaHooks = { measureBytes: async () => 0, clearAccount: async () => {}, verifyInventory: async () => false }
export function registerCoachOfflineMediaHooks(hooks) { mediaHooks = hooks }
export async function measureCoachOfflineDocumentBytes() { return await coachStorage.measureBytes() + developmentReserve }

function createLegacyStore(environment, ref) {
  return createEncryptedOfflineStore({
    appRole: 'coach', cryptoProvider, environment, projectRef: ref,
    keyStore: SecureStore,
    keyStoreOptions: { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY, requireAuthentication: false },
    storage: AsyncStorage, preserveOnFailure: true,
    observeDecrypt: operation => observeCoachStartupPhase('archiveLegacyDecrypt', operation),
  })
}

function createStore(environment, ref) {
  const legacyStore = createLegacyStore(environment, ref)
  return createCoachVersionedOfflineStore({
    legacyStore, markerStorage: AsyncStorage,
    observeOpen: operation => observeCoachStartupPhase('archive', operation),
    observeOpenStep: observeCoachStartupPhase,
    markerPrefix: `fp.mobile.offline.v1.coach.${environment}.${ref}.coach2.migration`,
    fingerprint: value => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value),
    createScopedStore: key => createEncryptedOfflineStore({
      appRole: 'coach', cryptoProvider, environment, projectRef: ref,
      keyStore: SecureStore,
      keyStoreOptions: { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY, requireAuthentication: false },
      namespaceSuffix: `coach2.${key}`, preserveOnFailure: true,
      trackRevision: true,
      observeDecrypt: operation => observeCoachStartupPhase('archiveCurrentDecrypt', operation),
      operationTimeoutMs: 60_000, storage: coachStorage,
      yieldDuringLargeWork: () => new Promise(resolve => setTimeout(resolve, 0)),
    }),
  })
}

const expectedRef = config.isProduction ? APPROVED_MOBILE_PRODUCTION.supabaseRef : APPROVED_MOBILE_TEST.supabaseRef
const underlyingStore = config.isUsable && projectRef === expectedRef
  ? createStore(config.isProduction ? 'live' : 'test', projectRef)
  : unavailableStore()
const store = { ...underlyingStore }
function createCoachStartupProfileStore(environment, ref, record = 'profile', options = {}) {
  return createEncryptedOfflineStore({
    appRole: 'coach', cryptoProvider, environment, projectRef: ref,
    keyStore: SecureStore,
    keyStoreOptions: { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY, requireAuthentication: false },
    namespaceSuffix: `coach2.startup-${record}`, storage: AsyncStorage, ...options,
  })
}
const startupProfileStore = config.isUsable && projectRef === expectedRef
  ? createCoachStartupProfileStore(config.isProduction ? 'live' : 'test', projectRef)
  : unavailableStore()
const startupHomeStore = config.isUsable && projectRef === expectedRef
  ? createCoachStartupProfileStore(config.isProduction ? 'live' : 'test', projectRef, 'home')
  : unavailableStore()
function createOfflinePageCache(environment, ref) {
  const storage = createCoachStartupProfileStore(environment, ref, 'pages', { storage: coachStorage })
  const readRevision = userId => withMobileAsyncTimeout(() => store.readCommittedRevision(userId), { timeoutMs: 400 })
  return createCoachPageSnapshots({
    store: storage,
    writeSnapshot: (userId, document, isCurrent) => withCoachOfflineStorageLock(async () => {
      const [documentBytes, mediaBytes] = await withMobileAsyncTimeout(() =>
        Promise.all([coachStorage.measureBytes(), mediaHooks.measureBytes()]), { timeoutMs: 400 })
      const stagedBytes = Math.ceil(getCoachCacheByteLength(document) * 4 / 3) + 8192
      if (!isCurrent() || documentBytes + mediaBytes + stagedBytes + developmentReserve > COACH_PHASE_31F_MAX_CACHE_BYTES) return false
      if (await readRevision(userId) !== document.pageRevision || !isCurrent()) return false
      await storage.write(userId, document)
      return true
    }),
    readRevision,
    peekDocument: (userId, select) => store.peekSnapshot?.(userId, select, { requireIdle: true }),
    byteLength: getCoachCacheByteLength,
  })
}
const pageSnapshots = config.isUsable && projectRef === expectedRef
  ? createOfflinePageCache(config.isProduction ? 'live' : 'test', projectRef)
  : null
// Keep assessment commands off the archive lock. The journal has its own
// encrypted generations and a reserved budget for both copies during commit.
const developmentReserve = 4_000_000
const developmentStore = config.isUsable && projectRef === expectedRef
  ? createCoachStartupProfileStore(config.isProduction ? 'live' : 'test', projectRef, 'development',
    { storage: coachStorage, preserveOnFailure: true, operationTimeoutMs: 8000 })
  : unavailableStore()

function legacyDevelopment(document) {
  const templates = {}
  for (const context of document?.profile?.value?.coachContexts || []) {
    const value = getCoachOfflineResources(document, context)?.resources?.developmentTemplateDraft
    if (value) templates[context.id] = { authority: outboxAuthority(context), value }
  }
  return { developmentDrafts: document?.developmentDrafts || {}, templates }
}

// A cold upgrade may still be opening a large encrypted archive. Never
// initialise an empty journal on a timeout or enqueue more reads on Retry.
let legacyOpen
async function initialDevelopment(userId) {
  const saved = store.peekSnapshot?.(userId, legacyDevelopment)
  if (saved !== undefined) return saved
  if (!legacyOpen || legacyOpen.userId !== userId) {
    const request = { userId, read: store.readSnapshot(userId, legacyDevelopment) }
    legacyOpen = request
    const clear = () => { if (legacyOpen === request) legacyOpen = null }
    request.read.then(clear, clear)
  }
  const pending = legacyOpen.read
  const archive = await withMobileAsyncTimeout(() => pending, {
    timeoutMs: 8000, timeoutMessage: 'Older drafts are still opening. Retry without clearing app data.',
  })
  if (!['ready', 'missing'].includes(archive.status)) throw new Error('offline_storage_recovery_required')
  return archive.document || {}
}

async function developmentState(userId, committed = false) {
  const guard = captureCoachOfflineAccount(userId)
  guard()
  const journal = committed ? await developmentStore.readSnapshot(userId) : await developmentStore.read(userId)
  guard()
  if (!['ready', 'missing'].includes(journal.status)) throw new Error('offline_storage_recovery_required')
  // Import only on first use. Once the journal exists, an empty draft list
  // is authoritative and a discarded legacy copy must never be resurrected.
  const base = journal.document || await initialDevelopment(userId)
  const profile = store.peekSnapshot?.(userId, doc => doc.profile)
    || (await startupProfileStore.readSnapshot(userId, doc => doc.profile)).document
  guard()
  if (revokedStartupProfiles.has(userId)) throw new Error('offline_scope_invalidated')
  return { ...base, userScope: userId, profile }
}

store.updateDevelopment = async (userId, change, options) => {
  const guard = captureCoachOfflineAccount(userId)
  const base = await developmentState(userId, true)
  const result = await developmentStore.update(userId, previous => {
    guard()
    const current = { ...(previous || base), userScope: userId,
      profile: store.peekSnapshot?.(userId, doc => doc.profile) || base.profile }
    if (revokedStartupProfiles.has(userId)) throw new Error('offline_scope_invalidated')
    const next = change(current)
    if (next === current) return previous
    const saved = { developmentDrafts: next.developmentDrafts || {}, templates: next.templates || {}, discarded: next.discarded || {} }
    if (Math.ceil(getCoachCacheByteLength(saved) * 4 / 3) + 8192 > developmentReserve / 2) {
      throw Object.assign(new Error('Sync existing assessments to free space. Keep this screen open.'), { code: 'offline_cache_payload_too_large' })
    }
    return saved
  }, options)
  guard()
  return result
}

async function filterDiscardedAssessments(userId, context, cache) {
  const development = cache?.resources?.['phase31e:development']
  if (!development?.drafts?.length) return cache
  const { discarded } = await developmentState(userId, true)
  const ids = discarded?.[outboxAuthority(context)]
  if (!ids?.length) return cache
  return { ...cache, resources: { ...cache.resources, 'phase31e:development': {
    ...development, drafts: development.drafts.filter(item => !ids.includes(item.id)),
  } } }
}

const formationJournalOptions = { storage: coachStorage, preserveOnFailure: true }
const formationJournalStore = config.isUsable && projectRef === expectedRef
  ? createCoachStartupProfileStore(config.isProduction ? 'live' : 'test', projectRef, 'formation', formationJournalOptions)
  : unavailableStore()
// Keep taps independent of the large team archive and its background downloads.
const quickMatchStore = config.isUsable && projectRef === expectedRef
  ? createCoachStartupProfileStore(config.isProduction ? 'live' : 'test', projectRef, 'quick', { storage: coachStorage, preserveOnFailure: true })
  : unavailableStore()

export function coachQuickMatchStorage(user, context) {
  const guard = captureCoachOfflineAccount(user.id)
  const key = outboxAuthority(context)
  const valid = () => {
    guard()
    if (!user.id || !context.teamId || context.teamId !== user.activeTeamId || context.clubId !== user.clubId
        || Number(context.roleRank || 0) < 20 || context.paymentAccess?.canMutate !== true
        || !user.coachContexts?.some(item => outboxAuthority(item) === key)
        || revokedStartupProfiles.has(user.id) || peekCoachWorkspaceDenied(user.id, context.clubId)) {
      throw new Error('Check your team access before using Quick Match.')
    }
  }
  const prepare = async () => {
    valid()
    if (await isCoachWorkspaceDenied(user.id, context.clubId) || await readStartupRevocation(user.id)) throw new Error('Reconnect to check your team access.')
    valid()
    quickMatchStore.activate(user.id)
  }
  return {
    key: JSON.stringify([user.id, key]),
    async read() {
      await prepare()
      const result = await quickMatchStore.readSnapshot(user.id, doc => doc?.workspaces?.[key] || null)
      valid()
      if (!['ready','missing'].includes(result.status)) throw new Error('Quick Match could not open the saved scores on this phone.')
      return result.document
    },
    async update(change) {
      await prepare()
      const doc = await quickMatchStore.update(user.id, previous => {
        valid()
        const before = previous?.workspaces?.[key] || null
        const after = change(before)
        if (after === before) return previous
        return { workspaces: { ...previous?.workspaces, [key]: after } }
      })
      valid()
      return doc?.workspaces?.[key] || null
    },
    async roster() {
      const cache = await readCoachOfflineResources(user.id, context, ['matchDayPlayers', 'players'], { skipDrafts: true })
      valid()
      const roster = cache?.resources?.matchDayPlayers || cache?.resources?.players
      return Array.isArray(roster) ? roster.filter(item => item.id && item.playerName).map(({ id, playerName }) => ({ id, playerName })) : []
    },
  }
}

export async function countPendingQuickMatchActions(userId) {
  const guard = captureCoachOfflineAccount(userId)
  guard()
  quickMatchStore.activate(userId)
  const { document, status } = await quickMatchStore.read(userId)
  guard()
  if (!['ready','missing'].includes(status)) throw new Error('Quick Match storage unavailable')
  return Object.values(document?.workspaces || {}).reduce((sum, scope) => sum + (scope.pending?.length || 0), 0)
}

function formationDraftStoreFor(environment, ref) {
  return createCoachFormationDraftStore({
    index: createCoachStartupProfileStore(environment, ref, 'formation-index', formationJournalOptions),
    createRecord: token => createCoachStartupProfileStore(environment, ref, 'formation-draft-' + token, formationJournalOptions),
    digest: value => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value),
    registry: AsyncStorage,
    registryPrefix: 'fp.coach.formation-draft.' + environment + '.' + ref + '.',
  })
}

const formationDraftStore = config.isUsable && projectRef === expectedRef
  ? formationDraftStoreFor(config.isProduction ? 'live' : 'test', projectRef)
  : null

const startupHomeAuthority = context => JSON.stringify([
  outboxAuthority(context), context.roleRank, context.planKey, context.planStatus,
  context.clubStatus, context.teamStatus, context.archivedAt, context.hasActivePlanAccess,
])
const startupHomeFields = [
  'nextMatch', 'nextSession', 'nextCalendar', 'activePolls', 'unreadChat', 'pendingAvailability',
  'developmentRecords', 'homeSources', 'homeSavedSources', 'sourceStates', 'errors', 'partial',
]
let startupProfileWriteGeneration = 0
const revokedStartupProfiles = new Set()
const startupRevocationKey = userScope => `fp.coach.startup-revoked.${config.isProduction ? 'live' : 'test'}.${projectRef}.${userScope}`
let startupRevocationQueue = Promise.resolve()

function queueStartupRevocationChange(change) {
  const result = startupRevocationQueue.then(change)
  startupRevocationQueue = result.catch(() => {})
  return result
}

async function readStartupRevocation(userScope) {
  const key = startupRevocationKey(userScope)
  const saved = await Promise.allSettled([AsyncStorage.getItem(key), SecureStore.getItemAsync(key)])
  if (saved.some(result => result.status === 'fulfilled' && result.value)) return true
  const unavailable = saved.find(result => result.status === 'rejected')
  if (unavailable) throw unavailable.reason
  return false
}
const deniedCoachWorkspaces = new Set()
const checkedCoachWorkspaces = new Set()
const coachWorkspaceDenialKey = (userId, clubId) => `fp.coach.workspace-denied.${config.isProduction ? 'live' : 'test'}.${projectRef}.${userId}.${clubId}`

export function peekCoachWorkspaceDenied(userId, clubId) {
  return deniedCoachWorkspaces.has(coachWorkspaceDenialKey(userId, clubId))
}

export async function isCoachWorkspaceDenied(userId, clubId) {
  const key = coachWorkspaceDenialKey(userId, clubId)
  if (deniedCoachWorkspaces.has(key)) return true
  if (checkedCoachWorkspaces.has(key)) return false
  const results = await Promise.allSettled([AsyncStorage.getItem(key), SecureStore.getItemAsync(key)])
  if (deniedCoachWorkspaces.has(key) || results.some(result => result.status === 'fulfilled' && result.value)) {
    deniedCoachWorkspaces.add(key)
    return true
  }
  if (results.some(result => result.status === 'rejected')) throw new Error('Saved workspace access could not be checked.')
  checkedCoachWorkspaces.add(key)
  return false
}

export async function markCoachWorkspaceDenied(userId, clubId) {
  const key = coachWorkspaceDenialKey(userId, clubId)
  deniedCoachWorkspaces.add(key)
  checkedCoachWorkspaces.delete(key)
  await queueStartupRevocationChange(async () => {
    deniedCoachWorkspaces.add(key)
    checkedCoachWorkspaces.delete(key)
    const results = await Promise.allSettled([AsyncStorage.setItem(key, '1'), SecureStore.setItemAsync(key, '1')])
    if (results.every(result => result.status === 'rejected')) throw new Error('Workspace access removal could not be saved.')
  })
}

export async function allowVerifiedCoachWorkspace(userId, clubId, isCurrent) {
  const key = coachWorkspaceDenialKey(userId, clubId)
  await queueStartupRevocationChange(async () => {
    if (!isCurrent() || !await isCoachWorkspaceDenied(userId, clubId) || !isCurrent()) return
    await Promise.all([AsyncStorage.removeItem(key), SecureStore.deleteItemAsync(key)])
    if (!isCurrent()) return
    deniedCoachWorkspaces.delete(key)
    checkedCoachWorkspaces.add(key)
  })
}

for (const method of ['clear', 'inspect', 'read', 'readSnapshot', 'update', 'write']) {
  if (typeof underlyingStore[method] !== 'function') continue
  store[method] = (...args) => reportRecoveryFailure(async () => {
    const result = await underlyingStore[method](...args)
    coachRecoveryNotice.report(result)
    return result
  })
}
const updateRecords = store.update
// Count before waiting for the shared records/media lock. Profile and command
// changes must fence attendance reads even while another save owns the lock.
let pendingAccountUpdates = 0
let pendingArchiveMutation = null
store.update = async (userId, change, { preservesAttendanceAndProfile = false, updateTimeoutMs } = {}) => {
  pendingAccountUpdates += 1
  const operation = withCoachOfflineStorageLock(() => commitAccountUpdate(userId, change, updateTimeoutMs), updateTimeoutMs)
  // The lock runs in order, so the latest mutation also covers earlier ones.
  if (!preservesAttendanceAndProfile) pendingArchiveMutation = operation
  try {
    return await operation
  } finally {
    pendingAccountUpdates -= 1
    if (pendingArchiveMutation === operation) pendingArchiveMutation = null
  }
}
async function commitAccountUpdate(userId, change, updateTimeoutMs) {
  const result = await updateRecords(userId, async document => {
    const next = await change(document)
    if (next && next !== document) {
      const documentBytes = await coachStorage.measureBytes()
      const mediaBytes = await mediaHooks.measureBytes()
      // The new encrypted generation is staged before the old one is removed.
      // Base64 envelope overhead and a small header reserve count as disk use.
      const stagedBytes = Math.ceil(getCoachCacheByteLength(next) * 4 / 3) + 8192
      if (documentBytes + mediaBytes + stagedBytes + developmentReserve > COACH_PHASE_31F_MAX_CACHE_BYTES) throw new Error('There is not enough offline storage to finish downloading. Your saved changes remain on this phone.')
    }
    return next
  }, { updateTimeoutMs })
  if (result) pageSnapshots?.refresh(userId)
  return result
}
const incompatibleTestStore = config.isProduction
  ? createLegacyStore('test', APPROVED_MOBILE_TEST.supabaseRef)
  : null

function normalize(value) {
  return String(value ?? '').trim()
}

function sanitizeCoachBranding(context) {
  const display = getScopedTeamBranding(context)
  if (!display) return null
  // Keep display-only fields from the scoped RPC, never management or plan authority.
  return {
    teamId: display.teamId,
    clubId: display.clubId,
    source: display.source,
    logoAllowed: display.logoAllowed,
    coloursAllowed: display.coloursAllowed,
    baseLogoAllowed: display.baseLogoAllowed === true,
    baseColoursAllowed: display.baseColoursAllowed === true,
    expiresAt: display.expiresAt || null,
    logoUrl: display.logoUrl,
    accent: display.accent,
    buttonStyle: display.buttonStyle,
  }
}

function sanitizeCoachContext(context) {
  return {
    archivedAt: normalize(context?.archivedAt),
    authorityId: normalize(context?.authorityId),
    authoritySource: normalize(context?.authoritySource),
    clubAccent: normalize(context?.clubAccent),
    clubButtonStyle: normalize(context?.clubButtonStyle),
    clubId: normalize(context?.clubId),
    clubLogoUrl: normalize(context?.clubLogoUrl),
    clubName: normalize(context?.clubName),
    clubStatus: normalize(context?.clubStatus || 'active'),
    hasActivePlanAccess: context?.hasActivePlanAccess === true,
    id: normalize(context?.id),
    planKey: normalize(context?.planKey),
    planStatus: normalize(context?.planStatus || 'active'),
    role: normalize(context?.role),
    roleLabel: normalize(context?.roleLabel),
    roleRank: Number(context?.roleRank || 0),
    teamAccent: normalize(context?.teamAccent),
    teamButtonStyle: normalize(context?.teamButtonStyle),
    teamId: normalize(context?.teamId),
    teamBrandingDisplay: sanitizeCoachBranding(context),
    teamName: normalize(context?.teamName),
    teamStatus: normalize(context?.teamStatus || 'active'),
    workspaceScope: normalize(context?.workspaceScope),
  }
}

function sanitizeCoachProfile(profile) {
  const coachContexts = (Array.isArray(profile?.coachContexts) ? profile.coachContexts : [])
    .map(sanitizeCoachContext)
    .filter((context) => context.id && context.clubId)
  return {
    accountStatus: normalize(profile?.accountStatus || 'active'),
    activeCoachContextId: normalize(profile?.activeCoachContextId),
    activeTeamId: normalize(profile?.activeTeamId),
    activeTeamName: normalize(profile?.activeTeamName),
    clubId: normalize(profile?.clubId),
    clubLogoUrl: normalize(profile?.clubLogoUrl),
    clubName: normalize(profile?.clubName),
    coachContexts,
    displayName: normalize(profile?.displayName),
    email: normalize(profile?.email).toLowerCase(),
    hasActivePlanAccess: profile?.hasActivePlanAccess === true,
    id: normalize(profile?.id),
    name: normalize(profile?.name),
    planKey: normalize(profile?.planKey),
    planStatus: normalize(profile?.planStatus || 'active'),
    role: normalize(profile?.role),
    roleLabel: normalize(profile?.roleLabel),
    roleRank: Number(profile?.roleRank || 0),
    teamOptions: coachContexts.filter((context) => context.teamId).map((context) => ({
      assignmentRole: context.role,
      assignmentRoleLabel: context.roleLabel,
      assignmentRoleRank: context.roleRank,
      id: context.teamId,
      name: context.teamName,
    })),
    workspaceScope: normalize(profile?.workspaceScope),
  }
}

export const coachOfflineProfileStore = {
  async clear() {
    await clearCoachOfflineState()
  },
  async revoke(userScope) {
    startupProfileWriteGeneration += 1
    revokedStartupProfiles.add(userScope)
    // Both startup readers respect this marker. Leave encrypted match drafts intact.
    const key = startupRevocationKey(userScope)
    await queueStartupRevocationChange(async () => {
      try {
        await AsyncStorage.setItem(key, '1')
        if (await AsyncStorage.getItem(key) === '1') return
      } catch { /* Try the independent secure store below. */ }
      await SecureStore.setItemAsync(key, '1')
      if (await SecureStore.getItemAsync(key) !== '1') throw new Error('offline_revocation_readback_failed')
    })
  },
  async read(userScope) {
    activateCoachOfflineAccount(userScope)
    store.activate(userScope)
    developmentStore.activate(userScope)
    startupProfileStore.activate(userScope)
    startupHomeStore.activate(userScope)
    pageSnapshots?.activate(userScope)
    const guard = captureCoachOfflineAccount(userScope)
    if (revokedStartupProfiles.has(userScope) || await readStartupRevocation(userScope)) return null
    guard()
    const snapshot = await startupProfileStore.read(userScope).catch(() => null)
    guard()
    if (revokedStartupProfiles.has(userScope)) return null
    const profile = getCoachOfflineProfile(snapshot?.document, userScope)
    if (profile) return profile
    const saved = await reportRecoveryFailure(() => store.read(userScope))
    guard()
    return revokedStartupProfiles.has(userScope) ? null : getCoachOfflineProfile(saved.document, userScope)
  },
  async write(profile) {
    const sanitized = sanitizeCoachProfile(profile)
    if (!sanitized.id) throw new Error('offline_profile_scope_mismatch')
    const accountGuard = captureCoachOfflineAccount(sanitized.id)
    accountGuard()
    startupProfileStore.activate(sanitized.id)
    // Keep startup independent of the encrypted match, media and team data.
    // A failed mirror write must not leave an older startup profile eligible.
    const mirrorGeneration = ++startupProfileWriteGeneration
    const mirror = startupProfileStore.write(sanitized.id, setCoachOfflineProfile(createCoachOfflineDocument({ userScope: sanitized.id }), sanitized))
      .catch(async error => {
        accountGuard()
        if (mirrorGeneration === startupProfileWriteGeneration) await startupProfileStore.clear()
        throw error
      })
    void mirror.catch(() => {})
    const matchesProfile = document => JSON.stringify(getCoachOfflineProfile(document, sanitized.id)) === JSON.stringify(sanitized)
    const unchanged = store.peekSnapshot?.(sanitized.id, matchesProfile)
    const next = unchanged ? null : await reportRecoveryFailure(() => store.update(sanitized.id, current => {
      if (matchesProfile(current)) return current
      const updated = setCoachOfflineProfile(current || createCoachOfflineDocument({ userScope: sanitized.id }), sanitized)
      return { ...updated, accountPreparation: Object.fromEntries(Object.entries(updated.accountPreparation || {}).filter(([id, entry]) =>
        sanitized.coachContexts.some(context => context.id === id && entry.authority === outboxAuthority(context)))) }
    }))
    accountGuard()
    await mirror
    await queueStartupRevocationChange(async () => {
      if (mirrorGeneration !== startupProfileWriteGeneration) return
      const revoked = await readStartupRevocation(sanitized.id)
      if (mirrorGeneration !== startupProfileWriteGeneration) return
      if (revoked) {
        const key = startupRevocationKey(sanitized.id)
        await Promise.all([AsyncStorage.removeItem(key), SecureStore.deleteItemAsync(key)])
      }
      if (mirrorGeneration === startupProfileWriteGeneration) revokedStartupProfiles.delete(sanitized.id)
    })
    return unchanged ? sanitized : getCoachOfflineProfile(next, sanitized.id)
  },
}

export async function quarantineIncompatibleCoachOfflineState() {
  if (!incompatibleTestStore) return { quarantined: false }
  await Promise.all([incompatibleTestStore.clear(), createCoachStartupProfileStore('test', APPROVED_MOBILE_TEST.supabaseRef).clear(),
    createCoachStartupProfileStore('test', APPROVED_MOBILE_TEST.supabaseRef, 'home').clear(),
    createOfflinePageCache('test', APPROVED_MOBILE_TEST.supabaseRef).clear(),
    createCoachStartupProfileStore('test', APPROVED_MOBILE_TEST.supabaseRef, 'formation', formationJournalOptions).clear(),
    createCoachStartupProfileStore('test', APPROVED_MOBILE_TEST.supabaseRef, 'development', { storage: coachStorage }).clear(),
    createCoachStartupProfileStore('test', APPROVED_MOBILE_TEST.supabaseRef, 'quick', { storage: coachStorage }).clear(),
    formationDraftStoreFor('test', APPROVED_MOBILE_TEST.supabaseRef).clear()])
  return { previousEnvironment: 'test', quarantined: true }
}

export async function clearCoachOfflineState() {
  const previousUserId = invalidateCoachOfflineAccount()
  legacyOpen = null
  const clearFormation = () => Promise.all([formationJournalStore.clear(), formationDraftStore?.clear()])
  const results = await Promise.allSettled([reportRecoveryFailure(() => store.clear()), startupProfileStore.clear(), startupHomeStore.clear(),
    pageSnapshots?.clear(), developmentStore.clear(), quickMatchStore.clear(), formationDraftStore ? formationDraftStore.serialize(clearFormation) : clearFormation(), mediaHooks.clearAccount(previousUserId)])
  const failed = results.find(result => result.status === 'rejected')
  if (failed) throw failed.reason
}

export async function saveCoachAccountPreparation(userId, context, status, isCurrent = () => true) {
  const guard = store.captureScopeGuard(userId)
  await store.update(userId, document => {
    guard()
    if (!isCurrent()) return document
    assertOutboxContext(document, userId, context)
    return { ...document, accountPreparation: { ...(document.accountPreparation || {}),
      [context.id]: { authority: outboxAuthority(context), status: JSON.parse(JSON.stringify(status)) } } }
  }, { preservesAttendanceAndProfile: true })
}

export async function readCoachAccountPreparation(userId, contexts, { verifyMedia = true, acceptUpdatedResources = true, beforeVerifyMedia } = {}) {
  const guard = store.captureScopeGuard(userId)
  const select = document => {
    const teams = contexts.map(context => {
      const entry = document?.accountPreparation?.[context.id]
      if (!matchesOfflineContext(document, userId, context) || entry?.authority !== outboxAuthority(context)) return { status: null }
      const cache = getCoachOfflineResources(document, context)
      let status = validateCoachAccountOfflineStatus(entry.status, cache, { acceptUpdatedResources })
      if (status?.savedAt && (status.matchIds || []).some(id => {
        const journal = document.matchDayOutboxes?.[context.id]?.[id]
        return journal?.authority !== outboxAuthority(context) || journal?.baseMatch?.id !== id
          || journal.baseMatch.clubId !== context.clubId || journal.baseMatch.teamId !== context.teamId
      })) status = { ...status, checkpoint: undefined, state: 'partial', error: 'Some saved fixtures need downloading again.' }
      const inventory = cache?.resources?.offlineMediaInventory || []
      return verifyMedia && status?.savedAt && !status.filesFailed && ['ready', 'partial'].includes(status.state) && inventory.length
        ? { status, inventory }
        : { status }
    })
    return { teams, ...(teams.some(team => team.inventory) ? { profile: document.profile.value } : {}) }
  }
  const selected = store.readSnapshot
    ? (await store.readSnapshot(userId, select)).document
    : select((await store.read(userId)).document)
  guard()
  if (!selected) return Object.fromEntries(contexts.map(context => [context.id, null]))
  const results = []
  for (const [index, context] of contexts.entries()) {
    guard()
    let { status } = selected.teams[index]
    const inventory = selected.teams[index].inventory
    if (inventory) {
      if (beforeVerifyMedia) await beforeVerifyMedia()
      guard()
      let verified = false
      try { verified = status.filesSaved === inventory.length && await mediaHooks.verifyInventory(userId, context, inventory, selected.profile) } catch { /* Missing or unverifiable copies are incomplete. */ }
      guard()
      if (!verified) status = { ...status, state: 'partial', error: 'Some saved files need downloading again.' }
    }
    results.push([context.id, status])
  }
  return Object.fromEntries(results)
}

export async function inspectCoachOfflineState(userId) {
  const result = await reportRecoveryFailure(() => store.inspect(userId))
  coachRecoveryNotice.report(result)
  return result
}

// The startup view contains only Home rows and counts. The full account
// cache and its durable journals remain the source of saved team detail.
const pendingStartupHomeReads = new Map()
export async function readCoachStartupHome(userId, context) {
  const guard = captureCoachOfflineAccount(userId)
  guard()
  if (revokedStartupProfiles.has(userId)) return null
  const [revoked, denied] = await Promise.all([
    readStartupRevocation(userId),
    isCoachWorkspaceDenied(userId, context.clubId),
  ])
  guard()
  if (revoked || denied || revokedStartupProfiles.has(userId) || peekCoachWorkspaceDenied(userId, context.clubId)) return null
  let pending = pendingStartupHomeReads.get(userId)
  if (!pending) {
    pending = startupHomeStore.read(userId)
    pendingStartupHomeReads.set(userId, pending)
    const clear = () => { if (pendingStartupHomeReads.get(userId) === pending) pendingStartupHomeReads.delete(userId) }
    void pending.then(clear, clear)
  }
  const { document } = await pending
  guard()
  const saved = document?.startupHomes?.[context.id] || document?.startupHome
  return !revokedStartupProfiles.has(userId) && !peekCoachWorkspaceDenied(userId, context.clubId) && saved?.contextId === context.id
    && saved.authority === startupHomeAuthority(context) ? saved.home : null
}

export async function saveCoachStartupHome(userId, context, home) {
  const guard = captureCoachOfflineAccount(userId)
  guard()
  await startupHomeStore.update(userId, document => {
    guard()
    if (revokedStartupProfiles.has(userId)) return document
    const legacy = document?.startupHome
    const current = document?.startupHomes?.[context.id] || legacy
    const authority = startupHomeAuthority(context)
    if (!home) {
      if (current?.contextId !== context.id || current.authority !== authority) return document
      const next = { ...document, startupHomes: { ...document.startupHomes } }
      delete next.startupHomes[context.id]
      if (legacy?.contextId === context.id) delete next.startupHome
      return next
    }
    const visible = Object.fromEntries(startupHomeFields.filter(key => Object.hasOwn(home, key)).map(key => [key, home[key]]))
    const previous = Object.fromEntries(startupHomeFields.filter(key => Object.hasOwn(current?.home || {}, key)).map(key => [key, current.home[key]]))
    if (current?.contextId === context.id && current.authority === authority && JSON.stringify(previous) === JSON.stringify(visible)) return document
    const next = {
      ...(document || createCoachOfflineDocument({ userScope: userId })),
      startupHomes: {
        ...document?.startupHomes,
        [context.id]: { contextId: context.id, authority, home: { ...visible, savedAt: home.savedAt } },
      },
    }
    if (legacy?.contextId === context.id) delete next.startupHome
    return next
  })
}

export async function readCoachOfflineResources(userId, contextId, resourceKeys, { draftKey, skipDrafts = false, blankMatchId } = {}) {
  const scoped = Boolean(contextId && typeof contextId === 'object')
  const readFormation = scoped && resourceKeys?.includes('formation')
  const readGuard = scoped ? captureCoachOfflineAccount(userId) : null
  if (readGuard) {
    readGuard()
    if (revokedStartupProfiles.has(userId) || await isCoachWorkspaceDenied(userId, contextId.clubId)) return null
    readGuard()
    if (resourceKeys?.length === 1 && resourceKeys[0] === 'developmentTemplateDraft') {
      const state = await developmentState(userId, true)
      readGuard()
      assertOutboxContext(state, userId, contextId)
      const entry = state.templates?.[contextId.id]
      return entry?.authority === outboxAuthority(contextId) ? { resources: { developmentTemplateDraft: entry.value } } : null
    }
    if (!readFormation) {
      const page = pageSnapshots && await withMobileAsyncTimeout(() =>
        pageSnapshots.read(userId, contextId, resourceKeys), { timeoutMs: 400 }).catch(() => null)
      readGuard()
      if (revokedStartupProfiles.has(userId) || peekCoachWorkspaceDenied(userId, contextId.clubId)) return null
      if (page) return filterDiscardedAssessments(userId, contextId, page)
    }
  }
  const targetDraft = readFormation && blankMatchId && draftKey
  const selectDraft = entries => Object.hasOwn(entries || {}, draftKey) ? { [draftKey]: entries[draftKey] } : {}
  const matchQueuePrefix = String(blankMatchId) + ':'
  const selectPending = entries => Object.fromEntries(Object.entries(entries || {}).filter(([key, value]) =>
    key.startsWith(matchQueuePrefix) || String(value?.queueKey || '').startsWith(matchQueuePrefix)
      || String(value?.matchDayId || '') === String(blankMatchId),
  ))
  const selectFormation = value => ({
    presets: value.presets,
    localDrafts: selectDraft(value.localDrafts),
    pendingSaves: selectPending(value.pendingSaves),
    pendingSave: String(value.pendingSave?.matchDayId || '') === String(blankMatchId) ? value.pendingSave : null,
  })
  const select = document => {
    if (readGuard && !matchesOfflineContext(document, userId, contextId)) return null
    const cache = getCoachOfflineResources(document, contextId)
    if (!cache) return readFormation ? { resources: {}, resourceMetadata: {} } : null
    if (!resourceKeys) return cache
    const resources = Object.fromEntries(resourceKeys.filter(key => Object.hasOwn(cache.resources, key)).map(key => [key, cache.resources[key]]))
    if (targetDraft && resources.formation) resources.formation = selectFormation(resources.formation)
    return {
      ...cache,
      resources,
      resourceMetadata: Object.fromEntries(resourceKeys.filter(key => Object.hasOwn(cache.resourceMetadata, key)).map(key => [key, cache.resourceMetadata[key]])),
    }
  }
  const cache = store.readSnapshot ? (await store.readSnapshot(userId, select)).document : select((await store.read(userId)).document)
  readGuard?.()
  if (readGuard && (revokedStartupProfiles.has(userId) || peekCoachWorkspaceDenied(userId, contextId.clubId))) return null
  if (cache && !readFormation) pageSnapshots?.refresh(userId)
  if (!readFormation || !cache || skipDrafts) return filterDiscardedAssessments(userId, contextId, cache)
  const accountGuard = captureCoachOfflineAccount(userId)
  const guard = () => {
    accountGuard()
    if (store.peekSnapshot?.(userId, document => matchesOfflineContext(document, userId, contextId)) === false) {
      throw new Error('Your Formation Board access changed.')
    }
  }
  const scope = outboxAuthority(contextId)
  return formationDraftStore.serialize(async () => {
    const journal = await readFormationJournal(userId, scope, guard, targetDraft ? value => ({
      drafts: selectDraft(value?.drafts),
      saves: selectPending(value?.saves),
      draftClearRevisions: selectDraft(value?.draftClearRevisions),
    }) : undefined)
    const records = await formationDraftStore.read(userId, scope, guard, draftKey)
    const legacy = cache.resources.formation
    if (!legacy && !journal && !Object.keys(records).length) return cache
    const legacyPending = legacy?.pendingSave
    const legacyKey = legacyPending ? `${legacyPending.matchDayId || ''}:${legacyPending.boardId || 'new'}` : ''
    const drafts = Object.fromEntries(Object.entries(records).map(([key, record]) => [
      key, record.revision === journal?.draftClearRevisions?.[key] ? null : record.entry,
    ]))
    const formation = {
      ...legacy,
      localDrafts: mergeFormationPendingSaves(mergeFormationPendingSaves(legacy?.localDrafts, journal?.drafts), drafts),
      pendingSaves: mergeFormationPendingSaves(legacy?.pendingSaves, journal?.saves),
      pendingSave: Object.hasOwn(journal?.saves || {}, legacyKey) ? null : legacyPending,
    }
    return { ...cache, resources: { ...cache.resources, formation } }
  })
}

export function createCoachSavedPage(user, context, key) {
  if (!user?.id || !context?.id) return undefined
  const guard = captureCoachOfflineAccount(user.id)
  return {
    read: async () => {
      guard()
      const cached = await readCoachOfflineResources(user.id, context, [key])
      guard()
      const value = cached?.resources?.[key]
      return value == null ? null : { value, savedAt: cached.resourceMetadata?.[key]?.savedAt || cached.savedAt }
    },
    async save(value) {
      guard()
      if (user.isOfflineProfile) return
      return saveCoachOfflineResourcesWithProfile(user.id, context, { [key]: value }, null, { isCurrent: () => { guard(); return true } })
    },
  }
}

export async function readCoachOverviewResources(userId, context) {
  const readOverview = document => {
    if (!matchesOfflineContext(document, userId, context)) return null
    const cache = getCoachOfflineResources(document, context)
    if (!cache) return null
    return {
      resources: { home: Boolean(cache.resources.home), 'phase31e:invites': Boolean(cache.resources['phase31e:invites']) },
      resourceMetadata: cache.resourceMetadata,
    }
  }
  const saved = store.peekSnapshot?.(userId, readOverview)
  if (saved !== undefined) return saved
  if (store.readSnapshot) return (await store.readSnapshot(userId, readOverview)).document
  return readOverview((await store.read(userId)).document)
}

export function peekCoachOfflineResource(userId, context, key) {
  return store.peekSnapshot?.(userId, document => matchesOfflineContext(document, userId, context)
    ? getCoachOfflineResources(document, context)?.resources?.[key] : undefined)
}

export async function readCoachHomeOfflineView(userId, context) {
  const state = await developmentState(userId, true)
  const select = document => getCoachHomeOfflineView({ ...document, developmentDrafts: state.developmentDrafts }, userId, context)
  if (store.readSnapshot) return (await store.readSnapshot(userId, select)).document
  return select((await store.read(userId)).document)
}

export function peekCoachHomeOfflineView(userId, context) {
  return store.peekSnapshot?.(userId, document => {
    if (!matchesOfflineContext(document, userId, context)) return undefined
    const cache = getCoachOfflineResources(document, context)
    const entry = developmentStore.peekSnapshot?.(userId, doc => doc.developmentDrafts?.[context.id] || null)
    if (entry === undefined || (entry && entry.authority !== outboxAuthority(context))) return undefined
    return { home: cache?.resources?.home, savedAt: cache?.savedAt, developmentDrafts: entry?.items || {} }
  })
}

function getCoachHomeOfflineView(document, userId, context) {
  assertOutboxContext(document, userId, context)
  const entry = document.developmentDrafts?.[context.id]
  if (entry && entry.authority !== outboxAuthority(context)) throw new Error('Your access to these saved Development drafts changed.')
  const cache = getCoachOfflineResources(document, context)
  return {
    cache: cache ? { savedAt: cache.savedAt, resources: { home: cache.resources.home } } : null,
    developmentDrafts: entry?.items || {},
  }
}

export function createCoachOfflineResourceSaver(profile, context, options = {}) {
  // The caller captures this while starting a live read, before awaiting it.
  // Only a server-loaded profile can repair a missing profile cache.
  const liveProfile = profile?.isOfflineProfile ? null : sanitizeCoachProfile(profile)
  const userId = normalize(profile?.id)
  const saveOptions = { ...options }
  const capturedContext = typeof context === 'object' ? { ...context } : context
  let guard
  let scopeError
  try { guard = store.captureScopeGuard(userId) } catch (error) { scopeError = error }
  return async (resources) => {
    if (scopeError) throw scopeError
    guard()
    if (resources.developmentTemplateDraft && Object.keys(resources).length === 1) {
      const value = resources.developmentTemplateDraft
      await store.updateDevelopment(userId, current => {
        guard()
        assertOutboxContext(current, userId, capturedContext)
        return { ...current, templates: { ...current.templates,
          [capturedContext.id]: { authority: outboxAuthority(capturedContext), value } } }
      }, saveOptions)
      return { resources }
    }
    return saveCoachOfflineResourcesWithProfile(userId, capturedContext, resources, liveProfile, saveOptions)
  }
}

function hasUnchangedCoachDisplayCache(userId, context, resources, supportedResources) {
  // An older write may still change this snapshot. Keep both saves in order.
  if (pendingAccountUpdates) return false
  const entries = Object.entries(resources)
  return store.peekSnapshot?.(userId, document => {
    if (!matchesOfflineContext(document, userId, context)) return false
    const cache = getCoachOfflineResources(document, context)
    return Boolean(cache && entries.every(([key, value]) =>
      supportedResources.includes(key)
      && cache.resourceMetadata[key]?.fingerprint === getCoachCacheFingerprint(boundCoachOfflineResource(key, value)),
    ))
  }, { requireIdle: true })
}

export async function saveCoachOfflineResources(userId, contextId, resources, { skipUnchangedMatchDay = false, skipUnchangedCalendar = false } = {}) {
  const supportedResources = skipUnchangedMatchDay ? ['matchDayList', 'matchDayDetail', 'matchDayPlayers']
    : skipUnchangedCalendar ? ['calendar', 'calendarPlayers', 'calendarResourceOptions'] : null
  if (supportedResources && hasUnchangedCoachDisplayCache(userId, contextId, resources, supportedResources)) return
  const formation = resources.formation
  if (!formation?.pendingSaveChanges) return saveCoachOfflineResourcesWithProfile(userId, contextId, resources)

  if (!formationDraftStore) throw new Error('Formation Board storage is unavailable.')
  const { clearDraftKey, clearDraftContent, pendingSave, pendingSaveChanges, ...cachedBoard } = formation
  const accountGuard = captureCoachOfflineAccount(userId)
  await formationDraftStore.serialize(async () => {
    const guard = await formationWriteGuard(userId, contextId, accountGuard)
    const scope = outboxAuthority(contextId)
    const records = clearDraftKey ? await formationDraftStore.read(userId, scope, guard, clearDraftKey) : {}
    const record = records[clearDraftKey]
    const draft = clearDraftKey ? (record ? record.entry : await readLegacyFormationDraft(userId, contextId, clearDraftKey, guard)) : null
    const dropDraft = Boolean(clearDraftKey && (!draft || (
      clearDraftContent?.contentKey === formationContentKey(draft.draft, draft.title)
      && clearDraftContent.shared === Boolean(draft.shared)
      && clearDraftContent.submitStartingSquad === Boolean(draft.submitStartingSquad)
    )))
    await updateFormationJournal(userId, scope, guard, journal => ({
      ...journal,
      drafts: dropDraft ? { ...journal.drafts, [clearDraftKey]: null } : journal.drafts,
      draftClearRevisions: dropDraft ? { ...journal.draftClearRevisions, [clearDraftKey]: record?.revision ?? null } : journal.draftClearRevisions,
      saves: { ...journal.saves, ...pendingSaveChanges },
    }))
  })
  accountGuard()
  if (pendingSave === null) {
    // The save and draft cleanup are already durable. Refresh the offline read cache separately.
    void saveCoachOfflineResourcesWithProfile(userId, contextId, { ...resources, formation: cachedBoard }).catch(() => {})
  }
}

async function formationWriteGuard(userId, context, accountGuard) {
  accountGuard()
  const canWrite = document => matchesOfflineContext(document, userId, context)
  const authority = store.peekSnapshot?.(userId, canWrite)
    ?? (store.readSnapshot ? (await store.readSnapshot(userId, canWrite)).document : canWrite((await store.read(userId)).document))
  accountGuard()
  if (!authority) throw new Error('Your saved Formation Boards belong to a different workspace.')
  return () => {
    accountGuard()
    if (store.peekSnapshot?.(userId, canWrite) === false) throw new Error('Your Formation Board access changed.')
  }
}

async function readFormationJournal(userId, scope, guard, select = value => value) {
  guard()
  formationJournalStore.activate(userId)
  const { document, status } = await formationJournalStore.readSnapshot(userId, value => select(value?.workspaces?.[scope] || null))
  guard()
  if (!['ready', 'missing'].includes(status)) throw new Error('Formation Board drafts could not be read on this device.')
  return document
}

async function updateFormationJournal(userId, scope, guard, change) {
  guard()
  formationJournalStore.activate(userId)
  await formationJournalStore.update(userId, document => {
    guard()
    const previous = document?.workspaces?.[scope] || {}
    const next = change(previous)
    if (next === previous) return document
    return { ...document, workspaces: { ...document?.workspaces, [scope]: next } }
  })
  guard()
}

async function readLegacyFormationDraft(userId, context, key, guard) {
  const journal = await readFormationJournal(userId, outboxAuthority(context), guard)
  if (Object.hasOwn(journal?.drafts || {}, key)) return journal.drafts[key]
  const select = document => getCoachOfflineResources(document, context)?.resources?.formation?.localDrafts?.[key] || null
  const saved = await store.readSnapshot(userId, select)
  guard()
  return saved.document
}

export async function saveCoachFormationLocalDraft(userId, context, key, entry) {
  if (!formationDraftStore) throw new Error('Formation Board storage is unavailable.')
  const accountGuard = captureCoachOfflineAccount(userId)
  return formationDraftStore.serialize(async () => {
    const guard = await formationWriteGuard(userId, context, accountGuard)
    const scope = outboxAuthority(context)
    await formationDraftStore.write(userId, scope, key, entry, guard, () => readLegacyFormationDraft(userId, context, key, guard))
  })
}

async function saveCoachOfflineResourcesWithProfile(userId, contextId, resources, liveProfile = null, { requireExistingDocument = false, expectedResourceMetadata, isCurrent = () => true } = {}) {
  const next = await store.update(userId, (current) => {
    if (!isCurrent()) return current
    if (requireExistingDocument && (!current || normalize(current.userScope) !== normalize(userId))) throw new Error('offline_profile_scope_mismatch')
    if (!current?.profile) {
      if (!liveProfile || normalize(liveProfile.id) !== normalize(userId)) throw new Error('offline_profile_scope_mismatch')
      const previous = current || createCoachOfflineDocument({ userScope: userId })
      const contextKey = typeof contextId === 'object' ? contextId.id || contextId.contextId : contextId
      const priorContext = previous.contexts?.[contextKey]
      if (priorContext && typeof contextId === 'object' && ['authorityId', 'authoritySource', 'clubId', 'role', 'teamId'].some(field =>
        normalize(contextId[field]) && normalize(priorContext[field]) !== normalize(contextId[field]),
      )) throw new Error('offline_profile_recovery_would_reset_context')
      const repaired = setCoachOfflineProfile(previous, liveProfile)
      if (Object.keys(previous.contexts || {}).some(key => !Object.hasOwn(repaired.contexts || {}, key))) {
        throw new Error('offline_profile_recovery_would_remove_context')
      }
      current = repaired
    }
    const key = typeof contextId === 'object' ? contextId.id || contextId.contextId : contextId
    const authority = current.profile.value.coachContexts.find((context) => context.id === key)
    if (!authority || (typeof contextId === 'object' && ['authorityId', 'authoritySource', 'clubId', 'role', 'teamId'].some((field) =>
      normalize(contextId[field]) && normalize(contextId[field]) !== normalize(authority[field]),
    ))) {
      throw new Error('offline_context_scope_mismatch')
    }
    if (expectedResourceMetadata) {
      const metadata = getCoachOfflineResources(current, contextId)?.resourceMetadata || {}
      resources = Object.fromEntries(Object.entries(resources).filter(([resourceKey]) => {
        const expected = expectedResourceMetadata[resourceKey]
        const actual = metadata[resourceKey]
        return expected?.fingerprint === actual?.fingerprint && expected?.checkedAt === actual?.checkedAt && expected?.savedAt === actual?.savedAt
      }))
      if (!Object.keys(resources).length) return current
    }
    // Refreshing the read cache must never replace unsent formation drafts.
    const previousFormation = getCoachOfflineResources(current, contextId)?.resources?.formation
    const nextResources = resources.formation ? {
      ...resources,
      formation: {
        ...resources.formation,
        clearDraftKey: undefined,
        pendingSaveChanges: undefined,
        localDrafts: resources.formation.clearDraftKey
          ? updateFormationLocalDraft(previousFormation, resources.formation.clearDraftKey, null).localDrafts
          : previousFormation?.localDrafts || {},
        pendingSave: resources.formation.pendingSave === undefined ? previousFormation?.pendingSave : resources.formation.pendingSave,
        pendingSaves: resources.formation.pendingSaveChanges
          ? mergeFormationPendingSaves(previousFormation?.pendingSaves, resources.formation.pendingSaveChanges)
          : resources.formation.pendingSaves === undefined ? (previousFormation?.pendingSaves || {}) : resources.formation.pendingSaves,
      },
    } : resources
    return setCoachOfflineResources(current, contextId, nextResources)
  }, { preservesAttendanceAndProfile: !liveProfile || store.peekSnapshot?.(userId, document => Boolean(document.profile)) === true })
  return getCoachOfflineResources(next, contextId)
}

function matchesOfflineContext(document, userId, context) {
  const authority = document?.profile?.value?.coachContexts?.find(item => item.id === context?.id)
  return document?.userScope === userId && Boolean(authority)
    && ['authorityId', 'authoritySource', 'clubId', 'role', 'teamId'].every(field => normalize(context[field]) === normalize(authority[field]))
}

function assertOutboxContext(document, userId, context) {
  if (!matchesOfflineContext(document, userId, context)) {
    throw new Error('Your saved Match Day actions belong to a different workspace. Select the original workspace to sync them.')
  }
}

function outboxAuthority(context) {
  return JSON.stringify(['id', 'authorityId', 'authoritySource', 'clubId', 'role', 'teamId'].map(field => normalize(context[field])))
}

export function captureCoachMatchDayArchiveGuard(userId) {
  return store.captureScopeGuard(userId)
}

function selectCoachMatchDayOutbox(document, userId, context, matchId) {
  assertOutboxContext(document, userId, context)
  const journal = document.matchDayOutboxes?.[context.id]?.[matchId] || null
  if (journal && journal.authority !== outboxAuthority(context)) throw new Error('Your access to this saved fixture changed. The saved actions need review.')
  return journal
}

export function peekCoachMatchDayOutbox(userId, context, matchId) {
  return store.peekSnapshot?.(userId, document => selectCoachMatchDayOutbox(document, userId, context, matchId))
}

export async function readCoachMatchDayOutbox(userId, context, matchId, { committedSnapshot = false, requireVerifiedArchive = false } = {}) {
  const select = document => selectCoachMatchDayOutbox(document, userId, context, matchId)
  if (committedSnapshot && store.readSnapshot) {
    const snapshot = await store.readSnapshot(userId, select)
    if (requireVerifiedArchive && snapshot.status !== 'ready') {
      throw new Error('Saved Match Day actions could not be verified. Reopen the fixture before starting.')
    }
    return snapshot.document
  }
  return select((await store.read(userId)).document)
}

export async function countPendingCoachMatchDayActions(userId) {
  const { document } = await store.read(userId)
  if (!document) return 0
  return Object.values(document.matchDayOutboxes || {}).flatMap(context => Object.values(context)).reduce((count, journal) => count + (journal.pending?.length || 0), 0)
}

export async function getPendingCoachMatchDays(userId, { committedSnapshot = false } = {}) {
  const select = document => Object.entries(document?.matchDayOutboxes || {}).flatMap(([contextId, journals]) =>
    Object.entries(journals).filter(([, journal]) => journal.pending?.length).map(([matchId]) => ({ contextId, matchId })))
  if (committedSnapshot && store.readSnapshot) return (await store.readSnapshot(userId, select)).document || []
  return select((await store.read(userId)).document)
}

export async function updateCoachMatchDayOutbox(userId, context, matchId, change) {
  let journal
  await store.update(userId, document => {
    assertOutboxContext(document, userId, context)
    const outboxes = document.matchDayOutboxes || {}
    const previous = outboxes[context.id]?.[matchId] || null
    if (previous && previous.authority !== outboxAuthority(context)) throw new Error('Your access to this saved fixture changed. The saved actions need review.')
    const changed = change(previous)
    if (changed === previous) { journal = previous; return document }
    journal = { ...changed, authority: outboxAuthority(context) }
    if (journal?.baseMatch?.id !== matchId || journal.baseMatch.clubId !== context.clubId || journal.baseMatch.teamId !== context.teamId) throw new Error('The saved fixture does not match this workspace.')
    const next = { ...document, matchDayOutboxes: { ...outboxes, [context.id]: { ...(outboxes[context.id] || {}), [matchId]: journal } } }
    if (getCoachCacheByteLength(next) > COACH_PHASE_31F_MAX_CACHE_BYTES) throw new Error('There is not enough offline storage. This action was not saved. Reconnect and sync first.')
    return next
  })
  return journal
}

export async function saveCoachPreparedMatchDays(userId, context, matches, isCurrent = () => true) {
  const guard = store.captureScopeGuard(userId)
  await store.update(userId, document => {
    guard()
    if (!isCurrent()) return document
    assertOutboxContext(document, userId, context)
    const authority = outboxAuthority(context)
    const entries = { ...(document.matchDayOutboxes?.[context.id] || {}) }
    const now = Date.now()
    const verifiedAt = new Date(now).toISOString()
    let changed = false
    for (const detail of matches) {
      if (!detail?.id || detail.clubId !== context.clubId || detail.teamId !== context.teamId) throw new Error('The saved fixture does not match this workspace.')
      const previous = entries[detail.id]
      if (previous && previous.authority !== authority) throw new Error('Your access to this saved fixture changed. The saved actions need review.')
      if (previous?.pending?.length || Date.parse(detail.updatedAt) < Date.parse(previous?.baseMatch?.updatedAt)) continue
      if (!previous?.error && previous?.baseMatch && now - Date.parse(previous.verifiedAt) < 60_000
        && JSON.stringify(previous.baseMatch) === JSON.stringify(detail)) continue
      entries[detail.id] = { authority, baseMatch: detail, pending: [], verifiedAt, error: '' }
      changed = true
    }
    if (!changed) return document
    return { ...document, matchDayOutboxes: { ...(document.matchDayOutboxes || {}), [context.id]: entries } }
  }, { preservesAttendanceAndProfile: true })
}

export async function getPendingCoachDevelopmentContexts(userId, contexts) {
  const select = document => contexts.flatMap(context => {
    if (!context.teamId) return []
    const entry = document?.developmentDrafts?.[context.id]
    if (!entry || entry.authority !== outboxAuthority(context) || !matchesOfflineContext(document, userId, context)) return []
    return Object.values(entry.items || {}).some(draft => draft.status !== 'synced' || draft.finalisation || draft.discardRequested)
      ? [context.id] : []
  })
  return select(await developmentState(userId, true))
}

export async function readCoachDevelopmentDrafts(userId, context, { committedSnapshot = false } = {}) {
  const select = document => {
    assertOutboxContext(document, userId, context)
    const entry = document.developmentDrafts?.[context.id]
    if (entry && entry.authority !== outboxAuthority(context)) throw new Error('Your access to these saved Development drafts changed.')
    return entry?.items || {}
  }
  return select(await developmentState(userId, committedSnapshot))
}

export async function updateCoachDevelopmentDraft(userId, context, key, change, options) {
  let result
  await store.updateDevelopment(userId, document => {
    assertOutboxContext(document, userId, context)
    const previous = document.developmentDrafts?.[context.id]
    if (previous && previous.authority !== outboxAuthority(context)) throw new Error('Your access to these saved Development drafts changed.')
    const items = { ...previous?.items }
    const previousDraft = items[key]
    result = change(items[key] || null)
    if (result === previousDraft || (!result && !previousDraft)) return document
    if (result) items[key] = result
    else delete items[key]
    let next = { ...document, developmentDrafts: { ...document.developmentDrafts,
      [context.id]: { authority: outboxAuthority(context), items } } }
    if (!result && previousDraft?.discardRequested) {
      const scope = outboxAuthority(context)
      next.discarded = { ...next.discarded, [scope]: [...(next.discarded?.[scope] || []), previousDraft.id] }
      const cached = getCoachOfflineResources(next, context)?.resources?.['phase31e:development']
      if (cached) next = setCoachOfflineResources(next, context, { 'phase31e:development': {
        ...cached, drafts: (cached.drafts || []).filter(draft => draft.id !== previousDraft.id),
      } })
    }
    try {
      return recoverCoachOfflineCacheSpace(next, { retainContextId: context.id,
        retainResourceKeys: ['phase31e:development', 'development', 'players'] })
    } catch (error) {
      if (error.message !== 'offline_cache_payload_too_large') throw error
      const capacityError = new Error('This edit could not fit within the app\'s saved-data limit. Keep this screen open and retry after syncing existing work. Do not clear app data.')
      capacityError.code = 'offline_cache_payload_too_large'
      throw capacityError
    }
  }, options)
  return result
}

export function createCoachDevelopmentDraftSaver(userId, context) {
  const capturedContext = { ...context }
  const guard = store.captureScopeGuard(userId)
  return input => {
    guard()
    return saveLocalCoachDevelopmentDraft(userId, capturedContext, input, guard)
  }
}

export function saveLocalCoachDevelopmentDraft(userId, context, input, guard = () => {}) {
  return updateCoachDevelopmentDraft(userId, context, developmentDraftKey(input.playerId, input.formId),
    previous => {
      guard()
      if (previous?.finalisation) throw new Error('This record is already queued to finish. Your saved values have been kept.')
      if (previous?.discardRequested) throw new Error('This assessment is queued to cancel. Wait until cancellation has synced before starting another.')
      return editLocalDevelopmentDraft(previous, { ...input, id: previous?.id || Crypto.randomUUID() })
    }, { updateTimeoutMs: 8000 })
}

export async function countPendingCoachDevelopmentDrafts(userId) {
  if ((await developmentStore.inspect(userId)).status === 'scope_mismatch') return 0
  const state = await developmentState(userId, true)
  return Object.values(state.developmentDrafts || {}).flatMap(entry => Object.values(entry.items || {}))
    .filter(draft => draft.status !== 'synced').length
}

export async function readCoachOfflineReadiness(userId, context) {
  const { document } = await store.read(userId)
  assertOutboxContext(document, userId, context)
  const saved = getCoachOfflineResources(document, context)
  const state = await developmentState(userId, true)
  return {
    resources: saved?.resources || {},
    journals: Object.values(document.matchDayOutboxes?.[context.id] || {}).filter(journal => journal.authority === outboxAuthority(context)),
    pending: Object.values(document.matchDayOutboxes || {}).flatMap(entries => Object.values(entries)).reduce((total, journal) => total + (journal.pending?.length || 0), 0)
      + Object.values(state.developmentDrafts || {}).flatMap(entry => Object.values(entry.items || {})).filter(draft => draft.status !== 'synced').length,
  }
}

export async function readCoachAttendanceCommands(user, context) {
  const guard = store.captureScopeGuard(user.id)
  const select = archive => {
    assertOutboxContext(archive, user.id, context)
    return archive.attendanceCommands || []
  }
  // A display cache save preserves both the verified profile and the outbox.
  // Use only the committed selection, never the document being staged.
  let verifyDisk = false
  while (pendingArchiveMutation) {
    // The writer reports its own error. Recheck the durable record if the
    // commit was ambiguous instead of trusting a possibly stale snapshot.
    try { await pendingArchiveMutation } catch { verifyDisk = true }
    guard()
  }
  const snapshot = verifyDisk ? undefined : store.peekSnapshot?.(user.id, select, { requireIdle: pendingAccountUpdates === 0 })
  const commands = snapshot ?? select((await store.read(user.id)).document)
  guard()
  return commands
}

export async function updateCoachAttendanceCommands(user, context, change) {
  const guard = store.captureScopeGuard(user.id)
  const document = await store.update(user.id, previous => {
    guard()
    assertOutboxContext(previous, user.id, context)
    const next = { ...previous, attendanceCommands: change(previous.attendanceCommands || []) }
    if (getCoachCacheByteLength(next) > COACH_PHASE_31F_MAX_CACHE_BYTES) throw new Error('This answer could not be saved on the phone. Sync existing work first.')
    return next
  })
  guard()
  return document.attendanceCommands
}
