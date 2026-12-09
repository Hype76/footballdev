import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { AppState, Modal, Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import * as Notifications from 'expo-notifications'
import { useMobileAuth } from './auth'
import { getMobileRuntimeConfig } from './config'
import { requestFeedbackReplies } from '../../../src/lib/feedback-replies'
import { formatUkDateTime } from '../../../src/lib/date-format'

const Inbox = createContext(null)
export const useFeedbackReplyInbox = () => useContext(Inbox)
const text = { color: '#172b22', fontSize: 16, lineHeight: 24 }
const action = { minHeight: 48, justifyContent: 'center', paddingVertical: 10 }

export function FeedbackReplyInbox({ appRole, children }) {
  const { user, session, isLocked } = useMobileAuth()
  const owner = user && !isLocked && !user.isOfflineProfile ? session?.user?.id || '' : ''
  const token = session?.access_token || ''
  const [state, setState] = useState({ owner: '', replies: [], error: '', loading: false })
  const [openedFor, setOpenedFor] = useState('')
  const [expanded, setExpanded] = useState('')
  const apiBaseUrl = getMobileRuntimeConfig(appRole).apiBaseUrl
  const load = useCallback(async (signal) => {
    if (!owner || !token) return
    setState(value => ({ ...value, loading: true }))
    try {
      const result = await requestFeedbackReplies({ accessToken: token, apiBaseUrl, signal })
      if (!signal?.aborted) setState({ owner, replies: result.replies, error: '', loading: false })
    } catch (error) {
      if (!signal?.aborted) setState(value => ({ owner, replies: value.owner === owner ? value.replies : [], error: error.message, loading: false }))
    }
  }, [owner, token, apiBaseUrl])
  useEffect(() => {
    const controller = new AbortController()
    const refresh = () => { if (!AppState.currentState || AppState.currentState === 'active') void load(controller.signal) }
    refresh()
    const timer = setInterval(refresh, 60000)
    const appState = AppState.addEventListener('change', value => { if (value === 'active') refresh() })
    const receive = response => {
      if (response?.notification?.request?.content?.data?.type !== 'feedback_reply' || !owner) return
      setOpenedFor(owner); refresh()
      void Notifications.clearLastNotificationResponseAsync().catch(() => {})
    }
    const subscription = Notifications.addNotificationResponseReceivedListener(receive)
    void Notifications.getLastNotificationResponseAsync().then(response => { if (!controller.signal.aborted) receive(response) }).catch(() => {})
    return () => { controller.abort(); clearInterval(timer); appState.remove(); subscription.remove() }
  }, [load, owner])
  const replies = state.owner === owner && owner ? state.replies : []
  const unread = replies.filter(reply => !reply.read_at).length
  const open = () => { setOpenedFor(owner); void load() }
  async function read(reply) {
    setExpanded(value => value === reply.id ? '' : reply.id)
    if (reply.read_at || expanded === reply.id) return
    try {
      await requestFeedbackReplies({ accessToken: token, apiBaseUrl, method: 'PATCH', body: { replyId: reply.id } })
      setState(value => value.owner === owner ? { ...value, replies: value.replies.map(item => item.id === reply.id ? { ...item, read_at: new Date().toISOString() } : item) } : value)
    } catch (error) { setState(value => value.owner === owner ? { ...value, error: error.message } : value) }
  }
  return <Inbox.Provider value={{ open, unread }}>
    {children}
    {owner && unread && openedFor !== owner ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: 84, backgroundColor: '#064e3b', zIndex: 1000 }}>
      <Pressable accessibilityRole="button" onPress={open} style={{ minHeight: 48, padding: 12 }}><Text style={{ color: '#ffffff', fontSize: 15, fontWeight: '700', textAlign: 'center' }}>You received {unread === 1 ? 'a reply' : `${unread} replies`} to your feedback. View replies</Text></Pressable>
    </View> : null}
    <Modal visible={Boolean(owner && openedFor === owner)} animationType="slide" onRequestClose={() => setOpenedFor('')}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#ffffff' }}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
          <Pressable accessibilityRole="button" onPress={() => setOpenedFor('')} style={action}><Text style={text}>Close replies</Text></Pressable>
          <Text accessibilityRole="header" style={[text, { fontSize: 24, fontWeight: '800' }]}>Your feedback replies</Text>
          <Text style={text}>Private replies from Football Player support.</Text>
          <Pressable accessibilityRole="button" disabled={state.loading} onPress={() => void load()} style={action}><Text style={text}>{state.loading ? 'Loading replies...' : 'Refresh replies'}</Text></Pressable>
          {state.owner === owner && state.error ? <Text accessibilityRole="alert" style={[text, { color: '#b42318' }]}>{state.error}</Text> : null}
          {!state.loading && !replies.length ? <Text style={text}>No replies yet.</Text> : null}
          {replies.map(reply => <View key={reply.id} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#d7e5dc' }}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === reply.id }} onPress={() => void read(reply)} style={action}>
              <Text style={[text, { fontWeight: '800' }]}>{!reply.read_at ? 'Unread reply: ' : ''}{reply.tester_feedback_reports?.title || 'Your feedback'}</Text>
              <Text style={text}>{formatUkDateTime(reply.created_at)}</Text>
            </Pressable>
            {expanded === reply.id ? <View style={{ gap: 12, paddingVertical: 8 }}><Text selectable style={text}>{reply.message}</Text><Text style={text}>Your feedback: {reply.tester_feedback_reports?.summary}</Text></View> : null}
          </View>)}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </Inbox.Provider>
}
