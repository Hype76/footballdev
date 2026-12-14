import React, { useEffect, useRef, useState } from 'react'
import { Pressable, Share, Text, View } from 'react-native'
import * as FileSystem from 'expo-file-system/legacy'
import * as Sharing from 'expo-sharing'
import { requestCoachPublication } from '../../mobile-core/src/coachMatchDayData'

async function shareFile(format, base64, current) {
  if (!FileSystem.cacheDirectory || !await Sharing.isAvailableAsync()) throw new Error('Sharing is unavailable.')
  const file = FileSystem.cacheDirectory + 'match-report-' + Date.now() + '.' + format
  try {
    await FileSystem.writeAsStringAsync(file, base64, { encoding: FileSystem.EncodingType.Base64 })
    if (current()) await Sharing.shareAsync(file, { mimeType: format === 'pdf' ? 'application/pdf' : 'image/png',
      UTI: format === 'pdf' ? 'com.adobe.pdf' : 'public.png' })
  } finally {
    await FileSystem.deleteAsync(file, { idempotent: true }).catch(() => {})
  }
}

function Check({ value, disabled, label, onChange, styles }) {
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: value, disabled }}
    disabled={disabled} onPress={() => onChange(!value)} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
    <Text style={styles.cardTitle}>{value ? '☑' : '☐'}</Text><Text style={[styles.body, { flex: 1 }]}>{label}</Text>
  </Pressable>
}

export function CoachPublication(props) {
  const { match, visible, user, Button, Field, styles, quickMode, request = requestCoachPublication } = props
  const [report, setReport] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const editLimit = quickMode ? 12000 : 2400
  const [draft, setDraft] = useState(null)
  const [preview, setPreview] = useState(false)
  const [settings, setSettings] = useState(false)
  const sequence = useRef(0)
  const timer = useRef(null)
  const run = async (action, fields = {}) => {
    clearTimeout(timer.current)
    const id = ++sequence.current
    const generation = user.getCoachAuthorityGeneration?.()
    const current = () => sequence.current === id && generation === user.getCoachAuthorityGeneration?.()
    setBusy(true)
    setError('')
    try {
      const result = await request(match, action, { version: report?.version, ...fields })
      if (!current()) return
      if (['share','pdf','png'].includes(action)) {
        if (!report?.version || result.version !== report.version) throw new Error('Refresh the report before sharing.')
        if (action === 'share') await Share.share({ message: result.text })
        else await shareFile(action, result.base64, current)
        return
      }
      setReport(result)
      setDraft(null)
      setPreview(false)
      if (result.status === 'pending') timer.current = setTimeout(() => run('read'), 3000)
    } catch (e) {
      if (current()) {
        setError(e.message || 'Refresh the report to try again.')
        setPreview(false)
      }
    } finally {
      if (current()) setBusy(false)
    }
  }
  // The parent keys this component by account, fixture and saved report revision.
  const initial = useRef(run)
  useEffect(() => {
    void initial.current('read')
    const cancel = () => { sequence.current++; clearTimeout(timer.current) }
    return cancel
  }, [])
  if (!visible) return null
  const button = (label, handler, disabled = false) => <Button compact secondary disabled={busy || disabled} label={label} onPress={handler} styles={styles} />
  const policy = report?.policy
  const restricted = policy?.mode === 'hidden'
  const rule = (scope, setting) => run('rule', { scope, setting })
  return <View style={styles.stack}>
    <Text style={styles.cardTitle}>{quickMode === 'tournament' ? 'Tournament report' : quickMode ? 'Match report' : 'Social match report'} · Beta</Text>
    {busy || report?.status === 'pending' ? <Text accessibilityLiveRegion="polite" style={styles.meta}>Preparing report...</Text> : null}
    {error ? <><Text accessibilityLiveRegion="polite" style={styles.body}>{error}</Text>{button('Refresh preview', () => run('read'))}</> : null}
    {report?.status === 'historical' ? button(quickMode === 'tournament' ? 'Create report for this past tournament' : 'Create report for this past match', () => run('historical')) : null}
    {policy && draft === null ? <>
      {!quickMode && <>
      <Check label="Hide scores and player names from published reports" value={restricted} disabled={busy || policy.locked} styles={styles}
        onChange={hidden => run('privacy', { hidden })} />
      {policy.locked ? <Text style={styles.meta}>Required by the club, age group or team.</Text> : null}
      {report.admin ? button(settings ? 'Close publication settings' : 'Club publication settings', () => setSettings(!settings)) : null}
      {settings && report.admin ? <>
        <Text style={styles.fieldLabel}>Club default for all teams</Text>
        {['first','full','hidden'].map((setting, i) => <View key={setting}>{button(['First names only','Full names','Hide scores and names'][i] + (policy.club === setting ? ' (selected)' : ''), () => rule('club',setting), policy.club === setting)}</View>)}
        <Check label={'Require hidden scores and names for ' + report.age.toUpperCase() + ' across the club'} value={policy.age} disabled={busy} styles={styles}
          onChange={on => rule('age', on ? 'hidden' : 'inherit')} />
        <Check label="Require hidden scores and names for this team" value={policy.teamHidden} disabled={busy} styles={styles}
          onChange={on => rule('team', on ? 'hidden' : 'inherit')} />
      </> : null}
      </>}
      {quickMode && restricted ? <Text style={styles.meta}>Scores and player names are hidden by the club’s Matchday TV setting.</Text> : null}
      {report.status === 'fallback' ? <Text style={styles.meta}>Using the recorded match details. No further AI call will be made.</Text> : null}
      <Text style={styles.fieldLabel}>{preview ? 'Publication preview' : 'Draft'}</Text>
      <Text selectable={preview && !busy && !error} style={styles.body}>{report.text}</Text>
      {preview ? <>
        <Text style={styles.meta}>Check names, details and permissions before sharing. The PDF and image use this text.</Text>
        <View style={styles.row}>
          {button('Share text', () => run('share'))}
          {button('Share PDF', () => run('pdf'))}
          {button('Share image', () => run('png'))}
        </View>
        {button('Back to draft', () => setPreview(false))}
      </> : <View style={styles.row}>
        {restricted ? button('Change closing line', () => run('closing', { closing: (report.closing + 1) % 3 })) : button('Edit report', () => setDraft(report.text))}
        {button('Preview before sharing', () => setPreview(true), Boolean(error))}
      </View>}
    </> : null}
    {draft !== null ? <>
      <Field label="Edit social report" value={draft} maxLength={editLimit} onChangeText={setDraft} multiline styles={styles} />
      <Text style={styles.meta}>{draft.length} / {editLimit} characters. Edits do not use AI.</Text>
      <View style={styles.row}>{button('Save edits', () => run('edit', { text: draft }), !draft.trim() || draft.length > editLimit)}{button('Cancel', () => setDraft(null))}</View>
    </> : null}
  </View>
}
