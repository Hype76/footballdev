import { MobileSwitch as Switch } from './MobileSwitch.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native'
import { supabase } from './supabase'
import { GAME_DAY_CHOICES, normalizeNotificationCategories } from './notificationCategories'

const SWITCHES = [
  { key: 'development', label: 'Development', iconKey: 'more.development', copy: 'Alerts when an assessment or development report is shared with you.' },
  { key: 'invites', label: 'Invites', iconKey: 'more.invites', copy: 'Invitations, availability replies and calendar changes.' },
  { key: 'chats', label: 'Chats', iconKey: 'more.chat', copy: 'Messages, team conversations and polls.' },
  { key: 'resources', label: 'New resources', iconKey: 'more.resources', copy: 'Alerts when a resource is shared with you.' },
]
const SHORT_GAME_DAY_LABELS = { off: 'Off', scores_cards: 'Scores & cards', full: 'All updates' }
const COACH_SWITCHES = [
  { key: 'invites', label: 'Availability & event updates', iconKey: 'more.invites', copy: 'Invitations and changes to team events.' },
  { key: 'invite_replies', label: 'Invite replies', iconKey: 'more.invites', copy: 'Show the player’s name and match or training details in alerts when they accept or decline.' },
  { key: 'chats', label: 'Chats & messages', iconKey: 'more.chat', copy: 'Messages, team conversations and polls.' },
]

async function preferenceRequest(query) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10000)
  try { return await query.abortSignal(controller.signal) } finally { clearTimeout(timer) }
}

