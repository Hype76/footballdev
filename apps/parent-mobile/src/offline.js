import { discardDeniedParentCache } from './parentRefreshCore'
import { requiresWatchedMatch } from '../../../src/lib/poll-watched-match.js'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js'
import { bytesToUtf8, utf8ToBytes } from '@noble/ciphers/utils.js'
import * as Crypto from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import { requireOptionalNativeModule } from 'expo-modules-core'
import { getMobileRuntimeConfig } from '../../mobile-core/src/config'
import { markParentMessageRead, submitParentPollVote } from '../../mobile-core/src/data'
import { APPROVED_MOBILE_PRODUCTION, APPROVED_MOBILE_TEST } from '../../mobile-core/src/environmentBoundary'
import { createEncryptedOfflineStore } from '../../mobile-core/src/offlineStorageCore'
import { createCoachFileStorage } from '../../mobile-core/src/coachFileStorage'
import { createCoachVersionedOfflineStore } from '../../mobile-core/src/coachVersionedOfflineStore'
import { assertParentOfflineCapacity } from '../../mobile-core/src/parentOfflineCapacity'
import {
  createParentOfflineDocument,
  createParentSyncCoordinator,
  enqueueParentOfflineCommand,
  getParentOfflineResources,
  getParentOfflineProfile,
  getParentSyncAttentionItems,
  getParentSyncSummary,
  parentOfflineResourceAuthority,
  reconcileParentSyncAttention,
  sanitizeParentOfflineProfile,
  setParentOfflineProfile,
  setParentOfflineResources,
  setParentOfflineSelection,
} from '../../mobile-core/src/parentOfflineCore'
import { getParentPortalLinks, withSelectedParentLink } from '../../mobile-core/src/parentLinks'
import { applyParentNotificationAction } from '../../mobile-core/src/parentNotificationInboxCore'
import { pruneRemovedParentOfflineScopes } from '../../mobile-core/src/parentAccessRemovalCore'
import { appendParentScorerCommand, canReviewParentScorerActions, archiveExpiredParentScorerActions, projectParentScorerOutbox, restoreRejectedShootout, reviewParentScorerConflict } from './parentScorerOutboxCore'
import { applyParentScorerCommand } from './parentPortalData'

const config = getMobileRuntimeConfig('parent')
const projectRef = config.isUsable ? new URL(config.supabaseUrl).hostname.split('.')[0] : ''

function unavailableStore() {
  return {
    activate() {},
    async update() { throw new Error('offline_storage_boundary_rejected') },
    async clear() {},
    async inspect() {
      return { hasDocument: false, status: 'blocked' }
    },
    async read() {
      return { document: null, status: 'blocked' }
    },
    async write() {
      throw new Error('offline_storage_boundary_rejected')
    },
  }
}

const cryptoProvider = {
  async open({ aad, ciphertext, key, nonce }) {
    const plaintext = xchacha20poly1305(key, nonce, utf8ToBytes(aad)).decrypt(ciphertext)
    return bytesToUtf8(plaintext)
  },
  async randomBytes(length) {
    return Crypto.getRandomBytesAsync(length)
  },
  async seal({ aad, key, nonce, plaintext }) {
    return xchacha20poly1305(key, nonce, utf8ToBytes(aad)).encrypt(utf8ToBytes(plaintext))
  },
}

function createLegacyStore({ environment, ref }) {
  return createEncryptedOfflineStore({
    appRole: 'parent',
    cryptoProvider,
    environment,
    keyStore: SecureStore,
    keyStoreOptions: {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
      requireAuthentication: false,
    },
    projectRef: ref,
    storage: AsyncStorage, preserveOnFailure: true,
  })
}

const parentStorage = createCoachFileStorage({ appRole: 'parent', fileSystem: requireOptionalNativeModule('ExponentFileSystem'), legacyStorage: AsyncStorage })
function createStore({ environment, ref }) {
  return createCoachVersionedOfflineStore({
    legacyStore: createLegacyStore({ environment, ref }), markerStorage: AsyncStorage,
    markerPrefix: `fp.mobile.offline.v1.parent.${environment}.${ref}.parent2.migration`,
    checkpointKey: '__parentLegacyCheckpoint',
    fingerprint: value => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value),
    createScopedStore: key => createEncryptedOfflineStore({
      appRole: 'parent', cryptoProvider, environment, projectRef: ref,
      keyStore: SecureStore,
      keyStoreOptions: { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY, requireAuthentication: false },
      namespaceSuffix: `parent2.${key}`, preserveOnFailure: true,
      operationTimeoutMs: 60_000, storage: parentStorage,
    }),
  })
}

