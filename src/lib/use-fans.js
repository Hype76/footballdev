import { useCallback, useEffect, useRef, useState } from 'react'
import { isTransientConnectionMessage } from '../../apps/mobile-core/src/useConfirmedConnectionIssue'
import { canViewFanNotifications } from './fans.js'
import { canSavePlayerMatches, mergePlayerMatchSnapshot, playerMatchAuthority, savedPlayerMatchContent } from './player-match-snapshot.js'

const CONTENT_CACHE_MS = 60_000
const MAX_CONTENT_SNAPSHOTS = 32

function isContentDenied(error) {
  return [401, 403, 404, 410].includes(Number(error.status))
    || ['42501', 'PGRST301', 'PGRST302'].includes(error.code)
}

function contentKey({ connectionId, action, matchId }) {
  return JSON.stringify([connectionId, action, matchId || null])
}

function readSnapshot(cache, key) {
  const entry = cache.get(key)
  if (entry && Date.now() - entry.savedAt <= CONTENT_CACHE_MS) return entry.value
  cache.delete(key)
  return null
}

function saveSnapshot(cache, view, value) {
  if (!['schedule', 'matches'].includes(view.action)) return
  const key = contentKey(view)
  cache.delete(key)
  cache.set(key, { value, savedAt: Date.now() })
  if (cache.size > MAX_CONTENT_SNAPSHOTS) cache.delete(cache.keys().next().value)
}

