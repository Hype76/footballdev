import { getCoachCalendarResources } from './coachCalendarData'
import { getCoachHomeChatSummary, getCoachDevelopmentSummary, getCoachInvitesAndAvailability, getCoachHomePollSummary } from './coachPhase31EData'
import { readMobileResource } from './mobileResourceCache'
import { buildCoachHomeOperationalSnapshot, mergeCoachHomeOperationalSnapshots } from './coachPhase31GCore'
import { getCoachMatchDays, getCoachSessions } from './data'
import { withMobileAsyncTimeout } from './http'
import { isMobileRouteAllowed } from './matchdayPolicyCore.js'
import { createCoachHomeReadClient } from './supabase'

function sourceError(name, result) {
  if (result.status !== 'rejected') return ''
  const reason = result.reason
  const denied = reason?.code === '42501' || reason?.status === 403 || reason?.statusCode === 403
  return `${name}:${denied ? 'permission denied' : String(reason?.message || 'unavailable')}`
}

export async function getCoachPhase31GHomeSnapshot(user) {
  const [primary, attention] = await Promise.all([
    getCoachPhase31GPrimaryHomeSnapshot(user),
    getCoachPhase31GAttentionSnapshot(user),
  ])
  return mergeCoachHomeOperationalSnapshots(primary, attention)
}

export function mergeCoachPhase31GHomeSnapshots(primary, attention) {
  return mergeCoachHomeOperationalSnapshots(primary, attention)
}

export async function getCoachPhase31GPrimaryHomeSnapshot(user, onProgress, onTiming, observe) {
  const names = ['matches', 'sessions', 'calendar']
  const routes = ['matchday', 'sessions', 'calendar']
  const allowed = routes.map(route => isMobileRouteAllowed(user, route, user?.matchdayPolicy))
  const client = allowed.some(Boolean) ? createCoachHomeReadClient(user.id) : undefined
  const partial = {}
  const sourceStates = Object.fromEntries(names.map(name => [name, 'pending']))
  const publish = () => onProgress?.({ ...buildCoachHomeOperationalSnapshot(partial), sourceStates: { ...sourceStates } })
  const started = {}
  const timed = (name, loader) => {
    started[name] = Date.now()
    return withMobileAsyncTimeout(loader).then(
      value => { onTiming?.(name, Date.now() - started[name], 'success'); return value },
      error => { onTiming?.(name, Date.now() - started[name], 'error'); throw error },
    )
  }
  const results = await Promise.allSettled([
    () => getCoachMatchDays(user, observe, client),
    () => getCoachSessions(user, observe, client),
    () => getCoachCalendarResources(user, { homeSummary: true, includeDetails: false, observe, homeClient: client }),
  ].map((loader, index) => (allowed[index] ? timed(names[index], loader) : Promise.resolve([])).then(value => {
    partial[names[index]] = value
    sourceStates[names[index]] = 'ready'
    publish()
    return value
  }, error => {
    sourceStates[names[index]] = error?.code === '42501' || error?.status === 403 || error?.statusCode === 403 || /permission denied|row.level security|not authori[sz]ed/i.test(String(error?.message || '')) ? 'denied' : 'failed'
    publish()
    throw error
  })))
  const values = Object.fromEntries(results.map((result, index) => [names[index], result.status === 'fulfilled' ? result.value : null]))
  const errors = results.map((result, index) => sourceError(names[index], result)).filter(Boolean)
  if (!values.matches && !values.sessions && !values.calendar) {
    const denied = results.find((result, index) => result.status === 'rejected' && sourceStates[names[index]] === 'denied')
    throw denied?.reason || results.find(result => result.status === 'rejected')?.reason || new Error('Coach operational summary could not be loaded.')
  }
  return { ...buildCoachHomeOperationalSnapshot({ ...values, errors }), sourceStates: { ...sourceStates } }
}

export async function getCoachPhase31GAttentionSnapshot(user, { force = true, onTiming, onSource, readLocalDevelopmentDrafts = async () => ({}), joinPending = true, isolatePending = false } = {}) {
  const names = ['development', 'chatRooms', 'polls', 'invites']
  const routes = ['development', 'chat', 'polls', 'invites']
  const timed = (name, loader) => {
    const startedAt = Date.now()
    return withMobileAsyncTimeout(loader).then(
      value => { onTiming?.(name, Date.now() - startedAt, 'success'); return value },
      error => { onTiming?.(name, Date.now() - startedAt, 'error'); throw error },
    )
  }
  const results = await Promise.allSettled([
    async () => {
      const [development, localDevelopmentDrafts] = await Promise.all([
        readMobileResource(user, 'coach:development-open-summary', () => withMobileAsyncTimeout(() => getCoachDevelopmentSummary(user)), { force, joinPending, isolatePending }),
        readLocalDevelopmentDrafts(),
      ])
      return { ...development, localDevelopmentDrafts: Object.values(localDevelopmentDrafts || {}) }
    },
    () => readMobileResource(user, 'coach:home-chat-summary', () => withMobileAsyncTimeout(signal => getCoachHomeChatSummary(user, { signal }), { abort: true }), { force, joinPending, isolatePending }),
    () => readMobileResource(user, 'coach:home-poll-summary', () => withMobileAsyncTimeout(() => getCoachHomePollSummary(user)), { force, joinPending, isolatePending }),
    () => readMobileResource(user, 'coach:home-availability-summary', () => withMobileAsyncTimeout(signal => getCoachInvitesAndAvailability(user, { summaryOnly: true, signal }), { abort: true }), { force, joinPending, isolatePending, maxAgeMs: 180_000 }),
  ].map((loader, index) => {
    if (!isMobileRouteAllowed(user, routes[index], user?.matchdayPolicy)) return null
    const name = names[index]
    return timed(name, loader).then(value => {
      onSource?.(name, { value })
      return value
    }, error => {
      onSource?.(name, { error })
      throw error
    })
  }))
  const values = Object.fromEntries(results.map((result, index) => [names[index], result.status === 'fulfilled' ? result.value : null]))
  const errors = results.map((result, index) => sourceError(names[index], result)).filter(Boolean)
  return buildCoachHomeOperationalSnapshot({ ...values, localDevelopmentDrafts: values.development?.localDevelopmentDrafts, errors })
}