const expectedRef = config.isProduction ? APPROVED_MOBILE_PRODUCTION.supabaseRef : APPROVED_MOBILE_TEST.supabaseRef
const store = config.isUsable && projectRef === expectedRef
  ? createStore({ environment: config.isProduction ? 'live' : 'test', ref: projectRef })
  : unavailableStore()
const incompatibleTestStore = config.isProduction
  ? createLegacyStore({ environment: 'test', ref: APPROVED_MOBILE_TEST.supabaseRef })
  : null

export async function quarantineIncompatibleParentOfflineState() {
  if (!incompatibleTestStore) return { quarantined: false }
  await incompatibleTestStore.clear()
  return { previousEnvironment: 'test', quarantined: true }
}

function normalize(value) {
  return String(value ?? '').trim()
}

async function readDocument(userScope) {
  return (await store.read(userScope)).document
}

async function updateDocument(userScope, updater) {
  return store.update(userScope, updater)
}

async function ensureDocument(profile) {
  const sanitized = sanitizeParentOfflineProfile(profile)
  if (!sanitized.id) throw new Error('offline_profile_scope_mismatch')
  return updateDocument(sanitized.id, (existing) => existing
    ? setParentOfflineProfile(existing, sanitized)
    : createParentOfflineDocument({ profile: sanitized, selectedLinkId: sanitized.selectedParentLinkId, userScope: sanitized.id }))
}

function updateParentDocument(user, updater) {
  return updateDocument(user.id, (document) => {
    if (!document) throw new Error('offline_profile_scope_mismatch')
    return updater(document)
  })
}

export const parentOfflineProfileStore = {
  // Android may take longer to decrypt a populated cache after a cold start.
  readTimeoutMs: 12000,
  async clear() {
    await store.clear()
  },
  async read(userScope) {
    store.activate(userScope)
    const document = await readDocument(userScope)
    return getParentOfflineProfile(document, userScope)
  },
  async write(profile) {
    await ensureDocument(profile)
    return profile
  },
}

export async function inspectParentOfflineStorage(userScope) {
  return store.inspect(userScope)
}

export async function readSavedPlayerSchedule(userScope, connectionId) {
  const select = document => document?.playerHomeSchedules?.[connectionId] || null
  if (store.readSnapshot) return (await store.readSnapshot(userScope, select)).document
  return select(await readDocument(userScope))
}

export async function readSavedPlayerMatches(userScope, connectionId) {
  const select = document => document?.playerMatchSnapshots?.[connectionId] || null
  if (store.readSnapshot) return (await store.readSnapshot(userScope, select)).document
  return select(await readDocument(userScope))
}

export async function savePlayerMatches(userScope, connectionId, snapshot, isCurrent) {
  await store.update(userScope, document => {
    if (!document || !isCurrent()) return document
    const snapshots = { ...document.playerMatchSnapshots }
    if (snapshot) {
      const previous = snapshots[connectionId]
      if (previous?.authority === snapshot.authority
        && JSON.stringify(previous.content) === JSON.stringify(snapshot.content)
        && JSON.stringify(previous.details) === JSON.stringify(snapshot.details)) return document
      snapshots[connectionId] = snapshot
    } else if (Object.hasOwn(snapshots, connectionId)) delete snapshots[connectionId]
    else return document
    const recent = Object.entries(snapshots).sort((left, right) => right[1].savedAt - left[1].savedAt)
    return { ...document, playerMatchSnapshots: Object.fromEntries(recent.slice(0, 12)) }
  })
}