export function useFans({ rpc, request, cacheContent = false, matchStorage = null }) {
  const cache = useRef(new Map())
  const matchSnapshots = useRef(new Map())
  const matchHydrations = useRef(new Map())
  const matchPreparations = useRef(new Map())
  const matchRevisions = useRef(new Map())
  const deniedMatchScopes = useRef(new Set())
  const permissions = useRef(new Map())
  const [connections, setConnections] = useState([])
  const connectionsRef = useRef(connections)
  connectionsRef.current = connections
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState(null)
  const viewRef = useRef(null)
  const [content, setContent] = useState(null)
  const [contentError, setContentError] = useState('')
  const [contentLoading, setContentLoading] = useState(false)
  const requestVersions = useRef({ authority: 0, content: 0 })
  const contentRequest = useRef(null)
  const clearView = useCallback(() => {
    ++requestVersions.current.content
    contentRequest.current = null
    viewRef.current = null
    setView(null)
    setContent(null)
    setContentError('')
    setContentLoading(false)
  }, [])
  const currentMatchScope = useCallback(connection => connectionsRef.current.some(item => item.id === connection.id
    && canSavePlayerMatches(item) && playerMatchAuthority(item) === playerMatchAuthority(connection)), [])
  const hydrateMatches = useCallback(connection => {
    if (!matchStorage || !canSavePlayerMatches(connection)) return Promise.resolve(null)
    const authority = playerMatchAuthority(connection)
    if (deniedMatchScopes.current.has(authority)) return Promise.resolve(null)
    const existing = matchHydrations.current.get(connection.id)
    if (existing?.authority === authority) return existing.promise
    const promise = matchStorage.read(connection.id).then(saved => {
      if (!currentMatchScope(connection) || deniedMatchScopes.current.has(authority)
        || !savedPlayerMatchContent(saved, connection)) return null
      const current = matchSnapshots.current.get(connection.id)
      if (!savedPlayerMatchContent(current, connection) || current.savedAt < saved.savedAt) matchSnapshots.current.set(connection.id, saved)
      return matchSnapshots.current.get(connection.id)
    }).catch(() => null)
    matchHydrations.current.set(connection.id, { authority, promise })
    return promise
  }, [currentMatchScope, matchStorage])
  const saveMatches = useCallback((connection, next, result) => {
    if (!matchStorage || !canSavePlayerMatches(connection) || !currentMatchScope(connection)) return
    const saved = mergePlayerMatchSnapshot(matchSnapshots.current.get(connection.id), connection, next, result)
    deniedMatchScopes.current.delete(playerMatchAuthority(connection))
    matchRevisions.current.set(connection.id, (matchRevisions.current.get(connection.id) || 0) + 1)
    matchSnapshots.current.set(connection.id, saved)
    void matchStorage.write(connection.id, saved, () => currentMatchScope(connection)
      && matchSnapshots.current.get(connection.id) === saved).catch(() => {})
  }, [currentMatchScope, matchStorage])
  const prepareMatches = useCallback(async connectionId => {
    const connection = connectionsRef.current.find(item => item.id === connectionId)
    if (!matchStorage || !canSavePlayerMatches(connection)) return
    const authority = playerMatchAuthority(connection)
    const previous = matchPreparations.current.get(connectionId)
    if (previous?.authority === authority && Date.now() - previous.startedAt < CONTENT_CACHE_MS) return
    matchPreparations.current.set(connectionId, { authority, startedAt: Date.now() })
    const revision = matchRevisions.current.get(connectionId) || 0
    void hydrateMatches(connection)
    try {
      const result = await request({ connectionId, action: 'matches' }, () => currentMatchScope(connection))
      if (!currentMatchScope(connection) || revision !== (matchRevisions.current.get(connectionId) || 0)) return
      saveMatches(connection, { connectionId, action: 'matches' }, result)
      // Kit artwork can finish separately without delaying saved fixture details.
      void matchStorage.loadKits?.(connection.club_id).then(clubKits => {
        const current = matchSnapshots.current.get(connectionId)
        if (current && currentMatchScope(connection)) saveMatches(connection, { connectionId, action: 'matches' }, { ...current.content, clubKits })
      }).catch(() => {})
    } catch (error) {
      if (!currentMatchScope(connection) || revision !== (matchRevisions.current.get(connectionId) || 0)
        || !isContentDenied(error)) return
      matchSnapshots.current.delete(connectionId)
      matchHydrations.current.delete(connectionId)
      deniedMatchScopes.current.add(authority)
      matchRevisions.current.set(connectionId, (matchRevisions.current.get(connectionId) || 0) + 1)
      cache.current.clear()
      if (viewRef.current?.connectionId === connectionId) clearView()
      void matchStorage.write(connectionId, null, () => currentMatchScope(connection)
        && !matchSnapshots.current.has(connectionId)).catch(() => {})
    }
  }, [clearView, currentMatchScope, hydrateMatches, matchStorage, request, saveMatches])
  const reload = useCallback(async () => {
    const revision = ++requestVersions.current.authority
    const result = await rpc('list_fan_connections')
    const rows = Array.isArray(result) ? result : []
    if (cacheContent) {
      if (revision !== requestVersions.current.authority) return rows
      const nextPermissions = new Map(rows.map(c => [c.id, JSON.stringify([
        c.status, c.is_owner, c.relationship_type, c.permissions, c.club_id, c.team_id, c.player_id,
        c.parent_link_id, c.plan_key, c.planKey, c.plan_status, c.planStatus,
      ])]))
      let viewedAccessChanged = false
      for (const [id, signature] of permissions.current) {
        if (nextPermissions.get(id) === signature) continue
        if (viewRef.current?.connectionId === id) viewedAccessChanged = true
        for (const key of cache.current.keys()) if (JSON.parse(key)[0] === id) cache.current.delete(key)
        matchSnapshots.current.delete(id)
        matchHydrations.current.delete(id)
        matchPreparations.current.delete(id)
        matchRevisions.current.set(id, (matchRevisions.current.get(id) || 0) + 1)
        if (matchStorage) void matchStorage.write(id, null, () => permissions.current.get(id) === nextPermissions.get(id)
          && !matchSnapshots.current.has(id)).catch(() => {})
      }
      permissions.current = nextPermissions
      if (viewedAccessChanged) clearView()
    }
    connectionsRef.current = rows
    setConnections(rows)
    return rows
  }, [cacheContent, clearView, matchStorage, rpc])
  useEffect(() => {
    let alive = true
    const versions = requestVersions.current
    const refresh = async () => {
      try { await reload(); if (alive) setError('') }
      catch (e) {
        if (!alive) return
        setError(e.message)
        if (matchStorage ? isContentDenied(e) : e.status || e.code || !isTransientConnectionMessage(e.message)) {
          for (const connection of connectionsRef.current) {
            if (matchStorage && canSavePlayerMatches(connection)) {
              deniedMatchScopes.current.add(playerMatchAuthority(connection))
              matchRevisions.current.set(connection.id, (matchRevisions.current.get(connection.id) || 0) + 1)
              void matchStorage.write(connection.id, null, () => !matchSnapshots.current.has(connection.id)).catch(() => {})
            }
          }
          cache.current.clear()
          matchSnapshots.current.clear()
          matchHydrations.current.clear()
          matchPreparations.current.clear()
          setConnections([])
          clearView()
        }
      } finally { if (alive) setLoading(false) }
    }
    void refresh()
    const timer = setInterval(refresh, 30000)
    return () => {
      alive = false
      clearInterval(timer)
      ++versions.content
      ++versions.authority
      connectionsRef.current = []
    }
  }, [clearView, matchStorage, reload])
  useEffect(() => {
    if (!view) return
    const permission = { matches: 'game_day', stats: 'game_day', schedule: 'schedule', attendance: 'schedule', development: 'development', resources: 'resources' }[view.action]
    if (!connections.some((c) => c.id === view.connectionId && !c.is_owner && c.status === 'active'
      && (view.action === 'notifications' ? c.permissions?.game_day || canViewFanNotifications(c) : c.permissions?.[permission])
      && (!['attendance', 'stats'].includes(view.action) || c.relationship_type === 'player'))) clearView()
  }, [connections, clearView, view])
  const loadContent = useCallback(async (next, showActivity) => {
    const generation = ++requestVersions.current.content
    const connection = connectionsRef.current.find(item => item.id === next.connectionId)
    let allowSaved = true
    contentRequest.current = generation
    setContentLoading(Boolean(showActivity))
    if (next.action === 'matches' && canSavePlayerMatches(connection)) {
      void hydrateMatches(connection).then(snapshot => {
        if (!allowSaved || requestVersions.current.content !== generation || !currentMatchScope(connection)) return
        const saved = savedPlayerMatchContent(snapshot, connection, next.matchId)
        if (saved) { setContent(saved); setContentLoading(false) }
      })
    }
    try {
      const result = await request(next)
      if (requestVersions.current.content !== generation) return
      allowSaved = false
      if (connection && next.action === 'matches') saveMatches(connection, next, result)
      if (cacheContent) saveSnapshot(cache.current, next, result)
      setContent(result)
      setContentError('')
    } catch (e) {
      if (requestVersions.current.content !== generation) return
      if (matchStorage && canSavePlayerMatches(connection) && next.action === 'matches'
        ? isContentDenied(e) : e.status || e.code || !isTransientConnectionMessage(e.message)) {
        allowSaved = false
        cache.current.clear()
        if (connection && matchStorage && next.action === 'matches') {
          matchSnapshots.current.delete(connection.id)
          matchHydrations.current.delete(connection.id)
          matchPreparations.current.delete(connection.id)
          deniedMatchScopes.current.add(playerMatchAuthority(connection))
          matchRevisions.current.set(connection.id, (matchRevisions.current.get(connection.id) || 0) + 1)
          void matchStorage.write(connection.id, null, () => currentMatchScope(connection)
            && !matchSnapshots.current.has(connection.id)).catch(() => {})
        }
        setContent(null)
      }
      setContentError(e.message)
    } finally {
      if (contentRequest.current === generation) {
        contentRequest.current = null
        if (requestVersions.current.content === generation) setContentLoading(false)
      }
    }
  }, [cacheContent, currentMatchScope, hydrateMatches, matchStorage, request, saveMatches])
  const open = useCallback(async (connectionId, action, extra = {}) => {
    const next = { connectionId, action, ...extra }
    viewRef.current = next
    setView(next)
    const connection = connectionsRef.current.find(item => item.id === connectionId)
    const savedMatch = matchStorage && action === 'matches' && connection
      ? savedPlayerMatchContent(matchSnapshots.current.get(connectionId), connection, next.matchId) : null
    const saved = savedMatch || (cacheContent ? readSnapshot(cache.current, contentKey(next)) : null)
    setContent(saved)
    setContentError('')
    setError('')
    return loadContent(next, !saved)
  }, [cacheContent, loadContent, matchStorage])
  const manage = useCallback(async (connectionId, action, permissions) => {
    clearView()
    await rpc('manage_fan_connection', { connection_id_value: connectionId, action_value: action, permissions_value: permissions || null })
    await reload()
  }, [clearView, reload, rpc])
  const deleteInvitation = useCallback(async (connectionId) => {
    await rpc('delete_cancelled_fan_invitation', { connection_id_value: connectionId })
    await reload()
  }, [reload, rpc])
  useEffect(() => {
    if (!view) return
    const timer = setInterval(() => {
      if (viewRef.current !== view || (cacheContent && contentRequest.current !== null)) return
      void loadContent(view, false)
    }, view.action === 'matches' ? 15000 : 30000)
    return () => clearInterval(timer)
  }, [cacheContent, loadContent, view])
  return { connections, loading, error, setError, reload, view, content, contentError, contentLoading, clearView, open, prepareMatches, manage, deleteInvitation }
}
