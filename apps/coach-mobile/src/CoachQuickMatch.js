import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { getMobileIconName } from '../../mobile-core/src/mobileIconSystem'
import { resolveTeamNotificationDisplayName } from '../../../src/lib/team-notification-display'
import { CoachPublication } from './CoachPublication'
import { quickElapsedMs } from '../../mobile-core/src/quickMatchCore'
import { requestQuickPublication } from '../../mobile-core/src/coachQuickMatchData'
import { formatFootballSeasonLabel, getCurrentFootballSeasonDateRange } from '../../../src/lib/football-season'

const score = game => [game.goals.filter(goal => goal.side === 'us').length, game.goals.filter(goal => goal.side === 'opposition').length]
const clock = milliseconds => {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000)
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}
const date = value => new Date(value).toLocaleDateString('en-GB').replaceAll('/', ':')

const reportIcons = {
  'Save edits': 'check', 'Edit report': 'edit', 'Copy to Clipboard': 'content-copy', Share: 'share', 'Refresh preview': 'refresh',
  'Change closing line': 'autorenew', Cancel: 'close', Regenerate: 'autorenew',
  'Create new draft': 'edit-note', 'Keep current draft': 'undo', 'Use new draft': 'check',
}

function ReportAction({ label, onPress, disabled, styles, compact }) {
  const primary = !compact || label === 'Save edits'
  const text = [styles.actionText, primary && styles.primaryText]
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.action, primary ? styles.primary : styles.link, disabled && styles.disabled, pressed && { opacity: 0.74 }]}>
    <MaterialIcons name={reportIcons[label] || getMobileIconName('panel.report')} size={20} style={text} />
    <Text style={[text, styles.actionLabel]}>{label}</Text>
  </Pressable>
}

function ReportField({ maxLength, label, value, onChangeText, styles, editable }) {
  return <View style={{ gap: 6 }}>
    <Text style={styles.fieldLabel}>{label}</Text>
    <TextInput accessibilityLabel={label} multiline textAlignVertical="top" value={value} onChangeText={onChangeText}
      editable={editable} style={[styles.input, { minHeight: maxLength === 600 ? 96 : 148 }]} maxLength={maxLength} />
  </View>
}

function MatchClock({ game, offset, styles, time }) {
  const [now, setNow] = useState(time)
  const running = game.runningSinceMs != null
  useEffect(() => {
    if (!running) return undefined
    const timer = setInterval(() => setNow(time()), 1000)
    return () => clearInterval(timer)
  }, [running, time])
  const label = clock(quickElapsedMs(game, now + offset))
  return <Text testID="quick-match-clock" accessibilityLabel={`Match clock ${label}`} style={styles.clock}>{label}</Text>
}

