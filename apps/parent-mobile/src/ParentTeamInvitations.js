import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { AppState, Modal, Pressable, ScrollView, Text, View, useColorScheme } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import * as Notifications from 'expo-notifications'
import { useMobileAuth } from '../../mobile-core/src/auth'
import { supabase } from '../../mobile-core/src/supabase'
import { createParentMobileTheme } from '../../mobile-core/src/parentThemeCore'
import { parentInvitationInstallation } from './notifications'

const TeamInvitations = createContext(null)
const isTeamAlert = notification => notification?.request?.content?.data?.app === 'parent' &&
  notification.request.content.data.type === 'parent_access_invitation'

async function invitationsRequest(item) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 12000)
  try {
    const { data, error } = await supabase.rpc('parent_app_invitations', item
      ? { p_accept: item.id, p_sent_at: item.sentAt } : { p_installation: await parentInvitationInstallation().catch(() => null) }).abortSignal(controller.signal)
    if (error || !data) throw new Error()
    return data
  } finally { clearTimeout(timeout) }
}

// Mounted only after authentication and device unlock. Invitations belong to
// the account, independent of which club, child or app mode is currently open.
export function ParentTeamInvitations({ children, response, hasParent, onHandled }) {
  const { refreshUserProfile } = useMobileAuth()
  const [items, setItems] = useState(null)
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [accepting, setAccepting] = useState('')
  const [refreshNeeded, setRefreshNeeded] = useState(false)
  const alive = useRef(false)
  const busy = useRef(false)
  const revision = useRef(0)
  const handled = useRef('')
  const responseId = isTeamAlert(response?.notification) ? response.notification.request.identifier : ''
  const mode = useColorScheme() === 'light' ? 'light' : 'dark'
  const { tokens } = createParentMobileTheme({ mode })
  const palette = { text: tokens.textPrimary, accentText: tokens.accentText, border: tokens.border }

  const load = useCallback(async () => {
    if (busy.current) return
    const request = ++revision.current
    try {
      const data = await invitationsRequest()
      if (alive.current && request === revision.current) {
        setItems(data.invitations)
        setFailed(false)
      }
    } catch {
      if (alive.current && request === revision.current) {
        setFailed(true)
        setItems([])
      }
    }
  }, [])

  useEffect(() => {
    alive.current = true
    void load()
    const state = AppState.addEventListener('change', next => { if (next === 'active') void load() })
    let retry
    const alerts = Notifications.addNotificationReceivedListener(notification => {
      if (isTeamAlert(notification)) {
        clearTimeout(retry)
        retry = setTimeout(load, 1200)
      }
    })
    return () => { alive.current = false; clearTimeout(retry); state.remove(); alerts.remove() }
  }, [load])

  useEffect(() => {
    if (!responseId || handled.current === responseId) return
    handled.current = responseId
    setNotice('')
    setOpen(true)
    void load()
    void onHandled(responseId)
  }, [responseId, load, onHandled])

  // An immediate tap can arrive while the provider acknowledgement is being saved.
  useEffect(() => {
    if (!open) return undefined
    const retry = setTimeout(load, 1800)
    return () => clearTimeout(retry)
  }, [open, load])

  async function accept(item) {
    if (busy.current) return
    busy.current = true
    revision.current++
    setAccepting(item?.id || 'refresh')
    setNotice('')
    let accepted = !item
    try {
      if (item) {
        const result = await invitationsRequest(item)
        if (!result.acceptedId) throw new Error()
        if (!alive.current) return
        accepted = true
        setItems(previous => previous.filter(row => row.id !== item.id))
      }
      const profile = await refreshUserProfile()
      if (!profile) throw new Error()
      if (alive.current) {
        setRefreshNeeded(false)
        setNotice('Invitation accepted. Your player is available in the player list.')
      }
    } catch {
      if (!alive.current) return
      setRefreshNeeded(accepted)
      setNotice(accepted ? 'Invitation accepted. Refresh to see your player.' : 'Couldn’t confirm this invitation. Check your connection and the latest invitations.')
    } finally {
      busy.current = false
      if (alive.current) {
        setAccepting('')
        void load()
      }
    }
  }

  const visible = open || (!hasParent && !dismissed && Boolean(items?.length))
  const close = () => { setOpen(false); setDismissed(true); setNotice('') }
  return <TeamInvitations.Provider value={{ items, failed, notice, accepting, accept, refreshNeeded, load, dismiss: () => setNotice('') }}>
    {children}
    {visible ? <Modal visible onRequestClose={close} animationType="slide">
      <SafeAreaView style={{ flex: 1, backgroundColor: tokens.portalBackground }}>
        <ScrollView contentContainerStyle={{ padding: 22, gap: 16 }}>
          <Text accessibilityRole="header" style={{ color: palette.text, fontSize: 24, fontWeight: '800' }}>Team invitations</Text>
          <ParentInvitationRows palette={palette} showStatus />
          <Pressable accessibilityRole="button" onPress={close} style={{ minHeight: 48, justifyContent: 'center' }}>
            <Text style={{ color: palette.accentText, fontSize: 16, fontWeight: '700' }}>{items?.length ? 'Not now' : 'Continue'}</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal> : null}
  </TeamInvitations.Provider>
}

export function ParentInvitationRows({ palette, showStatus = false }) {
  const inbox = useContext(TeamInvitations)
  if (!inbox) return null
  const { items, failed, accepting, accept, notice, refreshNeeded, load, dismiss } = inbox
  const text = { fontSize: 16, color: palette.text, lineHeight: 23 }
  const action = { color: palette.accentText, fontSize: 16, fontWeight: '700' }
  const touch = { minHeight: 48, justifyContent: 'center', paddingHorizontal: 6 }
  const row = { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: palette.border }
  return <>
    {notice ? <View style={row}>
      <Text accessibilityLiveRegion="polite" style={[text, { flex: 1 }]}>{notice}</Text>
      <Pressable accessibilityRole="button" disabled={Boolean(accepting)} onPress={refreshNeeded ? () => accept(null) : dismiss} style={touch}>
        <Text style={action}>{refreshNeeded ? 'Refresh' : 'OK'}</Text>
      </Pressable>
    </View> : null}
    {items?.map(item => <View key={item.id} style={row}>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[text, { fontWeight: '700' }]}>Team invitation for {item.player}</Text>
        <Text style={text}>{[item.club, item.team].filter(Boolean).join(' · ')}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={'Accept invitation for ' + item.player + ' at ' + item.team}
        accessibilityState={{ disabled: Boolean(accepting) }} disabled={Boolean(accepting)} onPress={() => accept(item)} style={touch}>
        <Text style={action}>{accepting === item.id ? 'Accepting...' : 'Accept'}</Text>
      </Pressable>
    </View>)}
    {showStatus && !items?.length && !notice ? <View style={row}>
      <Text style={[text, { flex: 1 }]}>{failed ? 'Couldn’t load team invitations.' : items ? 'No pending team invitations for this account.' : 'Checking invitations...'}</Text>
      {failed ? <Pressable accessibilityRole="button" onPress={load} style={touch}><Text style={action}>Retry</Text></Pressable> : null}
    </View> : null}
  </>
}
