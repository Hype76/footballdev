import { MobileSwitch as Switch } from '../../mobile-core/src/MobileSwitch.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { addCoachFromPhone, readCoachTeamAdministration, readCoachTeamCoaches, removeCoachFromTeam, saveCoachTeamReminders } from '../../mobile-core/src/coachTeamAdministration'
import { invalidateMobileResource, peekMobileResource, readMobileResource } from '../../mobile-core/src/mobileResourceCache'

const teamAccessDenied = error => ['401', '403', '42501'].includes(String(error?.status || error?.statusCode || error?.code))
  || /team access changed|permission denied|not authori[sz]ed/i.test(error?.message || '')

function savedAdministration(value) {
  return {
    ...value,
    coaches: value.coaches?.map(({ email, ...coach }) => ({ ...coach, name: coach.name === email ? 'Coach' : coach.name })),
  }
}

export function CoachTeamAdministration({ user, context, palette, styles, section = 'all', createSavedPage }) {
  const resource = `coach:team-administration:${context.id}:${section}`
  const [policyState, setPolicyState] = useState(null)
  const [verifiedScope, setVerifiedScope] = useState('')
  const [memoryScope, setMemoryScope] = useState('')
  const [notice, setNotice] = useState(() => peekMobileResource(user, resource) ? '' : 'Loading team settings...')
  const [saving, setSaving] = useState(false)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('coach')
  const [retry, setRetry] = useState(0)
  const [confirmRemove, setConfirmRemove] = useState('')
  const generation = useRef(0)
  const savingRef = useRef(false)
  const dirty = useRef(false)
  const current = useRef({ user, context })
  current.current = { user, context }
  const scope = `${user?.id}:${user?.clubId}:${user?.activeTeamId}:${user?.teamId}:${user?.status}:${user?.hasActivePlanAccess}:${user?.role}:${user?.roleRank}:${context?.teamId}:${context?.role}:${context?.roleRank}:${context?.authorityId}:${context?.authoritySource}:${user?.isOfflineProfile}`
  const cacheKey = section === 'reminders' ? 'teamAdministration:reminders' : 'teamAdministration:coaches'
  const savedPage = useMemo(() => createSavedPage?.(current.current.user, current.current.context, cacheKey), [createSavedPage, cacheKey, scope])
  const policy = policyState?.scope === scope ? policyState.value : null
  const setPolicy = value => setPolicyState({ scope, value })
  const canEdit = Boolean(policy?.canManage && verifiedScope === scope && !user.isOfflineProfile)
  const canDraftReminders = canEdit || Boolean(policy?.canManage && memoryScope === scope && !user.isOfflineProfile)
  useEffect(() => {
    const request = ++generation.current
    const actor = current.current.user
    const cached = peekMobileResource(actor, resource)
    let hasSaved = Boolean(cached)
    let decided = false
    const isCurrent = () => request === generation.current
    dirty.current = false
    setVerifiedScope('')
    setMemoryScope(cached ? scope : '')
    setPolicyState({ scope, value: cached || null })
    savingRef.current = false
    setSaving(false); setNotice(cached ? '' : 'Loading team settings...'); setEmail(''); setConfirmRemove('')
    const local = cached ? Promise.resolve(null) : Promise.resolve(savedPage?.read()).catch(() => null)
    void local.then(saved => {
      if (!isCurrent() || decided) return
      if (saved) {
        hasSaved = true
        setPolicyState({ scope, value: saved.value })
        setNotice('')
      } else if (actor.isOfflineProfile) {
        setNotice('Team settings have not been saved on this phone yet.')
      }
    })
    if (!actor.isOfflineProfile) {
      const read = section === 'reminders' ? readCoachTeamAdministration : readCoachTeamCoaches
      readMobileResource(actor, resource, () => read(actor), { force: true }).then(value => {
        if (!isCurrent()) return
        decided = true
        if (!dirty.current || !value.canManage) setPolicyState({ scope, value })
        setVerifiedScope(scope)
        setNotice('')
        void savedPage?.save(savedAdministration(value)).catch(() => {})
      }).catch(async error => {
        if (teamAccessDenied(error)) {
          if (!isCurrent()) return
          decided = true
          invalidateMobileResource(actor, resource)
          setPolicyState({ scope, value: null })
          setNotice(error.message)
          void savedPage?.save(null).catch(() => {})
          return
        }
        await local
        if (isCurrent() && !hasSaved) setNotice(error.message)
      })
    }
    return () => { generation.current += 1 }
  }, [scope, retry, section, resource, savedPage])
  const action = async (kind, assignmentId) => {
    if (savingRef.current || !canEdit) return
    if (kind === 'save' && (![policy.squadHoursBefore, policy.availabilityHoursBefore].every(value => Number.isInteger(value) && value >= 1 && value <= 168))) {
      setNotice('Choose reminder times from 1 to 168 hours.'); return
    }
    const request = generation.current
    savingRef.current = true
    setSaving(true)
    setNotice(kind === 'save' ? 'Saving reminder settings...' : kind === 'remove' ? 'Removing coach access...' : 'Saving coach invitation...')
    try {
      const result = kind === 'save' ? await saveCoachTeamReminders(user, policy) : kind === 'remove' ? await removeCoachFromTeam(user, assignmentId) : await addCoachFromPhone(user, email, role)
      invalidateMobileResource(user, resource)
      if (request !== generation.current) return
      if (kind === 'save' || kind === 'remove') await readMobileResource(user, resource, () => result, { force: true })
      if (request !== generation.current) return
      if (kind === 'save' || kind === 'remove') void savedPage?.save(savedAdministration(result)).catch(() => {})
      if (kind === 'save') { dirty.current = false; setPolicy(result); setNotice('Reminder settings saved.') }
      else if (kind === 'remove') { setPolicy(result); setConfirmRemove(''); setNotice(result.message) }
      else {
        setEmail(''); setNotice(result.message)
        try {
          const refreshed = await readCoachTeamCoaches(current.current.user)
          if (request === generation.current) {
            setPolicy(refreshed)
            void savedPage?.save(savedAdministration(refreshed)).catch(() => {})
          }
        } catch {
          if (request === generation.current) setNotice(`${result.message} Refresh this page to update the coach list.`)
        }
      }
    } catch (error) {
      if (request === generation.current) {
        setNotice(error.message)
        if (teamAccessDenied(error)) {
          setVerifiedScope('')
          setPolicy(null)
          setConfirmRemove('')
          void savedPage?.save(null).catch(() => {})
          return
        }
        if (kind === 'remove') {
          setConfirmRemove('')
          try {
            const refreshed = await readCoachTeamCoaches(current.current.user)
            if (request === generation.current) setPolicy(refreshed)
          } catch { if (request === generation.current) setPolicy(null) }
        }
      }
    }
    finally { if (request === generation.current) { savingRef.current = false; setSaving(false) } }
  }
  const body = styles.bodyText || { color: palette.textPrimary, fontSize: 15, lineHeight: 22 }
  const helper = [styles.helperText, { color: palette.textSecondary || palette.textPrimary, fontSize: 14, lineHeight: 20, fontWeight: '400' }]
  const input = { color: palette.textPrimary, borderBottomColor: palette.border, borderBottomWidth: 1, minHeight: 48, fontSize: 16, paddingVertical: 10 }
  const row = { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48 }
  const group = { paddingVertical: 12, gap: 4, borderBottomWidth: 1, borderBottomColor: palette.border }
  const button = (label, press, disabled = false) => <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={press} style={{ minHeight: 48, justifyContent: 'center', paddingVertical: 12 }}><Text style={[styles.secondaryActionText, { color: disabled ? palette.textSecondary : palette.accentText }]}>{label}</Text></Pressable>
  const editPolicy = (key, value) => { if (canDraftReminders) { dirty.current = true; setPolicy({ ...policy, [key]: value }) } }
  const hours = (key, label) => <View style={row}><Text style={[helper, { flex: 1 }]}>{label}</Text><TextInput accessibilityLabel={label} editable={canDraftReminders && !saving} keyboardType="number-pad" maxLength={3} onChangeText={value => editPolicy(key, value === '' ? '' : Number(value.replace(/\D/g, '')))} value={String(policy[key])} style={[input, { width: 64, textAlign: 'center', fontWeight: '600' }]} /></View>
  const toggle = (key, label) => <View style={row}><Text style={[body, { flex: 1, fontWeight: '600' }]}>{label}</Text><View style={{ minHeight: 48, minWidth: 64, alignItems: 'center', justifyContent: 'center' }}><Switch accessibilityLabel={label} disabled={!canDraftReminders || saving} value={policy[key]} onValueChange={value => editPolicy(key, value)} trackColor={{ false: palette.textSecondary, true: '#15803d' }} thumbColor="#ffffff" ios_backgroundColor={palette.textSecondary} hitSlop={12} /></View></View>
  return <View>
    {policy && section !== 'coaches' ? <>
      <Text style={styles.sectionTitle}>Team reminders</Text>
      <View style={group}>
      {toggle('squadEnabled', 'Squad selection reminder')}
      <Text style={helper}>Remind staff when the squad is not confirmed.</Text>
      {hours('squadHoursBefore', 'Hours before kick-off')}
      </View>
      <View style={group}>
      {toggle('availabilityEnabled', 'Automatic availability reminder')}
      <Text style={helper}>Remind invited families who have not responded.</Text>
      {hours('availabilityHoursBefore', 'Hours before a match or training')}
      </View>
      {policy.canManage ? button(saving ? 'Saving reminders...' : 'Save reminders', () => { void action('save') }, saving || !canEdit) : <Text style={[helper, { paddingVertical: 12 }]}>Only the team admin can change reminders.</Text>}
    </> : null}
    {policy?.canManage && section !== 'reminders' ? <>
      <Text style={styles.sectionTitle}>Team coaches</Text>
      {(policy.coaches || []).length ? policy.coaches.map(coach => <View key={coach.id} style={group}>
        <View style={row}><View style={{ flex: 1, gap: 2 }}><Text style={[body, { fontWeight: '600' }]}>{coach.name}</Text><Text style={helper}>{coach.roleLabel || (coach.role === 'assistant_coach' ? 'Assistant coach' : 'Coach')}</Text>{coach.email && coach.email !== coach.name ? <Text style={helper}>{coach.email}</Text> : null}</View>
          {coach.canRemove && canEdit ? <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${coach.name}`} disabled={saving} onPress={() => setConfirmRemove(coach.id)} style={{ minHeight: 48, minWidth: 64, justifyContent: 'center', alignItems: 'center' }}><Text style={[body, { color: palette.accentText }]}>Remove</Text></Pressable> : null}
        </View>
        {coach.accessNote ? <Text style={helper}>{coach.accessNote}</Text> : null}
        {confirmRemove === coach.id ? <><Text style={helper}>Remove {coach.name} from this team? Their account and other teams stay available.</Text><View style={row}>{button('Cancel removal', () => setConfirmRemove(''), saving)}{button('Remove coach access', () => { void action('remove', coach.id) }, saving)}</View></> : null}
      </View>) : <Text style={[helper, { paddingVertical: 12 }]}>No coaches have joined this team yet.</Text>}
      <Text style={styles.sectionTitle}>Add a coach</Text>
      <Text style={[helper, { marginBottom: 8 }]}>Invite a coach to this team.</Text>
      <TextInput accessibilityLabel="Coach email address" autoCapitalize="none" autoCorrect={false} editable={canEdit && !saving} keyboardType="email-address" onChangeText={setEmail} placeholder="Coach email address" placeholderTextColor={palette.textMuted} value={email} style={input} />
      <View style={[row, { marginTop: 8 }]}>{['coach', 'assistant_coach'].map(value => <Pressable key={value} accessibilityRole="radio" aria-checked={role === value} accessibilityState={{ checked: role === value, disabled: saving || !canEdit }} disabled={saving || !canEdit} onPress={() => setRole(value)} style={{ minHeight: 48, flex: 1, justifyContent: 'center', borderBottomWidth: role === value ? 2 : 0, borderBottomColor: palette.accentText }}><Text style={[body, { fontWeight: role === value ? '600' : '400', color: role === value ? palette.accentText : palette.textPrimary }]}>{value === 'coach' ? 'Coach' : 'Assistant coach'}</Text></Pressable>)}</View>
      {button('Send coach invitation', () => { void action('invite') }, saving || !canEdit || !email.trim())}
    </> : null}
    {policy && !policy.canManage && section === 'coaches' ? <Text style={helper}>Only the team admin can add coaches.</Text> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={[helper, { paddingVertical: 8, fontWeight: '600', color: palette.textPrimary }]}>{notice}</Text> : null}
    {!policy ? button('Retry team settings', () => setRetry(value => value + 1)) : null}
  </View>
}
