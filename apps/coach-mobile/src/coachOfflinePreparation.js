import { isMobileRouteAllowed } from '../../mobile-core/src/matchdayPolicyCore.js'

export const COACH_PREPARATION_REFRESH_MS = 5 * 60 * 1000

function isPermissionDenied(error) {
  return error?.code === '42501' || error?.status === 403 || error?.statusCode === 403
    || /permission denied|row.level security|not authori[sz]ed/i.test(String(error?.message || error || ''))
}

export async function prepareCoachTeamOverview({ user, context, readResources, createSaver, getHome, getInvites, isCurrent, includeHome = true, includeInvites = true, now = Date.now }) {
  const saved = await readResources(user.id, context)
  if (!isCurrent()) return
  const keys = includeHome ? { home: getHome } : {}
  if (includeInvites && isMobileRouteAllowed(user, 'invites', user.matchdayPolicy)) keys['phase31e:invites'] = getInvites
  const entries = Object.entries(keys).filter(([key]) => {
    const metadata = saved?.resourceMetadata?.[key]
    const checkedAt = Date.parse(metadata?.checkedAt || metadata?.savedAt)
    return !saved?.resources?.[key] || !Number.isFinite(checkedAt) || now() - checkedAt >= COACH_PREPARATION_REFRESH_MS
  })
  if (!entries.length) return
  const save = createSaver(user, context, { expectedResourceMetadata: saved?.resourceMetadata || {}, isCurrent })
  const updates = {}
  let retry = false
  await Promise.all(entries.map(async ([key, load]) => {
    try {
      const value = await load(user, context)
      if (key === 'home' && value.errors?.length) {
        retry = true
        if (value.errors.some(isPermissionDenied)) updates[key] = null
        else if (!saved?.resources?.[key]) updates[key] = value
      } else updates[key] = value
    } catch (error) {
      if (isPermissionDenied(error)) updates[key] = null
      retry = true
    }
  }))
  if (!isCurrent()) return
  if (Object.keys(updates).length) await save(updates)
  if (retry) throw new Error('Some Coach Team information could not refresh.')
}

async function runPreparationLoads(loads, concurrency = 3) {
  const entries = Object.entries(loads)
  const results = {}
  let next = 0
  const worker = async () => {
    while (next < entries.length) {
      const [name, load] = entries[next++]
      try { results[name] = { status: 'fulfilled', value: await load() } }
      catch (reason) { results[name] = { status: 'rejected', reason } }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, worker))
  const failed = Object.values(results).find((result) => result.status === 'rejected')
  if (failed) throw failed.reason
  return Object.fromEntries(Object.entries(results).map(([name, result]) => [name, result.value]))
}

