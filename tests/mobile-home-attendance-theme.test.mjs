import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildParentCalendarEvents, getParentCalendarAttendanceInvitation } from '../apps/mobile-core/src/parentCalendarCore.js'
import { createCoachThemePreference } from '../apps/coach-mobile/src/coachThemePreferenceCore.js'
import { createCoachTheme, createMatchInvitesTheme } from '../apps/coach-mobile/src/coachThemeCore.js'
import { getParentAnnouncementMessages, prepareParentChatRooms } from '../apps/parent-mobile/src/parentPresentationCore.js'
import { readFileSync } from 'node:fs'
import { parse } from '@babel/parser'
import { isMobileRouteAllowed } from '../apps/mobile-core/src/matchdayPolicyCore.js'
import { createMobileResourceCache } from '../apps/mobile-core/src/mobileResourceCache.js'

const invite = (date, extra = {}) => ({ invitationId: `training:${date}`, invitationType: 'training_attendance', eventId: 'training', eventStart: `${date}T18:00:00Z`, ...extra })

test('a shared fixture uses its richer Matchday entry once, while unmatched calendar rows remain', () => {
  const events = buildParentCalendarEvents({
    calendarEvents: [
      { id: 'fixture', eventType: 'match_day', startsAt: '2099-09-10T14:00:00', title: 'Fixture copy' },
      { id: 'calendar-only', eventType: 'match_day', startsAt: '2099-09-11T14:00:00', title: 'Calendar-only fixture' },
    ],
    matches: [{ id: 'fixture', matchDate: '2099-09-10', kickoffTime: '14:00', arrivalTime: '12:45', teamName: 'Our team', opponentName: 'Visitors' }],
  })
  assert.equal(events.length, 2)
  assert.equal(events[0].sourceType, 'match_day')
  assert.equal(events[0].sourceId, 'fixture')
  assert.equal(events[0].arrivalTime, '12:45')
  assert.equal(events[1].sourceId, 'calendar-only')
})

test('Home summary reads leave full Chat membership and Poll votes in their separate caches', async () => {
  const source = readFileSync(new URL('../apps/mobile-core/src/coachPhase31GData.js', import.meta.url), 'utf8')
  const nodes = parse(source, { sourceType: 'module' }).program.body.map(node => node.type === 'ExportNamedDeclaration' ? node.declaration : node)
  const body = ['sourceError', 'getCoachPhase31GAttentionSnapshot'].map(name => {
    const node = nodes.find(node => node?.id?.name === name)
    return source.slice(node.start, node.end)
  }).join('\n')
  const cache = createMobileResourceCache(), keys = []
  const fullChat = { staff: [{ id: 'room', members: [{ id: 'member' }], title: 'Staff' }], parent: [] }
  const fullPolls = [{ id: 'poll', options: ['yes', 'no'], votes: [{ id: 'vote' }] }]
  await cache.read('coach:phase31e:chat', async () => fullChat)
  await cache.read('coach:phase31e:polls', async () => fullPolls)
  const dependencies = {
    isMobileRouteAllowed, buildCoachHomeOperationalSnapshot: value => value,
    withMobileAsyncTimeout: load => Promise.resolve().then(load),
    readMobileResource: (_user, key, loader, options) => { keys.push(key); return cache.read(key, loader, options) },
    getCoachDevelopmentSummary: async () => ({ drafts: [] }),
    getCoachHomeChatSummary: async () => ({ staff: [{ id: 'room', unreadCount: 1 }], parent: [] }),
    getCoachHomePollSummary: async () => [{ id: 'poll', status: 'open' }],
    getCoachInvitesAndAvailability: async () => ({ all: [] }),
  }
  const load = new Function(...Object.keys(dependencies), `${body}; return getCoachPhase31GAttentionSnapshot`)(...Object.values(dependencies))
  const summary = await load({ planKey: 'club' })
  assert.deepEqual(summary.errors, [])
  assert.ok(keys.includes('coach:home-chat-summary'))
  assert.ok(keys.includes('coach:home-poll-summary'))
  assert.equal(keys.includes('coach:phase31e:chat'), false)
  assert.equal(keys.includes('coach:phase31e:polls'), false)
  assert.deepEqual(cache.peek('coach:phase31e:chat'), fullChat)
  assert.deepEqual(cache.peek('coach:phase31e:polls'), fullPolls)
})