export async function savePlayerSchedule(userScope, connectionId, snapshot, isCurrent) {
  await store.update(userScope, document => {
    if (!document || !isCurrent()) return document
    const schedules = { ...document.playerHomeSchedules }
    if (snapshot) {
      const previous = schedules[connectionId]
      if (previous?.authority === snapshot.authority && snapshot.savedAt - previous.savedAt >= 0
        && snapshot.savedAt - previous.savedAt < 60 * 60 * 1000
        && JSON.stringify(previous.items) === JSON.stringify(snapshot.items)) return document
      schedules[connectionId] = snapshot
    }
    else if (Object.hasOwn(schedules, connectionId)) delete schedules[connectionId]
    else return document
    const recent = Object.entries(schedules).sort((left, right) => right[1].savedAt - left[1].savedAt)
    return { ...document, playerHomeSchedules: Object.fromEntries(recent.slice(0, 12)) }
  })
}

export async function readParentOfflineView(userScope, linkId, expectedUser) {
  let expectedAuthority
  if (expectedUser) {
    const profile = sanitizeParentOfflineProfile(expectedUser)
    const link = profile.parentPortalLinks.find(item => item.id === normalize(linkId))
    if (profile.id !== normalize(userScope) || !link) throw new Error('offline_child_scope_invalid')
    expectedAuthority = parentOfflineResourceAuthority(profile, link)
  }
  const document = (await (store.readSnapshot ? store.readSnapshot(userScope) : store.read(userScope))).document
  const savedProfile = document?.profile?.value
  const savedLink = savedProfile?.parentPortalLinks?.find(item => normalize(item.id) === normalize(linkId))
  if (expectedAuthority !== undefined && (!savedLink || parentOfflineResourceAuthority(savedProfile, savedLink) !== expectedAuthority)) {
    return { cache: null, document: null, scorerOutboxes: {}, sync: null }
  }
  const cache = getParentOfflineResources(document, linkId, { expectedAuthority })
  const activeCommands = (document?.journal || []).filter((command) => (
    command.childScope === normalize(linkId)
    && ['pending', 'syncing', 'retryable_failure'].includes(command.status)
  ))

  if (cache) {
    cache.resources = {
      ...cache.resources,
      messages: cache.resources.messages.map((message) => {
        const command = activeCommands.find((entry) => entry.type === 'message_read' && entry.entityId === message.id)
        return command ? { ...message, readAt: message.readAt || command.createdAt } : message
      }),
      polls: cache.resources.polls.map((poll) => {
        const commands = activeCommands.filter((entry) => entry.type === 'poll_vote' && entry.entityId === poll.id)
        if (commands.length === 0) return poll
        const savedOptionIds = Array.isArray(poll.currentOptionIds)
          ? poll.currentOptionIds.map(normalize).filter(Boolean)
          : normalize(poll.currentOptionId) ? [normalize(poll.currentOptionId)] : []
        const nextOptionIds = commands.reduce((optionIds, command) => {
          const optionId = normalize(command.payload?.optionId)
          if (!optionId) return optionIds
          if (!poll.allowMultiple) return [optionId]
          if (optionIds.includes(optionId)) {
            return poll.allowVoteChanges === true ? optionIds.filter((id) => id !== optionId) : optionIds
          }
          return [...optionIds, optionId]
        }, savedOptionIds)
        return {
          ...poll,
          currentOptionId: nextOptionIds[0] || null,
          currentOptionIds: [...new Set(nextOptionIds)],
        }
      }),
    }
  }
  return {
    cache,
    document,
    scorerOutboxes: document?.parentScorerOutboxes?.[normalize(linkId)] || {},
    sync: {
      ...getParentSyncSummary(document, linkId),
      attentionItems: getParentSyncAttentionItems(document, linkId),
    },
  }
}

export async function saveParentOfflineResources(user, linkId, resources) {
  const profile = sanitizeParentOfflineProfile(user)
  const link = profile.parentPortalLinks.find(item => item.id === normalize(linkId))
  if (!link) throw new Error('offline_child_scope_invalid')
  const expectedAuthority = parentOfflineResourceAuthority(profile, link)
  return updateParentDocument(user, (document) => setParentOfflineResources(document, linkId, resources, { expectedAuthority }))
}

