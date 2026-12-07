const london = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

function londonParts(date) {
  const parts = Object.fromEntries(london.formatToParts(date).map((part) => [part.type, part.value]))
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), hour: Number(parts.hour), minute: Number(parts.minute), second: Number(parts.second) }
}

function localToInstant(parts) {
  const wall = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  let guess = wall
  for (let i = 0; i < 3; i += 1) {
    const actual = londonParts(new Date(guess))
    const actualWall = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second)
    const adjustment = wall - actualWall
    if (!adjustment) return new Date(guess)
    guess += adjustment
  }
  // A nonexistent local time during the spring change is not an actual occurrence.
  const actual = londonParts(new Date(guess))
  return actual.year === parts.year && actual.month === parts.month && actual.day === parts.day && actual.hour === parts.hour && actual.minute === parts.minute ? new Date(guess) : null
}

function dateKey(date) {
  return date.toISOString().slice(0, 10)
}

export function excludeDeletedParentOccurrences(rows = [], events = []) {
  const excluded = new Map(events.filter(event => event.cancelled_at && event.cancellation_reason != null)
    .map(event => [String(event.id), new Set(event.deleted_occurrence_dates ?? event.deletedOccurrenceDates ?? [])]))
  return rows.filter(row => {
    if (row.source_event_type !== 'calendar_event' || !excluded.has(String(row.event_id))) return true
    const start = new Date(row.event_start)
    if (Number.isNaN(start.getTime())) return true
    const parts = londonParts(start)
    const key = `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
    return !excluded.get(String(row.event_id)).has(key)
  })
}

export function excludeStaleParentTrainingRequests(rows, events, now = new Date()) {
  const actualDatesBySeries = new Map()
  for (const event of events) {
    if (event.event_type !== 'training' || event.cancelled_at || !event.recurrence_until
      || !['weekly', 'fortnightly', 'monthly'].includes(event.recurrence_frequency)) continue
    const occurrences = expandInvitedParentCalendarSeries([{
      authoritativeSeries: true, startsAt: event.starts_at, endsAt: event.ends_at,
      recurrenceFrequency: event.recurrence_frequency, recurrenceUntil: event.recurrence_until,
      deletedOccurrenceDates: event.deleted_occurrence_dates,
    }], now)
    actualDatesBySeries.set(String(event.id), new Set(occurrences.map(occurrence => occurrence.occurrenceKey)))
  }
  return rows.filter(row => {
    if (row.invitation_type !== 'training_attendance' || !actualDatesBySeries.has(String(row.event_id))) return true
    const start = new Date(row.event_start)
    if (!Number.isFinite(start.getTime()) || start < now) return true
    const { year, month, day } = londonParts(start)
    const date = dateKey(new Date(Date.UTC(year, month - 1, day)))
    return actualDatesBySeries.get(String(row.event_id)).has(date)
  })
}

// Keep the original identity and London wall time for each remaining cancelled occurrence.
export function expandCancelledParentSeries(events = [], now = new Date()) {
  return expandParentCalendarSeries(events, now, false)
}

export function expandInvitedParentCalendarSeries(events = [], now = new Date()) {
  return expandParentCalendarSeries(events, now, true)
}

export function mergeParentCalendarSeries(shared = [], series = []) {
  const byId = new Map((shared ?? []).map(event => [event.id, event]))
  for (const event of series ?? []) {
    byId.set(event.id, { ...byId.get(event.id), ...event, authoritative_series: true })
  }
  return [...byId.values()]
}

function expandParentCalendarSeries(events, now, includeActiveTraining) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  return events.flatMap((event) => {
    if (!(event.cancelledAt || (includeActiveTraining && event.authoritativeSeries))
      || !['weekly', 'fortnightly', 'monthly'].includes(event.recurrenceFrequency)) return [event]
    const start = new Date(event.startsAt)
    const end = new Date(event.endsAt || event.startsAt)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || !event.recurrenceUntil) return [event]
    const original = londonParts(start)
    const duration = end.getTime() - start.getTime()
    const anchor = new Date(Date.UTC(original.year, original.month - 1, original.day))
    let date = anchor
    const occurrences = []
    const deletedDates = new Set(event.deletedOccurrenceDates ?? event.deleted_occurrence_dates ?? [])
    for (let i = 0; i < 10000 && dateKey(date) <= event.recurrenceUntil && occurrences.length < 80; i += 1) {
      const occurrenceKey = dateKey(date)
      const instant = localToInstant({ ...original, year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() })
      const pauseReason = event.authoritativeSeries ? event.pausedOccurrenceReasons?.[occurrenceKey] : ''
      const excluded = event.parentOccurrenceExclusions?.some(exclusion => exclusion.scope === 'this_and_future'
        ? occurrenceKey >= exclusion.date : occurrenceKey === exclusion.date)
      if (instant && occurrenceKey >= today && !excluded && (!deletedDates.has(occurrenceKey) || pauseReason)) {
        occurrences.push({ ...event, occurrenceKey, startsAt: instant.toISOString(), endsAt: new Date(instant.getTime() + duration).toISOString(),
          ...(pauseReason ? { cancelledAt: instant.toISOString(), cancellationReason: pauseReason, showCancelled: true, status: 'cancelled' } : {}) })
      }
      if (event.recurrenceFrequency === 'monthly') {
        // Match the established calendar recurrence, which advances from the prior occurrence.
        const next = new Date(date)
        next.setUTCMonth(next.getUTCMonth() + 1)
        date = next
      } else {
        date = new Date(date.getTime() + (event.recurrenceFrequency === 'weekly' ? 7 : 14) * 86400000)
      }
    }
    return occurrences
  })
}
