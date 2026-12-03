import {
  boundCoachOfflineResource,
  COACH_PHASE_31F_CACHE_SCHEMA_VERSION,
  COACH_PHASE_31F_MAX_CACHE_BYTES,
  getCoachCacheByteLength,
  getCoachCacheFingerprint,
  getCoachOfflineReadPolicy,
} from './coachPhase31FCore.js'

function normalize(value) {
  return String(value ?? '').trim()
}

function normalizeContext(value) {
  if (value && typeof value === 'object') {
    return {
      authorityId: normalize(value.authorityId),
      authoritySource: normalize(value.authoritySource),
      clubId: normalize(value.clubId),
      contextId: normalize(value.id || value.contextId),
      role: normalize(value.role),
      teamId: normalize(value.teamId),
    }
  }
  return { authorityId: '', authoritySource: '', clubId: '', contextId: normalize(value), role: '', teamId: '' }
}

function resourceTimestamp(metadata = {}) {
  const timestamp = Date.parse(metadata.checkedAt || metadata.savedAt || '')
  return Number.isFinite(timestamp) ? timestamp : 0
}

function isProtectedCoachOfflineResource(resourceKey) {
  return normalize(resourceKey).replace(/^phase31e:/, '') === 'formation'
}

export function recoverCoachOfflineCacheSpace(document, { retainContextId = '', retainResourceKeys = [], maxBytes = COACH_PHASE_31F_MAX_CACHE_BYTES } = {}) {
  if (getCoachCacheByteLength(document) <= maxBytes) return document
  const retainedKeys = new Set(retainResourceKeys.map(normalize))
  const contexts = Object.fromEntries(Object.entries(document.contexts || {}).map(([contextId, entry]) => [contextId, {
    ...entry,
    resourceMetadata: { ...(entry.resourceMetadata || {}) },
    resources: { ...(entry.resources || {}) },
  }]))
  const candidates = Object.entries(contexts).flatMap(([contextId, entry]) => Object.keys(entry.resources).map((resourceKey) => ({
    contextId,
    resourceKey,
    savedAt: resourceTimestamp(entry.resourceMetadata?.[resourceKey]),
  })).filter((candidate) => getCoachOfflineReadPolicy(candidate.resourceKey).cache
    && !(candidate.contextId === retainContextId && retainedKeys.has(normalize(candidate.resourceKey)))
    && !isProtectedCoachOfflineResource(candidate.resourceKey)
    && !(candidate.resourceKey.startsWith('playerStats:') && contexts[candidate.contextId].resources[candidate.resourceKey]?.denied === true)
    && !(['development', 'players'].includes(normalize(candidate.resourceKey).replace(/^phase31e:/, ''))
      && Object.values(document.developmentDrafts?.[candidate.contextId]?.items || {}).some(draft => draft.status !== 'synced'))))
    .sort((left, right) => left.savedAt - right.savedAt || left.contextId.localeCompare(right.contextId) || left.resourceKey.localeCompare(right.resourceKey))
  const next = { ...document, contexts }
  for (const candidate of candidates) {
    delete contexts[candidate.contextId].resources[candidate.resourceKey]
    delete contexts[candidate.contextId].resourceMetadata[candidate.resourceKey]
    if (getCoachCacheByteLength(next) <= maxBytes) return next
  }
  throw new Error('offline_cache_payload_too_large')
}

export function createCoachOfflineDocument({ userScope }) {
  const scope = normalize(userScope)
  if (!scope) throw new Error('offline_profile_scope_mismatch')
  return {
    cacheSchemaVersion: COACH_PHASE_31F_CACHE_SCHEMA_VERSION,
    contexts: {},
    profile: null,
    updatedAt: '',
    userScope: scope,
  }
}

export function getCoachOfflineProfile(document, userScope) {
  const expectedScope = normalize(userScope)
  const profile = document?.profile?.value
  if (!expectedScope || normalize(document?.userScope) !== expectedScope) return null
  if (!profile || normalize(profile.id) !== expectedScope) return null
  return profile
}

export function setCoachOfflineProfile(document, profile, now = new Date().toISOString(), maxBytes = COACH_PHASE_31F_MAX_CACHE_BYTES) {
  const userScope = normalize(document?.userScope)
  if (!userScope || normalize(profile?.id) !== userScope) throw new Error('offline_profile_scope_mismatch')
  const next = {
    ...document,
    cacheSchemaVersion: COACH_PHASE_31F_CACHE_SCHEMA_VERSION,
    contexts: Object.fromEntries(Object.entries(document.contexts || {}).filter(([id, entry]) =>
      (profile.coachContexts || []).some((context) => context.id === id && ['authorityId', 'authoritySource', 'clubId', 'role', 'teamId'].every((field) =>
        !normalize(entry[field]) || normalize(entry[field]) === normalize(context[field]),
      )),
    )),
    profile: {
      retrievedAt: now,
      value: profile,
    },
    updatedAt: now,
  }
  return recoverCoachOfflineCacheSpace(next, { maxBytes })
}

