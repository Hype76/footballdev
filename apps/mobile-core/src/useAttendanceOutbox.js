import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import * as Crypto from 'expo-crypto'
import { createAttendanceOutbox, projectAttendanceChoice } from './attendanceOutboxCore'
import { executeAttendanceCommand } from './attendanceCommandData'

export function useAttendanceUiGuard(scope) {
  const current = useRef(null)
  useLayoutEffect(() => {
    const token = { scope, mounted: true }
    current.current = token
    return () => { token.mounted = false }
  }, [scope])
  return useCallback(() => {
    const token = current.current
    return () => token?.scope === scope && token === current.current && token.mounted
  }, [scope])
}

export function useAttendanceOutbox({ scope, read, update, notify, onConfirmed, subscribeNetwork }) {
  const [state, setState] = useState({ scope, commands: [], provisional: [], receipts: [], error: '' })
  const current = useRef(null)
  // Scope ownership changes only when React commits. An abandoned render must
  // never invalidate the committed account or revive an earlier scope's work.
  useLayoutEffect(() => {
    const token = { scope, active: true, online: false, lastSettled: '' }
    const isCurrent = () => token.active && current.current === token
    token.isCurrent = isCurrent
    token.engine = createAttendanceOutbox({ scope, isCurrent, makeId: () => Crypto.randomUUID(),
      read: () => token.read(), update: change => token.update(change),
      execute: executeAttendanceCommand,
      notify: (command, receipt) => token.notify?.(command, receipt),
      canSend: () => isCurrent() && token.online && AppState.currentState === 'active',
      onReaction: command => {
        if (!isCurrent()) return
        setState(previous => {
          const sameScope = previous.scope === scope
          const provisional = sameScope ? previous.provisional.filter(entry => entry.id !== command.id) : []
          return { scope, commands: sameScope ? previous.commands : [], receipts: sameScope ? previous.receipts : [], provisional: [...provisional, command], error: '' }
        })
      },
      onDiscard: command => {
        if (isCurrent()) setState(previous => ({ ...previous, provisional: previous.provisional.filter(entry => entry.id !== command.id) }))
      },
      onChange: commands => {
        if (!isCurrent()) return
        setState(previous => ({ scope, commands, receipts: previous.scope === scope ? previous.receipts : [], provisional: previous.scope === scope
          ? previous.provisional.filter(command => !commands.some(entry => entry.id === command.id)) : [], error: '' }))
        const settled = commands.filter(command => ['saved', 'conflict', 'obsolete'].includes(command.status)).map(command => `${command.status}:${command.id}`).join(':')
        if (settled && token.lastSettled !== settled) {
          token.lastSettled = settled
          Promise.resolve(token.onConfirmed?.()).catch(() => {})
        }
      },
      onReceipt: command => {
        if (!isCurrent()) return
        setState(previous => ({ scope, commands: previous.scope === scope ? previous.commands : [],
          provisional: previous.scope === scope ? previous.provisional.filter(entry => entry.id !== command.id) : [],
          receipts: [...(previous.scope === scope ? previous.receipts.filter(entry => entry.targetKey !== command.targetKey) : []), command], error: '' }))
        void Promise.resolve().then(() => { if (isCurrent()) return token.onConfirmed?.() }).catch(() => {})
      },
    })
    current.current = token
    return () => { token.active = false }
  }, [scope])
  useLayoutEffect(() => {
    const token = current.current
    if (token?.active && token.scope === scope) Object.assign(token, { read, update, notify, onConfirmed, subscribeNetwork })
  }, [scope, read, update, notify, onConfirmed, subscribeNetwork])
  useEffect(() => {
    const token = current.current
    if (!token?.isCurrent() || token.scope !== scope) return undefined
    const recover = () => {
      if (!token.isCurrent()) return Promise.resolve()
      return token.engine.recover().then(() => token.isCurrent() ? token.engine.sync() : undefined).catch(() => {
        // A passive startup read must not interrupt the user with a modal. If
        // storage is still unavailable, the attempted response remains on the
        // current screen and enqueue reports the actionable error instead.
      })
    }
    // Parent supplies its existing native listener. Coach has no NetInfo native
    // module: foreground, periodic and explicit retries remain safe and durable.
    token.online = !token.subscribeNetwork
    void recover()
    const network = token.subscribeNetwork?.(value => {
      if (!token.isCurrent()) return
      token.online = value.isConnected === true && value.isInternetReachable !== false
      if (token.online) void recover()
    }) || (() => {})
    const app = AppState.addEventListener('change', value => { if (value === 'active') void recover() })
    const interval = setInterval(() => { if (token.online && AppState.currentState === 'active') void recover() }, 30000)
    return () => { network(); app.remove(); clearInterval(interval) }
  }, [scope])
  const capture = () => {
    const token = current.current
    if (!token?.isCurrent() || token.scope !== scope) throw new Error('The attendance account changed. Reopen the original workspace.')
    return token
  }
  const commands = state.scope === scope ? [...state.commands, ...state.provisional, ...state.receipts] : []
  const reconcile = useCallback(preparations => {
    const token = current.current
    if (!token?.isCurrent() || token.scope !== scope) return Promise.resolve()
    return token.engine.reconcile(preparations).catch(() => {})
  }, [scope])
  return { commands, error: state.scope === scope ? state.error : '',
    project: (item, fallbackChoice) => projectAttendanceChoice(item, commands, scope, fallbackChoice),
    enqueue: async (preparation, response, label, options) => {
      const token = capture()
      try { return await token.engine.enqueue(preparation, response, label, options) }
      catch (error) {
        if (token.isCurrent()) setState(previous => ({ ...previous, scope, error: error.message || 'This answer could not be saved on the phone. The screen remains open.' }))
        throw error
      }
    },
    retry: () => {
      const token = capture()
      return token.engine.sync({ explicitRetry: true }).catch(error => {
        if (token.isCurrent()) setState(previous => ({ ...previous, error: error.message || 'Saved attendance could not sync. Retry when connected.' }))
      })
    },
    review: id => {
      const token = capture()
      if (state.scope === scope && state.receipts.some(command => command.id === id)) {
        setState(previous => previous.scope === scope ? { ...previous, receipts: previous.receipts.filter(command => command.id !== id) } : previous)
        return Promise.resolve()
      }
      return token.engine.review(id).catch(error => {
        if (token.isCurrent()) setState(previous => ({ ...previous, error: error.message || 'This answer still needs review.' }))
      })
    },
    reconcile,
  }
}
