import { createSupabaseAdminClient } from './lib/_supabase.js'
import { loadActiveAuthorityProfile } from './lib/_authority-profile.js'
import { sendExpoPushMessages } from './lib/_expo-push.js'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const fail = (message, statusCode) => Object.assign(new Error(message), { statusCode })
const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) })

export async function feedbackRepliesResult(event, { client = createSupabaseAdminClient(event), sendPush = sendExpoPushMessages } = {}) {
  try {
    if (!['GET', 'POST', 'PATCH'].includes(event.httpMethod)) return json(405, { success: false, message: 'Method Not Allowed' })
    const token = String(event.headers?.authorization || event.headers?.Authorization || '').match(/^Bearer (.+)$/i)?.[1]
    if (!token) throw fail('Sign in to view feedback replies.', 401)
    const { data: auth, error: authError } = await client.auth.getUser(token)
    if (authError || !auth?.user?.id) throw fail('Sign in to view feedback replies.', 401)
    const userId = auth.user.id
    if (event.httpMethod === 'GET') {
      const reportId = event.queryStringParameters?.reportId
      let query = client.from('feedback_report_replies')
        .select('id, report_id, message, created_at, read_at, tester_feedback_reports!inner(title, summary)')
      if (reportId) {
        if (!uuid.test(reportId)) throw fail('Choose a valid report.', 400)
        const admin = await loadActiveAuthorityProfile(client, auth.user)
        if (admin.role !== 'super_admin') throw fail('Only platform admins can view report reply history.', 403)
        query = query.eq('report_id', reportId)
      } else query = query.eq('recipient_auth_user_id', userId)
      const { data, error } = await query.order('created_at', { ascending: false }).limit(100)
      if (error) throw error
      return json(200, { success: true, replies: data || [] })
    }
    let body
    try { body = JSON.parse(event.body || '{}') } catch { throw fail('Invalid request.', 400) }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail('Invalid request.', 400)
    if (event.httpMethod === 'PATCH') {
      if (!uuid.test(body.replyId || '')) throw fail('Choose a valid reply.', 400)
      const { data, error } = await client.from('feedback_report_replies').update({ read_at: new Date().toISOString() })
        .eq('id', body.replyId).eq('recipient_auth_user_id', userId).is('read_at', null).select('id')
      if (error) throw error
      return json(200, { success: true, updated: data?.length || 0 })
    }
    const admin = await loadActiveAuthorityProfile(client, auth.user)
    if (admin.role !== 'super_admin') throw fail('Only platform admins can reply to feedback.', 403)
    const message = typeof body.message === 'string' ? body.message.trim() : ''
    if (!uuid.test(body.reportId || '') || !uuid.test(body.replyId || '')) throw fail('Choose a valid report and reply.', 400)
    if (!message || message.length > 4000) throw fail('Enter a reply of 1 to 4,000 characters.', 400)
    const { data, error } = await client.rpc('send_feedback_report_reply', {
      reply_id: body.replyId, report_id_value: body.reportId, author_id_value: admin.id, message_value: message,
    })
    if (error) {
      if (error.code === '22023') throw fail(error.message, 400)
      if (error.code === '42501') throw fail('Only active platform admins can reply.', 403)
      throw error
    }
    const reply = data?.[0]
    if (!reply?.id) throw new Error('Reply was not saved.')
    // The saved unread reply is the durable in-app notification. Push is optional.
    let notificationWarning = ''
    try {
      const claim = await client.from('feedback_report_replies').update({
        push_attempted_at: new Date().toISOString(),
        push_warning: 'Reply saved. Phone notification delivery has not been confirmed; the reply is available in the app.',
      })
        .eq('id', reply.id).is('push_attempted_at', null).select('id')
      if (claim.error) throw claim.error
      if (!claim.data?.length) {
        const latest = await client.from('feedback_report_replies').select('push_warning').eq('id', reply.id).maybeSingle()
        return json(200, { success: true, reply, notificationWarning: !latest.error && latest.data
          ? latest.data.push_warning
          : 'Reply saved. Phone notification delivery has not been confirmed; the reply is available in the app.' })
      }
      const messages = []
      for (const app of ['coach', 'parent', 'player']) {
        let query = client.from(app === 'player' ? 'adult_player_mobile_push_installations' : `${app}_mobile_push_installations`).select('expo_push_token')
          .eq(app === 'player' ? 'user_id' : 'auth_user_id', reply.recipient_auth_user_id).eq('enabled', true).neq('detail_level', 'off')
        if (app !== 'player') query = query.eq('status', 'active')
        const devices = await query
        if (devices.error) throw devices.error
        for (const device of devices.data || []) messages.push({
          to: device.expo_push_token, title: 'Feedback reply', body: 'You received a reply to your feedback. Open the app to read it.',
          sound: 'default', data: { app, route: 'settings', type: 'feedback_reply' },
        })
      }
      const distinct = [...new Map(messages.map(item => [item.to, item])).values()]
      const result = await sendPush(distinct, { client, expectedAuthUserId: reply.recipient_auth_user_id })
      const fans = await client.from('fan_devices').select('token').eq('auth_user_id', reply.recipient_auth_user_id)
      if (fans.error) throw fans.error
      const existingTokens = new Set(distinct.map(item => item.to))
      const fanResult = await sendPush((fans.data || []).filter(device => !existingTokens.has(device.token)).map(device => ({
        to: device.token, title: 'Feedback reply', body: 'You received a reply to your feedback. Open the app to read it.',
        sound: 'default', data: { app: 'parent', route: 'fans', type: 'feedback_reply' },
      })), { client, expectedFanAuthUserId: reply.recipient_auth_user_id, expectedAuthUserId: reply.recipient_auth_user_id })
      if (result.failed || fanResult.failed) notificationWarning = 'Reply saved. Some phone notifications could not be sent; the reply is available in the app.'
    } catch {
      notificationWarning = 'Reply saved. Phone notification could not be sent; the reply is available in the app.'
    }
    try {
      const delivery = await client.from('feedback_report_replies').update({ push_warning: notificationWarning }).eq('id', reply.id)
      if (delivery.error) throw delivery.error
    } catch { notificationWarning ||= 'Reply saved. Phone notification delivery status could not be recorded.' }
    return json(200, { success: true, reply, notificationWarning })
  } catch (error) {
    console.error('feedback_replies_failed', { code: error.code || '', status: error.statusCode || 500 })
    return json(error.statusCode || 500, { success: false, message: error.statusCode ? error.message : 'Feedback replies could not be loaded or saved. Please try again.' })
  }
}

export const handler = event => feedbackRepliesResult(event)
