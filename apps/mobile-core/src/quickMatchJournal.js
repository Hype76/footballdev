import { applyQuickCommand, QUICK_BATCH_LIMIT, QUICK_CORE_VERSION } from './quickMatchCore.js'

const empty = () => ({ sessions: [], pending: [], players: [], offset: 0, serial: 0, frozen: 0 })
const eventLink = event => event ? { id: event.id, kind: event.kind, occurrenceDate: event.occurrenceDate } : null
export const matchesQuickEvent = (session, event) => !event || (session.eventId === event.id
  && session.eventKind === event.kind && session.occurrenceDate === event.occurrenceDate)
const withSession = (items, session) => [session, ...items.filter(item => item.id !== session.id)]
const active = item => item.state.status === 'active'
const sending = new Map()

// While running, elapsed time is independent of wall-clock edits. A new app
// process restores the last saved timestamps and offset from the journal.
export function quickDeviceClock(wall = Date.now, monotonic = () => globalThis.performance?.now?.()) {
  const start = wall(), uptime = monotonic()
  if (!Number.isFinite(uptime)) return wall
  return () => Math.round(start + Math.max(0, monotonic() - uptime))
}

function append(journal, session, command, event, atMs, players) {
  const start = command.type === 'start'
  const current = start ? null : journal.sessions.find(item => item.id === session?.id)
  if (start && (journal.sessions.some(active) || (event && journal.sessions.some(item => matchesQuickEvent(item, event))))) {
    throw new Error('A match is already saved. Open History to resume it.')
  }
  if (!start && (!current || current.revision !== session.revision || !matchesQuickEvent(current, event))) {
    throw new Error('The score has changed. Check the match before trying again.')
  }
  const revision = current?.revision || 0
  const id = current?.id || command.id
  const time = Math.max(atMs, current?.lastAt || 0, current?.state.games[current.state.games.length - 1].runningSinceMs || 0)
  const state = applyQuickCommand(current?.state ?? null, command, time, players.map(player => player.id))
  const item = { ...current, id, state, revision: revision + 1, lastAt: time, createdAt: current?.createdAt || new Date(time).toISOString(),
    eventId: current?.eventId || event?.id || null, eventKind: current?.eventKind || event?.kind || null,
    occurrenceDate: current?.occurrenceDate || event?.occurrenceDate || null }
  const entry = { id, revision, command, atMs: time, event: start ? eventLink(event) : null }
  return { ...journal, serial: journal.serial + 1, players, sessions: withSession(journal.sessions, item), pending: [...journal.pending, entry] }
}

function freeze(journal) {
  if (!journal?.pending.length || journal.frozen) return journal
  // Do not grow an in-flight batch after a lost response, even across an app restart.
  const end = journal.pending.findIndex(item => item.id !== journal.pending[0].id)
  return { ...journal, frozen: Math.min(QUICK_BATCH_LIMIT, end < 0 ? journal.pending.length : end) }
}

function acknowledge(journal, first, size, result) {
  if (journal?.pending[0]?.command.id !== first.command.id || journal.frozen !== size) return journal
  const accepted = first.revision + size
  const saved = result.session
  if (!saved || saved.id !== first.id || result.accepted !== accepted || saved.revision < accepted) {
    throw new Error('The score could not be confirmed.')
  }
  const pending = journal.pending.slice(size)
  const more = pending[0]?.id === saved.id
  const conflict = more && saved.revision !== accepted
  const projected = journal.sessions.find(item => item.id === saved.id)
  // A later tap may already be visible. Never replace it with an earlier response.
  const session = more ? projected : saved
  return { ...journal, serial: journal.serial + 1, frozen: 0, pending,
    sessions: withSession(journal.sessions, session), problem: conflict ? 409 : null }
}

