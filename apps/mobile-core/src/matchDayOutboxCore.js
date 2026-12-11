import { getMatchTimerElapsedSeconds } from '../../../src/lib/matchday-timer.js'

export const MATCH_DAY_OUTBOX_LIMIT = 200
export const MATCH_DAY_OFFLINE_MAX_AGE = 24 * 60 * 60 * 1000
export const OFFLINE_MATCH_TIMER_ACTIONS = new Set(['start', 'pause', 'hydration', 'half_time', 'resume', 'full_time', 'conclude'])
const activeSyncs = new Set()
const activeOnlineCaptures = new Set()
const pendingCaptures = new Map()
const goalValidationErrors = new Set([
  'Choose a linked scorer or explicitly choose Other.',
  'This scorer is no longer eligible for this fixture.',
  'Choose a linked assist or explicitly choose Other.',
  'Choose a different eligible assist player.',
  'Opponent participants cannot link team players.',
  'Opponent assists cannot link team players.',
])

export function canReviewCoachMatchDayActions(journal) {
  return journal?.errorCode === '40001' || (journal?.errorCode === 'P0001' && journal.pending?.[0]?.kind === 'timer'
    && journal.pending[0].payload?.action === 'start' && journal.error === 'This saved clock action predates the current clock. Review it before continuing.')
}

export function isRedundantCoachStart(journal, match) {
  return canReviewCoachMatchDayActions(journal) && journal.pending?.[0]?.kind === 'timer' && journal.pending[0].payload?.action === 'start'
    && match?.status === 'live' && match?.currentMatchPhase === 'first_half' && match?.timerStatus === 'running'
}

export function canCorrectMatchDayCommand(journal) {
  const command = journal?.pending?.[0]
  if (command?.kind !== 'event' || !['22023', 'P0001'].includes(journal.errorCode)
    || (journal.errorCommandId && journal.errorCommandId !== command.id)) return false
  if (command.payload.eventType === 'goal') return goalValidationErrors.has(journal.error)
  return ['yellow_card', 'red_card', 'substitution'].includes(command.payload.eventType)
    && /^(Choose one (?:selected Match squad Player|eligible Match Player)(?: On)? from this fixture Team\.|Choose a different Player On for this substitution\.)$/.test(journal.error || '')
}

export function mergeMatchDayCommandSnapshot(baseMatch, result) {
  const previous = { ...baseMatch }
  // Explicit server nulls and false values must clear the previous camel-case values.
  for (const field of Object.keys(result)) {
    delete previous[field.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase())]
  }
  return { ...previous, ...result }
}

export function matchDayEventCommandConfirmed(match, command) {
  return (command?.kind === 'event' || command?.kind === 'score') && command.matchId === match?.id && Boolean(command.id)
    && Boolean(match?.events?.some(event => event.requestId === command.id && !event.pendingSync))
}

export function projectMatchDayCommand(match, command) {
  if (matchDayEventCommandConfirmed(match, command)) return match
  const next = { ...match, events: [...(match.events || [])] }
  const { kind, payload, capturedAt, id } = command
  if (kind === 'timer') {
    const action = payload.action
    const at = Date.parse(capturedAt)
    const elapsed = getMatchTimerElapsedSeconds(match, at)
    if (action === 'conclude') Object.assign(next, { concludedAt: capturedAt })
    else if (action === 'start') Object.assign(next, { status: 'live', currentMatchPhase: 'first_half', timerStatus: 'running', timerElapsedSeconds: 0, timerStartedAt: capturedAt, phaseStartedAt: capturedAt, timerPausedAt: '' })
    else if (action === 'resume') {
      const halfTime = match.status === 'half_time' || match.timerStatus === 'half_time'
      const fromFullTime = match.timerStatus === 'full_time'
      const status = halfTime ? 'second_half' : fromFullTime ? match.fullTimeResumeStatus || 'second_half' : match.status
      Object.assign(next, { status, currentMatchPhase: halfTime ? 'second_half' : fromFullTime ? status === 'live' ? 'first_half' : status : match.currentMatchPhase,
        timerStatus: 'running', timerElapsedSeconds: halfTime && match.clockMode !== 'continuous' ? Math.max(elapsed, Math.floor((match.matchDurationMinutes || 90) / 2) * 60) : elapsed,
        timerStartedAt: capturedAt, phaseStartedAt: capturedAt, timerPausedAt: '', fullTimeResumeStatus: '' })
    } else {
      Object.assign(next, { timerStatus: action === 'pause' ? 'paused' : action, timerElapsedSeconds: elapsed, timerStartedAt: '', timerPausedAt: capturedAt })
      if (action === 'half_time') Object.assign(next, { status: 'half_time', currentMatchPhase: 'half_time' })
      if (action === 'full_time') Object.assign(next, { status: 'full_time', currentMatchPhase: 'full_time', fullTimeResumeStatus: match.status === 'half_time' ? 'second_half' : match.status })
    }
  } else {
    if (kind === 'score') Object.assign(next, { homeScore: Number(payload.homeScore), awayScore: Number(payload.awayScore) })
    if (kind === 'event' && payload.eventType === 'goal') {
      const homeGoal = (payload.teamSide === 'club') === (match.homeAway !== 'away')
      next[homeGoal ? 'homeScore' : 'awayScore'] = Number(next[homeGoal ? 'homeScore' : 'awayScore'] || 0) + 1
    }
    next.events.push({ ...payload, id, requestId: id, eventType: kind === 'score' ? 'score_correction' : payload.eventType,
      homeScore: next.homeScore, awayScore: next.awayScore, createdAt: capturedAt, eventStatus: 'active', pendingSync: true })
  }
  return next
}

