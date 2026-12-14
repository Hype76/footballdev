import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { loadQuickMatches, sendQuickCommand } from '../../mobile-core/src/coachQuickMatchData'
import { formatFootballSeasonLabel, getCurrentFootballSeasonDateRange } from '../../../src/lib/football-season'

const score = game => [game.goals.filter(goal => goal.side === 'us').length, game.goals.filter(goal => goal.side === 'opposition').length]
const clock = milliseconds => {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000)
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}
const date = value => new Date(value).toLocaleDateString('en-GB').replaceAll('/', ':')

export function CoachQuickMatch({ user, context, palette = {}, onBack, event }) {
  const styles = makeStyles(palette)
  const [sessions, setSessions] = useState([])
  const [players, setPlayers] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [mode, setMode] = useState(event?.mode || null)
  const [opponent, setOpponent] = useState(event?.opponent || '')
  const [label, setLabel] = useState('')
  const [setupNext, setSetupNext] = useState(false)
  const [tab, setTab] = useState('match')
  const [goalSide, setGoalSide] = useState(null)
  const [scorerId, setScorerId] = useState(null)
  const [assistId, setAssistId] = useState(null)
  const [playerField, setPlayerField] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [warning, setWarning] = useState('')
  const [now, setNow] = useState(Date.now())
  const offset = useRef(0)
  const lock = useRef(false)
  const mounted = useRef(true)
  const session = sessions.find(item => item.id === selectedId)
  const state = session?.state
  const game = state?.games[state.games.length - 1]
  const active = state?.status === 'active'
  const running = active && ['first', 'second'].includes(game?.phase)
  const playerName = id => players.find(player => player.id === id)?.playerName || 'Unknown player'

  const syncClock = nowMs => {
    if (Number.isFinite(nowMs)) offset.current = nowMs - Date.now()
    setNow(Date.now() + offset.current)
  }
  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await loadQuickMatches(user, event)
      if (!mounted.current) return
      setSessions(response.sessions)
      setPlayers(response.players)
      setLoaded(true)
      setSelectedId(response.sessions.find(item => item.state.status === 'active')?.id || (event ? response.sessions[0]?.id : null) || null)
      syncClock(response.nowMs)
    } catch (failure) {
      if (mounted.current) setError(failure.message || 'Could not load matches. Please try again.')
    } finally {
      if (mounted.current) setLoading(false)
    }
  }
  useEffect(() => {
    mounted.current = true
    load()
    return () => { mounted.current = false }
    // Account, team and planned event changes remount this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!running) return undefined
    const timer = setInterval(() => setNow(Date.now() + offset.current), 1000)
    return () => clearInterval(timer)
  }, [running])

  const command = async payload => {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const response = await sendQuickCommand(user, session || null, payload, event)
      if (!mounted.current) return false
      setSessions(previous => [response.session, ...previous.filter(item => item.id !== response.session.id)])
      setSelectedId(response.session.id)
      syncClock(response.nowMs)
      setWarning(response.warning || '')
      return true
    } catch (failure) {
      if (mounted.current) setError(failure.message || 'Could not save. Your match has not changed. Please try again.')
      return false
    } finally {
      lock.current = false
      if (mounted.current) setBusy(false)
    }
  }
  const begin = async () => {
    if (!loaded) return
    if (event && sessions.length && !setupNext) return
    if (await command({ type: setupNext ? 'next' : 'start', mode, opponent: opponent.trim() || 'Opposition', label: label.trim() })) {
      setSetupNext(false)
      setOpponent('')
      setLabel('')
      setTab('match')
    }
  }
  const resetGoal = () => { setGoalSide(null); setScorerId(null); setAssistId(null); setPlayerField(null) }
  const newSession = () => {
    setSelectedId(null)
    setMode(event?.mode || null)
    setOpponent(event?.opponent || '')
    setLabel('')
    setSetupNext(false)
    resetGoal()
    setTab('match')
  }
  const button = (text, onPress, { selected = false, disabled = false, label: accessibilityLabel = text } = {}) => (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled: busy || disabled, selected }} disabled={busy || disabled} onPress={onPress} style={[styles.action, selected && styles.selected, (busy || disabled) && styles.disabled]}>
      <Text style={[styles.actionText, selected && styles.selectedText]}>{text}</Text>
    </Pressable>
  )
  const result = (item, index) => {
    const totals = score(item)
    const kicks = item.kicks || []
    return <View key={index} style={styles.section}>
      <Text style={styles.title}>Us {totals[0]} : {totals[1]} {item.opponent}</Text>
      <Text style={styles.secondary}>{item.label ? `${item.label} · ` : ''}{['full', 'shootout'].includes(item.phase) ? 'Full Time' : `Match ${index + 1} · ${item.phase === 'half' ? 'Half Time' : 'In progress'}`}</Text>
      {kicks.length > 0 && <Text style={styles.secondary}>Penalties {kicks.filter(kick => kick.side === 'us' && kick.scored).length} : {kicks.filter(kick => kick.side === 'opposition' && kick.scored).length}</Text>}
    </View>
  }
  const stats = new Map()
  const season = getCurrentFootballSeasonDateRange()
  const seasonStart = Date.parse(`${season.startDate}T00:00:00Z`)
  const seasonEnd = Date.parse(`${season.endDate}T23:59:59.999Z`)
  const statsGames = tab === 'season' ? sessions
    .filter(item => item.state.mode === 'tournament' && Date.parse(item.createdAt) >= seasonStart && Date.parse(item.createdAt) <= seasonEnd)
    .flatMap(item => item.state.games) : state?.games || []
  for (const item of statsGames) for (const goal of item.goals) {
    if (goal.side !== 'us') continue
    for (const [id, field] of [[goal.scorerId, 'goals'], [goal.assistId, 'assists']]) {
      if (!id) continue
      if (!stats.has(id)) stats.set(id, { id, goals: 0, assists: 0 })
      stats.get(id)[field] += 1
    }
  }
  const elapsed = game ? game.elapsedMs + (game.runningSinceMs == null ? 0 : Math.max(0, now - game.runningSinceMs)) : 0
  const totals = game ? score(game) : [0, 0]

  return <View testID="coach-quick-match" style={styles.screen}>
    <View style={styles.header}>{button('‹ Back', onBack, { label: 'Back' })}<Text accessibilityRole="header" style={styles.heading}>Quick Match</Text></View>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {(event?.title || context?.teamName) && <Text style={styles.secondary}>{event?.title || context.teamName}</Text>}
      {loading ? <View style={styles.section}><ActivityIndicator color={palette.accentText || '#17603b'} /><Text style={styles.secondary}>Loading matches...</Text></View> : <>
        {error ? <View accessibilityRole="alert" style={styles.section}><Text style={styles.error}>{error}</Text>{button(sessions.length ? 'Refresh match' : 'Retry', () => { resetGoal(); setSetupNext(false); setTab('match'); void load() })}</View> : null}
        {warning ? <Text accessibilityRole="alert" style={styles.secondary}>{warning}</Text> : null}
        <View style={styles.row}>
          {button('Match', () => setTab('match'), { selected: tab === 'match' })}
          {state?.mode === 'tournament' && button('Stats', () => setTab('stats'), { selected: tab === 'stats' })}
          {button('History', () => setTab('history'), { selected: tab === 'history' })}
          {!event && button('Tournament stats', () => setTab('season'), { selected: tab === 'season' })}
        </View>
        {tab === 'history' ? <>
          {state && <><Text style={styles.title}>{state.mode === 'tournament' ? 'Tournament results' : 'Match result'}</Text>{state.games.map(result)}{active && button('Resume current match', () => setTab('match'))}</>}
          <Text style={styles.title}>Saved matches and tournaments</Text>
          {sessions.length === 0 && <Text style={styles.secondary}>No saved matches yet.</Text>}
          {sessions.map(item => <View key={item.id} style={styles.section}>
            <Text style={styles.text}>{item.state.mode === 'tournament' ? 'Tournament' : 'Match'} · {date(item.createdAt)} · {item.state.status === 'active' ? 'In progress' : item.state.status === 'knocked_out' ? 'Knocked Out' : 'Finished'}</Text>
            {button(`${item.state.status === 'active' ? 'Resume' : 'View'} ${item.state.games[0]?.opponent || 'Opposition'}`, () => { setSelectedId(item.id); setSetupNext(false); resetGoal(); setTab('match') })}
          </View>)}
        </> : tab === 'stats' || tab === 'season' ? <>
          <Text style={styles.title}>{tab === 'season' ? `${formatFootballSeasonLabel(season)} tournament goals and assists` : 'Tournament goals and assists'}</Text>
          <Text style={styles.secondary}>Shootout kicks are separate from player totals. Unassigned goals are included in results.</Text>
          {[...stats.values()].sort((a, b) => b.goals - a.goals || b.assists - a.assists || playerName(a.id).localeCompare(playerName(b.id))).map(item => <View key={item.id} style={styles.statRow}><Text style={[styles.text, styles.grow]}>{playerName(item.id)}</Text><Text style={styles.text}>{item.goals} goals · {item.assists} assists</Text></View>)}
          {!stats.size && <Text style={styles.secondary}>No player goals or assists recorded yet.</Text>}
        </> : !session || setupNext ? <View style={styles.section}>
          <Text style={styles.title}>{setupNext ? 'Next Match' : 'Match or Tournament?'}</Text>
          {!setupNext && <View style={styles.row}>{button('Match', () => setMode('match'), { selected: mode === 'match', label: 'Choose Match' })}{button('Tournament', () => setMode('tournament'), { selected: mode === 'tournament', label: 'Choose Tournament' })}</View>}
          {mode && <>
            <Text style={styles.text}>Opponent (optional)</Text>
            <TextInput accessibilityLabel="Opponent (optional)" value={opponent} onChangeText={setOpponent} placeholder="Opposition" placeholderTextColor={palette.textSecondary || '#586a60'} maxLength={120} editable={!busy} style={styles.input} />
            {(mode === 'tournament' || setupNext) && <><Text style={styles.text}>Round or stage (optional)</Text><TextInput accessibilityLabel="Round or stage (optional)" value={label} onChangeText={setLabel} placeholder="e.g. Group Stage" placeholderTextColor={palette.textSecondary || '#586a60'} maxLength={120} editable={!busy} style={styles.input} /></>}
            {button('▶ Start Match', begin, { label: 'Start Match', disabled: !loaded })}
          </>}
          {setupNext && button('Cancel', () => setSetupNext(false))}
        </View> : <>
          <View style={styles.section}>
            <Text style={styles.secondary}>{state.mode === 'tournament' ? `Tournament · Match ${state.games.length}` : 'Match'}{game.label ? ` · ${game.label}` : ''}</Text>
            <Text accessibilityRole="header" style={styles.score}>Us {totals[0]} : {totals[1]} {game.opponent}</Text>
            <Text testID="quick-match-clock" accessibilityLabel={`Match clock ${clock(elapsed)}`} style={styles.clock}>{clock(elapsed)}</Text>
            <Text style={styles.secondary}>{active ? ({ first: 'First half', half: 'Half Time', second: 'Second half', full: 'Full Time', shootout: 'Penalty shootout' }[game.phase]) : state.status === 'knocked_out' ? 'Knocked Out' : state.mode === 'tournament' ? 'Tournament finished' : 'Match finished'}</Text>
          </View>
          {active && <>
            {['first', 'second'].includes(game.phase) && !goalSide && button('⚽ Goal', () => setGoalSide('choose'), { label: 'Goal' })}
            {goalSide && <View style={styles.section}>
              <Text style={styles.title}>Goal for</Text>
              <View style={styles.row}>{button('Us', () => { setGoalSide('us'); setPlayerField(null) }, { selected: goalSide === 'us' })}{button('Opposition', () => { setGoalSide('opposition'); setPlayerField(null); setScorerId(null); setAssistId(null) }, { selected: goalSide === 'opposition' })}</View>
              {goalSide === 'us' && <>
                {button(`Scorer: ${scorerId ? playerName(scorerId) : 'Optional'}`, () => setPlayerField(playerField === 'scorer' ? null : 'scorer'), { label: 'Choose optional scorer' })}
                {button(`Assist: ${assistId ? playerName(assistId) : 'Optional'}`, () => setPlayerField(playerField === 'assist' ? null : 'assist'), { label: 'Choose optional assist' })}
                {playerField && <View>
                  <Text style={styles.secondary}>{playerField === 'scorer' ? 'Choose scorer' : 'Choose assist'}</Text>
                  {[{ id: null, playerName: 'None' }, ...players].map(player => <React.Fragment key={player.id || 'none'}>{button(player.playerName, () => { if (playerField === 'scorer') { setScorerId(player.id); if (player.id && player.id === assistId) setAssistId(null) } else { setAssistId(player.id); if (player.id && player.id === scorerId) setScorerId(null) } setPlayerField(null) }, { label: `${playerField === 'scorer' ? 'Scorer' : 'Assist'} ${player.playerName}` })}</React.Fragment>)}
                </View>}
              </>}
              {['us', 'opposition'].includes(goalSide) && button('Save Goal', async () => { if (await command({ type: 'goal', side: goalSide, scorerId: goalSide === 'us' ? scorerId : null, assistId: goalSide === 'us' ? assistId : null })) resetGoal() })}
              {button('Cancel goal', resetGoal)}
            </View>}
            {!goalSide && <View style={styles.row}>
              {game.phase === 'first' && button('Half Time', () => command({ type: 'half' }))}
              {game.phase === 'half' && button('▶ Start Second Half', () => command({ type: 'resume' }), { label: 'Start Second Half' })}
              {['first', 'half', 'second'].includes(game.phase) && button('Full Time', () => command({ type: 'full' }))}
              {game.phase === 'full' && button('Penalty shootout', () => command({ type: 'shootout' }))}
            </View>}
            {game.phase === 'shootout' && <View style={styles.section}>
              <Text style={styles.title}>Penalty shootout</Text>
              <Text style={styles.score}>Us {(game.kicks || []).filter(kick => kick.side === 'us' && kick.scored).length} : {(game.kicks || []).filter(kick => kick.side === 'opposition' && kick.scored).length} Opposition</Text>
              {['us', 'opposition'].map(side => <View key={side} style={styles.statRow}><Text style={[styles.text, styles.grow]}>{side === 'us' ? 'Us' : 'Opposition'}</Text>{button('✓ Scored', () => command({ type: 'kick', side, scored: true }), { label: `${side === 'us' ? 'Us' : 'Opposition'} scored penalty` })}{button('✕ Missed', () => command({ type: 'kick', side, scored: false }), { label: `${side === 'us' ? 'Us' : 'Opposition'} missed penalty` })}</View>)}
              {(game.kicks || []).map((kick, index) => <Text key={index} style={styles.secondary}>{index + 1}. {kick.side === 'us' ? 'Us' : 'Opposition'}: {kick.scored ? 'Scored' : 'Missed'}</Text>)}
              {button('↶ Undo last penalty', () => command({ type: 'undo_kick' }), { disabled: !game.kicks?.length, label: 'Undo last penalty' })}
              {button('End shootout', () => command({ type: 'end_shootout' }))}
            </View>}
            {game.phase === 'full' && !goalSide && <View style={styles.section}>
              {state.mode === 'tournament' ? <>
                {button('Next Match', () => { setMode('tournament'); setOpponent(''); setLabel(''); setSetupNext(true) })}
                {button('Knocked Out', () => command({ type: 'knocked_out' }))}
                {button('Finish Tournament', () => command({ type: 'finish' }))}
              </> : button('Finish Match', () => command({ type: 'finish' }))}
            </View>}
          </>}
          {game.goals.length > 0 && <View style={styles.section}>
            <Text style={styles.title}>Goals</Text>
            {game.goals.map((goal, index) => <View key={goal.id} style={styles.statRow}>
              <View style={styles.grow}><Text style={styles.text}>{clock(goal.elapsedMs)} · {goal.side === 'us' ? 'Us' : 'Opposition'}{goal.scorerId ? ` · ${playerName(goal.scorerId)}` : ''}</Text>{goal.assistId && <Text style={styles.secondary}>Assist: {playerName(goal.assistId)}</Text>}</View>
              {active && button('↶ Undo', () => command({ type: 'undo_goal', goalId: goal.id }), { label: `Undo goal ${index + 1}` })}
            </View>)}
          </View>}
          {!active && !event && button('New Match or Tournament', newSession)}
        </>}
        {busy && <Text accessibilityLiveRegion="polite" style={styles.secondary}>Saving...</Text>}
      </>}
    </ScrollView>
  </View>
}

