import { getCoachOfflineReadPolicy } from '../../mobile-core/src/coachPhase31FCore.js'

const PAGE_CACHE_LIMIT = 512 * 1024
const RESOURCE_LIMIT = 96 * 1024
const resourceOrder = [
  'matchDayList', 'calendar', 'players', 'sessions', 'formations', 'phase31e:development',
  'phase31e:resources', 'phase31e:chat', 'phase31e:messages', 'phase31e:polls', 'phase31e:invites',
  'notifications', 'phase31e:invites:fixture', 'matchDayDetail', 'matchDayPlayers', 'calendarPlayers',
  'calendarResourceOptions', 'sessionPlayers', 'trainingEvents', 'trainingLocations',
  'formationPresets', 'formationPublications', 'phase31e:chat-closed', 'teamAdministration:reminders', 'teamAdministration:coaches', 'clubPromotion', 'partners', 'teamKits',
]
const priority = new Map(resourceOrder.map((name, index) => [name, index]))
const isPageResource = key => priority.has(key) || /^(playerDetail|playerStats|sessionDetail|(?:phase31e:)?chatMessages):/.test(key)
const fields = ['id', 'authorityId', 'authoritySource', 'clubId', 'teamId', 'role', 'roleRank', 'planKey', 'planStatus',
  'clubStatus', 'teamStatus', 'archivedAt', 'hasActivePlanAccess']
const scopeOf = context => JSON.stringify(fields.map(key => String(context?.[key] ?? '').trim()))
const stamp = value => value?.savedAt || ''

export function buildCoachPageSnapshots(document, byteLength) {
  const contexts = {}
  let remaining = PAGE_CACHE_LIMIT
  const memberships = new Map((document?.profile?.value?.coachContexts || []).map(context => [context.id, context]))
  const candidates = Object.entries(document?.contexts || {}).flatMap(([id, cache]) => {
    const context = memberships.get(id)
    if (!context || ['authorityId', 'authoritySource', 'clubId', 'teamId', 'role'].some(key =>
      String(cache[key] ?? '') !== String(context[key] ?? ''))) return []
    return Object.entries(cache.resourceMetadata || {}).flatMap(([key, meta]) =>
      isPageResource(key) && getCoachOfflineReadPolicy(key).cache && Object.hasOwn(cache.resources, key)
        ? [{ id, cache, context, key, meta }] : [])
  }).sort((left, right) => {
    const byPage = (priority.get(left.key) ?? priority.size) - (priority.get(right.key) ?? priority.size)
    return Number(!priority.has(left.key)) - Number(!priority.has(right.key))
      || stamp(right.meta).localeCompare(stamp(left.meta)) || byPage
  })
  // Older and larger entries still open through the existing offline archive.
  for (const { id, cache, context, key, meta } of candidates.slice(0, 150)) {
    const value = cache.resources[key]
    const recordedLength = Number(meta?.fingerprint?.split(':')[2])
    if (recordedLength > Math.min(remaining, RESOURCE_LIMIT) || Array.isArray(value) && value.length > 500) continue
    const size = byteLength({ [key]: value, meta }) + 128
    if (size > RESOURCE_LIMIT || size > remaining) continue
    if (!contexts[id]) {
      contexts[id] = { scope: scopeOf(context), resources: {}, resourceMetadata: {}, omitted: [] }
      remaining -= byteLength({ [id]: contexts[id] })
    }
    const target = contexts[id]
    target.resources[key] = value
    target.resourceMetadata[key] = meta
    remaining -= size
  }
  for (const { id, key } of candidates) {
    const cached = contexts[id]
    if (cached && !Object.hasOwn(cached.resources, key)) cached.omitted.push(key)
  }
  // Oversized indexes fall back to the original complete cache.
  if (byteLength(contexts) > PAGE_CACHE_LIMIT) return {}
  return contexts
}

export function createCoachPageSnapshots({ store, readRevision, peekDocument, byteLength, writeSnapshot = (...args) => store.write(...args), schedule = callback => setTimeout(callback, 40) }) {
  let currentUser = '', generation = 0, queued = false, refreshing = false, requested = false, publishedRevision = ''
  const refresh = async () => {
    queued = false
    if (refreshing || !currentUser || !requested) return
    refreshing = true
    requested = false
    const userId = currentUser
    const epoch = generation
    const current = () => userId === currentUser && epoch === generation
    try {
      const revision = await readRevision(userId)
      if (!current() || !revision || revision === publishedRevision) return
      const contexts = peekDocument(userId, document => buildCoachPageSnapshots(document, byteLength))
      if (!contexts || !current() || await readRevision(userId) !== revision || !current()) return
      const written = await writeSnapshot(userId, { pageRevision: revision, contexts }, current)
      if (written !== false && current()) publishedRevision = revision
    } finally {
      refreshing = false
      if (requested && !queued) queue()
    }
  }
  const queue = () => {
    if (queued || refreshing) return
    queued = true
    schedule(() => { void refresh().catch(() => {}) })
  }
  return {
    activate(userId) {
      if (userId === currentUser) return
      currentUser = userId
      generation += 1
      publishedRevision = ''
      requested = false
      store.activate(userId)
    },
    refresh(userId) {
      if (userId !== currentUser) return
      requested = true
      queue()
    },
    async read(userId, context, keys) {
      if (userId !== currentUser || !keys?.length || keys.some(key => !isPageResource(key))) return null
      const epoch = generation
      const current = () => currentUser === userId && epoch === generation
      const revision = await readRevision(userId)
      if (!revision || !current()) return null
      const { document: page } = await store.readSnapshot(userId, document => {
        const page = document.contexts?.[context.id]
        if (document.pageRevision !== revision || page?.scope !== scopeOf(context)
          || !Array.isArray(page.omitted) || keys.some(key => page.omitted.includes(key))) return null
        const included = keys.filter(key => Object.hasOwn(page.resources, key))
        if (!included.length) return null
        return {
          resources: Object.fromEntries(included.map(key => [key, page.resources[key]])),
          resourceMetadata: Object.fromEntries(included.map(key => [key, page.resourceMetadata[key]])),
          savedAt: included.map(key => stamp(page.resourceMetadata[key])).sort().at(-1),
          stale: true,
        }
      })
      return page && current() && await readRevision(userId) === revision && current() ? page : null
    },
    clear() {
      currentUser = ''
      generation += 1
      requested = false
      publishedRevision = ''
      return store.clear()
    },
  }
}