export async function prepareCoachOfflineData({ user, context, dependencies, isCurrent = () => true, now = Date.now, force = false }) {
  const { readResources, readOutbox, saveResources, getPlayers, getDevelopment, getCalendar, getMatches, getMatch, updateOutbox } = dependencies
  const saved = await readResources(user.id, context)
  const allowed = route => isMobileRouteAllowed(user, route, user?.matchdayPolicy)
  const keys = [['players', 'players'], ['phase31e:development', 'development'], ['calendar', 'calendar'], ['matchDayList', 'matchday']]
    .filter(([, route]) => allowed(route)).map(([key]) => key)
  const isFresh = key => !force && saved?.resources?.[key] !== undefined && now() - Date.parse(saved?.resourceMetadata?.[key]?.checkedAt || saved?.resourceMetadata?.[key]?.savedAt) < COACH_PREPARATION_REFRESH_MS
  const fresh = keys.every(isFresh)
  if (!isCurrent()) return { cancelled: true }
  if (fresh) {
    const today = new Date(now()).toISOString().slice(0, 10)
    const required = (allowed('matchday') ? saved?.resources?.matchDayList || [] : []).filter(match => !['completed', 'cancelled', 'deleted'].includes(match.status) && match.matchDate >= today).sort((a, b) => a.matchDate.localeCompare(b.matchDate)).slice(0, 8)
    const journals = await Promise.all(required.map(match => readOutbox(user.id, context, match.id)))
    if (journals.every(journal => journal?.baseMatch && (journal.pending?.length || now() - Date.parse(journal.verifiedAt) < COACH_PREPARATION_REFRESH_MS))) return { skipped: true }
  }
  const save = async resources => { if (isCurrent()) await saveResources(user.id, context, resources) }
  const loaded = await runPreparationLoads({
    players: async () => {
      const value = !allowed('players') ? [] : isFresh('players') ? saved.resources.players : await getPlayers(user)
      if (allowed('players') && !isFresh('players')) await save({ players: value, calendarPlayers: value, matchDayPlayers: value })
      return value
    },
    calendar: async () => {
      const value = !allowed('calendar') ? [] : isFresh('calendar') ? saved.resources.calendar : await getCalendar(user)
      if (allowed('calendar') && !isFresh('calendar')) await save({ calendar: value })
      return value
    },
    matches: async () => !allowed('matchday') ? [] : isFresh('matchDayList') ? saved.resources.matchDayList : getMatches(user),
    development: async () => {
      const value = !allowed('development') ? null : isFresh('phase31e:development') ? saved.resources['phase31e:development'] : await getDevelopment(user)
      if (allowed('development') && !isFresh('phase31e:development')) await save({ 'phase31e:development': value })
      return value
    },
  })
  if (!isCurrent()) return { cancelled: true }
  const matches = loaded.matches
  const today = new Date(now()).toISOString().slice(0, 10)
  const upcoming = matches.filter(match => !['completed', 'cancelled', 'deleted'].includes(match.status) && match.matchDate >= today)
    .sort((a, b) => a.matchDate.localeCompare(b.matchDate)).slice(0, 8)
  for (const match of upcoming) {
    if (!isCurrent()) return { cancelled: true }
    const journal = await readOutbox(user.id, context, match.id)
    if (journal?.baseMatch && (journal.pending?.length || !force && now() - Date.parse(journal.verifiedAt) < COACH_PREPARATION_REFRESH_MS)) continue
    const detail = await getMatch(user, match.id)
    if (!isCurrent()) return { cancelled: true }
    await updateOutbox(user.id, context, detail.id, previous => {
      if (!isCurrent() || previous?.pending?.length) return previous
      return { baseMatch: detail, pending: [], verifiedAt: new Date(now()).toISOString(), error: '' }
    })
  }
  // Only mark preparation fresh after all fixtures succeed. Partial runs retry.
  if (allowed('matchday') && !isFresh('matchDayList')) await save({ matchDayList: matches })
  return { saved: isCurrent(), fixtures: upcoming.length }
}

export function createCoachPreparationRunner({ run, isActive, now = Date.now, refreshAfterSuccess = true, resumeDelayMs = 0 }) {
  let running = false
  let stopped = false
  let retryAt = 0
  let consecutiveFailures = 0
  let lastSuccessAt = -Infinity
  let generation = 0
  return {
    async refresh() {
      if (stopped || running || !isActive() || now() < retryAt) return
      running = true
      const captured = generation
      try {
        const result = await run(() => !stopped && captured === generation && isActive())
        if (captured !== generation || stopped) return
        if (!result?.cancelled) {
          consecutiveFailures = 0
          lastSuccessAt = now()
        }
        retryAt = result?.cancelled ? 0 : refreshAfterSuccess ? now() + COACH_PREPARATION_REFRESH_MS : Infinity
      } catch {
        if (captured === generation) {
          consecutiveFailures += 1
          retryAt = now() + Math.min(30_000 * 2 ** (consecutiveFailures - 1), COACH_PREPARATION_REFRESH_MS)
        }
      }
      finally { running = false }
    },
    pause() { generation += 1; if (!consecutiveFailures) retryAt = Math.max(0, lastSuccessAt + resumeDelayMs) },
    stop() { stopped = true },
  }
}