export async function discardParentOfflineResources(user, linkId, { names = [], roomId = '' } = {}) {
  const profile = sanitizeParentOfflineProfile(user)
  const link = profile.parentPortalLinks.find(item => item.id === normalize(linkId))
  if (!link) throw new Error('offline_child_scope_invalid')
  const expectedAuthority = parentOfflineResourceAuthority(profile, link)
  return updateParentDocument(user, (document) => {
    const verified = setParentOfflineResources(document, linkId, {}, { expectedAuthority })
    return discardDeniedParentCache(verified, normalize(linkId), names, roomId)
  })
}

export async function markParentOfflineNotificationRead(user, linkId, notificationIds, action = 'read', appliedAt = '') {
  const profile = sanitizeParentOfflineProfile(user)
  const link = profile.parentPortalLinks.find(item => item.id === normalize(linkId))
  if (!link) throw new Error('offline_child_scope_invalid')
  const expectedAuthority = parentOfflineResourceAuthority(profile, link)
  return updateParentDocument(user, (document) => {
    const cache = getParentOfflineResources(document, linkId)
    const ids = [...new Set((Array.isArray(notificationIds) ? notificationIds : [notificationIds]).map(normalize).filter(Boolean))]
    if (!cache || ids.length === 0) return document
    return setParentOfflineResources(document, linkId, {
      notifications: applyParentNotificationAction(cache.resources.notifications || [], ids, action, appliedAt),
    }, { expectedAuthority })
  })
}

export async function saveParentOfflineSelection(user, linkId) {
  return updateParentDocument(user, (document) => setParentOfflineSelection(document, linkId))
}

export async function removeParentOfflineAccessScopes(user, removedLinkIds) {
  return updateDocument(user.id, document => pruneRemovedParentOfflineScopes(document, removedLinkIds))
}

function assertParentScorerScope(document, user, link, match) {
  if (!document || document.userScope !== user.id || !link?.id || !match?.id
    || !getParentPortalLinks(document.profile?.value).some(item => item.id === link.id && item.clubId === match.clubId && item.teamId === match.teamId)) {
    throw new Error('This saved fixture is outside your current Parent access.')
  }
}

export async function readParentScorerOutboxes(user, linkId) {
  const document = await readDocument(user.id)
  if (!document || document.userScope !== user.id) return {}
  return document.parentScorerOutboxes?.[linkId] || {}
}

export async function queueParentScorerAction(user, link, match, kind, payload) {
  let journal
  await updateParentDocument(user, document => {
    assertParentScorerScope(document, user, link, match)
    const outboxes = document.parentScorerOutboxes || {}
    const current = outboxes[link.id]?.[match.id]
    if (current && (current.baseMatch.clubId !== match.clubId || current.baseMatch.teamId !== match.teamId)) throw new Error('This saved fixture changed scope. Its actions need review.')
    const base = current || { baseMatch: match, pending: [], verifiedAt: match.offlineVerifiedAt || match.updatedAt, error: '' }
    journal = appendParentScorerCommand(base, { id: Crypto.randomUUID(), kind, payload })
    const next = { ...document, parentScorerOutboxes: { ...outboxes, [link.id]: { ...outboxes[link.id], [match.id]: journal } } }
    assertParentOfflineCapacity(next, value => utf8ToBytes(value).length)
    return next
  })
  return { journal, match: projectParentScorerOutbox(journal) }
}

export async function restoreParentRejectedShootout(user, link, matchId) {
  let journal
  await updateParentDocument(user, document => {
    const current = document?.parentScorerOutboxes?.[link.id]?.[matchId]
    assertParentScorerScope(document, user, link, current?.baseMatch)
    journal = restoreRejectedShootout(current)
    return { ...document, parentScorerOutboxes: { ...document.parentScorerOutboxes,
      [link.id]: { ...document.parentScorerOutboxes[link.id], [matchId]: journal } } }
  })
  return journal
}