function makeStyles(palette) {
  const foreground = palette.textPrimary || (palette.isDark ? '#f1f5f3' : '#172b21')
  const secondary = palette.textSecondary || (palette.isDark ? '#c3d2c9' : '#52685a')
  const border = palette.border || (palette.isDark ? '#48584e' : '#c5d1c9')
  const accent = palette.accentText || (palette.isDark ? '#9ce5b8' : '#17603b')
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: palette.background || (palette.isDark ? '#101b15' : '#ffffff') },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: border },
    heading: { color: foreground, fontSize: 20, fontWeight: '800', flexShrink: 1 },
    content: { padding: 16, gap: 12, paddingBottom: 40 },
    section: { gap: 8, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: border },
    row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
    statRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: border },
    grow: { flex: 1, minWidth: 90 },
    title: { color: foreground, fontSize: 17, fontWeight: '700' },
    text: { color: foreground, fontSize: 15, lineHeight: 22 },
    secondary: { color: secondary, fontSize: 14, lineHeight: 21 },
    error: { color: palette.isDark ? '#ffb5b5' : '#a21b1b', fontSize: 15, lineHeight: 22 },
    score: { color: foreground, fontSize: 27, fontWeight: '800' },
    clock: { color: foreground, fontSize: 38, fontVariant: ['tabular-nums'], fontWeight: '700' },
    action: { minHeight: 48, minWidth: 48, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 10, alignSelf: 'flex-start' },
    actionText: { color: accent, fontSize: 16, fontWeight: '700' },
    selected: { borderBottomWidth: 2, borderBottomColor: accent },
    selectedText: { color: foreground },
    disabled: { opacity: 0.5 },
    input: { color: foreground, fontSize: 16, minHeight: 48, paddingVertical: 10, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: border },
  })
}
