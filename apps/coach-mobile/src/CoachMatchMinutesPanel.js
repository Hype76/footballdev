import { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { buildMatchMinutes, describeMatchMinutesIssue, matchLineupParticipants, needsLegacyMatchParticipants } from '../../../src/lib/matchday-player-stats-model.js'
import { readCoachMatchLineup, readCoachMatchLineupPlayers, saveCoachStartingLineup } from '../../mobile-core/src/coachMatchMinutesData'

export function CoachMatchMinutesPanel({ match, players, user, canEdit, offline, buttonComponent, styles, palette }) {
  const Button = buttonComponent
  const { id, clubId, teamId } = match
  const [lineup, setLineup] = useState(null)
  const [remotePlayers, setRemotePlayers] = useState([])
  const [draft, setDraft] = useState(null)
  const [loading, setLoading] = useState(true)
  const [stage, setStage] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [attempt, setAttempt] = useState(0)
  const operation = useRef(null)
  const rosterRequest = useRef(null)
  const generation = user.getCoachAuthorityGeneration?.()

  useEffect(() => {
    if (offline) return undefined
    let active = true
    const current = () => active && generation === user.getCoachAuthorityGeneration?.()
    setLoading(true)
    readCoachMatchLineup(user, { id, clubId, teamId }).then(value => {
      if (!current()) return
      setLineup(value)
      setLoading(false)
      setError('')
    }).catch(() => {
      if (!current()) return
      setLoading(false)
      setError('The starting lineup could not be loaded. Try again.')
    })
    return () => { active = false }
  }, [attempt, clubId, generation, id, offline, teamId, user])

  useEffect(() => () => { operation.current = null; rosterRequest.current = null }, [generation, match.id, user])

  const savedRoster = useMemo(() => players.filter(player => player?.id).map(player => ({
    id: player.id, name: player.playerName, eligible: true,
  })), [players])
  const roster = useMemo(() => [...new Map([...savedRoster, ...remotePlayers].map(player => [player.id, player])).values()]
    .sort((a, b) => (a.name || '').localeCompare(b.name || '')), [remotePlayers, savedRoster])

  const { events, squadDecisions } = match
  useEffect(() => {
    if (!lineup || offline || draft || stage) return undefined
    const known = new Set(savedRoster.map(player => player.id))
    const unresolved = [...matchLineupParticipants({ events, squadDecisions }, lineup).keys()].filter(id => !known.has(id)).sort()
    const legacy = (events || []).some(needsLegacyMatchParticipants)
    if (!unresolved.length && !legacy) return undefined
    const key = JSON.stringify([unresolved, legacy, lineup.submitted_at])
    if (rosterRequest.current === key) return undefined
    let active = true
    readCoachMatchLineupPlayers(user, { id: match.id, clubId: match.clubId, teamId: match.teamId, events, squadDecisions }, lineup)
      .then(rows => {
        if (active && generation === user.getCoachAuthorityGeneration?.()) {
          rosterRequest.current = key
          setRemotePlayers(rows)
        }
      }).catch(() => {})
    return () => { active = false }
  }, [draft, events, generation, lineup, match.id, match.clubId, match.teamId, offline, savedRoster, squadDecisions, stage, user])

  useEffect(() => {
    if (!lineup || match.timerStatus !== 'running' || offline) return undefined
    const timer = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [lineup, match.timerStatus, offline])
  const report = useMemo(() => buildMatchMinutes(match, lineup, roster, Math.max(now, Date.now())), [lineup, match, roster, now])
  const hasMinutes = report.status === 'recorded'
  const hasEdit = canEdit && !offline && !['cancelled', 'postponed'].includes(match.status)
  const onAction = async (type, work) => {
    if (operation.current || !hasEdit) return
    const ticket = {}
    operation.current = ticket
    setStage(type)
    setError('')
    try {
      const value = await work()
      if (operation.current !== ticket || generation !== user.getCoachAuthorityGeneration?.()) return
      if (type === 'edit') {
        setRemotePlayers(value)
        setDraft(lineup?.player_ids || [])
      } else {
        setLineup(value)
        setDraft(null)
        setNotice('Starting lineup saved.')
      }
    } catch (failure) {
      if (operation.current !== ticket || generation !== user.getCoachAuthorityGeneration?.()) return
      setError(failure?.message === 'starting_squad_lineup_changed'
        ? 'Another coach changed this lineup. Reload it before saving again.'
        : type === 'edit' ? 'The roster could not be loaded. Try again.' : 'The lineup could not be saved. Your selections are still here.')
    } finally {
      if (operation.current === ticket) {
        operation.current = null
        setStage('')
      }
    }
  }
  const reload = () => {
    setDraft(null)
    setError('')
    setAttempt(value => value + 1)
  }
  const row = { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: palette.border }

  return <View style={styles.stack}>
    <Text accessibilityRole="header" style={styles.cardTitle}>Match minutes</Text>
    {error || notice ? <Text accessibilityLiveRegion="polite" style={styles.body}>{error || notice}</Text> : null}
    {offline ? <Text style={styles.body}>Reconnect to refresh or change the starting lineup.</Text> : loading ? <Text accessibilityLiveRegion="polite" style={styles.body}>Loading match minutes...</Text> : null}
    {!loading && error && !draft && !lineup && !offline ? <Button compact secondary label="Retry" onPress={reload} styles={styles} /> : null}
    {draft ? <>
      <Text style={styles.fieldLabel}>Select the players who started on the pitch</Text>
      <Text accessibilityLiveRegion="polite" style={styles.meta}>{draft.length} selected. Choose up to 11.</Text>
      {roster.filter(player => player.eligible !== false).map(player => {
        const checked = draft.includes(player.id)
        const disabled = Boolean(stage) || (!checked && draft.length >= 11)
        return <Pressable key={player.id} accessibilityRole="checkbox" accessibilityLabel={player.name || 'Player name unavailable'} accessibilityState={{ checked, disabled }} disabled={disabled}
          onPress={() => setDraft(current => checked ? current.filter(id => id !== player.id) : [...current, player.id])} style={row}>
          <View style={{ width: 26 }}><MaterialIcons name={checked ? 'check-box' : 'check-box-outline-blank'} size={22} color={palette.accentText} /></View>
          <Text style={[styles.body, { flex: 1 }]}>{player.name || 'Player name unavailable'}</Text>
        </Pressable>
      })}
      <View style={styles.row}>
        <Button compact disabled={!hasEdit || !draft.length || Boolean(stage)} label={stage === 'save' ? 'Saving...' : 'Save starting lineup'} onPress={() => void onAction('save', () => saveCoachStartingLineup(user, match, draft, lineup?.submitted_at))} styles={styles} />
        <Button compact secondary disabled={Boolean(stage)} label="Cancel" onPress={() => { setDraft(null); setError('') }} styles={styles} />
        {error ? <Button compact secondary disabled={Boolean(stage) || offline} label="Reload lineup" onPress={reload} styles={styles} /> : null}
      </View>
    </> : !loading && (lineup || !error) ? <>
      {!offline || lineup ? <Text accessibilityLiveRegion="polite" style={styles.body}>{hasMinutes ? (report.completed ? 'Player minutes' : 'Minutes so far') : describeMatchMinutesIssue(report)}</Text> : null}
      {hasEdit ? <Button compact secondary disabled={Boolean(stage)} label={stage === 'edit' ? 'Loading players...' : lineup ? 'Edit starting lineup' : 'Submit starting lineup'}
        onPress={() => void onAction('edit', () => readCoachMatchLineupPlayers(user, match, lineup, { includeTeam: true }))} styles={styles} /> : null}
      {lineup ? report.rows.map(player => <View key={player.id} style={row}>
        <View style={{ flex: 1 }}>
          <Text style={styles.body}>{player.name}</Text>
          {player.starts ? <Text style={styles.meta}>Started</Text> : null}
        </View>
        {hasMinutes ? <Text style={styles.fieldLabel}>{player.minutes === null ? 'Playing time not recorded' : `${player.minutes} min`}</Text> : null}
      </View>) : null}
    </> : null}
  </View>
}
