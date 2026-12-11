import { useCallback, useEffect, useMemo, useState } from 'react'
import { createMatchDayOutbox, projectMatchDayOutbox } from '../../mobile-core/src/matchDayOutboxCore'
import { createCoachMatchDayCommandId, syncCoachMatchDayCommand } from '../../mobile-core/src/coachMatchDayData'
import { withMobileAsyncTimeout } from '../../mobile-core/src/http'
import { captureCoachMatchDayArchiveGuard, peekCoachMatchDayOutbox, readCoachMatchDayOutbox, updateCoachMatchDayOutbox } from './offline'
import { AppState } from 'react-native'

export function useCoachMatchDayOutbox({ user, context, matchId }) {
  const [syncState, setSyncState] = useState(null)
  const [state, setState] = useState(null)
  const userJson = JSON.stringify(user)
  const stableUser = useMemo(() => JSON.parse(userJson), [userJson])
  const scopeKey = JSON.stringify([user.id, context.id, context.authorityId, context.authoritySource, context.role, context.clubId, context.teamId, matchId || ''])
  const stableContext = useMemo(() => ({ id: context.id, authorityId: context.authorityId, authoritySource: context.authoritySource,
    clubId: context.clubId, teamId: context.teamId, role: context.role }),
  [context.id, context.authorityId, context.authoritySource, context.clubId, context.teamId, context.role])
  const controller = useMemo(() => matchId ? createMatchDayOutbox({
    key: `${stableUser.id}:${stableContext.id}:${matchId}`,
    read: () => readCoachMatchDayOutbox(stableUser.id, stableContext, matchId),
    readCommitted: () => readCoachMatchDayOutbox(stableUser.id, stableContext, matchId, { committedSnapshot: true }),
    readForOnlineCapture: kickoff => kickoff
      ? withMobileAsyncTimeout(() => readCoachMatchDayOutbox(stableUser.id, stableContext, matchId,
        { committedSnapshot: true, requireVerifiedArchive: true }),
      { timeoutMs: 4000, timeoutMessage: 'Saved Match Day actions are still loading. Try again shortly.' })
      : peekCoachMatchDayOutbox(stableUser.id, stableContext, matchId),
    update: change => updateCoachMatchDayOutbox(stableUser.id, stableContext, matchId, change),
    send: (command, baseMatch) => withMobileAsyncTimeout(() => syncCoachMatchDayCommand(stableUser, command, baseMatch), { timeoutMs: 35000 }),
    onChange: journal => setState({ scopeKey, journal }),
    onSyncStateChange: active => setSyncState(previous => active ? { scopeKey, active: true }
      : previous?.scopeKey === scopeKey ? { scopeKey, active: false } : previous),
  }) : null, [stableContext, matchId, scopeKey, stableUser])
  useEffect(() => {
    controller?.start()
    controller?.load().then(journal => {
      if (journal?.pending?.length && AppState.currentState === 'active') return controller.sync()
    }).catch(() => {})
    let polling = false
    const sync = () => {
      if (!controller || polling || AppState.currentState !== 'active') return
      polling = true
      void readCoachMatchDayOutbox(stableUser.id, stableContext, matchId, { committedSnapshot: true }).then(journal => {
        if (journal?.pending?.length && AppState.currentState === 'active') return controller.sync()
      }).catch(() => {}).finally(() => { polling = false })
    }
    const appState = AppState.addEventListener('change', state => { if (state === 'active') sync() })
    const interval = setInterval(sync, 15000)
    return () => { controller?.stop(); appState.remove(); clearInterval(interval) }
  }, [controller, matchId, stableContext, stableUser.id])
  const captureOnline = useCallback(async (input, match) => {
    const sendOnline = (command, baseMatch) => withMobileAsyncTimeout(
      signal => syncCoachMatchDayCommand(stableUser, command, baseMatch, { signal }), { abort: true, timeoutMs: 4000 })
    const guardArchive = captureCoachMatchDayArchiveGuard(stableUser.id)
    const receipt = await controller.captureOnline(input, match, sendOnline, guardArchive)
    if (receipt?.queued) void controller.sync().catch(() => {})
    else if (receipt) void controller.refresh(receipt.match, guardArchive).catch(() => {})
    return receipt
  }, [controller, stableUser])
  const enqueue = useCallback(async (kind, payload, { verifiedMatch, verifiedAt, tryOnline } = {}) => {
    if (!controller) throw new Error('Choose a fixture first.')
    const input = { id: createCoachMatchDayCommandId(), kind, payload, capturedAt: new Date().toISOString() }
    if (tryOnline && verifiedMatch) {
      const receipt = await captureOnline(input, verifiedMatch)
      if (receipt) return receipt
    }
    const journal = await controller.enqueue(input, verifiedMatch, verifiedAt)
    void controller.sync().catch(() => {})
    return { match: projectMatchDayOutbox(journal), queued: true }
  }, [captureOnline, controller])
  const kickoffOnline = useCallback(async match => {
    if (!controller) throw new Error('Choose a fixture first.')
    return captureOnline({ id: createCoachMatchDayCommandId(), kind: 'timer', payload: { action: 'start' } }, match)
  }, [captureOnline, controller])
  const refresh = useCallback(async match => {
    if (!controller) return null
    const journal = await controller.refresh(match)
    if (journal?.pending?.length) void controller.sync().catch(() => {})
    return journal
  }, [controller])
  const journal = state?.scopeKey === scopeKey ? state.journal : null
  return { enqueue, kickoffOnline, refresh, syncing: syncState?.scopeKey === scopeKey && syncState.active, correct: async (commandId, payload) => {
    await controller?.correctRejected({ commandId, payload, id: createCoachMatchDayCommandId() })
    await controller?.sync()
  }, discard: match => controller?.discardPending(match), review: (match, options) => controller?.reviewAgainstLatest(match, options), retry: () => controller?.sync({ retryRejected: true }), journal, projected: journal ? projectMatchDayOutbox(journal) : null }
}