export function projectMatchDayOutbox(journal) {
  return (journal?.pending || []).reduce(projectMatchDayCommand, journal?.baseMatch || null)
}

export function appendMatchDayCommand(journal, { id, kind, payload, capturedAt = new Date().toISOString() }) {
  if (!journal?.baseMatch?.id || !journal.baseMatch.updatedAt) throw new Error('Refresh this fixture online before recording on this device.')
  const time = Date.parse(capturedAt)
  const verified = Date.parse(journal.verifiedAt)
  if (!Number.isFinite(time) || !Number.isFinite(verified) || time - verified > MATCH_DAY_OFFLINE_MAX_AGE) throw new Error('This saved fixture is over 24 hours old. Refresh it online before recording.')
  if (!id || journal.pending.some(command => command.id === id)) throw new Error('This action already exists.')
  if (journal.pending.length >= MATCH_DAY_OUTBOX_LIMIT) throw new Error('The saved action queue is full. Reconnect to sync before recording more.')
  if (!['event', 'score', 'timer'].includes(kind) || kind === 'timer' && !OFFLINE_MATCH_TIMER_ACTIONS.has(payload.action)) throw new Error('This action needs an online connection.')
  if (kind === 'score' && ![payload.homeScore, payload.awayScore].every(value => Number.isInteger(value) && value >= 0 && value <= 999)) throw new Error('Enter valid whole-number scores.')
  const projected = projectMatchDayOutbox(journal)
  if (projected.concludedAt) throw new Error('This fixture is closed.')
  if (kind === 'timer' && payload.action === 'conclude' && projected.status !== 'full_time') throw new Error('Record full time before concluding this match.')
  const previous = journal.pending.at(-1)
  if (previous && time < Date.parse(previous.capturedAt)) throw new Error('The device clock changed. Check its time before recording another action.')
  const command = { id, matchId: journal.baseMatch.id, kind, payload: JSON.parse(JSON.stringify(payload)), capturedAt,
    expectedUpdatedAt: previous ? null : journal.baseMatch.updatedAt, previousCommandId: previous?.id || null }
  return { ...journal, pending: [...journal.pending, command], error: canReviewCoachMatchDayActions(journal) || canCorrectMatchDayCommand(journal) ? journal.error : '' }
}

function keepMatchDayOutbox(current, match) {
  if (current?.pending?.length || Date.parse(match.updatedAt) < Date.parse(current?.baseMatch?.updatedAt)) return true
  // Identical foreground reads can reuse a recently verified fixture.
  return !current?.error && current?.baseMatch && JSON.stringify(current.baseMatch) === JSON.stringify(match)
    && Date.now() - Date.parse(current.verifiedAt) < 60000
}

function verifiedMatchDayJournal(match, verifiedAt = new Date().toISOString()) {
  return { baseMatch: match, pending: [], verifiedAt, error: '' }
}