test('event details select this occurrence, including an already answered invitation', () => {
  const invitations = [invite('2099-09-17'), invite('2099-09-10', { responseState: 'available', canChangeResponse: true })]
  const event = { id: 'training', startsAt: '2099-09-10T18:00:00Z', title: 'JPL Training' }
  const [calendar] = buildParentCalendarEvents({ calendarEvents: [event], invitations })
  assert.equal(calendar.invitationId, 'training:2099-09-10')
  assert.equal(getParentCalendarAttendanceInvitation(calendar, invitations), invitations[1])
  assert.equal(getParentCalendarAttendanceInvitation(calendar, [invitations[0]]), null)
  assert.equal(getParentCalendarAttendanceInvitation(calendar, []), null)
})

test('attendance uses attendance invitation rather than volunteer offer and rejects stale occurrence ids', () => {
  const event = { sourceId: 'training', startsAt: '2099-09-10T18:00:00Z', invitationId: 'training:2099-09-17' }
  const attendance = invite('2099-09-10')
  assert.equal(getParentCalendarAttendanceInvitation(event, [invite('2099-09-10', { invitationType: 'match_role' }), invite('2099-09-17'), attendance]), attendance)
})

test('late preference reads cannot replace a newer light-mode choice', async () => {
  let resolveRead
  const saved = []
  const preference = createCoachThemePreference({ read: () => new Promise(resolve => { resolveRead = resolve }), write: async mode => { saved.push(mode) } })
  const loading = preference.read()
  await preference.write('light')
  resolveRead('dark')
  assert.equal(await loading, 'light')
  assert.equal(preference.peek(), 'light')
  assert.equal(await preference.read(), 'light')
  assert.deepEqual(saved, ['light'])
})

test('rapid theme choices persist in order and route palettes preserve the chosen mode', async () => {
  const writes = []
  const preference = createCoachThemePreference({ read: async () => 'dark', write: async mode => { writes.push(mode) } })
  await Promise.all([preference.write('light'), preference.write('dark'), preference.write('light')])
  assert.deepEqual(writes, ['light', 'dark', 'light'])
  for (const mode of ['light', 'dark']) {
    const home = createCoachTheme({ mode })
    const invites = createMatchInvitesTheme(null, mode)
    assert.equal(invites.mode, home.mode)
    if (mode === 'light') assert.equal(invites.tokens.background, home.tokens.background)
  }
  assert.equal(preference.peek(), 'light')
})

test('saved coach follow-ups retain their event context and appear separately from club announcements', () => {
  const source = readFileSync(new URL('../apps/mobile-core/src/data.js', import.meta.url), 'utf8')
  const node = parse(source, { sourceType: 'module' }).program.body.find(node => node.id?.name === 'normalizeMessage')
  const normalizeMessage = new Function('normalizeText', `${source.slice(node.start, node.end)}; return normalizeMessage`)(value => String(value ?? '').trim())
  const reminder = normalizeMessage({ id: 'reminder', created_at: '2026-09-10T09:57:00Z', sender_name: 'Simon Bailey', metadata: {
    source: 'club_announcement', authorType: 'club_staff', type: 'availability_follow_up', body: 'Please confirm attendance.',
    calendarEventId: 'training', occurrenceDate: '2099-09-10', eventTitle: 'JPL Training 3G Pitch', eventStartsAt: '2099-09-10T18:00:00Z',
  } })
  const announcement = { ...reminder, id: 'club', messageType: '', body: 'Club news' }
  const rooms = prepareParentChatRooms([], [reminder, announcement])
  assert.equal(rooms.find(room => room.id === 'coach-reminders').title, 'Coach reminders')
  assert.match(rooms.find(room => room.id === 'coach-reminders').latestMessage, /JPL Training 3G Pitch/)
  assert.equal(getParentAnnouncementMessages([reminder, announcement])[0].legacyMessageId, 'club')
  const [message] = getParentAnnouncementMessages([reminder, announcement], 'coach-reminders')
  assert.equal(message.senderName, 'Simon Bailey')
  assert.equal(message.calendarEventId, 'training')
  assert.equal(message.occurrenceDate, '2099-09-10')
  assert.equal(getParentCalendarAttendanceInvitation({ sourceId: message.calendarEventId, startsAt: message.eventStartsAt }, [invite('2099-09-17'), invite('2099-09-10')]).invitationId, 'training:2099-09-10')
})

