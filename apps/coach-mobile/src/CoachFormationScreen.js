import { BrandLoader } from '../../mobile-core/src/BrandLoader'
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { formatUkDate } from '../../../src/lib/date-format.js'
import { getCoachMatchDayList, normalizeCoachMatchDay } from '../../mobile-core/src/coachMatchDayData'
import { getCoachPlayerList } from '../../mobile-core/src/coachPlayersData'
import { CoachFormationBoard } from './CoachFormationBoard'
import { getCoachFormationAuthorityScope, getLinkableCoachFormationMatches } from './coachFormationEntryCore'
import { getCoachFriendlyError } from './coachFriendlyErrors'
import { readCoachOfflineResources, saveCoachOfflineResources } from './offline'
import { readMobileResource } from '../../mobile-core/src/mobileResourceCache'

import { CoachFormationWorkspaceContext } from './coachFormationWorkspaceContext'

function createStyles(palette) {
  return StyleSheet.create({
    body: { color: palette.textSecondary, fontSize: 14, lineHeight: 21 },
    back: { alignItems: 'center', alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44, paddingHorizontal: 4 },
    backText: { color: palette.textPrimary, fontSize: 14, fontWeight: '700' },
    error: { color: palette.danger, fontSize: 14, fontWeight: '800', lineHeight: 21 },
    loading: { alignItems: 'center', gap: 8, paddingVertical: 20 },
    secondary: { alignItems: 'center', backgroundColor: palette.surfaceRaised, borderRadius: 13, justifyContent: 'center', minHeight: 46, paddingHorizontal: 14, paddingVertical: 10 },
    secondaryText: { color: palette.textPrimary, fontSize: 13, fontWeight: '900' },
    stack: { gap: 12 },
    warning: { borderLeftColor: palette.warning, borderLeftWidth: 2, gap: 8, paddingLeft: 12, paddingVertical: 8 },
  })
}

function normalizeCachedMatches(value) {
  return (Array.isArray(value) ? value : [])
    .filter((item) => item && typeof item === 'object')
    .map(normalizeCoachMatchDay)
}

function isFormationAccessDenied(error) {
  return error?.code === '42501' || error?.status === 403 || error?.statusCode === 403 || /permission denied|row.level security|not authori[sz]ed/i.test(String(error?.message || ''))
}