// Persist before showing success. Reuse each command ID after an uncertain response.
export function createMatchDayOutbox({ read, readCommitted, readForOnlineCapture, update, send, key = '', onChange = () => {}, onSyncStateChange = () => {} }) {
  let syncing = false
  let stopped = false
  let revision = 0
  let publishedJournal = null
  const publish = journal => {
    if (stopped) return
    revision++
    publishedJournal = journal
    onChange(journal)
  }
  return {
    start() { stopped = false },
    stop() { stopped = true },
    async load() {
      const started = revision
      const journal = await (readCommitted || read)()
      if (started !== revision) return publishedJournal
      publish(journal)
      return journal
    },
    async refresh(match, guardArchive = () => {}) {
      guardArchive()
      if (readCommitted) {
        const started = revision
        const snapshot = await readCommitted()
        guardArchive()
        const current = started === revision ? snapshot : publishedJournal
        if (keepMatchDayOutbox(current, match)) {
          if (started === revision) publish(current)
          return current
        }
      }
      const journal = await update(current => {
        guardArchive()
        if (keepMatchDayOutbox(current, match)) return current
        return verifiedMatchDayJournal(match)
      })
      publish(journal)
      return journal
    },
    async enqueue(input, verifiedMatch, verifiedAt) {
      if (key && activeOnlineCaptures.has(key)) throw new Error('A Match Day action is still being confirmed.')
      if (key) pendingCaptures.set(key, (pendingCaptures.get(key) || 0) + 1)
      try {
        const journal = await update(current => {
          const useFreshMatch = verifiedMatch && !current?.pending?.length
            && (!current?.baseMatch || Date.parse(verifiedMatch.updatedAt) > Date.parse(current.baseMatch.updatedAt))
          return appendMatchDayCommand(useFreshMatch ? verifiedMatchDayJournal(verifiedMatch, verifiedAt) : current, input)
        })
        publish(journal)
        return journal
      } finally {
        if (key) {
          const remaining = pendingCaptures.get(key) - 1
          if (remaining) pendingCaptures.set(key, remaining)
          else pendingCaptures.delete(key)
        }
      }
    },
    kickoffOnline(id, match, sendOnline, guardArchive) {
      return this.captureOnline({ id, kind: 'timer', payload: { action: 'start' } }, match, sendOnline, guardArchive)
    },
    async captureOnline(input, match, sendOnline, guardArchive = () => {}) {
      const kickoff = input.kind === 'timer' && input.payload.action === 'start'
      if (!key || stopped || activeOnlineCaptures.has(key)) {
        throw new Error('Wait for the current Match Day action before trying again.')
      }
      if (pendingCaptures.has(key) || activeSyncs.has(key)) {
        if (!kickoff) return null
        throw new Error('Wait for the current saved Match Day action before starting.')
      }
      activeOnlineCaptures.add(key)
      try {
        let current
        try {
          current = await (readForOnlineCapture ? readForOnlineCapture(kickoff) : (readCommitted || read)())
        } catch (error) {
          if (kickoff) throw error
          guardArchive()
          if (stopped) throw error
          return null
        }
        guardArchive()
        if (stopped) throw new Error('The selected match changed. Reopen the fixture.')
        if (!kickoff && current === undefined) return null
        if (current?.pending?.length) {
          if (!kickoff) return null
          throw new Error('Sync saved Match Day actions before starting the match.')
        }
        if (Date.parse(current?.baseMatch?.updatedAt) > Date.parse(match?.updatedAt)) {
          throw Object.assign(new Error('The match changed. Refresh the fixture before trying again.'), { code: '40001' })
        }
        const base = verifiedMatchDayJournal(match)
        const queued = appendMatchDayCommand(base, input)
        const command = queued.pending[0]
        let receipt
        try {
          receipt = await sendOnline(command, match)
        } catch (error) {
          if (['42501', '40001', '22023', 'P0001'].includes(error?.code)) throw error
          // An interrupted response might already have committed. Retry the same
          // command even if the view closed, while the original archive is valid.
          guardArchive()
          const saved = await update(previous => {
            guardArchive()
            if (previous?.pending?.length) throw new Error('The saved action queue changed. Reopen this fixture.')
            return queued
          })
          publish(saved)
          return { match: projectMatchDayOutbox(saved), queued: true }
        }
        return { match: receipt, queued: false }
      } finally { activeOnlineCaptures.delete(key) }
    },
    async correctRejected({ commandId, id, payload }) {
      if (syncing || key && (activeSyncs.has(key) || activeOnlineCaptures.has(key))) throw new Error('Wait for sync to finish before correcting this action.')
      syncing = true
      if (key) activeSyncs.add(key)
      try {
        const journal = await update(current => {
          if (!canCorrectMatchDayCommand(current) || current.pending[0].id !== commandId) throw new Error('Sync saved actions first to confirm which action needs correction.')
          if (!id || current.pending.some(command => command.id === id)) throw new Error('A new action identifier is required.')
          const previous = current.pending[0]
          if (payload.eventType !== previous.payload.eventType || payload.teamSide !== previous.payload.teamSide) throw new Error('Keep the saved event type and team unchanged.')
          // These validation errors definitively roll back the server transaction. Never rewrite an uncertain request.
          const participantFields = previous.payload.eventType === 'goal'
            ? ['scorerName', 'scorerShirtNumber', 'scorerParticipantType', 'scorerPlayerId',
              'assistName', 'assistShirtNumber', 'assistPlayerId', 'participantRosterVersion']
            : ['playerName', 'playerShirtNumber', 'participantType', 'playerOnName', 'playerOnShirtNumber', 'playerOnParticipantType']
          const replacementPayload = { ...previous.payload }
          for (const field of participantFields) replacementPayload[field] = payload[field]
          const replacement = { ...previous, id, payload: replacementPayload }
          return { ...current, error: '', errorCode: '', errorCommandId: '',
            corrections: [...(current.corrections || []), { original: previous, replacementId: id }],
            pending: [replacement, ...current.pending.slice(1).map((command, index) => index === 0 ? { ...command, previousCommandId: id } : command)] }
        })
        publish(journal)
        return journal
      } finally {
        syncing = false
        if (key) activeSyncs.delete(key)
      }
    },
    async discardPending(match) {
      if (syncing || key && (activeSyncs.has(key) || activeOnlineCaptures.has(key))) throw new Error('A saved action is being checked. Wait for sync to finish before discarding.')
      const journal = await update(current => ({ ...current, baseMatch: match || current.baseMatch, pending: [], error: '', errorCode: '' }))
      publish(journal)
      return journal
    },
    async reviewAgainstLatest(match, { removeRedundantStart = false, expectedIds } = {}) {
      if (syncing || key && (activeSyncs.has(key) || activeOnlineCaptures.has(key))) throw new Error('Wait for the current sync to finish before reviewing saved actions.')
      const journal = await update(current => {
        if (!canReviewCoachMatchDayActions(current) || !current.pending?.length) throw new Error('Sync saved actions first so the server can confirm whether they were applied.')
        if (expectedIds && (current.pending.length !== expectedIds.length || current.pending.some((command, index) => command.id !== expectedIds[index]))) throw new Error('The saved actions changed. Review them again.')
        if (!match?.updatedAt || match.id !== current.baseMatch?.id || match.concludedAt || ['full_time', 'cancelled', 'postponed'].includes(match.status)) throw new Error('Refresh the open match before reviewing saved actions.')
        if (removeRedundantStart && (!expectedIds || !isRedundantCoachStart(current, match))) throw new Error('The saved start cannot be removed for this match state.')
        if (!removeRedundantStart && isRedundantCoachStart(current, match)) throw new Error('The match is already running. Review the saved start before continuing.')
        const pending = removeRedundantStart ? current.pending.slice(1) : current.pending
        return { ...current, baseMatch: match, error: '', errorCode: '', verifiedAt: new Date().toISOString(),
          pending: pending.map((command, index) => index === 0 ? { ...command, expectedUpdatedAt: match.updatedAt, previousCommandId: null } : command) }
      })
      publish(journal)
      return journal
    },
    async sync({ retryRejected = false } = {}) {
      if (syncing || stopped || key && (activeSyncs.has(key) || activeOnlineCaptures.has(key))) return
      syncing = true
      if (key) activeSyncs.add(key)
      let reportedSync = false
      try {
        while (!stopped) {
          const journal = await read()
          if (stopped) return
          const command = journal?.pending?.[0]
          if (!command) return
          if (!retryRejected && (canReviewCoachMatchDayActions(journal) || canCorrectMatchDayCommand(journal))) return
          if (!reportedSync) { reportedSync = true; onSyncStateChange(true) }
          try {
            const match = await send(command, journal.baseMatch)
            if (stopped) return
            const next = await update(current => {
              if (current?.pending?.[0]?.id !== command.id) throw new Error('The saved action queue changed. Reopen this fixture.')
              return { ...current, baseMatch: match, pending: current.pending.slice(1), error: '', errorCode: '', verifiedAt: new Date().toISOString() }
            })
            publish(next)
          } catch (error) {
            if (stopped) return
            const next = await update(current => ({ ...current, errorCommandId: command.id, errorCode: error?.code || '', error: error?.message || 'Waiting for a connection. Your actions remain saved on this device.' }))
            publish(next)
            return
          }
        }
      } finally { syncing = false; if (key) activeSyncs.delete(key); if (reportedSync) onSyncStateChange(false) }
    },
  }
}
