import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { BrandLoader } from '../../mobile-core/src/BrandLoader'
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { formatUkDate, normalizeDateOnly } from '../../../src/lib/date-format.js'
import { getCoachMatchDayList, normalizeCoachMatchDay } from '../../mobile-core/src/coachMatchDayData'
import { getCoachFormationBoardSummaries } from '../../mobile-core/src/coachFormationBoardData'
import { getCoachPlayerList } from '../../mobile-core/src/coachPlayersData'
import { CoachFormationBoard } from './CoachFormationBoard'
import { getCoachFormationAuthorityScope, getLinkableCoachFormationMatches } from './coachFormationEntryCore'
import { getCoachFriendlyError } from './coachFriendlyErrors'
import { peekCoachOfflineResource, readCoachOfflineResources, saveCoachOfflineResources } from './offline'
import { peekMobileResource, readMobileResource } from '../../mobile-core/src/mobileResourceCache'

import { CoachFormationWorkspaceContext } from './coachFormationWorkspaceContext'

function createStyles(palette) {
  return StyleSheet.create({
    body: { color: palette.textSecondary, fontSize: 14, lineHeight: 21 },
    back: { alignItems: 'center', alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44, paddingHorizontal: 4 },
    backText: { color: palette.textPrimary, fontSize: 14, fontWeight: '700' },
    category: { gap: 4, marginBottom: 14 },
    heading: { color: palette.textSecondary, fontSize: 12, fontWeight: '800', letterSpacing: 0.7, marginTop: 8, textTransform: 'uppercase' },
    groupHeading: { color: palette.textSecondary, fontSize: 13, fontWeight: '700', marginTop: 10 },
    row: { alignItems: 'center', borderBottomColor: palette.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 10, minHeight: 48, paddingVertical: 10 },
    rowText: { flex: 1, minWidth: 0 },
    actionText: { color: palette.accentText, fontSize: 15, fontWeight: '800' },
    savedBoard: { paddingLeft: 12 },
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

function groupSavedBoards(boards, user) {
  const groups = new Map()
  const ordered = boards.filter(board => !board.linkedMatchDayId)
    .sort((left, right) => (Date.parse(right.createdAt) || 0) - (Date.parse(left.createdAt) || 0))
  for (const board of ordered) {
    const date = normalizeDateOnly(board.createdAt)
    const key = JSON.stringify([board.createdByProfileId, date])
    if (!groups.has(key)) {
      const ownName = board.createdByProfileId === user.id && !user.displayName?.includes('@') ? user.displayName : ''
      const coach = board.createdByName || ownName || 'Coach'
      const [year, month, day] = date.split('-')
      groups.set(key, { key, label: date ? `${coach} - ${day}-${month}-${year.slice(-2)}` : coach, boards: [] })
    }
    groups.get(key).boards.push(board)
  }
  return Array.from(groups.values())
}

function readRecentFormationData(user) {
  if (user.isOfflineProfile) return null
  const matches = peekMobileResource(user, 'coach:match-list')
  const players = peekMobileResource(user, 'coach:players')
  return Array.isArray(matches) && Array.isArray(players) ? { matches, players } : null
}

export function CoachFormationScreen({ context, onBack, onMarkerGestureEnd, onMarkerGestureStart, onPitchVisibilityChange, onQuickActionHandled, palette, quickAction, registerBackHandler, user }) {
  const inWorkspace = useContext(CoachFormationWorkspaceContext)
  const styles = useMemo(() => createStyles(palette), [palette])
  const authorityScope = getCoachFormationAuthorityScope(user, context)
  const [recentData] = useState(() => readRecentFormationData(user))
  const initialReadyScope = recentData ? authorityScope : ''
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(!recentData)
  const [matches, setMatches] = useState(() => recentData
    ? getLinkableCoachFormationMatches(recentData.matches, { teamId: user.activeTeamId }) : [])
  const [selectedMatchId, setSelectedMatchId] = useState('')
  const [standaloneScope, setStandaloneScope] = useState('')
  const [selectedBoardId, setSelectedBoardId] = useState('')
  const [savedCategory, setSavedCategory] = useState(null)
  const savedRevision = useRef(0)
  const [players, setPlayers] = useState(recentData?.players || [])
  const [readyScope, setReadyScope] = useState(initialReadyScope)
  const [snapshotScope, setSnapshotScope] = useState(initialReadyScope)
  const [stale, setStale] = useState(false)
  const loadSequence = useRef(0)
  const readyScopeRef = useRef(initialReadyScope)
  const displayedRecentData = useRef(recentData)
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
    if (!refresh && !currentUser.isOfflineProfile && deniedScopeRef.current !== authorityScope) {
      const recent = readRecentFormationData(currentUser)
      if (recent) {
        if (!hasCurrentData || displayedRecentData.current?.matches !== recent.matches || displayedRecentData.current?.players !== recent.players) {
          setMatches(getLinkableCoachFormationMatches(recent.matches, { teamId: currentUser.activeTeamId }))
          setPlayers(recent.players)
        }
        displayedRecentData.current = recent
        readyScopeRef.current = authorityScope
        setReadyScope(authorityScope)
        setSnapshotScope(authorityScope)
        setStale(false)
        setLoading(false)
        return
      }
    }
    displayedRecentData.current = null
    setLoading(true)
    setError('')
    if (!hasCurrentData) {
      setReadyScope('')
      setSelectedMatchId('')
      setStandaloneScope('')
      setSelectedBoardId('')
    }
    setStale(true)
    const remoteResult = currentUser.isOfflineProfile ? null : Promise.all([
      readMobileResource(currentUser, 'coach:match-list', () => getCoachMatchDayList(currentUser), { force: refresh }),
      readMobileResource(currentUser, 'coach:players', () => getCoachPlayerList(currentUser), { force: refresh }),
    ]).then(value => ({ value }), error => ({ error }))
    const useOffline = !hasCurrentData && deniedScopeRef.current !== authorityScope
    const cachedMatchList = useOffline ? peekCoachOfflineResource(currentUser.id, currentContext, 'matchDayList') : undefined
    const cachedRoster = useOffline ? peekCoachOfflineResource(currentUser.id, currentContext, 'matchDayPlayers') : undefined
    const offline = !useOffline ? Promise.resolve(null) : Array.isArray(cachedRoster) && Array.isArray(cachedMatchList)
      ? Promise.resolve({ resources: { matchDayList: cachedMatchList, matchDayPlayers: cachedRoster } })
      : readCoachOfflineResources(currentUser.id, currentContext, ['matchDayList', 'matchDayPlayers']).catch(() => null)
    const saved = remoteResult
      ? await Promise.race([offline, remoteResult.then(result => result.value || isFormationAccessDenied(result.error) ? null : offline)])
      : await offline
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
    if (!remoteResult) {
      if (!hasCachedData && !hasCurrentData) {
        setReadyScope(authorityScope)
        setError('Formation Board data has not been saved on this phone yet.')
      }
      setLoading(false)
      return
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
      await saveCoachOfflineResources(currentUser.id, currentContext, { matchDayList: ordered, matchDayPlayers: nextPlayers }, { skipUnchangedMatchDay: true }).catch(() => {})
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
      if (isFormationAccessDenied(result.error) || !hasCachedData && !hasCurrentData) {
        setError(getCoachFriendlyError(result.error, 'The Formation Board workspace could not be loaded.'))
      }
      setLoading(false)
    }
  }, [authorityScope, user.isOfflineProfile])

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

  const category = savedCategory?.scope === authorityScope ? savedCategory : null
  const savedGroups = useMemo(() => groupSavedBoards(category?.boards || [], user), [category?.boards, user])
  const loadSavedCategory = async () => {
    const request = ++savedRevision.current
    setSavedCategory(previous => ({
      scope: authorityScope, expanded: true, loading: true, error: '', boards: previous?.scope === authorityScope ? previous.boards : [],
    }))
    const saved = readCoachOfflineResources(user.id, context, ['formations']).catch(() => null).then(cache =>
      Array.isArray(cache?.resources?.formations) ? cache
        : readCoachOfflineResources(user.id, context, ['formation'], { skipDrafts: true }).catch(() => null))
    const remote = user.isOfflineProfile ? null : readMobileResource(user, 'coach:formation-boards', () => getCoachFormationBoardSummaries(user), { force: true })
    const cacheResult = saved.then(cache => {
      if (request !== savedRevision.current) return null
      const boards = cache?.resources?.formation?.boards || cache?.resources?.formations
      if (Array.isArray(boards)) setSavedCategory(previous => ({ ...previous, boards }))
      return boards
    })
    try {
      const boards = remote ? await remote : (await cacheResult || [])
      if (request !== savedRevision.current) return
      ++savedRevision.current
      setSavedCategory(previous => ({ ...previous, boards, loading: false }))
      if (remote) void saveCoachOfflineResources(user.id, context, { formations: boards }).catch(() => {})
    } catch (loadError) {
      const denied = isFormationAccessDenied(loadError)
      if (!denied) await cacheResult
      if (request !== savedRevision.current) return
      ++savedRevision.current
      setSavedCategory(previous => ({
        ...previous, boards: denied ? [] : previous.boards, loading: false,
        error: getCoachFriendlyError(loadError, 'Saved formation boards could not be loaded.'),
      }))
    }
  }
  const onBoardSaved = (boards) => {
    ++savedRevision.current
    setSavedCategory(previous => ({ scope: authorityScope, expanded: true, loading: false, error: '', boards: [...boards, ...(previous?.scope === authorityScope ? previous.boards.filter(item => !boards.some(board => board.id === item.id)) : [])] }))
  }
  useEffect(() => {
    const requests = savedRevision
    return () => { ++requests.current }
  }, [authorityScope])

  const boardRendered = readyScope === authorityScope && (!error || snapshotScope === authorityScope)
  const selectedMatch = matches.find((item) => item.id === selectedMatchId) || null
  const boardOpen = Boolean(selectedMatch || standaloneScope === authorityScope)
  const clearSelectedMatch = useCallback(() => { setSelectedMatchId(''); setSelectedBoardId(''); setStandaloneScope('') }, [])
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
      {readyScope === authorityScope && stale && !inWorkspace && user.isOfflineProfile ? <Text style={styles.body}>Showing saved Team information. Reconnect to link or publish a board.</Text> : null}
      {boardRendered && !error && stale && !loading && !user.isOfflineProfile ? <Pressable accessibilityRole="button" onPress={() => void load({ refresh: true })} style={styles.row}><Text style={styles.actionText}>Refresh Formation Board</Text></Pressable> : null}
      {readyScope !== authorityScope && loading ? <View style={styles.loading}><BrandLoader /><Text style={styles.body}>Loading Formation Board...</Text></View> : null}
      {boardRendered && !boardOpen ? <ScrollView contentContainerStyle={{ paddingTop: inWorkspace ? 52 : 0, paddingHorizontal: 16, gap: 8 }}>
        <Text accessibilityRole="header" style={styles.heading}>Standalone boards</Text>
        <Pressable accessibilityRole="button" onPress={() => { setSelectedBoardId(''); setStandaloneScope(authorityScope) }} style={styles.row}>
          <MaterialIcons accessible={false} color={palette.accentText} name="add-circle-outline" size={22} />
          <Text style={[styles.actionText, styles.rowText]}>New standalone board</Text>
          <MaterialIcons accessible={false} color={palette.accentText} name="chevron-right" size={22} />
        </Pressable>
        <View style={styles.category}>
          <Pressable accessibilityLabel="Saved formation boards" accessibilityRole="button" accessibilityState={{ expanded: Boolean(category?.expanded) }} onPress={() => {
            if (category?.expanded) { ++savedRevision.current; setSavedCategory({ ...category, expanded: false, loading: false }) }
            else void loadSavedCategory()
          }} style={styles.row}>
            <MaterialIcons accessible={false} color={palette.accentText} name="folder-open" size={22} />
            <Text style={[styles.actionText, styles.rowText]}>Saved formation boards</Text>
            <MaterialIcons accessible={false} color={palette.accentText} name={category?.expanded ? 'expand-less' : 'expand-more'} size={24} />
          </Pressable>
          {category?.expanded ? <>
            {savedGroups.map(group => <View key={group.key}>
              <Text accessibilityRole="header" style={styles.groupHeading}>{group.label}</Text>
              {group.boards.map(board => <Pressable accessibilityRole="button" key={board.id} onPress={() => {
                setSelectedBoardId(board.id)
                setStandaloneScope(authorityScope)
              }} style={[styles.row, styles.savedBoard]}>
                <Text style={[styles.backText, styles.rowText]}>{board.title}</Text>
                <MaterialIcons accessible={false} color={palette.accentText} name="chevron-right" size={22} />
              </Pressable>)}
            </View>)}
            {category.loading && !category.boards.length ? <Text accessibilityLiveRegion="polite" style={styles.body}>Loading saved boards...</Text> : null}
            {category.error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{category.error}</Text> : null}
            {category.error ? <Pressable accessibilityRole="button" onPress={() => void loadSavedCategory()} style={styles.row}><Text style={styles.actionText}>Retry saved boards</Text></Pressable> : null}
            {!category.loading && !category.error && !savedGroups.length ? <Text style={styles.body}>No standalone boards saved yet.</Text> : null}
          </> : null}
        </View>
        <Text accessibilityRole="header" style={styles.heading}>Choose a match</Text>
        {matches.length ? <Text style={styles.body}>Pick a fixture to start a new lineup.</Text> : null}
        {matches.map((item) => <Pressable accessibilityRole="button" key={item.id} onPress={() => { setSelectedBoardId(''); setSelectedMatchId(item.id) }} style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.backText}>{item.teamName} v {item.opponent}</Text>
            <Text style={styles.body}>{formatUkDate(item.matchDate, 'Date TBC')}</Text>
          </View>
          <MaterialIcons accessible={false} color={palette.accentText} name="chevron-right" size={22} />
        </Pressable>)}
        {!matches.length ? <Text style={styles.body}>No upcoming matches. Open an existing fixture from Match Day to view its saved lineups.</Text> : null}
      </ScrollView> : null}
      {boardRendered && boardOpen ? <CoachFormationBoard key={selectedMatch?.id || selectedBoardId || 'standalone'} context={context} initialBoardId={selectedBoardId} match={selectedMatch} matches={matches} onBack={clearSelectedMatch} onBoardSaved={selectedMatch ? undefined : onBoardSaved} startNew={!selectedBoardId} onMarkerGestureEnd={onMarkerGestureEnd} onMarkerGestureStart={onMarkerGestureStart} onRefreshTeam={() => void load({ refresh: true })} palette={palette} players={players} refreshingTeam={loading} registerBackHandler={registerBackHandler} stale={stale} user={user} /> : null}
    </View>
  )
}
