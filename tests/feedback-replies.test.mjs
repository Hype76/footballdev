import assert from 'node:assert/strict'
import test from 'node:test'
process.env.VITE_SUPABASE_URL ||= 'https://example.supabase.co'
process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||= 'test-key'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test-key'
const { feedbackRepliesResult } = await import('../netlify/functions/feedback-replies.js')
const { filterMobileNotificationMessages } = await import('../netlify/functions/lib/_mobile-notification-preferences.js')
const { requestFeedbackReplies } = await import('../src/lib/feedback-replies.js')
const userId = '11111111-1111-4111-8111-111111111111'
const reportId = '22222222-2222-4222-8222-222222222222'
const replyId = '33333333-3333-4333-8333-333333333333'
const otherId = '44444444-4444-4444-8444-444444444444'
function fixture({ role = 'super_admin', status = 'active', registeredAdmin = true, rpcError = null, pushFailure = false, claimed = true } = {}) {
  const calls = [], pushes = []
  class Query {
    constructor(table) { this.table = table; this.filters = []; this.action = 'select' }
    select() { return this }
    eq(key, value) { this.filters.push([key, value]); return this }
    neq() { return this }
    is(key, value) { this.filters.push([key, value]); return this }
    order() { return this }
    limit() { return this }
    update(body) { this.action = 'update'; this.body = body; return this }
    async maybeSingle() {
      if (this.table === 'users') return { data: { id: userId, role, status, club_id: otherId } }
      if (this.table === 'platform_admins') return { data: registeredAdmin ? { id: userId } : null }
      return { data: null }
    }
    then(resolve, reject) {
      calls.push(this)
      let data = []
      if (this.table === 'feedback_report_replies') data = this.action === 'update' ? (claimed ? [{ id: replyId }] : []) : [{ id: replyId, message: 'A private reply' }]
      if (this.table.endsWith('_push_installations')) data = [{ expo_push_token: `${this.table}-token` }]
      if (this.table === 'fan_devices') data = [{ token: 'fan-token' }]
      return Promise.resolve({ data, error: null }).then(resolve, reject)
    }
  }
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: userId } } }) },
    from: table => new Query(table),
    rpc: async (name, body) => { calls.push({ name, body }); return { data: [{ id: replyId, report_id: reportId, recipient_auth_user_id: otherId, message: body.message_value }], error: rpcError } },
  }
  const sendPush = async (messages, options) => { pushes.push({ messages, options }); if (pushFailure) throw new Error('Provider unavailable'); return { sent: messages.length, failed: 0 } }
  return { client, calls, pushes, sendPush }
}
const event = (method = 'POST', body = {}, query = {}) => ({ httpMethod: method, headers: { authorization: 'Bearer verified-token' }, body: JSON.stringify(body), queryStringParameters: query })
const valid = { reportId, replyId, message: ' Thank you. We have fixed this. ', recipient_auth_user_id: userId }
const run = async (mock, request) => { const response = await feedbackRepliesResult(request, mock); return { status: response.statusCode, ...JSON.parse(response.body) } }

test('malformed successful reply reads become a recoverable error instead of invalid inbox state', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ success: true }) })
  try { await assert.rejects(requestFeedbackReplies({ accessToken: 'token' }), /Feedback replies are unavailable/) }
  finally { globalThis.fetch = originalFetch }
})