// A single writer owns each device/team queue. The network is never inside a storage transaction.
export function createQuickMatchJournal({ storage, load, send, uuid, actorId, online, now = Date.now }) {
  let local = null, live = [], fallback = [], error = '', warning = '', offline = false
  let view, loading, stopped = false, requestId = 0
  let comparison = null
  const emit = () => {
    if (!view || stopped) return
    const journal = local || empty()
    const sessions = [...journal.sessions, ...live.filter(item => !journal.sessions.some(other => other.id === item.id))]
    view.show({ ...journal, sessions: sessions.filter(item => matchesQuickEvent(item,view.event)),
      players: journal.players.length || journal.rosterKnown ? journal.players : fallback,
      blocked: Boolean(view.event && sessions.some(item => active(item) && !matchesQuickEvent(item,view.event))),
      error, warning, comparison, offline: offline || !online(), ready: Boolean(local) })
  }
  const remember = value => {
    if (value && (!local || value.serial >= local.serial)) local = value
    emit()
  }
  const read = async () => {
    const journal = await storage.read() || empty()
    remember(journal)
    return journal
  }
  const change = async fn => {
    const journal = await storage.update(previous => fn(previous || empty()))
    remember(journal)
    return journal
  }
  const compare = async journal => {
    if (!journal?.problem || !journal.pending.length || stopped || !online() || journal.problem === 403) return
    const entry = journal.pending[0]
    try {
      const remote = await load(null)
      if (stopped || local?.pending[0]?.command.id !== entry.command.id || local.problem !== journal.problem) return
      const saved = remote.sessions.find(item => item.id === entry.id) || remote.sessions.find(active)
      const ids = new Set(remote.players.map(player => player.id))
      const missingIds = !remote.rosterUnavailable && journal.problem === 400
        ? [...new Set(journal.pending.filter(item => item.id === entry.id).flatMap(item => [item.command.scorerId, item.command.assistId])
          .filter(id => id && !ids.has(id)))] : []
      comparison = { saved, missingIds, firstId: entry.command.id }
      emit()
    } catch { /* The local score remains available without the comparison. */ }
  }
  const sync = async (force = false) => {
    if (stopped || !online()) { emit(); return }
    const running = sending.get(storage.key)
    if (running) {
      if (running.owner !== sync) return running.promise.then(() => sync(force))
      running.again = true
      return running.promise
    }
    const task = { owner: sync }
    sending.set(storage.key,task)
    task.promise = (async () => {
      try {
        let journal = await read()
        if (!journal.pending.length || (journal.problem && !force)) return
        comparison = null
        while (!stopped && online() && journal.pending.length) {
          task.again = false
          journal = await change(freeze)
          const first = journal.pending[0]
          if (!first || stopped || !online()) return
          const size = journal.frozen
          const entries = journal.pending.slice(0,size).map(({ command, atMs }) => ({ command, atMs }))
          const response = await send({ actorId, action: 'sync', coreVersion: QUICK_CORE_VERSION, sessionId: first.id,
            event: first.event, revision: first.revision, sentAtMs: now() + journal.offset, entries, more: journal.pending[size]?.id === first.id })
          if (stopped) return
          offline = false
          warning = response.warning || ''
          journal = await change(before => {
            const next = acknowledge(before, first, size, response)
            return next !== before && !next.pending.length && Number.isSafeInteger(response.nowMs)
              ? { ...next, offset: response.nowMs - now() } : next
          })
          if (journal.problem) { void compare(journal); return }
        }
      } catch (failure) {
        task.again = false
        if (stopped) return
        const status = failure.status ?? failure.statusCode
        if ([400,403,409].includes(status)) {
          const failed = await change(before => ({ ...before, problem: status, serial: before.serial + 1 })).catch(() => { error = 'Could not update local storage.' })
          void compare(failed)
        } else {
          offline = true
        }
        emit()
      } finally {
        sending.delete(storage.key)
        if (task.again && !stopped && online() && local?.pending.length && !local.problem) void sync()
      }
    })()
    return task.promise
  }
  const refresh = async () => {
    const target = view
    if (!target || stopped) return
    const ticket = ++requestId
    const current = () => !stopped && ticket === requestId && view === target
    error = ''
    let snapshot
    try {
      snapshot = await read()
      if (!current()) return
      if (!snapshot.rosterKnown && !snapshot.players.length) {
        void storage.roster?.().then(players => { if (current()) { fallback = players; emit() } }).catch(() => {})
      }
    } catch {
      if (current()) { error = 'Could not open saved matches on this phone. Check storage and retry.'; emit() }
      return
    }
    if (!online()) return
    if (snapshot.problem) { void compare(snapshot); return }
    if (snapshot.pending.length) void sync()
    try {
      const start = now()
      loading = ticket
      const remote = await load(eventLink(target.event))
      if (!current()) return
      offline = false
      const seen = now()
      const offset = Math.round(remote.nowMs - (start + seen) / 2)
      await change(before => {
        if (!current()) return before
        if (before.serial !== snapshot.serial) {
          // The roster remains useful if kick-off beat a slow history response.
          if (remote.rosterUnavailable) return before
          return { ...before, serial: before.serial + 1, players: remote.players, rosterKnown: true, teamDisplayName: remote.teamDisplayName }
        }
        const protectedIds = new Set(before.pending.map(item => item.id))
        const keep = before.sessions.filter(item => protectedIds.has(item.id) || !matchesQuickEvent(item,target.event))
        const fresh = remote.sessions.filter(item => !protectedIds.has(item.id))
        // Keep the scoring journal small. Older history is available online.
        live = fresh
        const sessions = [...keep, ...fresh].sort((a,b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
          .filter((item,i) => i < 24 || active(item) || protectedIds.has(item.id) || (target.event && matchesQuickEvent(item,target.event)))
        return { ...before, sessions, serial: before.serial + 1,
          ...(!remote.rosterUnavailable && { players: remote.players, rosterKnown: true }),
          teamDisplayName: remote.teamDisplayName, offset: before.pending.length ? before.offset : offset }
      })
    } catch (failure) {
      if (!current()) return
      if ([400,403].includes(failure.status)) error = 'Check your access to this team or calendar event.'
      else offline = true
      emit()
    } finally { if (loading === ticket) loading = null }
  }
  return {
    now,
    open(event, show) {
      const target = { event, show }
      view = target
      if (local) emit()
      void refresh()
      return () => { if (view === target) view = null }
    },
    start() {
      const restart = stopped
      stopped = false
      if (view && restart) void refresh()
      if (!view) void sync()
    },
    stop() { stopped = true; requestId++ },
    async record(session, input, event) {
      if (!local || stopped) throw new Error('Wait for the saved score to open.')
      if (local.problem) throw new Error('Review the unsynced score before continuing.')
      const command = { ...input, id: uuid() }
      const atMs = now() + local.offset
      const next = await change(before => {
        if (before.problem) throw new Error('Review the unsynced score before continuing.')
        const players = before.players.length || before.rosterKnown ? before.players : fallback
        return append(before,session,command,event,atMs,players)
      })
      warning = ''
      void sync()
      return next.sessions[0].id
    },
    async retry() {
      await sync(true)
      if (!local?.pending.length) await refresh()
    },
    async removeUnavailableCredits(id) {
      const checked = comparison
      if (!checked?.missingIds?.length || sending.has(storage.key)) return
      const clear = entry => ({ ...entry,
        ...(checked.missingIds.includes(entry.scorerId) && { scorerId: null }),
        ...(checked.missingIds.includes(entry.assistId) && { assistId: null }) })
      await change(before => {
        if (before.problem !== 400 || before.pending[0]?.id !== id || before.pending[0].command.id !== checked.firstId) return before
        const pending = before.pending.map(entry => entry.id === id ? { ...entry, command: clear(entry.command) } : entry)
        const sessions = before.sessions.map(item => item.id === id ? { ...item, state: { ...item.state, games: item.state.games.map(game =>
          ({ ...game, goals: game.goals.map(goal => pending.some(row => row.command.id === goal.id) ? clear(goal) : goal) })) } } : item)
        return { ...before, pending, sessions, frozen: 0, problem: null, serial: before.serial + 1 }
      })
      await sync()
    },
    async discard(id) {
      if (sending.has(storage.key)) throw new Error('Sync is still in progress.')
      await change(before => {
        if (!before.problem || before.pending[0]?.id !== id) return before
        return { ...before, pending: before.pending.filter(item => item.id !== id), sessions: before.sessions.filter(item => item.id !== id),
          frozen: 0, problem: null, serial: before.serial + 1 }
      })
      await refresh()
    },
    resume() {
      if (stopped || !online()) return
      if (view && offline && !loading && !local?.pending.length) void refresh()
      else if (!local || (local.pending.length && !local.problem)) void sync()
    },
  }
}
