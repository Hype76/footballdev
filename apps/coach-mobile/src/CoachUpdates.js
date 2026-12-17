import { useEffect, useState } from 'react'
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { tutorialLink } from '../../../src/lib/tutorials'

const current = '1.6'
const history = [
  ['1.5', 'Change your display name in Settings. Squad confirmations are faster, and Match Day takes you straight to the next step when you open a report.'],
]

export function useCoachUpdates(userId, viewing) {
  const key = userId ? 'coach.updates.' + current + '.' + userId : ''
  const [record, setRecord] = useState(null)
  useEffect(() => {
    if (!key) return
    let active = true
    const state = viewing
      ? AsyncStorage.setItem(key, 'read').catch(() => {}).then(() => 'read')
      : AsyncStorage.getItem(key)
    void state.then(value => {
      if (active) setRecord({ key, value })
    }).catch(() => {})
    return () => { active = false }
  }, [key, viewing])
  const ready = Boolean(key && record?.key === key && !viewing)
  return {
    unread: ready && record.value !== 'read',
    announce: ready && !record.value,
    dismiss() {
      setRecord({ key, value: 'dismissed' })
      void AsyncStorage.setItem(key, 'dismissed').catch(() => {})
    },
  }
}

function Action({ title, palette, onPress, icon, hint, expanded }) {
  return <Pressable accessibilityRole="button" accessibilityHint={hint}
    accessibilityState={expanded === undefined ? undefined : { expanded }}
    style={({ pressed }) => [styles.action, pressed && styles.pressed]} onPress={onPress}>
    <MaterialIcons accessible={false} name={icon} size={21} color={palette.accentText} />
    <Text style={[styles.link, { color: palette.accentText }]}>{title}</Text>
  </Pressable>
}

export function UpdatesEntry({ palette, updates, onNavigate, announcement = false }) {
  if (announcement && !updates.announce) return null
  return <View style={[styles.section, { borderColor: palette.border }]}>
    <Pressable accessibilityRole="button" accessibilityHint="See the latest Coach features"
      style={styles.action} onPress={() => onNavigate('whats-new')}>
      <MaterialIcons accessible={false} name="campaign" size={26} color={palette.accentText} />
      <Text style={[styles.heading, { flex: 1, color: palette.textPrimary }]}>{announcement ? 'What’s new in Coach ' + current : 'What’s New'}</Text>
      {updates.unread && <Text style={[styles.badge, { color: palette.accentText }]}>NEW</Text>}
      <MaterialIcons accessible={false} name="chevron-right" size={24} color={palette.accentText} />
    </Pressable>
    {announcement && <>
      <Text style={[styles.copy, { color: palette.textPrimary }]}>Keep score offline, run a tournament and turn the final whistle into a post for your supporters.</Text>
      <View style={styles.actions}>
        <Action title="See what’s new" icon="arrow-forward" palette={palette} onPress={() => onNavigate('whats-new')} />
        <Action title="Dismiss" icon="close" palette={palette} onPress={updates.dismiss} />
      </View>
    </>}
  </View>
}

export function CoachUpdates({ palette, navigation, onNavigate }) {
  const [expanded, setExpanded] = useState('')
  const [error, setError] = useState('')
  const quick = navigation.more.some(item => item.key === 'quick-match')
  const matchDay = navigation.primary.some(item => item.key === 'matchday')
  const features = [
    ['timer', 'Quick Match', 'Playing a friendly? Start the clock without setting up a fixture. Record goals, assists and penalties offline, then sync when you have a signal.', '08', quick && (() => onNavigate('quick-match', { startMode: 'match' }))],
    ['emoji-events', 'Tournament Mode', 'Move straight to the next game and keep parents updated as results come in. You can also open a scheduled tournament from Calendar.', '08', quick && (() => onNavigate('quick-match', { startMode: 'tournament' }))],
    ['bar-chart', 'Tournament statistics', 'See who scored and who set up goals across a tournament or the whole season.', '', quick && (() => onNavigate('quick-match', { startTab: 'season' }))],
    ['edit-note', 'Social media reports', 'Choose a finished match in Previous and open its report. Add your take on the game to create one AI draft. Edit it as often as you like, then copy or share it.', '07', matchDay && (() => onNavigate('matchday', { previousReports: true }))],
    ['visibility-off', 'Choose what you share', 'Review the draft before sharing. You can hide scores and player names, and your club’s privacy rules always apply.', '07'],
  ]
  async function watch(id, title) {
    setError('')
    try { await Linking.openURL(tutorialLink('coach', id)) } catch { setError(title) }
  }
  return <View>
    <Text style={[styles.link, { color: palette.accentText }]}>Version {current} · December 2026</Text>
    {!quick && <Text style={[styles.copy, { color: palette.textPrimary }]}>Switch to a team with Match Day access to try these tools.</Text>}
    {features.map(([icon, title, copy, guide, open]) =>
      <View key={title} style={[styles.section, { borderColor: palette.border }]}>
        <View style={styles.action}>
          <MaterialIcons accessible={false} name={icon} size={25} color={palette.accentText} />
          <Text accessibilityRole="header" style={[styles.heading, { flex: 1, color: palette.textPrimary }]}>{title}</Text>
        </View>
        <Text style={[styles.copy, { color: palette.textPrimary }]}>{copy}</Text>
        <View style={styles.actions}>
          {open && <Action title="Try it now" hint={title} icon="arrow-forward" palette={palette} onPress={open} />}
          {Boolean(guide) && <Action title="Watch tutorial" hint={title} icon="play-circle-outline" palette={palette} onPress={() => watch(guide, title)} />}
        </View>
        {error === title && <Text accessibilityRole="alert" style={{ color: palette.textPrimary }}>Couldn’t open the video. Check your connection and try again.</Text>}
      </View>)}
    <Text style={[styles.heading, { color: palette.textPrimary }]}>Earlier updates</Text>
    {history.map(([version, copy]) => <View key={version}>
      <Action title={'Version ' + version} expanded={expanded === version} palette={palette} icon={expanded === version ? 'expand-less' : 'expand-more'}
        onPress={() => setExpanded(expanded === version ? '' : version)} />
      {expanded === version && <Text style={[styles.copy, { color: palette.textPrimary }]}>{copy}</Text>}
    </View>)}
  </View>
}

const styles = StyleSheet.create({
  section: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 10, marginBottom: 12 },
  action: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 },
  heading: { fontSize: 18, fontWeight: '800' },
  link: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  badge: { fontSize: 12, fontWeight: '900' },
  copy: { fontSize: 16, lineHeight: 23 },
  pressed: { opacity: 0.7 },
})