export function CoachFormationScreen({ context, onBack, onMarkerGestureEnd, onMarkerGestureStart, onPitchVisibilityChange, onQuickActionHandled, palette, quickAction, registerBackHandler, user }) {
  const inWorkspace = useContext(CoachFormationWorkspaceContext)
  const styles = useMemo(() => createStyles(palette), [palette])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [matches, setMatches] = useState([])
  const [selectedMatchId, setSelectedMatchId] = useState('')
  const [standaloneScope, setStandaloneScope] = useState('')
  const [players, setPlayers] = useState([])
  const [readyScope, setReadyScope] = useState('')
  const [snapshotScope, setSnapshotScope] = useState('')
  const [stale, setStale] = useState(false)
  const authorityScope = getCoachFormationAuthorityScope(user, context)
  const loadSequence = useRef(0)
  const readyScopeRef = useRef('')
  const deniedScopeRef = useRef('')
  const propsRef = useRef({ context, user })
  useEffect(() => {
    propsRef.current = { context, user }
  }, [context, user])

  const load = useCallback(async ({ refresh = false } = {}) => {
    const request = ++loadSequence.current
    const isCurrent = () => request === loadSequence.current
    const { context: currentContext, user: currentUser } = propsRef.current
    await Promise.resolve()
    if (!isCurrent()) return
    const hasCurrentData = readyScopeRef.current === authorityScope
    setLoading(true)
    setError('')
    if (!hasCurrentData) {
      setReadyScope('')
      setSelectedMatchId('')
      setStandaloneScope('')
    }
    setStale(true)
    const remoteResult = Promise.all([
      readMobileResource(currentUser, 'coach:match-list', () => getCoachMatchDayList(currentUser), { force: refresh }),
      readMobileResource(currentUser, 'coach:players', () => getCoachPlayerList(currentUser), { force: refresh }),
    ]).then(value => ({ value }), error => ({ error }))
    const offline = hasCurrentData || deniedScopeRef.current === authorityScope ? Promise.resolve(null) : readCoachOfflineResources(currentUser.id, currentContext).catch(() => null)
    const saved = await Promise.race([offline, remoteResult.then(result => result.value || isFormationAccessDenied(result.error) ? null : offline)])
    if (!isCurrent()) return
    const cachedMatches = normalizeCachedMatches(saved?.resources?.matchDayList)
    const cachedPlayers = Array.isArray(saved?.resources?.matchDayPlayers) ? saved.resources.matchDayPlayers : []
    const hasCachedData = Array.isArray(saved?.resources?.matchDayList) || Array.isArray(saved?.resources?.matchDayPlayers)
    if (hasCachedData) {
      setMatches(getLinkableCoachFormationMatches(cachedMatches, { teamId: currentUser.activeTeamId }))
      setPlayers(cachedPlayers)
      readyScopeRef.current = authorityScope
      setSnapshotScope(authorityScope)
      setReadyScope(authorityScope)
      setStale(true)
      setLoading(false)
    }
    const result = await remoteResult
    if (!isCurrent()) return
    if (result.value) {
      const [nextMatches, nextPlayers] = result.value
      const ordered = getLinkableCoachFormationMatches(nextMatches, { teamId: currentUser.activeTeamId })
      setMatches(ordered)
      setPlayers(nextPlayers)
      deniedScopeRef.current = ''
      readyScopeRef.current = authorityScope
      setSnapshotScope(authorityScope)
      setReadyScope(authorityScope)
      setStale(false)
      setLoading(false)
      await saveCoachOfflineResources(currentUser.id, currentContext, { matchDayList: ordered, matchDayPlayers: nextPlayers }).catch(() => {})
    } else {
      if (isFormationAccessDenied(result.error)) {
        deniedScopeRef.current = authorityScope
        readyScopeRef.current = ''
        setSnapshotScope('')
        setMatches([]); setPlayers([]); setSelectedMatchId(''); setStale(true)
        setReadyScope(authorityScope)
      }
      if (!hasCachedData && !hasCurrentData) {
        setReadyScope(authorityScope)
      }
      setError(getCoachFriendlyError(result.error, 'The Formation Board workspace could not be loaded.'))
      setLoading(false)
    }
  }, [authorityScope])

  useEffect(() => {
    const requests = loadSequence
    const timer = setTimeout(() => void load(), 0)
    return () => {
      clearTimeout(timer)
      ++requests.current
    }
  }, [load])
  useEffect(() => {
    if (quickAction?.route === 'formation') onQuickActionHandled?.()
  }, [onQuickActionHandled, quickAction])

  const boardRendered = readyScope === authorityScope && (!error || snapshotScope === authorityScope)
  const selectedMatch = matches.find((item) => item.id === selectedMatchId) || null
  const boardOpen = Boolean(selectedMatch || standaloneScope === authorityScope)
  const clearSelectedMatch = useCallback(() => { setSelectedMatchId(''); setStandaloneScope('') }, [])
  useEffect(() => {
    onPitchVisibilityChange?.(Boolean(boardRendered && boardOpen))
    return () => onPitchVisibilityChange?.(false)
  }, [boardRendered, boardOpen, onPitchVisibilityChange])
  useEffect(() => {
    if (!boardOpen) return registerBackHandler?.(onBack)
    return undefined
  }, [boardOpen, onBack, registerBackHandler])

  return (
    <View style={[styles.stack, inWorkspace && { flex: 1 }]}>
      {!boardRendered && onBack && !inWorkspace ? <Pressable accessibilityLabel="Back from Formation Board" accessibilityRole="button" onPress={onBack} style={styles.back}><Text style={styles.backText}>Back</Text></Pressable> : null}
      {readyScope === authorityScope && error ? <View style={styles.warning}><Text style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={() => void load({ refresh: true })} style={styles.secondary}><Text style={styles.secondaryText}>Try again</Text></Pressable></View> : null}
      {readyScope === authorityScope && stale && !inWorkspace ? <View style={styles.warning}><Text style={styles.body}>The last encrypted Team data is available to view. Saving, linking and publishing stay blocked until the connection refreshes.</Text></View> : null}
      {readyScope !== authorityScope && loading ? <View style={styles.loading}><BrandLoader /><Text style={styles.body}>Loading Formation Board...</Text></View> : null}
      {boardRendered && !boardOpen ? <ScrollView contentContainerStyle={{ paddingTop: inWorkspace ? 52 : 0, paddingHorizontal: 16, gap: 8 }}>
        <Pressable accessibilityRole="button" onPress={() => setStandaloneScope(authorityScope)} style={{ minHeight: 48, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: palette.border }}>
          <Text style={styles.backText}>Create or open a standalone board</Text>
        </Pressable>
        <Text style={styles.backText}>Choose a match</Text>
        {matches.map((item) => <Pressable accessibilityRole="button" key={item.id} onPress={() => setSelectedMatchId(item.id)} style={{ minHeight: 56, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: palette.border }}>
          <Text style={styles.backText}>{item.teamName} v {item.opponent}</Text>
          <Text style={styles.body}>{formatUkDate(item.matchDate, 'Date TBC')}</Text>
        </Pressable>)}
        {!matches.length ? <Text style={styles.body}>No upcoming matches. Open an existing fixture from Match Day to view its saved lineups.</Text> : null}
      </ScrollView> : null}
      {boardRendered && boardOpen ? <CoachFormationBoard key={selectedMatch?.id || 'standalone'} context={context} match={selectedMatch} matches={matches} onBack={clearSelectedMatch} onMarkerGestureEnd={onMarkerGestureEnd} onMarkerGestureStart={onMarkerGestureStart} palette={palette} players={players} refreshingTeam={loading} registerBackHandler={registerBackHandler} stale={stale} user={user} /> : null}
    </View>
  )
}