export function CoachQuickMatch({ user, context, palette = {}, onBack, event, workspace, onRequestScrollTo }) {
  const styles = useMemo(() => makeStyles(palette), [palette])
  const scroll = useRef(null)
  const bodyY = useRef(0)
  const Body = onRequestScrollTo ? View : ScrollView
  const focusReport = useRef(false)
  const [displayName, setDisplayName] = useState('')
  const teamName = displayName || resolveTeamNotificationDisplayName({
    name: context?.teamName || user?.activeTeamName,
    notification_display_name: context?.teamNotificationDisplayName || user?.teamNotificationDisplayName,
  }) || 'Our team'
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
  const [sync, setSync] = useState({ pending: [], offset: 0 })
  const lock = useRef(false)
  const mounted = useRef(true)
  const session = sessions.find(item => item.id === selectedId)
  const state = session?.state
  const game = state?.games[state.games.length - 1]
  const active = state?.status === 'active'
  const running = active && ['first', 'second'].includes(game?.phase)
  const playerName = id => players.find(player => player.id === id)?.playerName || 'Unknown player'

  const waiting = sync.pending.some(item => item.id === session?.id)
  const retry = () => {
    setError('')
    void workspace?.retry().catch(() => setError('Check your connection and try again.'))
  }
  useEffect(() => {
    mounted.current = true
    if (!workspace) return undefined
    const close = workspace.open(event, snapshot => {
      if (!mounted.current) return
      setDisplayName(snapshot.teamDisplayName || '')
      setSessions(snapshot.sessions)
      setPlayers(snapshot.players)
      setSync(snapshot)
      setLoaded(snapshot.ready && !snapshot.blocked && !snapshot.error)
      setSelectedId(current => snapshot.sessions.some(item => item.id === current) ? current
        : snapshot.sessions.find(item => item.state.status === 'active')?.id || (event ? snapshot.sessions[0]?.id : null) || null)
      setWarning(snapshot.warning || '')
      setLoading(false)
    })
    return () => { mounted.current = false; close() }
  }, [workspace, event])

  const command = async payload => {
    if (lock.current || !loaded || sync.problem) return false
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const id = await workspace.record(session || null, payload, event)
      if (!mounted.current) return false
      setSelectedId(id)
      return true
    } catch (failure) {
      if (mounted.current) setError(failure.statusCode === 400 || /already saved|score has changed/.test(failure.message)
        ? failure.message : 'Could not save this action on the phone. Check storage and retry.')
      return false
    } finally {
      lock.current = false
      if (mounted.current) setBusy(false)
    }
  }
  const reviewConflict = () => {
    const id = sync.pending[0]?.id
    const local = sessions.find(item => item.id === id)
    if (!local) return
    const last = local.state.games[local.state.games.length - 1]
    Alert.alert('Discard unsynced actions?', `${teamName} ${score(last).join(' - ')} ${last.opponent}. This removes the unsynced changes for this session from the phone. The online match will stay unchanged.`, [
      { text: 'Keep on phone', style: 'cancel' },
      { text: 'Discard local changes', style: 'destructive', onPress: () => {
        void workspace.discard(id).catch(() => setError('Could not discard while syncing. Try again in a moment.'))
      } },
    ])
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
  const sideName = side => side === 'us' ? teamName : game.opponent
  const button = (text, onPress, { selected = false, disabled = false, label: accessibilityLabel = text, icon, tone = 'secondary', split = false } = {}) => {
    const primary = selected || tone === 'primary'
    const compact = tone === 'link'
    const danger = tone === 'danger'
    const content = [styles.actionText, compact && styles.linkText, primary && styles.primaryText, danger && styles.dangerText]
    return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled: busy || disabled, selected }}
      disabled={busy || disabled} onPress={onPress}
      style={({ pressed }) => [styles.action, split && styles.split, compact && styles.link, primary && styles.primary,
        danger && styles.danger, (busy || disabled) && styles.disabled, pressed && { opacity: 0.74 }]}>
      {icon && <MaterialIcons name={icon} size={21} style={content} />}
      <Text style={[content, styles.actionLabel]}>{text}</Text>
    </Pressable>
  }
  const nav = (key, title, icon, accessible = title) => {
    const current = tab === key
    return <Pressable accessibilityRole="button" accessibilityLabel={accessible} accessibilityState={{ selected: current, disabled: busy }}
      disabled={busy} onPress={() => setTab(key)} style={[styles.navItem, current && styles.currentTab]}>
      <MaterialIcons name={icon} size={22} style={current ? styles.linkText : styles.inactive} />
      <Text style={[styles.navText, current && styles.linkText]}>{title}</Text>
    </Pressable>
  }
  const scoreboard = (item, values, penalties = false) => (
    <View style={styles.scoreline} accessible accessibilityLabel={`${penalties ? 'Penalties, ' : ''}${teamName} ${values[0]} : ${values[1]} ${item.opponent}`}>
      <Text style={[styles.team, styles.linkText]}>{teamName}</Text>
      <Text style={styles.score}>{values[0]}<Text style={styles.separator}> : </Text>{values[1]}</Text>
      <Text style={styles.team}>{item.opponent}</Text>
    </View>
  )
  const result = (item, index) => {
    const totals = score(item)
    const kicks = item.kicks || []
    return <View key={index} style={styles.section}>
      <Text style={styles.title}>{teamName} {totals[0]} : {totals[1]} {item.opponent}</Text>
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
  const totals = game ? score(game) : [0, 0]
  const remoteGame = sync.comparison?.saved?.state.games.slice(-1)[0]

  if (!workspace) return <View testID="coach-quick-match">
    {button('Back', onBack, { tone: 'link', icon: getMobileIconName('action.back') })}
    <Text accessibilityRole="alert" style={styles.error}>Select an eligible team before starting Quick Match.</Text>
  </View>
  return <View testID="coach-quick-match" style={!onRequestScrollTo && styles.screen}>
    <View style={styles.header}>
      {button('Back', onBack, { tone: 'link', icon: getMobileIconName('action.back') })}
      <Text accessibilityRole="header" style={styles.heading}>Quick Match</Text>
    </View>
    <Body ref={scroll} onLayout={e => { bodyY.current = e.nativeEvent.layout.y }} {...(onRequestScrollTo
      ? { style: styles.content }
      : { contentContainerStyle: styles.content, keyboardShouldPersistTaps: 'handled' })}>
      {event?.title ? <Text style={styles.secondary}>{event.title}</Text> : null}
      {loading ? <View style={styles.section}><ActivityIndicator color={palette.accentText || '#17603b'} /><Text style={styles.secondary}>Loading matches...</Text></View> : <>
        {error || sync.error ? <View accessibilityRole="alert" style={styles.section}><Text style={styles.error}>{error || sync.error}</Text>{button('Retry', retry)}</View> : null}
        {sync.blocked ? <Text style={styles.error}>Another match is in progress. Open Quick Match from More to resume it.</Text> : null}
        {sync.problem ? <View style={styles.section}>
          <Text accessibilityRole="alert" style={styles.error}>{sync.problem === 409
            ? 'Another match or score is already online. Check the saved match in History before discarding any changes.'
            : 'Check your team, squad and calendar access. Your unsynced score is still on this phone.'}</Text>
          {remoteGame && <Text style={styles.text}>Online · {teamName} {score(remoteGame).join(' - ')} {remoteGame.opponent}</Text>}
          {sync.comparison?.missingIds?.length && sessions.some(item => item.id === sync.pending[0]?.id)
            ? button('Keep goals without unavailable players', () => Alert.alert('Squad changed', 'Remove only the scorer or assist details for unavailable players? All goals will still count.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Keep goals', onPress: () => { void workspace.removeUnavailableCredits(sync.pending[0].id).catch(() => setError('Check storage and retry.')) } },
            ])) : null}
          {button('Retry sync', retry)}
          {sessions.some(item => item.id === sync.pending[0]?.id) && button('Review unsynced changes', reviewConflict, { tone: 'link' })}
        </View> : sync.pending.length || sync.offline ? <View style={styles.row}>
          <Text accessibilityLiveRegion="polite" style={[styles.secondary, styles.grow]}>{sync.pending.length
            ? 'Saved on this phone. ' + sync.pending.length + (sync.pending.length === 1 ? ' action' : ' actions') + ' waiting to sync.'
            : 'Offline. You can keep score on this phone.'}</Text>
          {sync.offline && button('Retry sync', retry, { tone: 'link', icon: 'sync' })}
        </View> : null}
        {warning ? <Text accessibilityRole="alert" style={styles.secondary}>{warning}</Text> : null}
        <View style={styles.nav}>
          {nav('match', 'Match', getMobileIconName('route.matchday'))}
          {state?.mode === 'tournament' && nav('stats', 'Stats', 'bar-chart')}
          {nav('history', 'History', getMobileIconName('match.filter-previous'))}
          {!event && nav('season', 'Season', 'emoji-events', 'Tournament stats')}
        </View>
        {tab === 'history' ? <>
          {state && <><Text style={styles.title}>{state.mode === 'tournament' ? 'Tournament results' : 'Match result'}</Text>{state.games.map(result)}{active && button('Resume current match', () => setTab('match'))}</>}
          <Text style={styles.title}>Saved matches and tournaments</Text>
          {sessions.length === 0 && <Text style={styles.secondary}>No saved matches yet.</Text>}
          {sessions.map(item => <View key={item.id} style={styles.section}>
            <Text style={styles.text}>{item.state.mode === 'tournament' ? 'Tournament' : 'Match'} · {date(item.createdAt)} · {item.state.status === 'active' ? 'In progress' : item.state.status === 'knocked_out' ? 'Knocked Out' : 'Finished'}</Text>
            {button(`${item.state.status === 'active' ? 'Resume' : item.state.mode === 'tournament' ? 'Tournament report for' : 'Match report for'} ${item.state.games[0]?.opponent || 'Opposition'}`, () => { focusReport.current = item.state.status !== 'active'; setSelectedId(item.id); setSetupNext(false); resetGoal(); setTab('match') })}
          </View>)}
        </> : tab === 'stats' || tab === 'season' ? <>
          <Text style={styles.title}>{tab === 'season' ? `${formatFootballSeasonLabel(season)} tournament goals and assists` : 'Tournament goals and assists'}</Text>
          <Text style={styles.secondary}>Shootout kicks are separate from player totals. Unassigned goals are included in results.</Text>
          {[...stats.values()].sort((a, b) => b.goals - a.goals || b.assists - a.assists || playerName(a.id).localeCompare(playerName(b.id))).map(item => <View key={item.id} style={styles.statRow}><Text style={[styles.text, styles.grow]}>{playerName(item.id)}</Text><Text style={styles.text}>{item.goals} goals · {item.assists} assists</Text></View>)}
          {!stats.size && <Text style={styles.secondary}>No player goals or assists recorded yet.</Text>}
        </> : !session || setupNext ? <View style={styles.section}>
          <Text style={styles.eyebrow}>{teamName}</Text>
          <Text style={styles.title}>{setupNext ? 'Next Match' : 'Match or Tournament?'}</Text>
          {!setupNext && !event && <View style={styles.row}>{button('Match', () => setMode('match'), { split: true, icon: getMobileIconName('match.goal'), selected: mode === 'match', label: 'Choose Match' })}{button('Tournament', () => setMode('tournament'), { split: true, icon: 'emoji-events', selected: mode === 'tournament', label: 'Choose Tournament' })}</View>}
          {mode && <>
            <Text style={styles.text}>Opponent (optional)</Text>
            <TextInput accessibilityLabel="Opponent (optional)" value={opponent} onChangeText={setOpponent} placeholder="Opposition" placeholderTextColor={palette.textSecondary || '#586a60'} maxLength={120} editable={!busy} style={styles.input} />
            {(mode === 'tournament' || setupNext) && <><Text style={styles.text}>Round or stage (optional)</Text><TextInput accessibilityLabel="Round or stage (optional)" value={label} onChangeText={setLabel} placeholder="e.g. Group Stage" placeholderTextColor={palette.textSecondary || '#586a60'} maxLength={120} editable={!busy} style={styles.input} /></>}
            {button('Start Match', begin, { tone: 'primary', icon: 'play-arrow', disabled: !loaded || Boolean(sync.problem) })}
          </>}
          {setupNext && button('Cancel', () => setSetupNext(false))}
        </View> : <>
          <View style={styles.board}>
            <View style={styles.period}>
              <MaterialIcons name={state.mode === 'tournament' ? 'emoji-events' : getMobileIconName('match.score')} size={19} style={styles.linkText} />
              <Text style={styles.eyebrow}>{state.mode === 'tournament' ? `Tournament · Match ${state.games.length}` : 'Match'}{game.label ? ` · ${game.label}` : ''}</Text>
            </View>
            {scoreboard(game, totals)}
            <View style={styles.clockRow}>
              <MaterialIcons name={getMobileIconName('match.timer')} style={styles.linkText} size={26} />
              <MatchClock game={game} offset={sync.offset} time={workspace.now} styles={styles} />
            </View>
            <View style={styles.period}>
              <MaterialIcons name={running ? getMobileIconName('panel.live') : game.phase === 'half' ? getMobileIconName('match.pause') : getMobileIconName('match.full-time')} size={17} style={running ? styles.live : styles.inactive} />
              <Text style={styles.phase}>{active ? ({ first: 'First half', half: 'Half Time', second: 'Second half', full: 'Full Time', shootout: 'Penalty shootout' }[game.phase]) : state.status === 'knocked_out' ? 'Knocked Out' : state.mode === 'tournament' ? 'Tournament finished' : 'Match finished'}</Text>
            </View>
          </View>
          {active && !sync.problem && loaded && <>
            {['first', 'second'].includes(game.phase) && !goalSide && button('Goal', () => setGoalSide('choose'), { tone: 'primary', icon: getMobileIconName('match.goal') })}
            {goalSide && <View style={styles.section}>
              <Text style={styles.title}>Goal for</Text>
              <View style={styles.row}>{button(teamName, () => { setGoalSide('us'); setPlayerField(null) }, { split: true, selected: goalSide === 'us' })}{button(game.opponent, () => { setGoalSide('opposition'); setPlayerField(null); setScorerId(null); setAssistId(null) }, { split: true, selected: goalSide === 'opposition' })}</View>
              {goalSide === 'us' && <>
                {button(`Scorer: ${scorerId ? playerName(scorerId) : 'Optional'}`, () => setPlayerField(playerField === 'scorer' ? null : 'scorer'), { label: 'Choose optional scorer' })}
                {button(`Assist: ${assistId ? playerName(assistId) : 'Optional'}`, () => setPlayerField(playerField === 'assist' ? null : 'assist'), { label: 'Choose optional assist' })}
                {playerField && <View>
                  <Text style={styles.secondary}>{playerField === 'scorer' ? 'Choose scorer' : 'Choose assist'}</Text>
                  {[{ id: null, playerName: 'None' }, ...players].map(player => <React.Fragment key={player.id || 'none'}>{button(player.playerName, () => { if (playerField === 'scorer') { setScorerId(player.id); if (player.id && player.id === assistId) setAssistId(null) } else { setAssistId(player.id); if (player.id && player.id === scorerId) setScorerId(null) } setPlayerField(null) }, { label: `${playerField === 'scorer' ? 'Scorer' : 'Assist'} ${player.playerName}` })}</React.Fragment>)}
                </View>}
              </>}
              {['us', 'opposition'].includes(goalSide) && button('Save Goal', async () => { if (await command({ type: 'goal', side: goalSide, scorerId: goalSide === 'us' ? scorerId : null, assistId: goalSide === 'us' ? assistId : null })) resetGoal() }, { tone: 'primary', icon: 'check' })}
              {button('Cancel goal', resetGoal, { tone: 'link', icon: 'close' })}
            </View>}
            {!goalSide && <View style={styles.row}>
              {game.phase === 'first' && button('Half Time', () => command({ type: 'half' }), { split: true, icon: getMobileIconName('match.half-time') })}
              {game.phase === 'half' && button('Start Second Half', () => command({ type: 'resume' }), { split: true, tone: 'primary', icon: 'play-arrow' })}
              {['first', 'half', 'second'].includes(game.phase) && button('Full Time', () => command({ type: 'full' }), { split: true, tone: 'danger', icon: getMobileIconName('match.full-time') })}
              {game.phase === 'full' && button('Penalty shootout', () => command({ type: 'shootout' }), { split: true, icon: getMobileIconName('panel.shootout') })}
            </View>}
            {game.phase === 'shootout' && <View style={styles.section}>
              <Text style={styles.title}>Penalty shootout</Text>
              {scoreboard(game, ['us', 'opposition'].map(side => game.kicks.filter(kick => kick.side === side && kick.scored).length), true)}
              {['us', 'opposition'].map(side => <View key={side} style={styles.statRow}><Text style={[styles.text, styles.grow]}>{sideName(side)}</Text>{button('Scored', () => command({ type: 'kick', side, scored: true }), { icon: 'check', label: `${sideName(side)} scored penalty` })}{button('Missed', () => command({ type: 'kick', side, scored: false }), { icon: 'close', label: `${sideName(side)} missed penalty` })}</View>)}
              {(game.kicks || []).map((kick, index) => <Text key={index} style={styles.secondary}>{index + 1}. {sideName(kick.side)}: {kick.scored ? 'Scored' : 'Missed'}</Text>)}
              {button('Undo last penalty', () => command({ type: 'undo_kick' }), { icon: 'undo', tone: 'link', disabled: !game.kicks?.length, label: 'Undo last penalty' })}
              {button('End shootout', () => command({ type: 'end_shootout' }), { icon: 'flag' })}
            </View>}
            {game.phase === 'full' && !goalSide && <View style={styles.section}>
              {state.mode === 'tournament' ? <>
                {button('Next Match', () => { setMode('tournament'); setOpponent(''); setLabel(''); setSetupNext(true) }, { tone: 'primary', icon: 'skip-next' })}
                {button('Knocked Out', () => command({ type: 'knocked_out' }), { icon: 'exit-to-app' })}
                {button('Finish Tournament', () => command({ type: 'finish' }), { icon: 'flag' })}
              </> : button('Finish Match', () => command({ type: 'finish' }), { icon: 'flag', tone: 'primary' })}
            </View>}
          </>}
          {game.goals.length > 0 && <View style={styles.section}>
            <Text style={styles.title}>Goals</Text>
            {game.goals.map((goal, index) => <View key={goal.id} style={styles.statRow}>
              <View style={styles.grow}><Text style={styles.text}>{clock(goal.elapsedMs)} · {sideName(goal.side)}{goal.scorerId ? ` · ${playerName(goal.scorerId)}` : ''}</Text>{goal.assistId && <Text style={styles.secondary}>Assist: {playerName(goal.assistId)}</Text>}</View>
              {active && !sync.problem && loaded && button('Undo', () => command({ type: 'undo_goal', goalId: goal.id }), { icon: 'undo', tone: 'link', label: `Undo goal ${index + 1}` })}
            </View>)}
          </View>}
          {!active && <View onLayout={e => {
            if (!focusReport.current) return
            focusReport.current = false
            const y = e.nativeEvent.layout.y
            if (onRequestScrollTo) onRequestScrollTo(bodyY.current + y)
            else scroll.current?.scrollTo({ y: Math.max(0, y - 12), animated: true })
          }}>
            {waiting || sync.offline ? <Text style={styles.secondary}>Connect and sync this result to create the social report.</Text> :
            <CoachPublication key={session.id} visible match={{ id: session.id, teamId: user.activeTeamId }}
            quickMode={state.mode} user={user} request={requestQuickPublication} Button={ReportAction} Field={ReportField}
            styles={{ ...styles, stack: styles.section, cardTitle: styles.title, fieldLabel: styles.title, body: styles.text, meta: styles.secondary }} />}
          </View>}
          {!active && !event && button('New Match or Tournament', newSession, { tone: 'primary', icon: 'add' })}
        </>}
        {busy && <Text accessibilityLiveRegion="polite" style={styles.secondary}>Saving...</Text>}
      </>}
    </Body>
  </View>
}

