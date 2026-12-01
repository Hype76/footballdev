import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { upcomingFanSchedule } from '../../../src/lib/fan-schedule'
import { isTransientConnectionMessage } from '../../mobile-core/src/useConfirmedConnectionIssue'
import { readSavedPlayerSchedule, savePlayerSchedule } from './offline'

const savedPlayerMaxAge = 24 * 60 * 60 * 1000
const fanMemoryMaxAge = 60 * 1000

function validSnapshot(snapshot, authority, maxAge) {
  return snapshot?.authority === authority
    && Date.now() - snapshot.savedAt >= 0
    && Date.now() - snapshot.savedAt < maxAge
    && Array.isArray(snapshot.items)
}

export function usePlayerHomeSchedule({ canSchedule, connection, requestSchedule, scheduleCache, userId }) {
  const connectionId = connection.id
  const isPlayer = connection.relationship_type === 'player'
  const maxAge = isPlayer ? savedPlayerMaxAge : fanMemoryMaxAge
  const authority = JSON.stringify([connectionId, connection.club_id, connection.team_id, connection.player_id,
    connection.parent_link_id, connection.relationship_type, connection.plan_key, connection.planKey,
    connection.plan_status, connection.planStatus, connection.permissions?.schedule])
  const enabled = Boolean(canSchedule && requestSchedule && userId)
  const [revision, setRevision] = useState(0)
  const [snapshot, setSnapshot] = useState(() => enabled ? scheduleCache.get(connectionId) : null)
  const [failedRevision, setFailedRevision] = useState(null)
  const retry = () => setRevision(value => value + 1)

  useEffect(() => {
    if (!enabled) return undefined
    const listener = AppState.addEventListener('change', status => {
      if (status === 'active') setRevision(value => value + 1)
    })
    return () => listener.remove()
  }, [enabled])

  useEffect(() => {
    if (!enabled) return undefined
    let current = true
    let decided = false
    if (isPlayer && !validSnapshot(scheduleCache.get(connectionId), authority, maxAge)) {
      void readSavedPlayerSchedule(userId, connectionId).then(saved => {
        if (!current || decided || !validSnapshot(saved, authority, maxAge)) return
        scheduleCache.set(connectionId, saved)
        setSnapshot(saved)
      }).catch(() => {})
    }

    const persist = value => {
      if (isPlayer) void savePlayerSchedule(userId, connectionId, value, () => current).catch(() => {})
    }
    void requestSchedule({ connectionId, action: 'schedule' }, () => current).then(result => {
      if (!current) return
      decided = true
      const items = upcomingFanSchedule(Array.isArray(result.schedule) ? result.schedule : [])
        .filter(item => isPlayer || item.event_type === 'match_day')
        .map(({ id, title, event_type, date, time, starts_at, end_time, ends_at, status, location }) => (
          { id, title, event_type, date, time, starts_at, end_time, ends_at, status, location }
        ))
      const saved = { authority, savedAt: Date.now(), items }
      scheduleCache.set(connectionId, saved)
      setSnapshot(saved)
      persist({ ...saved, items: items.slice(0, 40) })
    }).catch(error => {
      if (!current) return
      if (error.status || error.code || !isTransientConnectionMessage(error.message)) {
        decided = true
        scheduleCache.delete(connectionId)
        setSnapshot(null)
        persist(null)
      }
      setFailedRevision(revision)
    })
    return () => { current = false }
  }, [authority, connectionId, enabled, isPlayer, maxAge, requestSchedule, revision, scheduleCache, userId])

  const schedule = enabled && validSnapshot(snapshot, authority, maxAge) ? snapshot.items : null
  return { schedule, failed: failedRevision === revision, retry }
}