export function NotificationCategorySettings({ allowedKeys, app, userId, palette: themePalette, Icon: iconComponent, client = supabase }) {
  const Icon = iconComponent
  const palette = { ...themePalette, accent: themePalette.accentText || themePalette.accent, text: themePalette.text || themePalette.textPrimary, textMuted: themePalette.textSecondary || themePalette.textMuted, accentMuted: themePalette.selectedSurface || themePalette.selected || themePalette.accentMuted }
  const [state, setState] = useState({ preferences: null, loading: true, saving: false, message: '' })
  const active = useRef(0)
  const saving = useRef(false)
  const load = useCallback(async () => {
    if (!userId || saving.current) return
    const request = ++active.current
    setState(previous => ({ ...previous, loading: true, message: '' }))
    try {
      // RLS selects the authenticated owner; older Coach profile IDs can differ.
      const { data, error } = await preferenceRequest(client.from('mobile_notification_preferences')
        .select('game_day, invites, chats, resources, development, invite_replies').eq('app', app).maybeSingle())
      if (error) throw error
      if (active.current === request) setState({ preferences: normalizeNotificationCategories({ ...data, gameDay: data?.game_day }), loading: false, saving: false, message: '' })
    } catch {
      if (active.current === request) setState(previous => ({ ...previous, loading: false, message: 'Connect to the internet and retry. Your saved choices have not been changed.' }))
    }
  }, [app, client, userId])
  useEffect(() => {
    setState({ preferences: null, loading: true, saving: false, message: '' })
    void load()
    const subscription = AppState.addEventListener('change', next => { if (next === 'active') void load() })
    return () => { active.current += 1; subscription.remove() }
  }, [load])

  const change = async (key, value) => {
    if (saving.current || state.loading || !state.preferences) return
    saving.current = true
    const request = ++active.current
    setState(previous => ({ ...previous, saving: true, message: '' }))
    try {
      const { data, error } = await preferenceRequest(client.rpc('set_mobile_notification_preference', { app_value: app, key_value: key, value_json: value }))
      if (error) throw error
      if (active.current === request) setState({ preferences: normalizeNotificationCategories(data), loading: false, saving: false, message: 'Saved.' })
    } catch {
      if (active.current === request) setState(previous => ({ ...previous, saving: false, message: 'Could not confirm this change. Reconnect and retry to check your saved choices.' }))
    } finally { saving.current = false }
  }
  const disabled = state.loading || state.saving || !state.preferences
  const allowed = allowedKeys ? new Set(allowedKeys) : null
  const switches = (app === 'coach' ? COACH_SWITCHES : SWITCHES).filter(choice => !allowed || allowed.has(choice.key))
  const gameDayAllowed = app === 'parent' && (!allowed || allowed.has('gameDay'))
  const text = { color: palette.text }
  const muted = { color: palette.textMuted }
  return <View style={styles.stack}>
    <Text style={[styles.copy, muted]}>Applies across your {app === 'coach' ? 'Coach' : 'Parent'} devices.</Text>
    {gameDayAllowed ? <>
    <Text style={[styles.title, text]} accessibilityRole="header">Game Day</Text>
    <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel="Game Day alerts">
    {GAME_DAY_CHOICES.map(choice => {
      const selected = state.preferences?.gameDay === choice.key
      return <Pressable key={choice.key} accessibilityRole="radio" accessibilityLabel={choice.label}
        accessibilityState={{ checked: selected, disabled }} aria-checked={selected} aria-disabled={disabled} disabled={disabled} onPress={() => change('gameDay', choice.key)}
        style={({ pressed }) => [styles.choice, { borderColor: selected ? palette.accent : 'transparent' }, pressed && styles.pressed]}>
        <Icon iconKey={choice.iconKey} color={selected ? palette.accent : palette.textMuted} size={28} />
        <Text style={[styles.choiceLabel, selected ? { color: palette.accent } : text]}>{SHORT_GAME_DAY_LABELS[choice.key]}</Text>
      </Pressable>
    })}
    </View>
    {state.preferences ? <Text style={[styles.copy, muted]}>{GAME_DAY_CHOICES.find(choice => choice.key === state.preferences.gameDay)?.copy}</Text> : null}
    </> : null}
    {switches.map(choice => <View key={choice.key} style={[styles.switchRow, { borderColor: palette.border }]}>
      <Icon iconKey={choice.iconKey} color={palette.accent} size={28} />
      <View style={styles.copyColumn}><Text style={[styles.label, text]}>{choice.label}</Text>
        {choice.key === 'invite_replies' ? <Text style={[styles.copy, muted]}>{choice.copy}</Text> : null}
      </View>
      <Switch accessibilityLabel={choice.label} accessibilityHint={choice.copy} disabled={disabled} value={state.preferences?.[choice.key] === true}
        onValueChange={value => change(choice.key, value)} trackColor={{ false: palette.borderStrong || palette.border, true: '#15803d' }}
        thumbColor={state.preferences?.[choice.key] ? '#ffffff' : palette.textMuted} />
    </View>)}
    {state.loading || state.saving ? <Text accessibilityLiveRegion="polite" style={[styles.copy, muted]}>{state.saving ? 'Saving your choice...' : 'Checking your saved choices...'}</Text> : null}
    {state.message ? <Text accessibilityLiveRegion="polite" style={[styles.copy, muted]}>{state.message}</Text> : null}
    {state.message && state.message !== 'Saved.' ? <Pressable accessibilityRole="button" accessibilityLabel="Retry notification choices" disabled={state.saving || state.loading} onPress={load} style={styles.retry}><Text style={[styles.label, { color: palette.accent }]}>Retry</Text></Pressable> : null}
  </View>
}

const styles = StyleSheet.create({
  stack: { gap: 14 }, title: { fontSize: 18, fontWeight: '700' }, label: { fontSize: 16, fontWeight: '700' },
  copy: { fontSize: 14, lineHeight: 21 }, copyColumn: { flex: 1, gap: 4, minWidth: 0 },
  choices: { flexDirection: 'row', alignItems: 'stretch' },
  choice: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, borderBottomWidth: 2, paddingHorizontal: 4, paddingVertical: 12, minHeight: 88 },
  choiceLabel: { fontSize: 14, lineHeight: 20, fontWeight: '700', textAlign: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, paddingVertical: 14 },
  retry: { minHeight: 44, justifyContent: 'center' }, pressed: { opacity: 0.75 },
})