export function getCoachOfflineResources(document, contextId) {
  const expected = normalizeContext(contextId)
  const key = expected.contextId
  if (!document || !key || normalize(document.userScope) === '') return null
  const entry = document.contexts?.[key]
  if (!entry || normalize(entry.contextId) !== key) return null
  if (expected.authorityId && normalize(entry.authorityId) !== expected.authorityId) return null
  if (expected.authoritySource && normalize(entry.authoritySource) !== expected.authoritySource) return null
  if (expected.clubId && normalize(entry.clubId) !== expected.clubId) return null
  if (expected.role && normalize(entry.role) !== expected.role) return null
  if (expected.teamId !== '' && normalize(entry.teamId) !== expected.teamId) return null
  return {
    authorityId: normalize(entry.authorityId),
    authoritySource: normalize(entry.authoritySource),
    cacheSchemaVersion: Number(document.cacheSchemaVersion || 1),
    clubId: normalize(entry.clubId),
    contextId: key,
    resourceMetadata: entry.resourceMetadata || {},
    resources: entry.resources || {},
    savedAt: normalize(entry.savedAt),
    stale: true,
    role: normalize(entry.role),
    teamId: normalize(entry.teamId),
  }
}

export function setCoachOfflineResources(document, contextId, resources, now = new Date().toISOString(), maxBytes = COACH_PHASE_31F_MAX_CACHE_BYTES) {
  const expected = normalizeContext(contextId)
  const key = expected.contextId
  if (!document?.userScope || !key) throw new Error('offline_context_scope_mismatch')
  const previous = document.contexts?.[key] || {}
  const scopeChanged = Boolean(
    (expected.authorityId && normalize(previous.authorityId) !== expected.authorityId)
    || (expected.authoritySource && normalize(previous.authoritySource) !== expected.authoritySource)
    || (expected.clubId && normalize(previous.clubId) !== expected.clubId)
    || (expected.role && normalize(previous.role) !== expected.role)
    || (expected.teamId && normalize(previous.teamId) !== expected.teamId)
  )
  const nextResources = scopeChanged ? {} : { ...(previous.resources || {}) }
  const nextMetadata = scopeChanged ? {} : { ...(previous.resourceMetadata || {}) }
  const updates = { ...resources }
  for (const [resourceKey, profile] of Object.entries(updates)) {
    const playerId = profile?.player?.id
    if (!playerId || resourceKey !== 'playerDetail:' + playerId || !getCoachOfflineReadPolicy(resourceKey).cache) continue
    const statsKey = 'playerStats:' + playerId
    const previousProfile = nextResources[resourceKey]
    const legacyStats = profile.matchStats?.season ? profile.matchStats
      : previousProfile?.player?.id === playerId ? previousProfile.matchStats : null
    if (legacyStats?.season && !Object.hasOwn(updates, statsKey) && !Object.hasOwn(nextResources, statsKey)) {
      updates[statsKey] = { playerId, stats: legacyStats }
    }
    // Account preparation can still supply the previous combined DTO.
    // Once split, background writes must not recreate its embedded copy.
    if (profile.matchStats) updates[resourceKey] = { ...profile, matchStats: null, matchStatsError: '' }
  }
  for (const [resourceKey, value] of Object.entries(updates)) {
    if (!value?.playerId || value.denied !== true || resourceKey !== 'playerStats:' + value.playerId || !getCoachOfflineReadPolicy(resourceKey).cache) continue
    const profileKey = 'playerDetail:' + value.playerId
    const profile = updates[profileKey] ?? nextResources[profileKey]
    // Remove the legacy embedded copy in the same commit as the denial.
    // Evicting the separate denial later cannot bring those old stats back.
    if (profile?.player?.id === value.playerId && profile.matchStats) {
      updates[profileKey] = { ...profile, matchStats: null, matchStatsError: '' }
    }
  }
  let changed = scopeChanged
  for (const [resourceKey, value] of Object.entries(updates)) {
    const policy = getCoachOfflineReadPolicy(resourceKey)
    if (!policy.cache) continue
    const bounded = boundCoachOfflineResource(resourceKey, value)
    const fingerprint = getCoachCacheFingerprint(resourceKey === 'home' && bounded
      ? Object.fromEntries(Object.entries(bounded).filter(([field]) => field !== 'savedAt'))
      : bounded)
    if (nextMetadata[resourceKey]?.fingerprint === fingerprint) {
      const previousCheck = nextMetadata[resourceKey].checkedAt || nextMetadata[resourceKey].savedAt
      if (Date.parse(now) - Date.parse(previousCheck) >= 30_000) {
        changed = true
        nextMetadata[resourceKey] = { ...nextMetadata[resourceKey], checkedAt: now }
      }
      continue
    }
    changed = true
    nextResources[resourceKey] = bounded
    nextMetadata[resourceKey] = { fingerprint, savedAt: now, checkedAt: now, sensitivity: policy.sensitivity }
  }
  const retainedResourceKeys = Object.keys(resources || {}).filter((resourceKey) => getCoachOfflineReadPolicy(resourceKey).cache)
  if (!changed) return recoverCoachOfflineCacheSpace(document, { retainContextId: key, retainResourceKeys: retainedResourceKeys, maxBytes })
  const next = {
    ...document,
    cacheSchemaVersion: COACH_PHASE_31F_CACHE_SCHEMA_VERSION,
    contexts: {
      ...(document.contexts || {}),
      [key]: {
        authorityId: expected.authorityId || normalize(previous.authorityId),
        authoritySource: expected.authoritySource || normalize(previous.authoritySource),
        clubId: expected.clubId || normalize(previous.clubId),
        contextId: key,
        resourceMetadata: nextMetadata,
        resources: nextResources,
        savedAt: now,
        role: expected.role || normalize(previous.role),
        teamId: expected.teamId || normalize(previous.teamId),
      },
    },
    updatedAt: now,
  }
  return recoverCoachOfflineCacheSpace(next, {
    retainContextId: key,
    retainResourceKeys: retainedResourceKeys,
    maxBytes,
  })
}