test('Home only loads displayed primary sources and tolerates one unavailable source', async () => {
  const source = readFileSync(new URL('../apps/mobile-core/src/coachPhase31GData.js', import.meta.url), 'utf8')
  const nodes = parse(source, { sourceType: 'module' }).program.body.map(node => node.type === 'ExportNamedDeclaration' ? node.declaration : node)
  const body = ['sourceError', 'getCoachPhase31GPrimaryHomeSnapshot'].map(name => { const node = nodes.find(node => node?.id?.name === name); return source.slice(node.start, node.end) }).join('\n')
  const client = {}
  let created = 0
  const load = new Function('getCoachMatchDays', 'getCoachSessions', 'getCoachCalendarResources', 'withMobileAsyncTimeout', 'buildCoachHomeOperationalSnapshot', 'isMobileRouteAllowed', 'createCoachHomeReadClient', `${body}; return getCoachPhase31GPrimaryHomeSnapshot`)(
    async (_user, _observe, db) => { assert.equal(db, client); throw new Error('Unavailable') },
    async (_user, _observe, db) => { assert.equal(db, client); return [] },
    async (_user, options) => { assert.equal(options.homeClient, client); return [{ id: 'training' }] },
    loader => loader(), input => input, isMobileRouteAllowed, userId => { assert.equal(userId, 'coach'); created++; return client },
  )
  const result = await load({ id: 'coach' })
  assert.equal(created, 1)
  assert.equal(result.calendar[0].id, 'training')
  assert.deepEqual(result.errors, ['matches:Unavailable'])
  assert.equal('summary' in result, false)
})

test('Matchday Home does not request disabled sources and respects changed flags', async () => {
  const source = readFileSync(new URL('../apps/mobile-core/src/coachPhase31GData.js', import.meta.url), 'utf8')
  const nodes = parse(source, { sourceType: 'module' }).program.body.map(node => node.type === 'ExportNamedDeclaration' ? node.declaration : node)
  const body = ['sourceError', 'getCoachPhase31GPrimaryHomeSnapshot', 'getCoachPhase31GAttentionSnapshot'].map(name => {
    const node = nodes.find(node => node?.id?.name === name)
    return source.slice(node.start, node.end)
  }).join('\n')
  const calls = []
  const loader = name => async () => { calls.push(name); return [] }
  const dependencies = {
    isMobileRouteAllowed, withMobileAsyncTimeout: load => Promise.resolve().then(load),
    createCoachHomeReadClient: () => ({}),
    buildCoachHomeOperationalSnapshot: input => input,
    readMobileResource: (_user, _key, load) => load(),
    getCoachMatchDays: loader('matchday'), getCoachSessions: loader('sessions'), getCoachCalendarResources: loader('calendar'),
    getCoachDevelopmentSummary: loader('development'), getCoachHomeChatSummary: loader('chat'), getCoachHomePollSummary: loader('polls'), getCoachInvitesAndAvailability: loader('invites'),
  }
  const [primary, attention] = new Function(...Object.keys(dependencies), `${body}; return [getCoachPhase31GPrimaryHomeSnapshot,getCoachPhase31GAttentionSnapshot]`)(...Object.values(dependencies))
  const user = { planKey: 'matchday', matchdayPolicy: { flags: { teamCalendar: true, fixtures: true, matchDay: true, parentPortal: true, parentInvitations: true } } }
  assert.deepEqual((await primary(user)).errors, [])
  assert.deepEqual((await attention(user)).errors, [])
  assert.deepEqual(calls.sort(), ['calendar', 'invites', 'matchday'])
  calls.length = 0
  user.matchdayPolicy.flags.teamPolls = true
  await attention(user)
  assert.deepEqual(calls.sort(), ['invites', 'polls'])
  calls.length = 0
  await primary({ planKey: 'matchday' })
  await attention({ planKey: 'matchday' })
  assert.deepEqual(calls, [])
  for (const planKey of ['team', 'club', 'single_team']) {
    calls.length = 0
    await primary({ planKey })
    await attention({ planKey })
    assert.deepEqual(calls.sort(), ['calendar', 'chat', 'development', 'invites', 'matchday', 'polls', 'sessions'])
  }
})
