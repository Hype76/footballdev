import React, { useEffect, useRef, useState } from 'react'
import { Clipboard, Keyboard, Pressable, Share, Text, View } from 'react-native'
import { requestCoachPublication } from '../../mobile-core/src/coachMatchDayData'

const commentLimit = 8000

// Give each paragraph its own full-width layout pass on iOS. The server's
// original text is still the source for editing, sharing and copying.
function PostPreview({ text, styles }) {
  const paragraphs = text.split(/\n{2,}/)
  const header = paragraphs[0].split('\n')
  const fixture = header.length === 2 && /\d+\s*-\s*\d+/.test(header[0])
  return <View style={{ alignSelf: 'stretch', flexShrink: 0, gap: 10 }}>
    {fixture ? <View style={{ gap: 3 }}>
      <Text selectable accessibilityRole="header" style={styles.cardTitle}>{header[0]}</Text>
      <Text selectable style={styles.meta}>{header[1]}</Text>
    </View> : null}
    {paragraphs.slice(fixture ? 1 : 0).map((line, index) =>
      <Text key={index} selectable textBreakStrategy="simple" lineBreakStrategyIOS="none"
        style={[styles.body, { width: '100%', flexShrink: 0, paddingBottom: 2 }]}>{line}</Text>)}
  </View>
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
  const [comments, setComments] = useState('')
  const [rewrite, setRewrite] = useState(false)
  const [notice, setNotice] = useState('')
  const running = useRef(false)
  const [settings, setSettings] = useState(false)
  const sequence = useRef(0)
  const timer = useRef(null)
  const run = async (action, fields = {}) => {
    if (running.current) return
    running.current = true
    clearTimeout(timer.current)
    const id = ++sequence.current
    const generation = user.getCoachAuthorityGeneration?.()
    const current = () => sequence.current === id && generation === user.getCoachAuthorityGeneration?.()
    setBusy(true)
    setError('')
    setNotice('')
    if (action === 'generate' || action === 'regenerate') Keyboard.dismiss()
    try {
      const result = await request(match, action === 'copy' ? 'share' : action, {
        version: report?.version, testPreview: true,
        ...((action === 'generate' || action === 'regenerate') && report?.testUntil && { testUntil: report.testUntil }),
        ...fields,
      })
      if (!current()) return
      if (action === 'copy' || action === 'share') {
        if (!report?.version || result.version !== report.version || !result.text || result.text !== report.text) {
          throw new Error('Refresh the report before sharing.')
        }
        if (action === 'copy') {
          if (Clipboard.setString(result.text) === false) throw new Error('Clipboard unavailable. Try sharing instead.')
          setNotice('Copied to clipboard.')
        } else await Share.share({ message: result.text })
        return
      }
      setReport(result)
      setDraft(null)
      if (result.text && !result.commentIssue) {
        const failed=result.suggestion ? result.suggestion.fallback || result.suggestion.omitted : result.status==='fallback' || result.omitted
        if (!failed || !fields.comments) setComments('')
        setRewrite(false)
      }
      if (result.unchanged) setNotice('The wording came back the same. Your draft is unchanged.')
      if (action === 'accept') setNotice('New social draft saved.')
      if (action === 'discard') setNotice('Original draft kept.')
      if (result.status === 'pending' || result.writing) timer.current = setTimeout(() => run('inspect'), 3000)
    } catch (e) {
      if (current()) setError(e.message || 'Refresh the report to try again.')
    } finally {
      if (sequence.current === id) {
        running.current = false
        setBusy(false)
      }
    }
  }
  // Inspecting a fixture or reopening the screen must never spend the one generation.
  const initial = useRef(run)
  useEffect(() => {
    if (!visible) return undefined
    const cancel = () => { sequence.current++; running.current = false; clearTimeout(timer.current) }
    void initial.current('inspect')
    return cancel
  }, [visible])
  if (!visible) return null
  const button = (label, handler, disabled = false, primary = false) =>
    <Button compact={!primary} secondary={!primary} disabled={busy || disabled} label={label} onPress={handler} styles={styles} />
  const canCreate = ['new','historical','clarify'].includes(report?.status)
  const policy = report?.policy
  const restricted = policy?.mode === 'hidden'
  const suggestion = !restricted && report?.suggestion
  const tooLong = comments.length > commentLimit
  const intake = <>
    <Text style={styles.meta}>Paste your match report or jot down the moments that mattered. Leave out private details. Your official report won’t change.</Text>
    <Field label="Social media report comments" value={comments} editable={!busy} multiline
      onChangeText={setComments} styles={styles} />
    <Text accessibilityLiveRegion="polite" style={tooLong ? styles.body : styles.meta}>
      {tooLong ? 'Remove ' + (comments.length - commentLimit) + (comments.length === commentLimit + 1 ? ' character' : ' characters') + ' before creating the draft.' : comments.length + ' / 8,000 characters'}
    </Text>
    {report?.testUntil && Date.parse(report.testUntil) > Date.now() ? <Text style={styles.meta}>
      Private beta test. We’ll keep your exact comments, AI input and reply, and the draft for review until testing ends or {new Date(report.testUntil).toLocaleDateString('en-GB', {day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})}, whichever comes first.
    </Text> : null}
  </>
  const omitted = 'Some details couldn’t be verified. Review the draft before sharing. For a player mention, use the name on the team sheet.'
  const rule = (scope, setting) => run('rule', { scope, setting })
  return <View style={styles.stack}>
    <Text style={styles.cardTitle}>{quickMode === 'tournament' ? 'Tournament report' : quickMode ? 'Match report' : 'Social match report'} · Beta</Text>
    {busy || report?.status === 'pending' || report?.writing ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{canCreate || rewrite || report?.writing || report?.status === 'pending' ? 'Preparing report...' : 'Checking report...'}</Text> : null}
    {error ? <><Text accessibilityLiveRegion="polite" style={styles.body}>{error}</Text>{button('Refresh preview', () => run('inspect'))}</> : null}
    {report?.testSaved ? <Text accessibilityLiveRegion="polite" style={styles.meta}>
      {report.commentIssue ? 'Test comments recorded. No draft was generated.' : 'Private beta test recorded. Your comments and the draft were saved for review.'}
    </Text> : null}
    {report?.testSaveFailed ? <Text accessibilityLiveRegion="polite" style={styles.meta}>Test recording failed. No temporary copy was confirmed.</Text> : null}
    {report?.commentIssue ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{report.commentIssue}</Text> : null}
    {canCreate ? <>
      {intake}
      <Text style={styles.meta}>Leave blank to use the match record.</Text>
      {report.status === 'clarify' && !report.commentIssue ? <Text accessibilityLiveRegion="polite" style={styles.meta}>Try a football detail such as pressing high or playing out from the back. You can also clear the comments and use the match facts.</Text> : null}
      {button('Create social report', () => run('generate', { comments }), tooLong || Boolean(error), true)}
    </> : null}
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
      {quickMode && restricted ? <Text style={styles.meta}>Club privacy settings hide scores and player names.</Text> : null}
      {suggestion ? <>
        <Text accessibilityRole="header" style={styles.fieldLabel}>Suggested draft</Text>
        {suggestion.fallback ? <Text style={styles.meta}>Prepared from verified match details.</Text> : null}
        <PostPreview text={suggestion.text} styles={styles} />
        {suggestion.omitted ? <Text style={styles.meta}>{omitted}</Text> : null}
        <Text style={styles.fieldLabel}>{report.edited ? 'Your saved edits' : 'Current draft'}</Text>
        <PostPreview text={report.text} styles={styles} />
        <Text style={styles.meta}>Using the new draft replaces only the social post. Your match record stays the same.</Text>
        {button('Use new draft', () => run('accept'), Boolean(error), true)}
        {button('Keep current draft', () => run('discard'), Boolean(error))}
      </> : rewrite && !restricted ? <>
        {intake}
        <Text style={styles.meta}>Leave blank to reuse the saved highlights. Older posts may need the comments again.</Text>
        <Text style={styles.meta}>You can compare both drafts before saving. {report.remaining === 1 ? 'One rewrite left.' : 'Two rewrites left.'}</Text>
        {button('Create new draft', () => run('regenerate', { comments }), tooLong || Boolean(error), true)}
        {button('Cancel', () => { setComments(''); setRewrite(false) })}
      </> : <>
        {report.status === 'fallback' && !report.edited ? <Text style={styles.meta}>Prepared from recorded match details.</Text> : null}
        {report.omitted && !restricted && !report.edited ? <Text style={styles.meta}>{omitted}</Text> : null}
        <Text style={styles.fieldLabel}>Check before sharing</Text>
        <PostPreview text={report.text} styles={styles} />
        {restricted ? button('Change closing line', () => run('closing', { closing: (report.closing + 1) % 3 })) : <>
          <View style={styles.row}>
            {button('Edit report', () => setDraft(report.text), report.writing)}
            {report.remaining > 0 ? button('Regenerate', () => { setNotice(''); setRewrite(true) }, report.writing || Boolean(error)) : null}
          </View>
          {report.remaining === 0 ? <Text style={styles.meta}>Both rewrites used. You can still edit this post.</Text> : null}
        </>}
        <View style={styles.row}>
          {button('Copy to Clipboard', () => run('copy'), Boolean(error), true)}
          {button('Share', () => run('share'), Boolean(error), true)}
        </View>
      </>}
      {notice ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{notice}</Text> : null}
    </> : null}
    {draft !== null ? <>
      <Field label="Edit social report" value={draft} maxLength={editLimit} onChangeText={setDraft} multiline styles={styles} />
      <Text style={styles.meta}>{draft.length} / {editLimit} characters. Edits do not use AI.</Text>
      <View style={styles.row}>{button('Save edits', () => run('edit', { text: draft }), !draft.trim() || draft.length > editLimit)}{button('Cancel', () => setDraft(null))}</View>
    </> : null}
  </View>
}
