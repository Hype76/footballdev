import { useCallback, useContext, useLayoutEffect, useEffect, useRef, useState } from 'react'
import { Alert, Keyboard, Pressable, Text, TextInput, View } from 'react-native'
import { CoachKeyboardFocusContext } from './CoachKeyboardFocusContext'
import { listTeamAssessmentHistory, openTeamAssessment, saveTeamAssessment } from './coachTeamAssessments'

export function TeamAssessmentEditor({ user, context, form, player, entry, styles, onBack, onSaved, onStopSharing }) {
  const [input, setInput] = useState({ values: {}, notes: '' })
  const [saved, setSaved] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [focusedField, setFocusedField] = useState('')
  const [history, setHistory] = useState(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const inputRef = useRef(input)
  const active = useRef(null)
  const savingRef = useRef(false)
  const historySequence = useRef(0)
  const requestKeyboardFocus = useContext(CoachKeyboardFocusContext)
  const scope = JSON.stringify([user.id, context.id, player.id, form.id, entry.id])
  const unsaved = !!saved && JSON.stringify(input) !== JSON.stringify({ values: saved.values || {}, notes: saved.notes || '' })
  const fields = (form.fields || []).filter(field => Number(user.roleRank || 0) >= field.roleRank
    && saved?.allowedFieldIds?.includes(field.id) && (!field.staffPrivate || entry.ownerId === user.id))
  const focusField = id => { setFocusedField(id); requestKeyboardFocus() }

  const source = useRef({ user, entry })
  useLayoutEffect(() => { source.current = { user, entry } }, [user, entry])
  const load = useCallback(async (token = active.current) => {
    if (!token?.active || savingRef.current) return
    historySequence.current++; setHistory(null); setHistoryOpen(false); setHistoryLoading(false); setHistoryError('')
    setLoading(true); setError('')
    try {
      const result = await openTeamAssessment(source.current.user, source.current.entry)
      if (!token.active || active.current !== token) return
      const next = { values: result.values || {}, notes: result.notes || '' }
      inputRef.current = next; setInput(next); setSaved(result); setConflict(false)
    } catch (failure) {
      if (token.active && active.current === token) setError(failure.message || 'This shared assessment could not be opened. Try again.')
    } finally { if (token.active && active.current === token) setLoading(false) }
  }, [])

  useEffect(() => {
    const token = { active: true }
    active.current = token
    inputRef.current = { values: {}, notes: '' }
    setInput(inputRef.current); setSaved(null); setLoading(true); setSaving(false); setError(''); setConflict(false)
    setHistory(null); setHistoryOpen(false); setHistoryError(''); setHistoryLoading(false)
    savingRef.current = false
    void load(token)
    return () => { token.active = false }
  }, [scope, load])

  function change(next) { inputRef.current = next; setInput(next) }
  async function save() {
    const token = active.current
    if (!saved || !token?.active || savingRef.current || conflict) return
    historySequence.current++; setHistory(null); setHistoryOpen(false); setHistoryLoading(false); setHistoryError('')
    savingRef.current = true; setSaving(true); setError('')
    const snapshot = inputRef.current
    try {
      const result = await saveTeamAssessment(user, entry, saved.version, snapshot.values, snapshot.notes, { ...form, fields })
      if (!token.active || active.current !== token) return
      if (inputRef.current === snapshot) {
        inputRef.current = { values: result.values || {}, notes: result.notes || '' }
        setInput(inputRef.current)
      }
      setSaved(result); setConflict(false); setHistory(null); setHistoryOpen(false); onSaved?.(result)
    } catch (failure) {
      if (!token.active || active.current !== token) return
      setConflict(failure.code === 'STALE_CONFLICT')
      setError(failure.code === 'STALE_CONFLICT' ? 'Another coach changed this assessment. Your entries are still on this screen. Reload the shared assessment to continue.' : (failure.message || 'Your entries could not be saved. Keep this screen open and retry.'))
    } finally {
      if (token.active && active.current === token) { savingRef.current = false; setSaving(false) }
    }
  }
  async function showHistory() {
    if (historyLoading) return
    if (historyOpen) { setHistoryOpen(false); return }
    const token = active.current
    const sequence = ++historySequence.current
    setHistoryOpen(true); setHistoryLoading(true); setHistoryError('')
    try {
      const rows = await listTeamAssessmentHistory(user, entry)
      if (token?.active && active.current === token && historySequence.current === sequence) setHistory(rows)
    } catch (failure) {
      if (token?.active && active.current === token && historySequence.current === sequence) { setHistory(null); setHistoryError(failure.message || 'Assessment history could not be loaded.') }
    } finally { if (token?.active && active.current === token && historySequence.current === sequence) setHistoryLoading(false) }
  }
  function stopSharing() {
    if (!onStopSharing || !saved || loading || savingRef.current || error || unsaved) return
    Alert.alert('Stop sharing this assessment?', 'This returns the assessment to your private draft, where you can finalise or cancel it.', [
      { text: 'Keep sharing', style: 'cancel' },
      { text: 'Stop sharing', onPress: async () => {
        const token = active.current
        if (!token?.active || savingRef.current) return
        savingRef.current = true; setSaving(true)
        try { await onStopSharing(saved) }
        catch (failure) { if (token.active && active.current === token) setError(failure.message || 'Sharing could not be stopped. Try again.') }
        finally { if (token.active && active.current === token) { savingRef.current = false; setSaving(false) } }
      } },
    ])
  }
  function confirmReload() {
    if (savingRef.current) return
    if (!unsaved) { void load(); return }
    Alert.alert('Reload shared assessment?', 'Your unsaved entries on this screen will be lost. The latest shared assessment will be loaded.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Reload assessment', style: 'destructive', onPress: () => void load() },
    ])
  }
  function back() {
    if (savingRef.current) return
    if (!unsaved) { onBack(); return }
    Alert.alert('Leave without saving?', 'Your unsaved entries on this screen will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: onBack },
    ])
  }
  const button = (label, onPress, disabled = false, selected = false) => <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress} style={[selected ? styles.primary : styles.secondary, disabled && styles.disabled]}><Text style={selected ? styles.primaryText : styles.secondaryText}>{label}</Text></Pressable>
  const fieldLabel = (id, label, textInput = true) => <View style={[styles.row, { flexDirection: 'row', flexWrap: 'nowrap' }, textInput && { minHeight: 44, alignItems: 'center' }]}>
    <Text style={[styles.label, { flex: 1 }]}>{label}</Text>
    {textInput ? <View style={{ width: 106, minHeight: 44 }}>{focusedField === id ? <Pressable accessibilityRole="button" accessibilityLabel="Hide keyboard" onPress={() => Keyboard.dismiss()} style={{ minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' }}><Text style={styles.secondaryText}>Hide keyboard</Text></Pressable> : null}</View> : null}
  </View>
  return <View style={styles.developmentEditor || styles.stack}>
    <Text style={styles.heading}>{player.playerName} | {form.name}</Text>
    <Text style={styles.helper}>Shared with your coaching team. Save changes before leaving. Parents cannot see this draft.</Text>
    <Text accessibilityLiveRegion="polite" style={styles.body}>{loading ? 'Opening shared assessment...' : saving ? 'Saving shared assessment...' : saved ? (unsaved ? 'Unsaved changes' : 'Shared assessment saved') : 'Shared assessment unavailable'}</Text>
    {error ? <Text accessibilityLiveRegion="assertive" style={styles.danger}>{error}</Text> : null}
    {saved?.lastEditorName ? <Text style={styles.helper}>Last edited by {saved.lastEditorName}</Text> : null}
    {saved && !loading ? <View>
      {button(historyOpen ? 'Hide version history' : 'View version history', () => void showHistory(), historyLoading || saving)}
      {historyOpen ? historyLoading ? <Text style={styles.body}>Loading version history...</Text> : historyError
        ? <><Text style={styles.danger}>{historyError}</Text>{button('Close version history', () => setHistoryOpen(false))}</>
        : history?.length ? history.map(version => <View key={version.version} style={{ borderBottomWidth: 1, borderBottomColor: '#ddd', paddingVertical: 8 }}>
          <Text style={styles.label}>Version {version.version} | {version.editorName || 'Unknown editor'}{version.updatedAt ? ` | ${new Date(version.updatedAt).toLocaleString('en-GB')}` : ''}</Text>
          {form.fields.filter(field => version.allowedFieldIds.includes(field.id) && Number(user.roleRank || 0) >= field.roleRank && (!field.staffPrivate || entry.ownerId === user.id) && Object.hasOwn(version.values, field.id)).map(field =>
            <Text key={field.id} style={styles.body}>{field.label}: {String(version.values[field.id] ?? '')}</Text>)}
          {version.notes ? <Text style={styles.body}>Coach summary note: {version.notes}</Text> : null}
        </View>) : <Text style={styles.body}>No version history available.</Text> : null}
    </View> : null}
    {saved && !loading ? fields.map(field => <View key={field.id} style={styles.stack}>
      {fieldLabel(field.id, `${field.label}${field.required ? ' (required)' : ''}${field.staffPrivate ? ' | Coach private' : field.parentVisible ? ' | Parent-shareable' : ''}`, !['boolean', 'checkbox'].includes(field.type) && !(field.options || []).length)}
      {['boolean', 'checkbox'].includes(field.type) ? button(input.values[field.id] ? 'Yes' : 'No', () => change({ ...inputRef.current, values: { ...inputRef.current.values, [field.id]: !inputRef.current.values[field.id] } }))
        : (field.options || []).length ? <View style={styles.row}>{field.options.map(option => button(option.label, () => change({ ...inputRef.current, values: { ...inputRef.current.values, [field.id]: option.value } }), false, input.values[field.id] === option.value))}</View>
          : <TextInput accessibilityLabel={field.label} keyboardType={['number', 'numeric', 'rating', 'score', 'score_1_5', 'score_1_10'].includes(field.type) ? 'numeric' : 'default'} multiline={field.type === 'textarea'} onFocus={() => focusField(field.id)} onBlur={() => setFocusedField('')} onChangeText={value => change({ ...inputRef.current, values: { ...inputRef.current.values, [field.id]: value } })} style={[styles.input, field.type === 'textarea' && styles.inputMultiline]} value={String(input.values[field.id] ?? '')} />}
    </View>) : null}
    {saved && !loading ? <>
      {fieldLabel('summary', 'Coach summary note')}
      <TextInput accessibilityLabel="Coach summary note" multiline onFocus={() => focusField('summary')} onBlur={() => setFocusedField('')} onChangeText={notes => change({ ...inputRef.current, notes })} style={[styles.input, styles.inputMultiline]} value={input.notes} />
    </> : null}
    <View style={styles.row}>
      {button('Back', back, saving)}
      {saved ? button(error && !conflict ? 'Retry' : 'Save shared assessment', () => void save(), loading || saving || conflict) : null}
      {error ? button('Reload assessment', confirmReload, loading || saving) : null}
      {onStopSharing ? button('Stop sharing', stopSharing, !saved || loading || saving || !!error || unsaved) : null}
    </View>
  </View>
}
