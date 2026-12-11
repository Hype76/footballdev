const routes = new Set(['parent_match', 'parent_training', 'coach_player_match', 'coach_player_training', 'coach_self_training'])
const active = new Set(['persisting', 'pending', 'sending', 'retryable'])
const coachResponseLocks = new Set()
const obsoleteInvitationMessages = new Set([
  'This player does not have an active training availability invitation.',
  'This player does not have an active Match Day availability invitation.',
  'The response deadline has passed.',
  'This fixture has closed and responses cannot be changed.',
  'This training response window has closed.',
  'This training invitation is no longer open.',
  'This Match Day fixture is not available for responses.',
  'This training event is not available for responses.',
  'This training invitation is not available.',
])
const copy = value => JSON.parse(JSON.stringify(value))
const stable = value => JSON.stringify(value, Object.keys(value).sort())

export function attendanceTargetKey(preparation) {
  return preparation?.route && preparation.target ? `${preparation.route}:${stable(preparation.target)}` : ''
}

function matchesAttendanceRow(command, choice) {
  return Boolean(choice?.target && choice.route === command.preparation?.route
    && Object.entries(choice.target).every(([key, value]) => command.preparation.target?.[key] === value))
}

function coachAttendanceRowKey(choice) {
  if (!choice?.target || !choice.route?.startsWith('coach_')) return ''
  const { eventId, playerId, occurrenceDate, attendanceId } = choice.target
  if (choice.route === 'coach_self_training') return attendanceId ? JSON.stringify([choice.route, attendanceId]) : ''
  return eventId && playerId ? JSON.stringify([choice.route, eventId, playerId, occurrenceDate]) : ''
}

function isUnsettled(command) {
  return active.has(command.status) || ['rejected', 'conflict'].includes(command.status)
}

export function hasUnsettledAttendanceChoice(commands, scope, choice) {
  const key = coachAttendanceRowKey(choice)
  return Boolean(key && commands.some(command => command.scope === scope && isUnsettled(command)
    && coachAttendanceRowKey(command.preparation) === key))
}

export async function withCoachAttendanceResponse(scope, choice, operation) {
  const rowKey = coachAttendanceRowKey(choice)
  if (!rowKey) throw new Error('Refresh this attendance request before choosing an answer.')
  const key = JSON.stringify([scope, rowKey])
  if (coachResponseLocks.has(key)) throw new Error('This response is still being saved. Check its status before trying again.')
  coachResponseLocks.add(key)
  try { return await operation() } finally { coachResponseLocks.delete(key) }
}

export function createAttendanceCommand({ id, scope, preparation, response, label = 'Attendance', now = Date.now() }) {
  if (!id || !scope || !routes.has(preparation?.route) || !preparation.target
    || preparation.baseline?.revision == null || !/^\d+$/.test(String(preparation.baseline.revision))
    || !Number.isSafeInteger(Number(preparation.baseline.revision)) || Number(preparation.baseline.revision) < 0
    || !['pending', 'available', 'unavailable', 'maybe'].includes(preparation.baseline.status)
    || !Object.prototype.hasOwnProperty.call(preparation.baseline, 'respondedAt')
    || (preparation.baseline.respondedAt !== null && !Number.isFinite(Date.parse(preparation.baseline.respondedAt)))
    || !['available', 'unavailable', 'maybe'].includes(response)
    || (!preparation.route.startsWith('parent_') && response === 'maybe')) throw new Error('Refresh this attendance request before choosing an answer.')
  return { id, scope, preparation: copy(preparation), targetKey: attendanceTargetKey(preparation), response,
    label, status: 'pending', attempts: 0, nextAttemptAt: 0, createdAt: now, error: '', notifyPending: false }
}