test('all account roles read only their own replies using token identity', async () => {
  for (const role of ['coach', 'parent_portal', 'adult_player', 'fan']) {
    const mock = fixture({ role })
    const result = await run(mock, event('GET', {}, { recipient_auth_user_id: otherId }))
    assert.equal(result.status, 200)
    assert.deepEqual(mock.calls[0].filters, [['recipient_auth_user_id', userId]])
  }
})
test('reply read receipts constrain both reply ID and authenticated recipient', async () => {
  const mock = fixture({ role: 'fan' })
  assert.equal((await run(mock, event('PATCH', { replyId, recipient_auth_user_id: otherId }))).status, 200)
  assert.deepEqual(mock.calls[0].filters, [['id', replyId], ['recipient_auth_user_id', userId], ['read_at', null]])
})
test('only a verified active platform admin can send or inspect report reply history', async () => {
  for (const options of [{ role: 'coach' }, { role: 'parent_portal' }, { role: 'adult_player' }, { role: 'fan' }, { status: 'suspended' }, { registeredAdmin: false }]) {
    for (const request of [event('POST', valid), event('GET', {}, { reportId })]) {
      const mock = fixture(options)
      assert.equal((await run(mock, request)).status, 403)
      assert.equal(mock.calls.some(call => call.name || call.table === 'feedback_report_replies'), false)
    }
  }
})
test('missing authentication, invalid JSON, blank and overlong messages are rejected', async () => {
  assert.equal((await run(fixture(), { ...event(), headers: {} })).status, 401)
  assert.equal((await run(fixture(), { ...event(), body: '{' })).status, 400)
  for (const message of ['', '   ', 'x'.repeat(4001)]) {
    const mock = fixture()
    assert.equal((await run(mock, event('POST', { ...valid, message }))).status, 400)
    assert.equal(mock.calls.some(call => call.name), false)
  }
})
test('admin sends to the report account, with generic private push copy for Coach, Parent and Fan devices', async () => {
  const mock = fixture()
  const result = await run(mock, event('POST', valid))
  assert.equal(result.status, 200)
  assert.deepEqual(mock.calls.find(call => call.name).body, { reply_id: replyId, report_id_value: reportId, author_id_value: userId, message_value: valid.message.trim() })
  assert.equal(mock.pushes.flatMap(call => call.messages).length, 4)
  assert.ok(mock.calls.filter(call => /push_installations|fan_devices/.test(call.table)).every(call => call.filters.some(([key, value]) => ['auth_user_id', 'user_id'].includes(key) && value === otherId)))
  assert.equal(mock.pushes[0].options.expectedAuthUserId, otherId)
  assert.ok(mock.pushes.flatMap(call => call.messages).every(message => !JSON.stringify(message).includes('We have fixed')))
  assert.equal(mock.pushes[1].options.expectedFanAuthUserId, otherId)
})
test('a saved reply stays successful with an honest warning if phone delivery fails', async () => {
  const result = await run(fixture({ pushFailure: true }), event('POST', valid))
  assert.equal(result.status, 200); assert.equal(result.reply.id, replyId)
  assert.match(result.notificationWarning, /Reply saved/)
})
test('repeated request cannot send a second phone notification', async () => {
  const mock = fixture({ claimed: false })
  assert.equal((await run(mock, event('POST', valid))).status, 200)
  assert.equal(mock.pushes.length, 0)
})
test('unlinked historical report and database failure report failure without claiming success', async () => {
  const result = await run(fixture({ rpcError: { code: '22023', message: 'This report has no linked account to receive a reply.' } }), event('POST', valid))
  assert.equal(result.status, 400); assert.equal(result.success, false)
  assert.match(result.message, /no linked account/)
})

test('feedback delivery rechecks exact account ownership for Coach, Parent, Player and Fan devices', async () => {
  for (const app of ['coach', 'parent', 'player', 'fan']) {
    let deviceOwner = otherId
    let chats = true
    const client = { from: table => {
      const query = {
        select() { return this }, in() { return this }, eq() { return this },
        then(resolve, reject) {
          const installation = { auth_user_id: deviceOwner, expo_push_token: 'ExpoPushToken[test]', enabled: true, status: 'active', detail_level: 'minimal' }
          const data = table === 'mobile_notification_preferences' ? [{ auth_user_id: deviceOwner, chats }]
            : table === 'fan_devices' ? (app === 'fan' ? [{ auth_user_id: deviceOwner, token: 'ExpoPushToken[test]' }] : [])
              : app === 'fan' ? [] : [installation]
          return Promise.resolve({ data }).then(resolve, reject)
        },
      }
      return query
    } }
    const message = { to: 'ExpoPushToken[test]', data: { app: app === 'fan' ? 'parent' : app, route: app === 'fan' ? 'fans' : 'settings', type: 'feedback_reply' } }
    const options = { expectedAuthUserId: otherId, ...(app === 'fan' ? { expectedFanAuthUserId: otherId } : {}) }
    assert.equal((await filterMobileNotificationMessages([message], client, options)).length, 1, `${app} default preferences`)
    deviceOwner = userId
    assert.equal((await filterMobileNotificationMessages([message], client, options)).length, 0, `${app} token reassigned`)
    deviceOwner = otherId; chats = false
    assert.equal((await filterMobileNotificationMessages([message], client, options)).length, 0, `${app} opted out`)
  }
})