export async function reviewParentScorerSavedActions(user, link, latest, expectedIds, options) {
  if (activeScorerSyncs.has(user.id)) throw new Error('Wait for sync to finish before reviewing saved actions.')
  const review = (async () => {
    let journal
    await updateParentDocument(user, document => {
      const current = document?.parentScorerOutboxes?.[link.id]?.[latest.id]
      assertParentScorerScope(document, user, link, latest)
      journal = options?.archiveExpiredActions
        ? archiveExpiredParentScorerActions(current, latest, expectedIds)
        : reviewParentScorerConflict(current, latest, expectedIds, options)
      return { ...document, parentScorerOutboxes: { ...document.parentScorerOutboxes,
        [link.id]: { ...document.parentScorerOutboxes[link.id], [latest.id]: journal } } }
    })
    return journal
  })()
  activeScorerSyncs.set(user.id, review)
  try { return await review } finally { activeScorerSyncs.delete(user.id) }
}

function updateScorerSnapshots(document, user, link, matches) {
  const outboxes = document.parentScorerOutboxes || {}
  const currentOutboxes = outboxes[link.id] || {}
  let scoped = currentOutboxes
  for (const match of matches) {
    if (!match.isScorer || !match.updatedAt) continue
    assertParentScorerScope(document, user, link, match)
    const current = scoped[match.id]
    if (current && !current.pending?.length && Date.parse(match.updatedAt) >= Date.parse(current.baseMatch.updatedAt)) {
      if (scoped === currentOutboxes) scoped = { ...currentOutboxes }
      scoped[match.id] = { ...current, baseMatch: match, pending: [], verifiedAt: new Date().toISOString(), error: '', errorCode: '' }
    }
  }
  return scoped === currentOutboxes ? document : { ...document, parentScorerOutboxes: { ...outboxes, [link.id]: scoped } }
}

export async function refreshParentScorerOutboxes(user, link, matches) {
  const updated = await updateParentDocument(user, document => updateScorerSnapshots(document, user, link, matches))
  return updated.parentScorerOutboxes?.[link.id] || {}
}

export async function commitParentRefresh(user, link, resources, { matches, reconcile, isCurrent }) {
  const profile = sanitizeParentOfflineProfile(user)
  const authorizedLink = profile.parentPortalLinks.find(item => item.id === normalize(link.id))
  if (!authorizedLink) throw new Error('offline_child_scope_invalid')
  const expectedAuthority = parentOfflineResourceAuthority(profile, authorizedLink)
  const updated = await updateParentDocument(user, document => {
    if (!isCurrent()) return document
    let next = setParentOfflineResources(document, link.id, resources, { expectedAuthority })
    if (matches) next = updateScorerSnapshots(next, user, link, matches)
    if (reconcile) next = reconcileParentSyncAttention(next, {
      childScope: link.id, messages: resources.messages, polls: resources.polls,
    })
    return next
  })
  return {
    outboxes: updated.parentScorerOutboxes?.[link.id] || {},
    sync: reconcile ? { ...getParentSyncSummary(updated, link.id), attentionItems: getParentSyncAttentionItems(updated, link.id) } : null,
  }
}

const activeScorerSyncs = new Map()

export function syncParentScorerOutboxes(user, { explicitRetry = false } = {}) {
  if (activeScorerSyncs.has(user.id)) return activeScorerSyncs.get(user.id)
  const run = (async () => {
    let saved = 0
    const links = getParentPortalLinks(user)
    for (const link of links) {
      const journals = await readParentScorerOutboxes(user, link.id)
      for (const matchId of Object.keys(journals)) {
        for (;;) {
          const latest = (await readParentScorerOutboxes(user, link.id))[matchId]
          const command = latest?.pending?.[0]
          if (!command) break
          if (!explicitRetry && canReviewParentScorerActions(latest)) break
          try {
            const result = await applyParentScorerCommand(withSelectedParentLink(user, link), command, latest.baseMatch)
            await updateParentDocument(user, document => {
              const current = document.parentScorerOutboxes?.[link.id]?.[matchId]
              if (current?.pending?.[0]?.id !== command.id) throw new Error('The saved action queue changed. Reopen this match.')
              const baseMatch = result.match
              return { ...document, parentScorerOutboxes: { ...document.parentScorerOutboxes,
                [link.id]: { ...document.parentScorerOutboxes[link.id], [matchId]: {
                  ...current, baseMatch, pending: current.pending.slice(1), verifiedAt: new Date().toISOString(), error: '', errorCode: '',
                } },
              } }
            })
            saved += 1
          } catch (error) {
            await updateParentDocument(user, document => {
              const current = document.parentScorerOutboxes?.[link.id]?.[matchId]
              if (current?.pending?.[0]?.id !== command.id) return document
              return { ...document, parentScorerOutboxes: { ...document.parentScorerOutboxes,
                [link.id]: { ...document.parentScorerOutboxes[link.id], [matchId]: { ...current, error: error.message || 'Waiting for a connection.', errorCode: error.code || '' } },
              } }
            })
            break
          }
        }
      }
    }
    return { saved }
  })().finally(() => activeScorerSyncs.delete(user.id))
  activeScorerSyncs.set(user.id, run)
  return run
}