function makeStyles(palette) {
  const foreground = palette.textPrimary
  const secondary = palette.textSecondary
  const border = palette.border
  const accent = palette.accentText
  const divider = { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: border }
  const centered = { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: palette.background },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 4 },
    heading: { color: foreground, fontSize: 23, fontWeight: '900', flexShrink: 1 },
    content: { paddingHorizontal: 16, gap: 12, paddingBottom: 54 },
    nav: { ...divider, flexDirection: 'row' },
    navItem: { flex: 1, minHeight: 60, minWidth: 44, alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 2, paddingVertical: 8, borderBottomWidth: 2, borderBottomColor: 'transparent' },
    currentTab: { borderBottomColor: accent },
    navText: { color: secondary, fontSize: 11, fontWeight: '800', textAlign: 'center' },
    section: { ...divider, gap: 10, paddingVertical: 10 },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    statRow: { ...divider, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingVertical: 8 },
    grow: { flex: 1, minWidth: 90 },
    title: { color: foreground, fontSize: 17, fontWeight: '900' },
    text: { color: foreground, fontSize: 15, lineHeight: 22 },
    secondary: { color: secondary, fontSize: 14, lineHeight: 21 },
    error: { color: palette.danger, fontSize: 15, lineHeight: 22 },
    board: { ...divider, alignItems: 'stretch', gap: 8, paddingTop: 7, paddingBottom: 18 },
    period: { ...centered, paddingHorizontal: 4 },
    eyebrow: { color: accent, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', fontWeight: '900', textAlign: 'center', flexShrink: 1 },
    phase: { color: secondary, fontSize: 14, fontWeight: '700' },
    scoreline: { ...centered, minHeight: 64, gap: 10 },
    score: { color: foreground, fontSize: 34, fontWeight: '900', fontVariant: ['tabular-nums'] },
    team: { flex: 1, color: foreground, fontSize: 17, textAlign: 'center', fontWeight: '900' },
    separator: { color: palette.textMuted || secondary, fontSize: 23 },
    clockRow: { ...centered, gap: 8 },
    clock: { color: foreground, fontSize: 39, fontVariant: ['tabular-nums'], fontWeight: '900' },
    live: { color: palette.success || accent },
    inactive: { color: secondary },
    action: { ...centered, minHeight: 48, minWidth: 44, borderRadius: 13, backgroundColor: palette.surfaceRaised, borderColor: border, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10 },
    split: { flexBasis: '46%', flexGrow: 1 },
    link: { alignSelf: 'flex-start', paddingHorizontal: 4, backgroundColor: 'transparent', borderWidth: 0 },
    actionText: { color: foreground, fontSize: 14, fontWeight: '900' },
    actionLabel: { flexShrink: 1, textAlign: 'center' },
    primary: { backgroundColor: palette.accent, borderColor: accent },
    primaryText: { color: palette.accentForeground },
    linkText: { color: accent },
    danger: { borderColor: palette.danger },
    dangerText: { color: palette.danger },
    disabled: { opacity: 0.45 },
    input: { color: foreground, fontSize: 15, minHeight: 48, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: border },
  })
}
