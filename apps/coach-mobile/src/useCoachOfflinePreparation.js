import { useEffect, useMemo, useRef } from 'react'
import { AppState, InteractionManager } from 'react-native'
import { withMobileAsyncTimeout } from '../../mobile-core/src/http'
import { COACH_PREPARATION_REFRESH_MS, createCoachPreparationRunner } from './coachOfflinePreparation'
import { createMatchDayOutbox } from '../../mobile-core/src/matchDayOutboxCore'
import { syncCoachMatchDayCommand } from '../../mobile-core/src/coachMatchDayData'
import { getPendingCoachMatchDays, readCoachMatchDayOutbox, readCoachOfflineReadiness, readCoachAccountPreparation, updateCoachMatchDayOutbox } from './offline'
import { notifyCoachOfflinePreparation, prepareCoachAccount } from './coachAccountOfflineService'
import { assertCoachAccountPreparationFinished } from './coachAccountOfflinePreparation'
import { coachPreparationScopeKey } from './coachAccountPreparationCoordinator'

export function useCoachOfflinePreparation({ user, contexts = null, context = null, activeContext = context, enabled, lastInteraction, foregroundBusy = false }) {
  const availableContexts = useMemo(() => contexts || (context ? [context] : []), [contexts, context])
  const latest = useRef({ user, contexts: availableContexts })
  useEffect(() => { latest.current = { user, contexts: availableContexts } }, [user, availableContexts])
  const userId = user?.id
  const scopeKey = coachPreparationScopeKey(userId, user?.isOfflineProfile ? 'offline' : 'online', availableContexts)
  const eligible = Boolean(enabled && user?.id && !user.isOfflineProfile && availableContexts.some(item => item.clubId))
  const selectedId = useRef('')
  const busy = useRef(foregroundBusy)
  useEffect(() => { busy.current = foregroundBusy }, [foregroundBusy])
  useEffect(() => { selectedId.current = activeContext?.id || '' }, [activeContext?.id])
  useEffect(() => {
    if (!eligible) return undefined
    const runner = createCoachPreparationRunner({
      isActive: () => AppState.currentState === 'active',
      refreshAfterSuccess: false,
      resumeDelayMs: COACH_PREPARATION_REFRESH_MS,
      run: async runnerIsCurrent => {
        const waitForForeground = async isCurrent => {
          while (isCurrent() && (busy.current || Date.now() - (lastInteraction?.current || 0) < 2000)) {
            await new Promise(resolve => setTimeout(resolve, 250))
          }
        }
        const yieldControl = async isCurrent => {
          await new Promise(resolve => setTimeout(resolve, 100))
          await waitForForeground(isCurrent)
        }
        await new Promise(resolve => InteractionManager.runAfterInteractions(resolve))
        await waitForForeground(runnerIsCurrent)
        if (!runnerIsCurrent()) return { cancelled: true }
        const current = latest.current
        const result = await prepareCoachAccount(current.user, current.contexts, selectedId.current, runnerIsCurrent, { yieldControl, reuseSaved: true })
        if (!result.cancelled && result.retryNeeded) throw new Error('Some club information still needs downloading.')
        return result
      },
    })
    const idleDelayMs = 15_000
    let idleAt = 0
    let idleTimer
    const refreshWhenIdle = () => {
      if (Date.now() >= idleAt) void runner.refresh()
    }
    const schedule = () => {
      clearTimeout(idleTimer)
      idleAt = Date.now() + idleDelayMs
      idleTimer = setTimeout(() => runner.refresh(), idleDelayMs)
    }
    schedule()
    const interval = setInterval(refreshWhenIdle, 30_000)
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') schedule()
      else { runner.pause(); notifyCoachOfflinePreparation(userId) }
    })
    return () => { runner.stop(); clearTimeout(idleTimer); clearInterval(interval); subscription.remove() }
  }, [scopeKey, eligible, userId, lastInteraction])
}

export async function syncCoachOfflineNow(user, context) {
  if (!user?.id || user.isOfflineProfile || !context?.clubId) throw new Error('Connect and choose your club before syncing.')
  const pending = await getPendingCoachMatchDays(user.id)
  for (const { contextId, matchId } of pending) {
    if (contextId !== context.id) continue
    const controller = createMatchDayOutbox({ key: `${user.id}:${contextId}:${matchId}`,
      read: () => readCoachMatchDayOutbox(user.id, context, matchId),
      update: change => updateCoachMatchDayOutbox(user.id, context, matchId, change),
      send: (command, baseMatch) => withMobileAsyncTimeout(() => syncCoachMatchDayCommand(user, command, baseMatch), { timeoutMs: 35000 }),
    })
    await controller.sync()
  }
  const contexts = user.coachContexts || [context]
  let foreground = AppState.currentState === 'active'
  const subscription = AppState.addEventListener('change', state => {
    if (state !== 'active') {
      foreground = false
      notifyCoachOfflinePreparation(user.id)
    }
  })
  let result
  try {
    result = await prepareCoachAccount(user, contexts, context.id, () => foreground)
  } finally { subscription.remove() }
  assertCoachAccountPreparationFinished(result, contexts)
  const statuses = await readCoachAccountPreparation(user.id, contexts)
  const confirmed = assertCoachAccountPreparationFinished(result, contexts, statuses)
  const state = await readCoachOfflineReadiness(user.id, context)
  if (state.pending) throw new Error(`${state.pending} saved changes still need attention. Open the affected match to review and sync them.`)
  if (result.retryNeeded) throw new Error('Some records or files still need downloading. Check the team statuses and retry while connected.')
  return { ...state, accountPreparation: { ...result, ...confirmed } }
}