async function queueParentCommand(user, command) {
  let queued
  await updateParentDocument(user, (document) => {
    queued = enqueueParentOfflineCommand(document, command, { commandId: Crypto.randomUUID() })
    return queued.document
  })
  return queued.command
}

export async function queueParentMessageRead(user, linkId, message) {
  return queueParentCommand(user, {
    actorScope: user.id, childScope: linkId, entityId: message.id,
    expectedServerVersion: message.createdAt, payload: {}, type: 'message_read',
  })
}

export async function queueParentPollVote(user, linkId, poll, optionId, watchedMatch = false) {
  if (requiresWatchedMatch(poll) && watchedMatch !== true) throw new Error('Confirm "I watched the match" before voting.')
  return queueParentCommand(user, {
    actorScope: user.id, childScope: linkId, entityId: poll.id,
    expectedServerVersion: [poll.createdAt, poll.closesAt, poll.currentOptionIds?.join(',')].filter(Boolean).join(':'),
    payload: { optionId: normalize(optionId), watchedMatch: watchedMatch === true }, type: 'poll_vote',
  })
}

async function executeParentCommand(user, command) {
  const link = getParentPortalLinks(user).find((candidate) => candidate.id === command.childScope)
  if (!link) {
    const error = new Error('parent_link_unavailable')
    error.code = '42501'
    throw error
  }
  const scopedUser = withSelectedParentLink(user, link)
  if (command.type === 'message_read') return markParentMessageRead(scopedUser, command.entityId)
  if (command.type === 'poll_vote') return submitParentPollVote(scopedUser, command.entityId, command.payload.optionId, command.payload.watchedMatch === true)
  throw new Error('offline_command_invalid')
}

const activeSyncs = new Map()

export function syncParentOfflineCommands(user, { explicitRetry = false } = {}) {
  if (!activeSyncs.has(user.id)) {
    const coordinator = createParentSyncCoordinator({
      execute: (command) => executeParentCommand(user, command),
      readDocument,
      updateDocument,
    })
    const activeSync = coordinator.sync({ explicitRetry, userScope: user.id })
      .finally(() => { activeSyncs.delete(user.id) })
    activeSyncs.set(user.id, activeSync)
  }
  // The remote transaction is shared; each caller receives only its own player summary.
  return activeSyncs.get(user.id).then((result) => {
      const scopedSummary = getParentSyncSummary(result.document, user.selectedParentLinkId)
      return {
        ...result,
        ...scopedSummary,
        attentionItems: getParentSyncAttentionItems(result.document, user.selectedParentLinkId),
      }
    })
}

export async function readParentAttendanceCommands(user, link) {
  const guard = store.captureScopeGuard(user.id)
  const document = await readDocument(user.id)
  guard()
  if (document?.userScope !== user.id || !document.profile?.value?.parentPortalLinks?.some(item => item.id === link.id && item.playerId === link.playerId && item.linkType === 'parent')) throw new Error('Choose the original Parent account before opening saved attendance.')
  return document.attendanceCommands || []
}

export async function updateParentAttendanceCommands(user, link, change) {
  const guard = store.captureScopeGuard(user.id)
  const updated = await updateDocument(user.id, document => {
    guard()
    if (document?.userScope !== user.id || !document.profile?.value?.parentPortalLinks?.some(item => item.id === link.id && item.playerId === link.playerId && item.linkType === 'parent')) throw new Error('Choose the original Parent account before saving attendance.')
    return { ...document, attendanceCommands: change(document.attendanceCommands || []) }
  })
  guard()
  return updated.attendanceCommands
}