export function appendAttendanceCommand(commands, command) {
  const scoped = commands.filter(entry => entry.scope === command.scope)
  if (scoped.some(entry => entry.targetKey === command.targetKey && isUnsettled(entry))
    || hasUnsettledAttendanceChoice(scoped, command.scope, command.preparation)) {
    throw new Error('This answer is already pending. Check its saved status first.')
  }
  if (commands.some(entry => entry.id === command.id)) throw new Error('This saved command already exists.')
  if (commands.filter(entry => active.has(entry.status) || entry.notifyPending).length >= 200) throw new Error('Sync saved attendance answers before adding more.')
  return [...commands.filter(entry => !(entry.scope === command.scope && entry.targetKey === command.targetKey && !entry.notifyPending)), command]
}

export function projectAttendanceChoice(item, commands, scope, fallbackChoice) {
  const preparation = item?.attendancePreparation
  // Preparation is read after resource rows and carries the authoritative answer.
  // Reconcile the displayed row to that baseline before applying a local choice.
  if (preparation?.baseline) item = { ...item, responseState: preparation.baseline.status,
    status: preparation.baseline.status, lastRespondedAt: preparation.baseline.respondedAt,
    respondedAt: preparation.baseline.respondedAt }
  const key = attendanceTargetKey(preparation)
  const matchesReceipt = entry => key ? entry.targetKey === key : matchesAttendanceRow(entry, fallbackChoice)
  const scoped = commands.filter(entry => entry.scope === scope)
  const coachRowKey = coachAttendanceRowKey(preparation || fallbackChoice)
  // Keep earlier work visible for this occurrence when Training replaces a
  // request. Only an exact request owns the confirmed value and revision.
  const canProjectSaved = Boolean(preparation || fallbackChoice?.route !== 'coach_player_training' || fallbackChoice.target?.requestId)
  const command = [...scoped].reverse().find(entry => isUnsettled(entry) && (matchesReceipt(entry)
    || (coachRowKey && coachAttendanceRowKey(entry.preparation) === coachRowKey)))
    || (canProjectSaved && scoped.filter(entry => entry.status === 'saved' && matchesReceipt(entry)).reduce((latest, entry) =>
      !latest || Number(entry.receipt?.current?.revision ?? -1) >= Number(latest.receipt?.current?.revision ?? -1) ? entry : latest, null))
  if (!command) return item
  const compareResponse = baseline => {
    if (preparation?.baseline) return Number(preparation.baseline.revision) - Number(baseline.revision)
    const shown = Date.parse(item.attendanceResponseAt || item.lastRespondedAt || item.respondedAt)
    const recorded = Date.parse(baseline.respondedAt)
    if (!Number.isFinite(shown)) return -1
    return Number.isFinite(recorded) ? shown - recorded : 1
  }
  if (command.status === 'saved') {
    const confirmed = command.receipt?.current
    if (!confirmed || compareResponse(confirmed) >= 0) return item
    return { ...item, responseState: confirmed.status, status: confirmed.status, lastRespondedAt: confirmed.respondedAt,
      respondedAt: confirmed.respondedAt, attendanceSaved: true,
      ...(preparation ? { attendancePreparation: { ...preparation, baseline: confirmed } } : {}) }
  }
  const sameRequest = canProjectSaved && matchesReceipt(command)
  const newer = !sameRequest || compareResponse(command.preparation.baseline) > 0
  const needsReview = ['conflict', 'rejected'].includes(command.status)
  const reviewed = command.receipt?.current
  if (sameRequest && needsReview && reviewed && compareResponse(reviewed) <= 0) {
    item = { ...item, responseState: reviewed.status, status: reviewed.status,
      lastRespondedAt: reviewed.respondedAt, respondedAt: reviewed.respondedAt }
  }
  return { ...item, ...(newer || needsReview ? {} : { responseState: command.response, status: command.response }),
    attendancePending: true, attendancePendingStatus: command.status,
    attendancePendingError: command.error, attendanceCommandId: command.id }
}

