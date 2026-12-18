import assert from 'node:assert/strict'
import test from 'node:test'
import { splitPostedLinks } from '../apps/mobile-core/src/postedLinks.js'

process.env.VITE_SUPABASE_URL ||= 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'fixture-test-key'
const { changeFixtureStatus } = await import('../netlify/functions/coach-fixture-status.mjs')

test('posted links retain the full URL and readable surrounding text', () => {
  const url = 'https://link.example.org/ls/click?upn=u001.Abc-2F123456789abcdef%3D&ref=1#part'
  assert.deepEqual(splitPostedLinks('See (' + url + '), or www.example.org.'), [
    { text: 'See (' }, { url, text: 'Open link.example.org' }, { text: '), or ' },
    { url: 'https://www.example.org', text: 'www.example.org' }, { text: '.' },
  ])
  assert.equal(splitPostedLinks('https://example.org/Teams_(A)')[0].url, 'https://example.org/Teams_(A)')
  for (const value of ['javascript:alert(1)', 'https://safe.example@bad.example/', 'file:///etc/test', 'user@www.example.org']) {
    assert.deepEqual(splitPostedLinks(value), [{ text: value }])
  }
})

const authority = { clubId: 'club', teamId: 'team', profile: { role_rank: 20 } }
const input = { action: 'postpone', matchId: '11111111-1111-4111-8111-111111111111', teamId: 'team', updatedAt: '2026-12-17T12:34:00Z' }
function database(status, changed = false) {
  const writes = []
  return { writes, from(table) {
    assert.equal(table, 'match_days')
    const filters = {}
    let patch
    return {
      select() { return this },
      update(data) { patch = data; return this },
      eq(key, value) { filters[key] = value; return this },
      is(key, value) { return this.eq(key, value) },
      maybeSingle() {
        assert.deepEqual(filters, { id: input.matchId, team_id: 'team', club_id: 'club', updated_at: input.updatedAt,
          deleted_at: null, previous_hidden_at: null, concluded_at: null, timer_status: 'not_started', ...(patch ? { status } : {}) })
        if (!patch) return { data: { status, request_scorer: true } }
        if (changed) return { data: null }
        writes.push(patch.status)
        return { data: patch }
      },
    }
  } }
}
test('postpone and reinstate guard the original fixture revision and preserve scorer requests', async () => {
  for (const [before, action, after] of [['scheduled','postpone','postponed'],['scorer_request','postpone','postponed'],['postponed','reinstate','scorer_request']]) {
    const db = database(before)
    assert.equal((await changeFixtureStatus(db, authority, { ...input, action })).status, 200)
    assert.deepEqual(db.writes, [after])
  }
  for (const status of ['cancelled','postponed','live','full_time']) {
    const db = database(status)
    assert.equal((await changeFixtureStatus(db, authority, input)).status, 409)
    assert.deepEqual(db.writes, [])
  }
  assert.equal((await changeFixtureStatus(database('scheduled', true), authority, input)).status, 409)
  assert.equal((await changeFixtureStatus(null, authority, { ...input, teamId: 'other' })).status, 403)
  assert.equal((await changeFixtureStatus(null, { ...authority, profile: { role_rank: 10 } }, input)).status, 403)
})

test('postponement alerts follow the successful write only and failure does not undo it', async () => {
  const db=database('scheduled')
  const request={...input,notifyParents:true,reason:'  Flooded   pitch '}
  let count=0
  const notify=async () => {
    assert.deepEqual(db.writes,['postponed'])
    count++
    return {recipientCount:1,inbox:1}
  }
  const saved=await (await changeFixtureStatus(db,authority,request,notify)).json()
  assert.equal(saved.notification,'processed')
  assert.equal(saved.postponement_reason,'Flooded pitch')
  await changeFixtureStatus(database('scheduled',true),authority,request,notify)
  let reinstated
  await changeFixtureStatus(database('postponed'),authority,{...request,action:'reinstate'},async job=>{
    reinstated=job.status
    return {recipientCount:1,inbox:1}
  })
  assert.equal(reinstated,'scorer_request')
  const proposed=await changeFixtureStatus(database('scheduled'),authority,{...request,proposedDate:'2098-11-02'},async()=>({recipientCount:0}))
  assert.equal((await proposed.json()).proposed_match_date,'2098-11-02')
  for (const proposedDate of ['2020-01-01','2098-02-31','unknown']) {
    assert.equal((await changeFixtureStatus(null,authority,{...request,proposedDate},notify)).status,400)
  }
  await changeFixtureStatus(database('scheduled'),authority,input,notify)
  assert.equal(count,1)
  assert.equal((await changeFixtureStatus(null,authority,{...request,reason:'x'.repeat(241)},notify)).status,400)
  const failed=await changeFixtureStatus(database('scheduled'),authority,{...request,reason:''},async()=>{throw Error('offline')})
  assert.equal(failed.status,200)
  assert.equal((await failed.json()).notification,'unconfirmed')
})

test('postponement email identifies the old time and escapes the reason', async () => {
  const {buildCalendarNotificationHtml}=await import('../src/lib/calendar-notification-email.js')
  const html=buildCalendarNotificationHtml({action:'postponed',changes:['Reason: <test> & rain'],startsAt:'2026-12-20T11:00:00Z'})
  assert.match(buildCalendarNotificationHtml({action:'reinstated',startsAt:'2027-01-01'}),/match is back on/)
  assert.match(html,/match has been postponed/)
  assert.match(html,/Original kick-off/)
  assert.match(html,/&lt;test&gt; &amp; rain/)
  assert.doesNotMatch(html,/invited to an event|<test>/)
})
