import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

import { PGlite } from '@electric-sql/pglite'
import { canSendCalendarCancellationEmail, queueCalendarCancellationEmails } from '../netlify/functions/lib/_calendar-cancellation-email.js'
import { classifyEmailFailure, getNextEmailRetryAt } from '../netlify/functions/lib/_email-retry-policy.js'

const root = new URL('../', import.meta.url)
const source = (path) => readFile(new URL(path, root), 'utf8')

test('Calendar change notification storage is service-only and accepts the three explicit change actions', async () => {
  const migration = await source('supabase/migrations/20260825163154_calendar_change_notification_preparations.sql')
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create table auth.users (id uuid primary key);
      create table public.clubs (id uuid primary key);
      create table public.teams (id uuid primary key);
      create table public.parent_mobile_notification_events (intent_type text);
    `)
    await db.exec(migration)
    await db.exec(`
      insert into auth.users values ('10000000-0000-4000-8000-000000000001');
      insert into public.clubs values ('20000000-0000-4000-8000-000000000001');
      insert into public.teams values ('30000000-0000-4000-8000-000000000001');
    `)
    for (const [index, action] of ['rescheduled', 'cancelled', 'deleted'].entries()) {
      await db.query(`
        insert into public.calendar_change_notification_preparations (
          request_token, actor_user_id, club_id, team_id, source_type, source_id, change_action
        ) values ($1, $2, $3, $4, 'calendar', $5, $6)
      `, [
        `40000000-0000-4000-8000-00000000000${index + 1}`,
        '10000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000001',
        `50000000-0000-4000-8000-00000000000${index + 1}`,
        action,
      ])
    }
    await db.exec("insert into public.parent_mobile_notification_events (intent_type) values ('calendar_update')")
    const result = await db.query('select change_action from public.calendar_change_notification_preparations order by change_action')
    assert.deepEqual(result.rows.map((row) => row.change_action), ['cancelled', 'deleted', 'rescheduled'])
    await assert.rejects(
      db.exec("insert into public.parent_mobile_notification_events (intent_type) values ('unsafe_internal_type')"),
      /parent_mobile_notification_events_intent_check/,
    )
  } finally {
    await db.close()
  }
})

test('web reviews every saved edit and preserves cancellation choices', async () => {
  const [page, matchDay, client, modal] = await Promise.all([
    source('src/pages/SessionsPage.jsx'),
    source('src/pages/MatchDayPage.jsx'),
    source('src/lib/calendar-change-notifications.js'),
    source('src/components/ui/ConfirmModal.jsx'),
  ])
  assert.match(page, /Notify everyone about this \$\{calendarChangePrompt\?\.action/)
  assert.match(page, /Review calendar changes/)
  assert.match(page, /'Save only'/)
  assert.match(page, /'Send notification & save'/)
  assert.match(page, /previewCalendarChangeNotification/)
  assert.match(page, /prepareCalendarChangeNotification[\s\S]*commitCalendarChangeNotification/)
  assert.doesNotMatch(page, /window\.confirm\(deleteMessage\)/)
  assert.match(matchDay, /notificationChoice: status === 'cancelled'/)
  assert.match(client, /operation: 'prepare'/)
  assert.match(client, /operation: 'commit'/)
  assert.match(modal, /secondaryActionLabel/)
})

test('Coach OTA Calendar asks the same question and supports reschedule, cancel, and delete', async () => {
  const [screen, data] = await Promise.all([
    source('apps/coach-mobile/src/CoachOperationalScreens.js'),
    source('apps/mobile-core/src/coachCalendarData.js'),
  ])
  assert.match(screen, /Alert\.alert\(/)
  assert.match(screen, /Notify everyone/)
  assert.match(screen, /Do not notify/)
  assert.match(screen, /prepareCoachCalendarChangeNotification\(selected, 'rescheduled', form\)/)
  assert.match(screen, /previewCoachCalendarChangeNotification/)
  assert.match(screen, /Send notification & save/)
  assert.match(screen, /changeEventState\('cancelled'\)/)
  assert.match(screen, /changeEventState\('deleted'\)/)
  assert.match(data, /calendar-change-notifications/)
  assert.match(data, /commitCoachCalendarChangeNotification/)
})

test('server captures recipient authority before the change and verifies it before delivery', async () => {
  const sender = await source('netlify/functions/calendar-change-notifications.js')
  assert.match(sender, /parent_link_ids: previousParentLinkIds/)
  assert.match(sender, /claimed\.change_action === 'cancelled'[\s\S]*getCurrentCancellationRecipients/)
  assert.match(sender, /unique\(\[\.\.\.claimed\.parent_link_ids, \.\.\.currentParentLinkIds\]\)/)
  assert.match(sender, /verifyChange\(preparation\)/)
  assert.match(sender, /if \(!verification\.changed\)/)
  assert.match(sender, /writeParentNotificationInbox/)
  assert.match(sender, /sendExpoPushMessages/)
  assert.match(sender, /sendEmail/)
  assert.match(sender, /if \(!link\.auth_user_id\) return Boolean\(normalizeText\(link\.email\)\)/)
  assert.match(sender, /status: 'committed'/)
  assert.match(sender, /operation === 'preview'/)
  assert.match(sender, /resource_library_links/)
  assert.match(sender, /calendarEventId: preparation\.change_action/)
})

test('edit review separates resource, schedule, and audience changes and detects an unchanged event', async () => {
  const { buildCalendarEditReview } = await import('../src/lib/calendar-edit-review.js')
  const before = { title: 'Training', date: '2026-10-03', startTime: '10:00', resourceIds: ['old'], invitedPlayerIds: ['a'] }
  assert.equal(buildCalendarEditReview({ before, after: { ...before } }).changes.length, 0)
  const review = buildCalendarEditReview({
    before,
    after: { ...before, date: '2026-10-04', resourceIds: ['old', 'new'], invitedPlayerIds: ['a', 'b'] },
    resourceNames: { new: 'Session plan' },
    playerNames: { b: 'Alex' },
  })
  assert.deepEqual(review.categories, ['Schedule', 'Players', 'Resources'])
  assert.match(review.notificationBody, /New resource added to Training: Session plan/)
  assert.ok(review.changes.some((change) => change.detail === 'Player added: Alex'))
})

test('notification and review dates use DD-MM-YYYY for date changes and repeat limits', async () => {
  const { buildCalendarEditReview } = await import('../src/lib/calendar-edit-review.js')
  const before = { date: '2026-10-23', recurrenceUntil: '2026-12-01' }
  const review = buildCalendarEditReview({ before, after: { date: '2027-01-23', recurrenceUntil: '2027-02-04' } })
  assert.equal(review.notificationBody, 'Date: 23-10-2026 to 23-01-2027 Plus 1 other change.')
  assert.ok(review.changes.some(change => change.detail === 'Repeat until: 01-12-2026 to 04-02-2027'))
  assert.deepEqual(before, { date: '2026-10-23', recurrenceUntil: '2026-12-01' })
  assert.equal(buildCalendarEditReview({ before: { date: '' }, after: { date: '2026-10-03' } }).notificationBody,
    'Date: None to 03-10-2026')
  assert.equal(buildCalendarEditReview({ before: { notes: '2026-10-23' }, after: { notes: '2027-01-23' } }).notificationBody,
    'Notes: 2026-10-23 to 2027-01-23')
})

test('calendar notification destinations retain the resource occurrence date', async () => {
  const { resolveParentNotificationOpen } = await import('../apps/mobile-core/src/parentNotificationsCore.js')
  assert.deepEqual(resolveParentNotificationOpen({
    app: 'parent', calendarEventId: 'event-1', occurrenceDate: '2026-10-04', route: 'calendar',
  }, { calendar: ['event-1'] }), {
    occurrenceDate: '2026-10-04', tab: 'calendar', targetId: 'event-1',
  })
})

test('Calendar change copy keeps UK local times and date-only changes free of invented times', async () => {
  const { buildCalendarNotificationLocalDateTime, formatCalendarNotificationDateTime } = await import('../src/lib/calendar-notification-email.js')
  assert.equal(buildCalendarNotificationLocalDateTime('2026-08-25', '12:00'), '2026-08-25T12:00:00+01:00')
  assert.equal(buildCalendarNotificationLocalDateTime('2026-12-25', '12:00'), '2026-12-25T12:00:00Z')
  assert.doesNotMatch(formatCalendarNotificationDateTime('2026-08-25'), /12:00|13:00/)
})

test('Goal, Yellow, Red, and Substitution all use compact detailed copy and the shared sender route', async () => {
  const [{ buildParentMatchDayNotificationCopy }, page, coach] = await Promise.all([
    import('../netlify/functions/lib/_match-day-notification-copy.js'),
    source('src/pages/MatchDayPage.jsx'),
    source('apps/mobile-core/src/coachMatchDayData.js'),
  ])
  const match = { teamName: 'U16 Green', opponent: 'Visitors', home_away: 'home', home_score: 2, away_score: 1 }
  const event = { team_side: 'club', scorer_name: 'Casey Jones', scorer_shirt_number: '4', minute: 71 }
  const detailedBody = (type) => buildParentMatchDayNotificationCopy({ match, type, event }).detailedBody
  assert.match(detailedBody('goal'), /^Goal: Casey Jones #4 at 71'/)
  assert.match(detailedBody('yellow_card'), /^Yellow card for U16 Green: Casey Jones #4 at 71'/)
  assert.match(detailedBody('red_card'), /^Red card for U16 Green: Casey Jones #4 at 71'/)
  assert.match(detailedBody('substitution'), /^Sub: Casey Jones #4 off, /)
  assert.match(page, /\['yellow_card', 'red_card', 'substitution'\]\.includes/)
  assert.match(coach, /type === 'goal' \|\| type === 'yellow_card' \|\| type === 'red_card' \|\| type === 'substitution'/)
})


test('ordinary edits say updated; date or kick-off changes say rescheduled', async () => {
  const {resolveCalendarChangeAction: resolve} = await import('../src/lib/calendar-change-classification.js')
  const before={startsAt:'2026-10-03T10:45:00+01:00',notes:'Before'}
  assert.equal(resolve('rescheduled',before,{...before,notes:'After',location:'New pitch'}),'update')
  assert.equal(resolve('rescheduled',before,{startsAt:'2026-10-03T09:45:00Z'}),'update')
  assert.equal(resolve('rescheduled',before,{startsAt:'2026-10-03T11:00:00+01:00'}),'rescheduled')
  assert.equal(resolve('rescheduled',before,{startsAt:'2026-10-04T10:45:00+01:00'}),'rescheduled')
  assert.equal(resolve('rescheduled',{startsAt:'2026-10-03'},{startsAt:'2026-10-03'}),'update')
  assert.equal(resolve('rescheduled',{startsAt:'2026-10-03'},{startsAt:'2026-10-03T00:00:00Z'}),'rescheduled')
  assert.equal(resolve('cancelled',before,before),'cancelled')
  assert.equal(resolve('deleted',before,before),'deleted')
  const sender=await source('netlify/functions/calendar-change-notifications.js')
  assert.match(sender,/getChangeCopy\(changeAction, presentation\)/)
  assert.match(sender,/action: changeAction/)
})


test('confirmed fixture field changes can notify without a change to kick-off', async () => {
  const sender=await source('netlify/functions/calendar-change-notifications.js')
  const slice=(name,next)=>sender.slice(sender.indexOf('function '+name+'('),sender.indexOf(next,sender.indexOf('function '+name+'(')))
  const presentation=slice('getSourcePresentation','function getChangeCopy')
  const schedule=slice('sourceScheduleKey','async function verifyChange')
  const verify=sender.slice(sender.indexOf('async function verifyChange('),sender.indexOf('function getSourcePresentation('))
  const fixtureFields = sender.match(/from\('match_days'\)\s*\.select\('([^']+)'\)/)[1].split(',').map(field => field.trim())
  let current={match_date:'2026-10-03',kickoff_time_tbc:true,notes:'new notes',venue_name:'old pitch',venue_address:'Old street',arrival_time:null,pitch_type:'grass',carpool_enabled:false,match_duration_minutes:90,match_conclusion_rule:'standard',extra_time_half_minutes:15,extra_time_period_count:2}
  const {hasCalendarSourceChanged} = await import('../src/lib/calendar-change-classification.js')
  const check=new Function('loadSource','normalizeText','buildCalendarNotificationLocalDateTime','hasCalendarSourceChanged',schedule+presentation+verify+';return verifyChange;')(async()=>current,value=>String(value||''),(date,time)=>date+'T'+time,hasCalendarSourceChanged)
  const preparation={source_type:'match-day',source_id:'fixture',change_action:'rescheduled',source_snapshot:{...current,notes:'old notes'}}
  assert.equal((await check(preparation)).changed,true)
  current={...preparation.source_snapshot};assert.equal((await check(preparation)).changed,false)
  current={...current,venue_name:'new pitch'};assert.equal((await check(preparation)).changed,true)
  for (const change of [{arrival_time:'10:00'}, {venue_address:'New street'}, {pitch_type:'3g'}, {carpool_enabled:true}, {match_duration_minutes:80}, {match_conclusion_rule:'extra_time'}, {extra_time_half_minutes:10}, {extra_time_period_count:1}]) {
    assert.ok(Object.keys(change).every(key => fixtureFields.includes(key)))
    current={...preparation.source_snapshot,...change}
    assert.equal((await check(preparation)).changed,true)
  }
  current={...preparation.source_snapshot,updated_at:'2026-09-17T12:00:00Z'};assert.equal((await check(preparation)).changed,false)
  const legacy = { ...preparation.source_snapshot }
  for (const key of ['arrival_time', 'venue_address', 'pitch_type', 'carpool_enabled']) delete legacy[key]
  assert.equal((await check({...preparation, source_snapshot:legacy})).changed,false)
})

const preparation = { id: 'prep', club_id: 'club', actor_user_id: 'coach' }
const event = {
  id: 'event', team_id: 'team', event_type: 'training', parent_visible: true,
  parent_audience: 'all_team_parents', cancelled_at: '2026-12-07T09:31:15Z',
}
const link = { id: 'link', email: 'Family@example.invalid', auth_user_id: 'parent', team_id: 'team' }
const message = { link, payload: { from: 'Club <notify@example.invalid>', subject: 'Training cancelled', html: '<p>Training cancelled.</p>' } }

async function makeQueue() {
  const stored = new Map()
  const client = {
    from(table) {
      assert.equal(table, 'scheduled_email_queue')
      return { upsert(rows, options) {
        assert.deepEqual(options, { onConflict: 'id', ignoreDuplicates: true })
        return { async select(columns) {
          assert.equal(columns, 'id')
          const inserted = rows.filter(row => !stored.has(row.id))
          for (const row of inserted) stored.set(row.id, row)
          return { data: inserted.map(row => ({ id: row.id })), error: null }
        } }
      } }
    },
  }
  await queueCalendarCancellationEmails(client, preparation, event, [message])
  return { client, stored, row: [...stored.values()][0] }
}

test('calendar cancellation email is durably queued with one stable identity per address and cancellation', async () => {
  const { client, stored, row } = await makeQueue()
  assert.equal(row.status, 'scheduled')
  assert.equal(row.retry_enabled, true)
  assert.equal(row.legacy_review_required, false)
  assert.deepEqual(row.payload.resendPayload.to, ['family@example.invalid'])
  assert.equal(row.payload.calendarCancellation.cancelledAt, event.cancelled_at)

  row.status = 'sent'
  const sameAddress = { ...message, link: { ...link, email: 'family@EXAMPLE.INVALID', id: 'other-link' } }
  assert.equal(await queueCalendarCancellationEmails(client, preparation, event, [sameAddress]), 0)
  assert.equal(stored.size, 1)
  assert.equal(row.status, 'sent')

  await queueCalendarCancellationEmails(client, { ...preparation, id: 'later-prep' }, event, [message])
  assert.equal(stored.size, 1)
  await queueCalendarCancellationEmails(client, preparation, { ...event, cancelled_at: '2026-12-07T10:00:00Z' }, [message])
  assert.equal(stored.size, 2)
})

function workerClient({ source = event, activeLink = link, channel = 'both', authorized = true, userStatus = 'active' } = {}) {
  return {
    from(table) {
      const rows = {
        calendar_events: source ? [source] : [],
        parent_player_links: activeLink ? [activeLink] : [],
        parent_communication_preferences: [{ auth_user_id: 'parent', communication_channel: channel }],
        users: [{ status: userStatus }],
      }
      assert.ok(rows[table])
      const query = {
        select: () => query,
        eq: () => query,
        in: () => query,
        maybeSingle: async () => ({ data: rows[table][0] || null }),
        then: resolve => resolve({ data: rows[table] }),
      }
      return query
    },
    async rpc(name) {
      assert.equal(name, 'get_authorized_notification_parent_links')
      return { data: authorized ? [{ parent_link_id: link.id }] : [] }
    },
  }
}

test('worker delivers only to an eligible address for the same still-cancelled event', async () => {
  const { row } = await makeQueue()
  assert.equal(await canSendCalendarCancellationEmail(workerClient(), row), true)
  for (const args of [
    { source: { ...event, cancelled_at: null } },
    { source: { ...event, cancelled_at: '2026-12-07T10:00:00Z' } },
    { source: { ...event, parent_visible: false } },
    { source: { ...event, team_id: 'other-team' } },
    { activeLink: null },
    { activeLink: { ...link, email: 'updated@example.invalid' } },
    { channel: 'app' },
    { authorized: false },
    { userStatus: 'suspended' },
  ]) {
    assert.equal(await canSendCalendarCancellationEmail(workerClient(args), row), false)
  }
  const changed = structuredClone(row)
  changed.payload.resendPayload.cc = 'other@example.invalid'
  assert.equal(await canSendCalendarCancellationEmail(workerClient(), changed), false)
})

test('rate-limited deliveries can use the scheduled worker retry policy', () => {
  assert.equal(classifyEmailFailure({ providerStatus: 429, code: 'rate_limit_exceeded' }).retryable, true)
  assert.equal(getNextEmailRetryAt(1, Date.parse('2026-12-07T12:00:00Z')), '2026-12-07T12:01:00.000Z')
})