// Storage supplies encrypted, serialized updates and checks the account/authority epoch.
// An accepted receipt means that the command is durable, never that it reached the server.
export function createAttendanceOutbox({ scope, read, update, execute, notify, canSend, isCurrent, onChange = () => {}, onReaction = () => {}, onDiscard = () => {}, onReceipt = () => {}, makeId, now = Date.now }) {
  let syncPromise = null
  let syncAgain = false
  const accepting = new Set()
  const publish = commands => { if (isCurrent()) onChange(commands.filter(entry => entry.scope === scope)) }
  const change = async updater => {
    if (!isCurrent()) throw new Error('The attendance account changed. Reopen the original workspace.')
    const commands = await update(updater)
    publish(commands)
    return commands
  }
  const patch = (id, values) => change(commands => commands.map(entry => entry.id === id && entry.scope === scope ? { ...entry, ...values } : entry))
  async function recover() {
    let commands = await read()
    if (commands.some(entry => entry.scope === scope && entry.status === 'rejected' && !entry.rejectionKind)) {
      // Older app versions retained every rejected command without enough
      // detail to distinguish an obsolete invitation from an access problem.
      // Retire only those legacy records. New reviewable rejections are tagged.
      commands = await change(current => current.filter(entry => !(entry.scope === scope && entry.status === 'rejected' && !entry.rejectionKind)))
    } else publish(commands)
    return commands.filter(entry => entry.scope === scope)
  }
  async function enqueue(preparation, response, label, { preferOnline = false } = {}) {
    const key = attendanceTargetKey(preparation)
    if (accepting.has(key)) throw new Error('This answer is being saved on this phone.')
    const command = createAttendanceCommand({ id: makeId(), scope, preparation, response, label, now: now() })
    accepting.add(key)
    try {
      const sendOnline = preferOnline && preparation.route.startsWith('coach_') && isCurrent() && canSend()
      // Closure requires either a server receipt or a durable local command.
      if (isCurrent()) onReaction({ ...command, status: sendOnline ? 'sending' : 'persisting' })
      if (sendOnline) {
        const existing = await read()
        if (!isCurrent()) throw new Error('The attendance account changed. Reopen the original workspace.')
        appendAttendanceCommand(existing, command)
        if (canSend()) {
          let receipt
          try {
            const result = await execute(command, { foreground: true })
            if (['saved', 'conflict'].includes(result?.outcome) && result.current) receipt = result
          } catch (error) {
            if (['42501', 'P0001', '22023'].includes(error?.code)) throw error
          }
          if (receipt) {
            const settled = { ...command, status: receipt.outcome, receipt, error: receipt.outcome === 'conflict'
              ? 'A newer answer or changed invitation was found. Refresh and review before choosing again.' : '' }
            if (isCurrent()) onReceipt(settled)
            return settled
          }
        }
        if (isCurrent()) onReaction({ ...command, status: 'persisting' })
      }
      // Retry a missing or ambiguous online receipt using the original ID and baseline.
      await change(commands => appendAttendanceCommand(commands, command))
      if (isCurrent()) {
        if (syncPromise) syncAgain = true
        void sync().catch(() => {})
      }
      return command
    } catch (error) {
      if (isCurrent()) onDiscard(command)
      throw error
    } finally { accepting.delete(key) }
  }
  async function run({ explicitRetry = false } = {}) {
    if (!isCurrent() || !canSend()) return recover()
    const commands = await recover()
    for (const command of commands) {
      if (!isCurrent() || !canSend()) break
      if (!active.has(command.status) && !command.notifyPending) continue
      if (!explicitRetry && (command.attempts >= 5 || command.nextAttemptAt > now())) continue
      try {
        let receipt = command.receipt
        if (active.has(command.status)) {
          await patch(command.id, { status: 'sending', attempts: command.attempts + 1, error: '' })
          if (!isCurrent() || !canSend()) break
          receipt = await execute(command)
          if (!['saved', 'conflict'].includes(receipt?.outcome) || !receipt.current) throw new Error('The server did not confirm this saved command.')
          const notifyPending = receipt.outcome === 'saved' && command.preparation.route === 'parent_training'
            && receipt.result?.changed === true && Boolean(receipt.result.respondedAt)
          await patch(command.id, { status: receipt.outcome, receipt, notifyPending, error: receipt.outcome === 'conflict'
            ? 'A newer answer or changed invitation was found. Refresh and review before choosing again.' : '', nextAttemptAt: 0 })
          if (receipt.outcome === 'conflict') continue
        }
        if (receipt?.outcome === 'saved' && command.preparation.route === 'parent_training' && receipt.result?.changed === true && receipt.result.respondedAt) {
          if (!isCurrent() || !canSend()) break
          if (!notify || await notify(command, receipt) !== true) throw new Error('Your answer is saved. Coach notification will retry when connected.')
          await patch(command.id, { notifyPending: false, error: '', nextAttemptAt: 0 })
        }
      } catch (error) {
        if (!isCurrent()) break
        const current = (await read()).find(entry => entry.id === command.id && entry.scope === scope)
        if (!current) continue
        const committed = current.status === 'saved'
        const obsolete = !committed && error?.code === 'P0001' && obsoleteInvitationMessages.has(error?.message)
        if (obsolete) {
          // The server proved that the original invitation cannot accept an
          // answer. Publish a settled state so the screen refreshes, then
          // retire the old intent instead of presenting it as an access fault.
          await patch(command.id, { status: 'obsolete', error: '', nextAttemptAt: 0 })
          await change(commands => commands.filter(entry => !(entry.id === command.id && entry.scope === scope)))
          continue
        }
        const permanent = !committed && ['42501', 'P0001', '22023'].includes(error?.code)
        await patch(command.id, { status: committed ? 'saved' : permanent ? 'rejected' : 'retryable',
          error: committed ? 'Your answer is saved. Coach notification needs retry.' : permanent
            ? 'This invitation or your access changed. Refresh and review this answer.'
            : 'This answer is saved on this phone but could not be confirmed. Retry when connected.',
          ...(permanent ? { rejectionKind: 'review', rejectionCode: error?.code || '' } : {}),
          attempts: Math.max(current.attempts || 0, command.attempts + 1),
          nextAttemptAt: now() + Math.min(60000, 1000 * (2 ** Math.min(command.attempts, 6))) })
      }
    }
    return recover()
  }
  function sync(options) {
    if (syncPromise) return syncPromise
    syncPromise = (async () => {
      let commands
      do {
        syncAgain = false
        commands = await run(options)
        options = undefined
      } while (syncAgain && isCurrent() && canSend())
      return commands
    })().finally(() => {
      syncPromise = null
      if (syncAgain && isCurrent() && canSend()) void sync().catch(() => {})
    })
    return syncPromise
  }
  async function review(id) {
    return change(commands => commands.filter(entry => !(entry.id === id && entry.scope === scope && ['conflict', 'rejected'].includes(entry.status))))
  }
  async function reconcile(preparations) {
    const fresh = new Map(preparations.filter(Boolean).map(preparation => [attendanceTargetKey(preparation), preparation]))
    const commands = await read()
    const resolved = new Set(commands.filter(command => {
      const preparation = fresh.get(command.targetKey)
      return command.scope === scope && command.status === 'conflict' && preparation &&
        preparation.baseline?.status === command.response &&
        Number.isSafeInteger(Number(preparation.baseline.revision)) &&
        Number(preparation.baseline.revision) >= Number(command.receipt?.current?.revision) &&
        Number(preparation.baseline.revision) > Number(command.preparation.baseline.revision)
    }).map(command => command.id))
    if (!resolved.size || !isCurrent()) return
    // Retire only redundant conflicted intent after a fresh exact-target read.
    // Never rebase a command, change the server answer or retry its notification.
    return change(current => current.filter(command => !(command.scope === scope && command.status === 'conflict' && resolved.has(command.id))))
  }
  return { enqueue, recover, review, reconcile, sync }
}
