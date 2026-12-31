import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Keyboard, Pressable, Text, View } from 'react-native'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { getCoachDevelopmentWorkspace, setCoachDevelopmentTemplateAccess } from '../../mobile-core/src/coachPhase31EData'
import { canBuildCoachDevelopmentTemplate } from '../../mobile-core/src/coachDevelopmentTemplateCore.js'
import { developmentDraftKey, developmentFormFingerprint } from '../../mobile-core/src/developmentOfflineCore'
import { invalidateMobileResource } from '../../mobile-core/src/mobileResourceCache'
import { updateCoachDevelopmentDraft } from './offline'
import { TeamAssessmentEditor } from './TeamAssessmentEditor'
import { withMobileAsyncTimeout } from '../../mobile-core/src/http'
import { listTeamAssessments, setTeamAssessmentAccess } from './coachTeamAssessments'

// Only the owner has a private offline archive. Team edits always use the
// current server version and never enter another coach's offline outbox.
export function CoachTeamAssessments({ user, context, data, styles, stale, setData, load, children }) {
  const [rows, setRows] = useState([])
  const [choice, setChoice] = useState(null)
  const [expanded, setExpanded] = useState(false)
  const [editing, setEditing] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(true)
  const [failed, setFailed] = useState(false)
  const guard = useRef({ active: true, sequence: 0 })
  const online = !stale && !user.isOfflineProfile && user.hasActivePlanAccess === true
  const current = () => guard.current.active
  const refresh = useCallback(async () => {
    const id = ++guard.current.sequence
    if (!online) { setChecking(false); return }
    setChecking(true)
    try {
      const latest = await listTeamAssessments(user)
      if (current() && id === guard.current.sequence) {
        setRows(latest); setFailed(false)
        setChoice(previous => previous && latest.some(item => item.playerId === previous.playerId && item.formId === previous.formId && item.canOpen !== false)
          ? { ...previous, checking: false } : null)
      }
    } catch {
      if (current() && id === guard.current.sequence) {
        setFailed(true)
        setChoice(previous => previous ? { ...previous, checking: false } : null)
      }
    } finally { if (current() && id === guard.current.sequence) setChecking(false) }
  }, [online, user])
  useEffect(() => {
    const token = guard.current
    token.active = true
    void refresh()
    return () => { token.active = false; token.sequence++ }
  }, [refresh])
  const findForm = row => data.forms?.find(item => item.id === row.formId)
  const findPlayer = row => data.players?.find(item => item.id === row.playerId)
  const action = (title, handler, disabled = false) => <Pressable accessibilityRole="button" accessibilityLabel={title}
    disabled={busy || disabled} onPress={handler} style={{ minHeight: 44, justifyContent: 'center', opacity: busy || disabled ? 0.55 : 1 }}>
    <Text style={styles.status}>{title}</Text>
  </Pressable>
  const begin = async row => {
    if (!online || !current() || guard.current.busy) return
    Keyboard.dismiss()
    guard.current.busy = true
    setBusy(true); setMessage('')
    try {
      // A cached template can predate the latest shared answers. Resolve both
      // identities from the live team before the editor fetches the draft.
      const latest = await withMobileAsyncTimeout(() => getCoachDevelopmentWorkspace(user, { includeHistory: false }))
      if (!current()) return
      const player = latest.players.find(item => item.id === row.playerId)
      const form = latest.forms.find(item => item.id === row.formId)
      if (!player || !form) throw new Error('unavailable')
      setData(previous => previous ? { ...previous, forms: latest.forms, players: latest.players } : previous)
      setEditing({ entry: row, player, form })
    } catch {
      if (current()) setMessage('The latest team form could not be opened. Refresh team assessments and try again.')
    } finally {
      guard.current.busy = false
      if (current()) setBusy(false)
    }
  }
  const selected = (player, form) => {
    if (!online || !player?.id || !form?.id) { setChoice(null); return }
    setChoice({ playerId: player.id, formId: form.id, checking: true })
    void refresh()
  }
  const refreshForms = () => {
    if (!online) return
    void load({ silent: true })
    void refresh()
  }
  const matches = (player, form) => rows.filter(item => item.playerId === player?.id && item.formId === form?.id && item.canOpen !== false)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  const changeAccess = async (entry, form, shared) => {
    if (!current() || guard.current.busy || !online) throw new Error('Reconnect before changing team access.')
    guard.current.busy = true
    setBusy(true); setMessage('')
    try {
      const saved = await setTeamAssessmentAccess(user, entry, shared)
      if (!current()) return
      guard.current.sequence++
      setChecking(false)
      setFailed(false)
      setRows(items => [...items.filter(item => item.id !== saved.id), ...(shared ? [saved] : [])])
      invalidateMobileResource(user, 'coach:phase31e:development')
      if (!form || entry.canOpen === false) {
        setMessage('Sharing stopped. Refresh Development to check access to the private draft.')
        void load({ silent: true })
        return
      }
      // The team API projects only editable fields. Retain unprojected
      // owner values in the private copy, including retired template fields.
      const mergeValues = values => ({
        ...Object.fromEntries(Object.entries(values || {}).filter(([key]) => !saved.allowedFieldIds?.includes(key))),
        ...saved.values,
      })
      const latest = { id: saved.id, playerId: saved.playerId, formId: saved.formId, values: saved.values,
        notes: saved.notes || '', clientSaveVersion: saved.version, lastSavedAt: saved.updatedAt, status: 'draft' }
      setData(previous => previous ? { ...previous, drafts: [
        { ...latest, values: mergeValues(previous.drafts?.find(item => item.id === saved.id)?.values) },
        ...(previous.drafts || []).filter(item => item.id !== saved.id)] } : previous)
      const key = developmentDraftKey(entry.playerId, entry.formId)
      try {
        await updateCoachDevelopmentDraft(user.id, context, key, local => {
          if (!current() || !local || local.id !== entry.id || local.status !== 'synced' || local.finalisation || local.discardRequested
            || local.serverVersion > saved.version) return local
          return { ...local, values: mergeValues(local.values), notes: latest.notes, teamShared: shared, serverVersion: saved.version,
            revision: local.revision + 1, formFingerprint: developmentFormFingerprint(form), savedAt: saved.updatedAt, syncedAt: saved.updatedAt }
        }, { updateTimeoutMs: 8000 })
        if (current()) setMessage(shared ? 'Team assessment saved. Authorised coaches can now continue it.' : 'Sharing stopped. The latest assessment is now a private draft.')
      } catch {
        if (current()) setMessage('Access changed online. Refresh Development to update your phone copy.')
      }
      if (current()) { setEditing(null); setExpanded(true) }
    } finally {
      guard.current.busy = false
      if (current()) setBusy(false)
    }
  }
  function templateAction(form) {
    if (form?.accessScope !== 'creator' || form.createdBy !== user.id || !canBuildCoachDevelopmentTemplate(user)) return null
    return action('Share blank template with coaching team', () => Alert.alert('Share this template?',
      'Authorised coaches on this team will be able to use the blank form. Player assessments stay private unless you share them separately.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Share template', onPress: async () => {
          if (!current() || guard.current.busy) return
          guard.current.busy = true; setBusy(true)
          try {
            const updated = await setCoachDevelopmentTemplateAccess(user, form, 'team')
            if (!current()) return
            setData(previous => previous ? { ...previous, forms: previous.forms.map(item => item.id === updated.id ? updated : item) } : previous)
            invalidateMobileResource(user, 'coach:phase31e:development')
            setMessage('The blank template is now available to the coaching team.')
          } catch (error) { if (current()) { setMessage(error.message); void load({ silent: true }) } }
          finally { guard.current.busy = false; if (current()) setBusy(false) }
        } },
      ]), !online)
  }
  const owned = (player, form) => rows.find(row => row.ownerId === user.id && row.playerId === player?.id && row.formId === form?.id)
  const revokeUnavailable = row => action('Stop sharing unavailable assessment', () => Alert.alert('Stop sharing?',
    'This assessment is no longer available for team editing. Return it to private access?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Stop sharing', onPress: () => void changeAccess(row, null, false).catch(error => {
        if (current()) { setMessage(error.message); void refresh() }
      }) },
    ]), !online)
  const openOwner = (player, form) => {
    const row = owned(player, form)
    if (!row && online && choice?.playerId === player.id && choice?.formId === form.id) {
      if (choice.checking) return <Text style={styles.body}>Checking for shared answers...</Text>
      const shared = matches(player, form)
      const openPrivate = action('Open my private draft or start a new one', () => setChoice(null))
      if (failed) return <View><Text style={styles.body}>Shared answers could not be checked.</Text>{openPrivate}</View>
      if (!shared.length) return null
      return <View>
        <Text style={styles.heading}>Shared answers for {player.playerName}</Text>
        {shared.map((item, index) => <View key={item.id}>
          <Text style={styles.helper}>{item.lastEditorName ? 'Last edited by ' + item.lastEditorName + ' | ' : ''}{new Date(item.updatedAt).toLocaleString('en-GB')}</Text>
          {action(index === 0 ? 'Continue latest shared assessment' : 'Open shared assessment ' + (index + 1), () => begin(item))}
        </View>)}
        {openPrivate}
      </View>
    }
    if (!row) return null
    if (row.canOpen === false) return <Text style={styles.body}>Open Team assessments to stop sharing this unavailable assessment.</Text>
    return <View><Text style={styles.body}>This assessment is shared with the coaching team. Open it online to edit or stop sharing.</Text>
      {action('Open team assessment', () => begin(row), !online)}</View>
  }
  function shareAction(draft, form, ready, onError) {
    if (form.id === 'canonical-default') return null
    if (form.accessScope === 'creator') return <Text style={styles.helper}>Share the blank template first to let other coaches continue this assessment.</Text>
    return <View>
      {action('Save for coaching team', () => Alert.alert('Share this player assessment?',
        'Authorised coaches on this team can read and edit this draft, including staff notes and the coach summary. Fields marked Coach private stay hidden. Parents will not see it. Stop sharing before finalising or cancelling.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Share assessment', onPress: () => void changeAccess({ id: draft.id, playerId: draft.playerId,
            formId: form.id, ownerId: user.id, version: draft.serverVersion }, form, true)
            .catch(error => { if (current()) { onError(error.message); void refresh() } }) },
        ]), !online || !ready || checking || failed)}
      <Text style={styles.helper}>{busy ? 'Updating team access...' : !online ? 'Connect to share with your coaching team.'
        : !ready ? 'Save and sync your draft before sharing.' : 'Other authorised coaches can continue the same assessment.'}</Text>
    </View>
  }
  const list = <View>
    <Pressable accessibilityRole="button" accessibilityLabel="Team assessments" accessibilityState={{ expanded }}
      onPress={() => { if (!expanded) void refresh(); setExpanded(!expanded) }} style={styles.developmentSelector}>
      <MaterialIcons name="groups" size={27} color={styles.status.color} />
      <View style={styles.developmentSelectorCopy}><Text style={styles.heading}>Team assessments</Text>
        <Text style={styles.helper}>{online ? 'Continue a draft shared with your coaching team' : 'Connect to open shared drafts'}</Text></View>
      <MaterialIcons name={expanded ? 'expand-less' : 'expand-more'} size={24} color={styles.status.color} />
    </Pressable>
    {message ? <Text accessibilityLiveRegion="polite" style={styles.body}>{message}</Text> : null}
    {online && failed ? action('Retry loading team assessments', refresh) : null}
    {online && expanded && !failed ? checking ? <Text style={styles.body}>Checking team assessments...</Text> : <>
      {rows.length ? rows.map(row => <View key={row.id}>{row.canOpen === false && row.ownerId === user.id
        ? <><Text style={styles.body}>{findPlayer(row)?.playerName || 'Player unavailable'} | {findForm(row)?.name || 'Template unavailable'}</Text>{revokeUnavailable(row)}</>
        : findPlayer(row) && findForm(row)
        ? <>{action([findPlayer(row).playerName, findForm(row).name, row.ownerId === user.id ? 'Shared by you' : 'Continue'].join(' | '), () => begin(row))}{row.lastEditorName ? <Text style={styles.helper}>Last edited by {row.lastEditorName}</Text> : null}</>
        : <Text style={styles.body}>Refresh Development to check the player and template.</Text>}</View>) : <Text style={styles.body}>No shared assessments yet.</Text>}
      {action('Refresh team assessments', () => { void refresh(); void load({ silent: true }) })}
    </> : null}
  </View>
  const editor = editing && <TeamAssessmentEditor key={editing.entry.id} {...editing} user={user} context={context} styles={styles}
    onBack={() => { setEditing(null); void refresh() }} onSaved={() => invalidateMobileResource(user, 'coach:phase31e:development')}
    onStopSharing={editing.entry.ownerId === user.id ? latest => changeAccess(latest, editing.form, false) : undefined} />
  return children({ list, editor, openOwner, templateAction, shareAction, busy, selected, refreshForms,
    hasShared: (player, form) => online && matches(player, form).length > 0 })
}
